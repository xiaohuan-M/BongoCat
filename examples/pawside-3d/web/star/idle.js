/* Starfall • quiet-time choreography.
 * No synthetic input. Decisions depend on the elapsed idle time, not the render rate.
 * Draw randomness only at decisions, never per frame. A fixed seed is for QA.
 */
(function(P){
'use strict';
const {sin,cos,PI,max,min,abs}=Math;
const {ease,clamp,mix,layout}=PawMotion;
const TAU=PI*2, ramp=(a,b,x)=>ease((x-a)/(b-a));
const pulse=(a,b,c,d,x)=>ramp(a,b,x)*(1-ramp(c,d,x));
const lerp=(a,b,u)=>a.map((v,i)=>mix(v,b[i],u));
function through(t,...points){
  if(t<=points[0][0])return points[0].slice(1);
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i];
    if(t<=b[0])return lerp(a.slice(1),b.slice(1),ramp(a[0],b[0],t));
  }
  return points[points.length-1].slice(1);
}
const characters={
  // Tempo, wait after play, number of games before a nap, nap length, choice weights.
  curious:{rate:1.04,wait:[2.8,6.7],rounds:[4,6],rest:[19,35],weights:[7,6,2,2,5,1,5,4]},
  sweet:  {rate:.94,wait:[4.2,8.7],rounds:[3,5],rest:[24,45],weights:[2,4,9,8,2,3,2,3]},
  mellow: {rate:.84,wait:[6.2,11],rounds:[2,3],rest:[33,64],weights:[1,2,4,6,5,10,1,2]}
};
const games={
  volley:['接星星',5.73],peek:['躲猫猫',6.24],snuggle:['蹭蹭脸',5.83],
  cradle:['捧在爪心',6.44],tailride:['尾巴秋千',6.21],stretch:['一起伸懒腰',5.92],
  orbit:['追着光跑',5.9],tune:['键盘合奏',6.31],nap:['相伴打盹',0]
};
const choices=Object.keys(games).slice(0,-1);
// Only rehearse the next trick after a completed game. Rest and first
// encounters keep their own timing and don't need an invitation.
const callLength=2.25;
const theme=id=>id==='tune'?'keys':['cradle','snuggle','stretch'].includes(id)?'close':'chase';
const randomSource=seed=>{
  let n=(seed??Math.floor(Math.random()*4294967296))>>>0;
  return ()=>{
    n=(n+0x6D2B79F5)>>>0;
    let z=Math.imul(n^(n>>>15),1|n);
    z^=z+Math.imul(z^(z>>>7),61|z);
    return ((z^(z>>>14))>>>0)/4294967296;
  };
};
class Director{
  constructor(seed){
    this.rand=randomSource(seed);
    this.recent=[];
    this.counts=Object.create(null);
    this.serial=0;
    this.reset(0);
  }
  between([a,b]){return mix(a,b,this.rand())}
  reset(t){
    this.now=t;this.clock=0;this.since=0;this.next=-1;this.game=null;
    this.name=null;this.owner=null;this.turn??=0;this.rounds=0;this.fatigue=0;
    this.watch=0;this.sleep=0;this.call=null;
    // A short interruption must not let the last trick play again.
  }
  choose(p,t){
    const prefs=characters[this.name];
    // A recent interaction can colour the first choice. Only use times from
    // the current motion state, never a key name or a history of user input.
    let favourites=[];
    if(!this.rounds){
      const m=p.m;
      if(t-p.patAt<10)favourites=['snuggle','cradle'];
      else if(t-m.lastSprint<14)favourites=['tune'];
      else if(t-m.lastMouseAt<8)favourites=['orbit','volley'];
    }
    const list=choices.map((id,i)=>{
      if(this.recent.includes(id))return 0;
      // A trick not seen for a while gradually becomes more likely.
      const gap=max(0,min(10,this.turn-(this.counts[id]??-1)));
      let weight=prefs.weights[i]*(1+.17*gap)*(favourites.includes(id)?3:1);
      if(this.rounds){
        // Derived from this wake cycle and the last interaction only. Don't
        // persist any input history or advance randomness while animating.
        const energy=clamp(1-this.rounds/this.restAt-.11*this.fatigue);
        const affection=clamp(1-(t-p.patAt)/35);
        const curiosity=clamp(gap/8+.35*Number(theme(id)!==theme(this.recent[0])));
        if(theme(id)==='chase')weight*=.53+energy+.45*curiosity;
        else if(theme(id)==='keys')weight*=.76+.55*curiosity+clamp(1-(t-p.m.lastSprint)/28);
        else weight*=1.48-.69*energy+(id==='stretch'?0:1.8*affection);
      }
      return weight;
    });
    let pick=this.rand()*list.reduce((a,b)=>a+b,0);
    let index=list.findIndex(w=>(pick-=w)<0);
    return choices[index<0?list.findIndex(w=>w>0):index];
  }
  start(p,t){
    const prefs=characters[this.name];
    const id=this.rounds>=this.restAt?'nap':(this.call?.goal??this.choose(p,t)),nap=id==='nap';
    this.call=null;
    if(!nap){
      this.recent.unshift(id);this.recent.length=min(3,this.recent.length);
      this.counts[id]=++this.turn;
      this.rounds++;
    }
    const lastSide=this.side;
    this.side=lastSide&&this.rand()<.66?-lastSide:(this.rand()<.5?-1:1);
    const duration=nap?this.between(prefs.rest)*(1+this.fatigue):games[id][1];
    this.game={id,duration,local:0,rate:nap?1:prefs.rate*(.917+.161*this.rand()),
      side:this.side,scale:.91+this.rand()*.17,phase:this.rand()*TAU,exit:null};
    this.serial++;
  }
  abort(){
    if(this.game&&this.game.exit==null)this.game.exit=0;
    this.since=0;this.next=-1;
  }
  update(p,t){
    const m=p.m,raw=t-this.now;
    if(raw<0)this.reset(t);
    // A backgrounded page resumes where the scene stopped. No backlog of games.
    const dt=raw>1||raw<0?0:raw;
    this.now=t;this.clock+=dt;
    const name=Object.hasOwn(characters,p.personality)?p.personality:'curious';
    const prefs=characters[name];
    const changed=name!==this.name;
    const input=this.owner!==m.lastInput||m.held.size||m.buttons||m.petTrail||t<m.anonUntil;
    const enabled=!!(p.autonomous&&p.buddy&&!m.privacy);
    const blocked=!enabled||input||t-m.lastInput<.16||
       (t-p.starAt<5.3&&t<p.exitAt+.21)||t-p.patAt<1.9||t-p.sneezeAt<1.4||t-p.guestAt<3.32;
    this.name=name;this.owner=m.lastInput;
    if(m.privacy){this.game=null;this.sleep=0;this.watch=0;}
    if(changed||blocked){
      this.abort();
      if(changed||input||!enabled)this.rounds=0;
      this.fatigue=0;
    }else{
      this.since+=dt;
      if(this.next<0){
        this.restAt=Math.floor(this.between([prefs.rounds[0],prefs.rounds[1]+1]));
        this.next=this.between([2.8,4.3])/prefs.rate;
      }
    }
    let g=this.game;
    if(g){
      if(g.exit!=null)g.exit+=dt; else g.local+=dt*g.rate;
      if(g.exit>=.235||g.local>=g.duration){
        if(g.exit==null){
          if(g.id==='nap'){
            this.rounds=0;
            this.restAt=Math.floor(this.between([prefs.rounds[0],prefs.rounds[1]+1]));
            this.fatigue=min(2.7,this.fatigue+.47);
          }
          this.next=this.since+this.between(prefs.wait)*(1+.5*this.fatigue);
        }
        // Finish shrinking at the interruption point before dropping its transform.
        if(g.exit!=null)this.watch=0;
        this.game=g=null;
      }
    }
    // A cancellation discards the goal immediately. Let the last visible
    // position shrink in place instead of flying back across the cat.
    if(m.privacy)this.call=null;
    if(this.call){
      if(changed||blocked)this.call.fade??=0;
      if(this.call.fade!=null){
        this.call.fade+=dt;
        if(this.call.fade>=.37){this.call=null;this.watch=0;}
      }
    }
    if(!blocked&&!changed&&!g&&this.next>=0&&this.rounds>0&&this.rounds<this.restAt&&
       this.next-this.since<=callLength){
      this.call??={goal:this.choose(p,t)};
      this.call.age=callLength+this.since-this.next;
    }
    if(!blocked&&!g&&this.next>=0&&this.since>=this.next){this.start(p,t);g=this.game}
    p.idleGoal=this.call&&this.call.fade==null?this.call.goal:'';
    const active=g&&g.exit==null;
    p.idleAct=active?g.id:'';
    p.idleSerial=this.serial;p.idleTime=active?g.local:0;
    p.idleLabel=active?games[g.id][0]:'';
    p.idleMoving=!!this.call||!!g&&(g.id!=='nap'||g.exit!=null||g.local<3.3||g.local>g.duration-3.8);
    // The shared desktop motion driver still owns the other skins' sleep timing.
    const asleep=enabled?0:m.sleep;
    this.sleep=mix(this.sleep,asleep,1-Math.exp(-dt*5.6));
    const present=enabled&&!blocked?ramp(.65,1.96,this.since):0;
    this.watch=mix(this.watch,present,1-Math.exp(-dt*(present>this.watch?9:13)));
    const pose=evaluate(g,this.clock,this.watch,this.sleep);
    if(this.call)invite(pose,this.call);
    return pose;
  }
}
P.IdleDirector=Director;
P.idleNames=Object.keys(games);
function invite(pose,call){
  const u=call.age,kind=theme(call.goal);
  const fade=1-ramp(0,.23,call.fade??0);
  const approach=pulse(0,.53,1.58,callLength,u);
  const glance=pulse(.31,.72,1.74,callLength,u)*fade;
  const lean=pulse(.56,1.03,1.63,callLength,u)*fade;
  const reply=pulse(.89,1.34,1.56,2.18,u)*fade;
  const tap=pulse(.52,.70,.73,.9,u)+pulse(.95,1.14,1.17,1.37,u);
  const keys=kind==='keys',close=kind==='close';
  // Stay outside the left cheek. A double downbeat cues music, a tilted
  // approach asks for a cuddle, a high bob invites the cat to play.
  const y=keys?1.81-.38*tap:close?2.59+.09*sin(4*u):3.93+.24*tap;
  if(call.fade==null){
    call.at=lerp(pose.pos,[-2.31+.064*sin(4*u),y,1.76+.10*tap],approach);
  }
  pose.pos=call.at;
  pose.tiltStar+=approach*(close?-.48:keys?.27*tap:.32*sin(5*u));
  pose.fold=(close?.73:.27)*approach;
  pose.follow=mix(pose.follow,.94,glance);
  pose.focus=.65*glance;
  pose.hx=-.173*lean;pose.hy=(keys?-.109:.071)*lean;
  pose.tilt=(close?.18:.106)*lean;
  pose.perk=.19*glance;pose.open=.28*reply;
  if(reply){
    pose.paw[0]={xyz:[-1.43,keys?1.22:close?1.45:1.65,1.62],v:reply};
    pose.palm[0]=-.44*reply;
  }
}
function evaluate(g,clock,present,asleep){
  const phase=clock+.24*sin(.497*clock);
  const rest=[-2.493-.125*sin(1.43*phase),3.13+.192*sin(2.39*phase),.854+.141*cos(1.69*phase)];
  const pose={
    pos:rest,friend:present,follow:present*(.14+.12*sin(1.28*phase)),
    hx:0,hy:0,hz:0,tilt:0,nod:0,tiltStar:.16*sin(phase*2.7),spin:0,
    paw:[null,null],palm:[0,0],lid:[0,0],smile:0,open:0,perk:0,focus:0,stretch:0,
    fold:0,blink:0,tail:0,tip:0,perch:0,cheek:0,seat:0,asleep,
    notes:[],heart:0,trail:0,sparks:0,contact:null,squash:0,hit:null,
    elapsed:0,amount:0,side:1,variant:0,nap:0
  };
  if(!g)return pose;
  const u=g.local,L=g.duration,side=g.side,i=side>0?1:0,r=g.scale;
  const hold=(a,b,c,d)=>pulse(a,b,c,d,u);
  const fade=g.exit==null?1:1-ramp(0,.235,g.exit);
  const k=fade*hold(0,.55,L-.64,L);
  const reach=(which,v,xyz,pitch=0)=>{
    if(v<=0||pose.paw[which]?.v>v*k)return;
    pose.paw[which]={v:v*k,xyz};pose.palm[which]=pitch*v*k;
  };
  const offer=(v,xyz)=>{pose.pos=lerp(rest,xyz,v*k)};
  const beat=(n,before=.23,after=.29)=>hold(n-before,n,n+.045,n+after);
  pose.elapsed=u;pose.amount=k;pose.side=side;pose.variant=g.phase;
  pose.follow=mix(pose.follow,1,k);
  pose.focus=.69*k;
  if(g.id==='volley'){
    const swing=n=>beat(n,.41,.64);
    // Keep the sound's three downbeats. Load the palm before each launch
    // and borrow that time from the flight, never from the next catch.
    const times=[1.32,2.56,3.77],load=.115;
    const where=times.map((n,j)=>[side*(j%2?-1:1)*(1.38+.11*r),1.79+.085*j,1.99]);
    let star,lift=0;
    if(u<times[0]){
      const a=ramp(0,times[0],u);
      star=lerp(rest,where[0],a);star[2]+=1.18*sin(PI*a);lift=.91*sin(PI*a);
    }else if(u<times[2]){
      const j=u<times[1]?0:1,start=times[j]+load;
      const v=clamp((u-start)/(times[j+1]-start));
      star=lerp(where[j],where[j+1],v);
      lift=4*v*(1-v)*(2.63+.16*j)*r;star[2]+=.33*sin(PI*v);
    }else{
      const start=times[2]+load,flight=clamp((u-start)/(5.52-start));
      const v=flight*(2-flight);star=lerp(where[2],rest,v);
      star[2]+=1.05*sin(PI*v);lift=1.83*sin(PI*v);
    }
    star[1]+=lift;
    for(let j=0;j<times.length;j++){
      const n=times[j],hand=j%2?1-i:i,d=(hand?1:-1),x=where[j][0];
      const press=hold(n,n+.05,n+.064,n+load);
      const spring=hold(n+.08,n+.165,n+.20,n+.32);
      const dip=-.11*press;
      star[1]+=dip;
      pose.squash+=press-.55*spring;
      pose.fold+=.72*press;pose.blink+=.83*press;
      // The burst belongs to the point of contact, not the flying star.
      const flash=hold(n,n+.047,n+.084,n+.32);
      if(flash>0){pose.sparks=flash;pose.contact=where[j]}
      const z=hold(n-.61,n-.125,n+.18,n+.742);
      if(z>0){
        const arc=through(u,[n-.4,x-.11*d,1,1.52],[n-.14,x+.12*d,1.133+.087*j,1.87],
          [n,x,where[j][1]-.45,1.996],[n+load,x,where[j][1]-.45,1.996],
          [n+.225,x-.25*d,where[j][1]-.16,2.04],[n+.68,x*.61,1,1.52]);
        arc[1]+=dip;
        reach(hand,z,arc,-.55+.10*press-.13*spring);
      }
      pose.hx+=d*.185*swing(n);pose.tilt-=d*.164*beat(n,.41,.73);
      pose.hy+=.16*beat(n+.12)-.147*beat(n-.16);
      pose.perk+=.28*beat(n+.014);
    }
    offer(1,star);
    pose.open=.64*hold(.82,1.45,4.27,5.13);
    pose.trail=hold(.33,.85,4.28,5.01);
    pose.tiltStar+=.25*sin(u*5.05);
  }else if(g.id==='peek'){
    const cover=hold(.22,.92,3.37,3.91);
    const spy=hold(1.85,2.25,2.94,3.6);
    const pop=hold(2.23,2.62,3.18,3.65);
    pose.hy=-.24*cover+.17*beat(3.82,.31,.55);
    pose.hz=.123*cover;pose.tilt=side*(.096*cover+.225*spy-.166*beat(3.85,.4,.72));
    pose.lid[i]=cover*(1-spy);pose.lid[1-i]=cover;
    pose.hx=side*.166*spy;pose.nod=.073*cover-.118*pop;
    pose.follow*=1-.77*cover;
    for(const j of [0,1]){
      const peeking=i===j?spy:0;
      reach(j,cover,[(j?1:-1)*(.711+.274*peeking),-.067-.741*peeking,1.573],-.51);
      if(pose.paw[j])pose.paw[j].faceSpace=true;
    }
    const pos=through(u,[0,...rest],[.91,-2.5,2.28,1.591],[1.58,-2.19,.687,2.224],
      [2.06,1.98*side,.89,2.76],[2.616,2.255*side,3.39,1.96],
      [3.17,2.226*side,3.29,1.96],[3.89,1.54*side,4.253,1.91],[4.86,-2.083,4.35,1.84],[5.91,...rest]);
    offer(1,pos);
    pose.fold=hold(1.23,1.63,2.05,2.43);pose.blink=hold(.97,1.54,2.19,2.54);
    pose.open=.79*hold(3.55,3.91,4.22,4.76);pose.smile=hold(4.12,4.34,4.84,5.32);
    pose.perk=.37*cover;pose.spin=TAU*ramp(3.43,4.97,u);pose.heart=4.19;
  }else if(g.id==='snuggle'){
    const cuddle=hold(.91,1.91,3.84,4.63),rub=sin(4.49*(u-1.8))*cuddle;
    pose.hx=side*(.306*cuddle+.075*rub);pose.hy=-.188*cuddle+.129*rub;
    pose.tilt=-side*(.248*cuddle+.081*rub);pose.nod=-.105*cuddle;
    pose.follow*=1-.79*cuddle;pose.smile=hold(1.46,1.95,3.86,4.53);
    pose.open=.39*pose.smile;pose.fold=cuddle;pose.blink=pose.smile;
    pose.cheek=cuddle;pose.heart=1.96;
    const path=through(u,[0,...rest],[1.22,side*2.186,3.222,1.56],
      [2,side*1.836,2.743,1.593],[3.7,side*1.86,2.761,1.57],[4.52,side*2.26,3.67,1.68],[5.54,...rest]);
    path[2]+=1.274*(sin(PI*ramp(0,1.22,u))+sin(PI*ramp(4.52,5.54,u)));
    offer(1,path);
    pose.tiltStar+=.401*side*cuddle;
    reach(i,hold(1.2,1.92,3.68,4.55),[1.58*side,1.83+.13*rub,1.77],-.46);
    pose.tail=.135*rub;
  }else if(g.id==='cradle'){
    const carry=hold(.81,1.66,4.3,5.36),sway=sin((u-1.663)*3.01)*carry;
    const mid=.24*sway,base=1.554+.075*cos((u-1.663)*6.02)*carry;
    pose.hy=-.244*carry-.081*beat(1.81);pose.hx=.75*mid;
    pose.nod=.135*carry;pose.tilt=-.17*sway;
    const nest=[mid,base,2.28];
    const pos=through(u,[0,...rest],[.72,-1.507,3.845,2.039],[1.66,...nest],[4.33,...nest],
      [5.082,-1.63,3.974,2.269],[6.31,...rest]);
    offer(1,pos);pose.fold=carry;pose.blink=hold(1.89,2.21,4.01,4.496);
    pose.smile=hold(2.35,2.81,3.77,4.38);pose.heart=2.45;pose.tiltStar+=.273*sway;
    pose.follow*=1-.61*carry;
    for(const j of [0,1])reach(j,hold(.64,1.452,4.531,5.39),
      [mid+(j?1:-1)*.345,base-.269+(j?1:-1)*.063*sway,2.229],-.431);
  }else if(g.id==='tailride'){
    // The landing target is computed from the animated tail tip in pet.js.
    const land=hold(1.48,2.03,3.87,4.41);
    const squish=beat(2.176,.24,.57)+.69*beat(3.087,.35,.52);
    const up=beat(2.67,.31,.53)+.79*beat(3.56,.318,.55)+1.05*beat(4.15,.343,.49);
    pose.seat=land;pose.fold=land;pose.tail=.74*up-.267*squish;
    pose.tip=.411*land+.171*up;
    pose.tilt=.195*land-.095*up;pose.hx=.238*land;pose.hy=.074*up;
    pose.perk=.214*squish;pose.smile=hold(3.04,3.31,3.77,4.22);pose.blink=squish;
    pose.open=.55*hold(2.22,2.49,4.108,4.439);
    pose.tiltStar-=.29*squish;pose.spin=TAU*ramp(4.08,5.5,u);pose.trail=hold(3.93,4.33,5.13,5.55);
    const pos=through(u,[0,...rest],[.928,-.21,5.16,2.243],[1.57,2.29,4.367,.735],
      [2.21,2.367,2.61,.023],[3.88,2.371,3.49,.181],[4.48,2.49,4.565,1.434],
      [5.177,-.15,5.22,2.248],[6.2,...rest]);
    offer(1,pos);
  }else if(g.id==='stretch'){
    const extend=hold(.647,1.897,2.815,3.788);
    const draw=hold(.119,.613,.73,1.48),yawn=hold(.94,1.849,2.434,3.117);
    pose.hx=.131*side*extend;pose.tilt=-side*(.14*extend+.157*beat(3.73,.55,.91));
    pose.hy=.214*draw-.413*extend+.103*beat(3.97,.68,.92);
    pose.hz=.402*extend;pose.nod=.127*extend-.34*yawn-.103*draw;
    pose.lid=[yawn,max(0,yawn-.1*beat(2.73))];pose.open=.952*yawn;
    pose.perk=.58*extend;pose.stretch=-.067*extend;pose.tail=.447*extend;
    pose.follow*=1-extend;pose.blink=hold(1.38,2.05,2.82,3.65);
    pose.fold=hold(.86,1.41,2.152,3.24);
    for(const j of [0,1]){
      const w=hold(.67+j*.132,1.745+j*.092,2.836+j*.284,3.963+j*.15);
      reach(j,w,[(j?1:-1)*(1.237+.158*side),.587+.122*abs(sin(3.05*u)),2.42],-.23);
    }
    offer(1,[-2.442+.138*sin(u*2),3.037-1.448*extend+.251*cos(u*2.3),1.201+extend*.622]);
    pose.tiltStar-=.64*extend;
  }else if(g.id==='orbit'){
    const x=ramp(.24,5.36,u)*TAU;
    const pos=[-2.26*cos(x),3.233+1.247*sin(x*2)*side,2.35+.31*sin(x)];
    offer(hold(0,.87,4.912,5.845),pos);
    pose.hx+=.36*clamp(pos[0]*.5,-1,1);
    pose.hy+=.165*sin(x*2)*side;
    pose.tilt=.25*sin(x*2+.45);pose.tail=.47*cos(x);
    pose.spin=TAU*ramp(.37,4.87,u)*side;
    pose.trail=hold(.515,1.139,4.532,5.38);
    pose.open=.72*hold(1,1.79,4.47,5.1);pose.blink=beat(3.862);
    for(let j=0;j<2;j++){
      const a=(j===0?4.36:2.799);
      reach(j,beat(a,.57,.643),[(j===0?-1:1)*1.44,1.59,1.812],-.604);
    }
  }else if(g.id==='tune'){
    const codes=side<0?['KeyA','KeyJ','KeyD','KeyK','KeyF']:['KeyL','KeyF','KeyJ','KeyD','KeyH'];
    // The desk is mirrored. The star and the cat alternate; only the visual cap
    // is moved. No keys are synthesized, sent to the OS or recorded by Motion.
    const notes=codes.map(code=>layout.get(code));
    const path=[[0,...rest]];
    for(let j=0;j<notes.length;j+=2){
      const time=1.12+.87*j,key=notes[j];
      path.push([time-.52,key.x,1.912,key.z+.42],[time,key.x,.588,key.z],
        [time+.107,key.x,.58,key.z],[time+.681,key.x*.885,1.993,key.z+.398]);
    }
    path.push([6.176,...rest]);
    const flight=through(u,...path);
    // Cross in front of the face before descending to the board.
    offer(1,flight);
    pose.pos[2]+=fade*(1.11*sin(PI*ramp(0,.669,u))+.93*sin(PI*ramp(5.286,6.251,u)));
    for(let j=0;j<notes.length;j++){
      const time=1.12+.87*j,key=notes[j],strike=beat(time,.095,.291);
      if(j%2)reach(key.side,hold(time-.404,time,time+.081,time+.551),
        [key.x,.571-.051*strike,key.z],-.055);
      if(strike>0)pose.hit={code:key.code,weight:strike};
      if(u>=time&&u<time+.82)pose.notes.push({x:key.x,z:key.z,v:(u-time)/.82,index:j});
      pose.nod+=.148*beat(time+.119,.21,.418);
      pose.hy-=.102*beat(time+.113,.167,.415);
      pose.perk+=.183*beat(time+.154,.126,.346);
      pose.tilt+=.098*(j%2?1:-1)*beat(time,.47,.52);
    }
    pose.open=.45*hold(4.52,4.87,5.03,5.37);pose.smile=hold(4.69,5.02,5.37,5.868);
  }else if(g.id==='nap'){
    const doze=hold(.3,2.377,L-2.869,L-.971);
    const yawn=hold(.1,.71,.902,1.59),wake=hold(L-2.27,L-1.253,L-1.012,L-.34);
    pose.nap=doze;pose.perch=hold(.438,2.696,L-3.051,L-.97);pose.fold=doze;
    pose.asleep=max(asleep,k*doze);pose.blink=doze;
    pose.follow*=1-doze;
    pose.open=.891*yawn+.617*wake;pose.lid=[max(yawn,wake),max(yawn,wake)];
    pose.nod=-.251*yawn-.161*wake;
    pose.tilt=side*(.166*doze-.172*wake);pose.hy=-.075*doze+.112*wake;
    pose.tail=-.388*doze+.147*wake;
    for(let j=0;j<2;j++)reach(j,doze,[(j?1:-1)*.473,1.029+.028*sin(clock*2.87),1.48],-.173);
  }
  // A completed turn is already neutral. Fading its angle would rewind it.
  for(const prop of ['hx','hy','hz','tilt','nod','open','perk','stretch','smile','tail','tip',
    'fold','blink','perch','seat','cheek','nap','trail','sparks','squash'])pose[prop]*=k;
  pose.lid[0]*=k;pose.lid[1]*=k;
  if(pose.hit)pose.hit.weight*=k;
  return pose;
}
})(PAW);

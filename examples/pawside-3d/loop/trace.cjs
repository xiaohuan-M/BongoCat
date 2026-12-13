#!/usr/bin/env node
'use strict';
// Frozen black-box logic replay. No browser, GPU, synthetic OS input or elapsed-time claims.
// node loop/trace.cjs <product root> <results directory>
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
if(process.argv.length !== 4) throw Error('trace.cjs <productRoot> <outDirectory>');
const web = path.resolve(process.argv[2], 'web');
const out = path.resolve(process.argv[3]);
fs.mkdirSync(out, {recursive:true});
const sha = file => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const files = ['vendor/three.min.js','motion.js','star/paint.js','star/idle.js','star/pet.js','star/studio-view.js'];
const file = name => path.join(web,name);
global.THREE = require(file(files[0]));
global.PawMotion = require(file(files[1]));
files.slice(2).forEach(f => require(file(f)));
const seed=422, fps=60;
const rnd = x => Math.round(x*1e5)/1e5;
const compact = value => JSON.stringify(value,(_,v) => typeof v==='number' ? rnd(v) : v);
const report = {
  kind:'Deterministic logic replay in seconds. No wall-clock, DOM, rasterization, FPS, CPU or memory claims.',
  evaluatorSHA256:sha(__filename), sources:Object.fromEntries(files.map(f=>[f,sha(file(f))])),
  seed, fps, units:'World-space Euclidean distances per 1/60 s, radians, normalized lid openings. Visible stars tested at scale >= 0.015 on both frames.',
  sampling:'StudioView.render with real Motion.step and Pet.simulate. First frame builds meshes. Subsequent cord re-tessellation and GPU draw skipped. JSONL poses at 10 Hz plus threshold crossings. S11 and S13 use only Motion and IdleDirector at 10 Hz.',
  excluded:['S12','S14'], scenarios:{}
};
const limits={paw:.95,head:.15,friend:.45,star:.45};
report.gates={maxStep:limits,friendEndRotationRad:1.6,contactLagMs:150,contactError:.08,blinkOpeningStep:.48,
  note:'Provisional regression tolerances. Scenario checks and measured values are saved with each result. Paw steps > 0.6 and < 0.95 are warnings.'};
const names=['volley','peek','snuggle','cradle','tailride','stretch','orbit','tune','nap'];
let metrics, checks, log;
function check(name,pass){checks[name]=Boolean(pass)}
function record(event,data={}){log.push(compact({event,...data}))}
function scenario(id, fn){
  checks={};metrics={};log=[];
  try{fn()}catch(e){check('simulation completed',false);record('exception',{error:String(e)});console.error(id,e)}
  const issues=Object.keys(checks).filter(x=>!checks[x]);
  const result={pass:!issues.length,metrics,checks,log:'trace-'+id+'.jsonl'};
  if(issues.length)result.issue=issues.join(' / ');
  if(metrics.peakStep?.paw>.6)result.warnings=['paw travel > 0.6 world units/frame'];
  fs.writeFileSync(path.join(out,result.log),log.join('\n')+'\n');
  report.scenarios[id]=result;
  console.log(id,result.pass?'pass':'FAIL',result.issue||'');
}
function stage(label='main',randomSeed=seed){
  const p=new PAW.Pet({seed:randomSeed}),m=p.m;
  // Use the shipped Studio control logic, including deferred rewards, without a canvas.
  const v=Object.assign(Object.create(StarStudioView.prototype),{pet:p,automatic:true,nextGift:-Infinity,draw(){}});
  v.reset(0);
  let frame=0,prev,act='',lastGame,turn=0;
  const starts=[];
  const r={p,m,v,label,starts,frame:0,t:0,
    down(code){ m.down(code,r.t);v.key(code,r.t);record('down',{label,t:r.t,code}) },
    up(code){ m.up(code,r.t);record('up',{label,t:r.t,code}) },
    step(before){
      r.frame=frame;r.t=frame/fps;
      const t=r.t;
      if(before)before(r);
      m.step(t,true);v.render(m,t);
      if(!frame)for(const o of [p.tail,p.desk.cable,...p.arms.map(a=>a.sleeve)])o.shape=()=>{};
      const friend=p.magic.friend.body,star=p.magic.star;
      const visible=x=>x.visible&&x.scale.x>=.015;
      const pos=o=>o.position.toArray();
      const eyes=p.face.eyes.map(e=>e.args[2]);
      const gaze=[0,1].map(i=>(p.face.eyes[0].args[i]+p.face.eyes[1].args[i])/2);
      const pose={head:pos(p.face.h),left:pos(p.arms[0].palm),right:pos(p.arms[1].palm),
        friend:visible(friend)?pos(friend):null,star:visible(star)?pos(star):null,
        z:friend.rotation.z,scale:friend.visible?friend.scale.x:0,eyes,gaze,
        pitch:p.face.h.rotation.x,yaw:p.face.h.rotation.y,mode:m.mode,act:p.idleAct,asleep:p.dozing};
      r.pose=pose;
      metrics.frames=(metrics.frames||0)+1;
      metrics.nonfinite??=0;
      if(![...pose.head,...pose.left,...pose.right,...pos(friend),...pos(star),...eyes,...gaze,
            pose.pitch,pose.yaw,pose.z,pose.scale,star.scale.x].every(Number.isFinite))metrics.nonfinite++;
      const peak=metrics.peakStep??={paw:0,head:0,friend:0,star:0};
      metrics.peakAt??={};
      let alert=false;
      if(prev){
        for(const k of ['head','left','right','friend','star']){
          if(!prev[k]||!pose[k])continue;
          const step=Math.hypot(...pose[k].map((n,i)=>n-prev[k][i]));
          const key=k==='left'||k==='right'?'paw':k;
          if(step>peak[key]){peak[key]=step;metrics.peakAt[key]={label,t,part:k}}
          if(step>limits[key]){
            alert=true;
            record('jump',{label,t,part:k,step,from:prev[k],to:pose[k],scale:pose.scale});
          }
        }
        r.lidStep=Math.abs(prev.eyes[0]-eyes[0]);
      }
      if(act!==pose.act){
        if(act){
          record('end',{label,t,act,endRotation:turn});
          if(lastGame?.exit==null){
            metrics.peakEndRotation=Math.max(metrics.peakEndRotation||0,Math.abs(turn));
            if(Math.abs(turn)>1.6)(metrics.endRotationViolations??=[]).push({act,t,turn});
          }
        }
        act=pose.act;turn=0;
        if(act){starts.push(act);record('start',{label,t,act,side:p.director.game?.side});}
      }
      lastGame=p.director.game;
      if(act&&lastGame&&prev?.friend&&pose.friend&&lastGame.local>lastGame.duration-.65){
        const dz=pose.z-prev.z;
        turn+=Math.atan2(Math.sin(dz),Math.cos(dz));
      }
      if(frame%6===0||alert)record('pose',{label,t,...pose});
      prev=pose;frame++;
    },
    run(seconds,before,after){for(let i=0;i<Math.round(seconds*fps);i++){r.step(before);if(after)after(r)}}
  };
  record('setup',{label,seed:randomSeed});
  return r;
}
function continuity(){
  check('finite pose samples',metrics.nonfinite===0&&metrics.frames>0);
  for(const k in limits)check(k+' step <= '+limits[k],metrics.peakStep[k]<=limits[k]);
}
function clear(r){
  const {m,p}=r;
  check('no held input, queued flight or stuck key',!m.held.size&&!m.buttons&&!m.contacts.size&&
    p.flights.every(s=>!s.queue.length&&!s.contact));
}
scenario('S01',()=>{
  const r=stage();
  r.run(8,null,({t,pose})=>{
    if(!t)metrics.startHead=pose.head;
    if(pose.friend)metrics.friendAt??=t;
    if(pose.act)metrics.firstActionAt??=t;
  });
  check('head in desk view at load',metrics.startHead[1]>2&&metrics.startHead[1]<4);
  check('buddy and first action within 8s',metrics.friendAt<metrics.firstActionAt&&metrics.firstActionAt<8);
  check('no generated user input',r.m.hitSerial===0&&r.m.lastInput===0);
  continuity();
});
function typing(codes,spacing,hold,tail,observe){
  const r=stage(),pending=[];
  const last=12+(codes.length-1)*spacing+hold;
  const lag=[],error=[];
  let previousCode;
  r.run((last+1)/fps+tail,s=>{
    const n=s.frame-12;
    if(n<0||s.frame>last)return;
    if(n%spacing===0){
      previousCode=codes[Math.floor(n/spacing)];
      s.down(previousCode);
      const {side}=s.m.held.get(previousCode);
      const {x,z}=s.m.paws[side].dest;
      pending.push({t:s.t,code:previousCode,x,z,side});
    }
    if(n%spacing===hold)s.up(previousCode);
  },s=>{
    for(const q of pending){
      const cap=s.p.desk.keys.get(q.code).b;
      if(q.done||cap.position.y>=.27)continue;
      q.done=true;
      const arm=s.p.arms[q.side].palm.position;
      const miss=Math.hypot(arm.x-q.x,arm.z-q.z,arm.y-(cap.position.y+.297));
      lag.push((s.t-q.t)*1000);error.push(miss);
      record('contact',{t:s.t,code:q.code,side:q.side,lagMs:lag.at(-1),miss});
    }
    metrics.peakKps=Math.max(metrics.peakKps||0,s.m.kps);
    metrics.peakDrive=Math.max(metrics.peakDrive||0,s.m.drive);
    metrics.peakQueue=Math.max(metrics.peakQueue||0,...s.p.flights.map(f=>f.queue.length));
    if(observe)observe(s,(s.frame-last)/fps);
  });
  Object.assign(metrics,{strokes:codes.length,contacts:lag.length,maxLagMs:Math.max(...lag),maxMiss:Math.max(...error)});
  check('one visible cap press per keystroke',lag.length===codes.length&&r.m.hitSerial===codes.length);
  check('all cap presses within 150 ms',metrics.maxLagMs<=150);
  check('palm contact error <= 0.08',metrics.maxMiss<=.08);
  clear(r);continuity();
  return r;
}
const sprint=Array.from({length:24},(_,i)=>['KeyF','KeyJ','KeyD','KeyK'][i%4]);
scenario('S02',()=>{
  typing(['KeyA','KeyJ','KeyS','KeyK','Space','KeyW','KeyP','KeyF'],44,8,1);
  check('slow input below fast threshold',metrics.peakKps<3.2);
});
scenario('S03',()=>{
  typing(Array.from({length:40},(_,i)=>['KeyA','KeyG','Digit1','KeyB'][i%4]),4,2,.8);
  check('sustained fast movement',metrics.peakKps>=12&&metrics.peakDrive>.85);
  check('bounded same-paw queue <= 4',metrics.peakQueue<=4);
});
scenario('S04',()=>{
  let closed=false;
  Object.assign(metrics,{blinks:0,maxLidStep:0});
  typing(sprint,5,3,2.3,({m,t,pose,lidStep},age)=>{
    if(age<0)return;
    const open=pose.eyes[0];
    if(age<1.4){
      metrics.maxLidStep=Math.max(metrics.maxLidStep,lidStep);
      if(pose.gaze[1]>.05)metrics.eyesUp??=age;
      if(pose.pitch<-.17)metrics.headUp??=age;
      if(open<.2&&!closed){metrics.closedAt??=age;metrics.blinks++;closed=true;}
      if(closed&&open>.65){metrics.reopenAt??=age;closed=false;}
    }
    if(pose.star)metrics.rewardAt??=age;
    record('stop',{t,age,open,lookup:m.lookup,blink:m.reliefBlink,pitch:pose.pitch,gaze:pose.gaze});
  });
  check('eyes lift, head follows, one blink, reopen',metrics.eyesUp<metrics.headUp&&metrics.headUp<metrics.closedAt&&
    metrics.closedAt<metrics.reopenAt&&metrics.blinks===1);
  check('no lid jump > 0.48/frame',metrics.maxLidStep<=.48);
});
function memory(seq){
  const list=seq.filter(id=>id!=='nap');
  return {starts:seq.length,tricks:list.length,unique:new Set(list).size,naps:seq.length-list.length,
    recentRepeats:list.filter((id,i)=>list.slice(Math.max(0,i-3),i).includes(id)).length};
}
for(const [id,seconds] of [['S05',60],['S06',600]])scenario(id,()=>{
  const r=stage();let asleep=0;
  r.run(seconds,null,s=>{asleep+=Number(s.pose.asleep)});
  Object.assign(metrics,memory(r.starts),{asleepSeconds:asleep/fps,sequence:r.starts});
  check('at least four different games',metrics.unique>=4);
  check('no repeat among last three games',!metrics.recentRepeats);
  check('no synthesized key events',r.m.hitSerial===0&&r.m.lastInput===0);
  if(seconds===600)check('natural sleep and wake cycle',metrics.naps>=1&&asleep>fps*5&&r.starts.indexOf('nap')<r.starts.length-1);
  check('no extra spin > 1.6 rad in final 650 ms',metrics.peakEndRotation<=1.6);
  continuity();
});
scenario('S07',()=>{
  const r=stage();let state=117,next=60,code;
  const rand=()=>((state=Math.imul(state,1664525)+1013904223>>>0)/4294967296);
  metrics.actions=0;metrics.inputConflicts=0;
  r.run(90,({frame,t,m,v,down,up})=>{
    if(frame===next){
      next+=24+Math.floor(rand()*225);
      const action=Math.floor(rand()*6);metrics.actions++;
      record('mixed',{t,action});
      if(action===0){m.moveMouse(rand()*2-1,rand()*2-1,t,true);m.setButtons(1,t);v.cancel(t)}
      else if(action===1)v.act('pat',t);
      else if(action===2){m.anonymous(t,3);v.activity(t,3)}
      else{code=['KeyG','KeyP','Backspace'][action-3];down(code)}
    }
    if(code&&t-m.lastStrike>=.1){up(code);code=null}
    if(m.buttons&&t-m.lastMouseAt>=.1)m.setButtons(0,t);
  },({m,p,t})=>{
    if((m.buttons||m.held.size||t<m.anonUntil)&&p.idleAct)metrics.inputConflicts++;
  });
  r.run(2,({t,m,up})=>{if(code){up(code);code=null}if(m.buttons)m.setButtons(0,t)});
  check('mixed input takes priority',metrics.actions>20&&!metrics.inputConflicts);
  clear(r);continuity();
});
scenario('S08',()=>{
  const r=stage();let valid=0,tracking=0;
  r.run(6,s=>{if(s.frame===12)s.down('Enter');if(s.frame===18)s.up('Enter')},({pose,t})=>{
    const age=t-.2;
    if(!pose.star)return;
    metrics.appear??=age;metrics.lastVisible=age;
    if(age>=2.15&&age<2.4)metrics.catchDistance=Math.min(metrics.catchDistance??Infinity,
      Math.hypot(...pose.star.map((x,j)=>x-(pose.left[j]+pose.right[j])/2)));
    if(age>=4.5&&age<4.79&&pose.star[1]<pose.head[1]-.25&&pose.eyes[0]>.35){
      valid++;tracking+=Number(pose.gaze[0]<-.04&&pose.gaze[1]<-.025);
      record('fall',{age,star:pose.star,head:pose.head,gaze:pose.gaze});
    }
  });
  Object.assign(metrics,{fallSamples:valid,trackingFraction:valid?tracking/valid:0});
  check('appears, caught between paws, disappears',metrics.appear<.5&&metrics.catchDistance<.5&&metrics.lastVisible<5.2&&!r.pose.star);
  check('gaze follows falling star left and down in >= 60% of samples',valid>=5&&metrics.trackingFraction>=.6);
  clear(r);continuity();
});
scenario('S09',()=>{
  metrics.interruptions={};
  for(const id of names){
    const r=stage(id),d=r.p.director;
    // Branch coverage only. Force the choice, then let the actual scheduler start,
    // evaluate and interrupt it. Do not assume which action a seed will pick.
    if(id!=='nap')d.choose=()=>id;
    let at,release,hidden,landed,retired,conflicts=0,peak=0;
    r.run(10,s=>{
      if(id==='nap'&&!d.game&&d.next>=0)d.restAt=0;
      if(at==null&&s.p.idleAct===id&&s.p.idleTime>=2.55){
        at=s.frame;s.down('Digit1');
      }
      if(s.frame===at+4)s.up('Digit1');
    },s=>{
      if(at==null)return;
      const age=(s.frame-at)/fps;
      if(age<1&&s.p.idleAct)conflicts++;
      if(!d.game)retired??=age;
      if(!s.pose.friend)hidden??=age;
      if(!s.m.held.size)release??=age;
      const key=s.p.desk.keys.get('Digit1');
      const hand=s.p.arms[key.key.side].palm.position;
      if(key.b.position.y<.27&&Math.hypot(hand.x-key.key.x,hand.z-key.key.z)<.08)landed??=age;
      peak=Math.max(peak,s.p.flights[1].queue.length);
    });
    metrics.interruptions[id]={at:at/fps,release,hidden,landed,retired,conflictsFirstSecond:conflicts,peak};
    check(id+' interruption, immediate deactivation, contact <= 0.15s, fade <= 0.45s',
      at!=null&&!conflicts&&landed<=.15&&retired<=.35&&hidden<=.45);
  }
  continuity();
});
scenario('S10',()=>{
  const r=stage();let switches=0,leaks=0;
  const commands=new Map([[6,'mellow'],[13,'sweet'],[21,'off'],[26,'on'],[33,'private'],[36,'restore'],[38,'curious']]);
  r.run(49,({p,m,v,t})=>{
    const action=commands.get(t);if(!action)return;
    switches++;record('switch',{t,action});
    if(action==='off'||action==='on')v.setAutonomy(action==='on');
    else if(action==='private'||action==='restore')m.setPrivacy(action==='private',t);
    else p.personality=action;
  },({p,pose,t,m})=>{
    if(m.privacy&&(pose.friend||pose.star||pose.act))leaks++;
    if(t>21.6&&t<26&&(pose.friend||pose.act))leaks++;
  });
  Object.assign(metrics,{switches,leaks,sequence:r.starts});
  check('no play during privacy or after autonomy fade',!leaks&&switches===7);
  check('normal play resumed',r.p.personality==='curious'&&r.p.autonomous&&r.starts.length>=4&&r.p.director.since>9);
  clear(r);continuity();
});
// Accelerated scheduling only. 100 ms logical steps, no pose or rendering claims.
function schedule(personality,randomSeed,seconds,label,interrupt=false){
  const p=new PAW.Pet({seed:randomSeed}),d=p.director,m=p.m;
  p.personality=personality;
  const seq=[],events=[];
  let active='',longestGap=0,last=0,quiet=0,maxHistory=0,invalid=0;
  for(let i=0;i<=seconds*10;i++){
    const t=i/10;
    if(interrupt&&p.idleAct&&p.idleTime>=1.2){
      m.down('KeyF',t);record('interrupt',{label,t,act:p.idleAct});
    }else if(m.held.size)m.up('KeyF',t);
    m.step(t,true);const f=d.update(p,t);
    if(![f.asleep,...f.pos,f.hx,f.hy,f.tilt,f.friend].every(Number.isFinite))invalid++;
    if(p.idleAct!==active){
      active=p.idleAct;
      const event={label,personality,seed:randomSeed,t,act:active,side:d.game?.side};
      events.push(event);record('schedule',event);
      if(active)seq.push(active);
    }
    if(active)last=t;
    longestGap=Math.max(longestGap,t-last);
    maxHistory=Math.max(maxHistory,d.recent.length);
    quiet+=Number(f.asleep>.61);
  }
  return {...memory(seq),longestGap,maxHistory,invalid,asleepSeconds:quiet/10,
    signature:createHash('sha256').update(JSON.stringify(events.map(({t,act,side})=>[t,act,side]))).digest('hex')};
}
scenario('S11',()=>{
  const a=schedule('curious',seed,360,'A'),b=schedule('curious',seed,360,'B'),
    c=schedule('curious',seed+1,360,'C');
  const interrupted=schedule('curious',seed,90,'interrupted',true);
  Object.assign(metrics,{runs:[a,b,c],interrupted});
  check('short interruptions preserve last-three memory',interrupted.tricks>=8&&!interrupted.recentRepeats);
  check('same seed repeats decisions and timing',a.signature===b.signature);
  check('different seed varies play',a.signature!==c.signature);
  check('no repeat within last three tricks',[a,b,c].every(r=>!r.recentRepeats&&r.unique>=5));
});
scenario('S13',()=>{
  metrics.secondsPerProfile=1800;
  metrics.profiles={};
  for(const personality of ['curious','sweet','mellow']){
    const v=schedule(personality,seed,1800,personality);
    metrics.profiles[personality]=v;
    check(personality+' active, finite, bounded history and no stalls',v.unique>=5&&v.naps>=2&&
      !v.invalid&&!v.recentRepeats&&v.maxHistory<=3&&v.longestGap<40&&v.asleepSeconds>30);
  }
});
fs.writeFileSync(path.join(out,'trace.json'),JSON.stringify(report,(_,v)=>typeof v==='number'?rnd(v):v,2)+'\n');

'use strict';
// Frozen invitation assay. Load the supplied product without a DOM or GPU.
// node loop/story.cjs <productRoot> <outDirectory>
const path=require('node:path'),fs=require('node:fs'),crypto=require('node:crypto');
const web=path.resolve(process.argv[2],'web'),out=path.resolve(process.argv[3]);
fs.mkdirSync(out,{recursive:true});
const sha=f=>crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
global.THREE=require(path.join(web,'vendor/three.min.js'));
global.PawMotion=require(path.join(web,'motion.js'));
for(const file of ['paint','idle','pet'])require(path.join(web,'star',file+'.js'));
const checks={},metrics={},fps=60;
const limits={starZ:1.24,gazeX:-.135,headX:-.17,leftPawY:1.06,maxStarX:-2.05,
  minApproachDepth:.55,maxFriendStep:.18,maxHandStep:.22,maxHeadStep:.09};
const report={kind:'Logic replay at 60 Hz with Motion and Pet.simulate. No GPU or wall-clock measurement.',
  evaluatorSHA256:sha(__filename),limits,checks,metrics};
const round=(_,v)=>typeof v==='number'?Math.round(v*10000)/10000:v;
function replay(seed,interrupt){
  const p=new PAW.Pet({seed}),m=p.m;
  const frames=[],events=[];
  let prev='',firstEnd,next,first;
  for(let i=0;i<=fps*22;i++){
    const t=i/fps;
    if(i===interrupt)m.down('KeyF',t);
    if(i===interrupt+7)m.up('KeyF',t);
    p.simulate(t);
    if(i===0)for(const o of [p.tail,p.desk.cable,...p.arms.map(a=>a.sleeve)])o.shape=()=>{};
    const f=p.magic.friend.body,eyes=p.face.eyes,k=p.desk.keys.get('KeyF');
    if(p.idleAct!==prev){
      prev=p.idleAct;events.push([t,prev]);
      if(!prev)firstEnd??=i;
      else if(!first)first=prev;
      else if(!next)next=i;
    }
    frames.push({t,star:f.position.toArray(),visible:f.visible&&f.scale.x>.015,
      gaze:(eyes[0].args[0]+eyes[1].args[0])/2,open:eyes[0].args[2],yaw:p.face.h.rotation.y,
      head:p.face.h.position.toArray(),paw:p.arms[0].palm.position.toArray(),
      act:prev,goal:p.idleGoal||'',hits:m.hitSerial,keyY:k.b.position.y});
    if(interrupt!=null?i>interrupt+fps*1.25:next&&i>=next+12)break;
  }
  return {events,frames,next,firstEnd};
}
const distance=(a,b)=>Math.hypot(...a.map((n,j)=>n-b[j]));
const peak=(frames,key)=>Math.max(0,...frames.slice(1).map((f,j)=>
  key==='star'&&!(f.visible&&frames[j].visible)?0:distance(f[key],frames[j][key])));
function measure(seed){
  const {events,frames,next,firstEnd}=replay(seed);
  if(!firstEnd||!next)return {seed,events,error:'missing second action'};
  const a=frames.slice(Math.max(firstEnd,next-Math.ceil(fps*2.4)),next);
  const until=rule=>a.find(rule)?.t??null;
  const motion=[until(f=>f.star[2]>limits.starZ),until(f=>f.open>.35&&f.gaze<limits.gazeX),
    until(f=>f.head[0]<limits.headX&&f.yaw<-.15),until(f=>f.paw[1]>limits.leftPawY)];
  const span=frames.slice(next-144,next+8);
  const ys=a.map(f=>f.star[1]);
  const z=a.map(f=>f.star[2]);
  const following=frames[next].act;
  const goals=[...new Set(a.map(f=>f.goal).filter(Boolean))];
  return {seed,events,motion,following,goals,firstEnd:firstEnd/fps,next:next/fps,
    yMin:Math.min(...ys),yMax:Math.max(...ys),depth:Math.max(...z)-Math.min(...z),
    maxStarX:Math.max(...a.map(f=>f.star[0])),minGaze:Math.min(...a.map(f=>f.gaze)),
    maxPawY:Math.max(...a.map(f=>f.paw[1])),visible:a.every(f=>f.visible),hits:frames[next].hits,
    peakStar:peak(span,'star'),peakPaw:peak(span,'paw'),peakHead:peak(span,'head'),
    ordered:motion.every((t,i)=>t!=null&&(!i||t>motion[i-1]))};
}
metrics.samples=[0,1,2,3,4,5,6,7].map(measure);
const a=metrics.samples,s=a[0];
checks.firstPlayAndTiming=s.events[0]?.[1]==='peek'&&s.next>14&&s.next<14.5;
checks.visibleApproach=a.every(v=>v.visible&&v.depth>=limits.minApproachDepth&&v.maxStarX<limits.maxStarX);
checks.readableOrder=s.ordered&&a.filter(v=>v.ordered).length>=6;
checks.followThrough=a.every(v=>v.goals?.length===1&&v.goals[0]===v.following);
checks.noPhantomInput=a.every(v=>v.hits===0);
checks.smoothHandoff=a.every(v=>v.peakStar<=limits.maxFriendStep&&v.peakPaw<=limits.maxHandStep&&v.peakHead<=limits.maxHeadStep);
const kind=v=>v.following==='tune'?'keys':['snuggle','cradle','stretch'].includes(v.following)?'close':'chase';
checks.goalDirection=new Set(a.map(kind)).size>=2&&a.every(v=>
  kind(v)==='keys'?v.yMin<2.0:kind(v)==='close'?v.yMin<2.78&&v.yMax<3.5:v.yMax>3.73);
// Interrupt in the expected response window even when the baseline has no gesture.
const frame=Math.round(((s.next||14.25)-.9)*fps);
const t=frame/fps;
const clip=replay(0,frame).frames.slice(frame-1);
metrics.cancel={t,wasInviting:!!clip[0].goal,peakStar:peak(clip,'star'),peakHead:peak(clip,'head'),
  releaseSec:(clip.find(f=>!f.visible)?.t??Infinity)-t,pressSec:(clip.find(f=>f.keyY<.27)?.t??Infinity)-t,
  idleLeaks:clip.slice(1).filter(f=>f.act||f.goal).length};
const c=metrics.cancel;
checks.interrupt=c.wasInviting&&c.peakStar<=limits.maxFriendStep&&c.peakHead<=limits.maxHeadStep&&
  c.pressSec<=.15&&c.releaseSec<=.45&&!c.idleLeaks;
fs.writeFileSync(path.join(out,'story.json'),JSON.stringify(report,round,2)+'\n');
console.log(JSON.stringify(checks));

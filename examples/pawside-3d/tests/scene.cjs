#!/usr/bin/env node
'use strict';
// node tests/scene.cjs <trusted product root> <synthetic scene.json> <evidence dir>
// Timeline in seconds after idle warm-up. To force one trick, set testOnly:true
// and action to an idle name, e.g. "orbit". Never score forced runs as natural.
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
function valid(ok, msg) { if (!ok) throw Error(msg); }
function number(n, a, b) {
  valid(Number.isFinite(n) && n>=a && n<=b, 'Expected numeric range '+a+'..'+b);
  return n;
}
function one(v, list) { valid(list.includes(v),'Expected one of '+list.join(', ')); return v; }
function keys(v, allowed) {
  valid(v && typeof v==='object' && !Array.isArray(v) &&
    Object.keys(v).every(k=>allowed.split(' ').includes(k)), 'Unexpected field or non-object');
}
const [root,file,out] = process.argv.slice(2);
valid(out && process.argv.length===5,'scene.cjs <product> <scene.json> <out>');
const st=fs.statSync(file);
valid(st.isFile() && st.size<=65536, 'Require a regular scene file <= 64 KiB');
const c=JSON.parse(fs.readFileSync(file,'utf8'));
keys(c,'synthetic seed role personality state prop night camera idleSeconds duration fps action testOnly timeline');
valid(c.synthetic===true,'Only synthetic scripts allowed');
const fps=one(c.fps??60,[15,24,30,60,120]);
// The director treats the first 160 ms as an input cooldown.
const warm=Math.max(c.action && c.action!=='natural'?Math.ceil(.25*fps):0,
  Math.round(number(c.idleSeconds??0,0,600)*fps));
const duration=number(c.duration,.1,600), end=Math.ceil(duration*fps);
valid(end+warm<36000,'Maximum 36000 simulation steps including warm-up');
const seed=number(c.seed??0,0,4294967295);
valid(Number.isInteger(seed),'Seed must be an integer');
const events=c.timeline??[];
valid(Array.isArray(events) && events.length<=512,'Maximum 512 events');
const cam={yaw:.135,pitch:.33,zoom:1,width:960,height:640,...c.camera};
keys(cam,'yaw pitch zoom width height');
number(cam.yaw,-1.5,1.5); number(cam.pitch,.1,.8); number(cam.zoom,.5,2);
number(cam.width,64,4096); number(cam.height,64,4096);
const web=path.resolve(root,'web'), sourceHashes={};
function load(name) {
  const f=path.join(web,name);
  sourceHashes[name]=crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
  return require(f);
}
global.THREE=load('vendor/three.min.js');
global.PawMotion=load('motion.js');
for(const n of ['paint','idle','pet','studio-view']) load('star/'+n+'.js');
const p=new PAW.Pet({seed}), m=p.m;
const v=Object.assign(Object.create(StarStudioView.prototype),{pet:p,nextGift:-Infinity,draw(){}});
v.reset(0);
const coats=['silver','orange','berry'];
p.coat=coats.indexOf(one(c.role??'silver',coats));
p.personality=one(c.personality??'curious',['curious','sweet','mellow']);
p.dark=+one(c.night??false,[true,false]);
const state=one(c.state??'live',['live','quiet','focus','private']);
const prop=one(c.prop??'buddy',['buddy','none','star','guest']);
const action=one(c.action??'natural',['natural',...PAW.idleNames]);
const forced=action!=='natural';
valid(!forced || (c.testOnly===true && state==='live' && prop==='buddy'),
  'Forced action requires testOnly:true, live state and buddy');
m.setPrivacy(state==='private',0);
let at=0;
for(const e of events){
  keys(e,'at type code x y buttons on steps');
  at=number(e.at,at,duration);
  one(e.type,['down','up','pointer','mouse','wheel','pat','star','visit','sneeze','privacy']);
  if(['down','up'].includes(e.type))valid(m.layout.has(e.code),'Unknown key');
  if(['pointer','mouse','pat'].includes(e.type))number(e.x,-1,1);
  if(['pointer','mouse'].includes(e.type))number(e.y,-1,1);
  if(e.type==='mouse')one(e.buttons,[0,1,2,3,4,5,6,7]);
  if(e.type==='privacy')one(e.on,[true,false]);
  if(e.type==='wheel')number(e.steps,-3,3);
}
const log=[],trace=[];
function input(e,t){
  const blocked=m.privacy && e.type!=='privacy';
  log.push({synthetic:true,at:t-warm/fps,type:e.type,blocked});
  if(blocked)return;
  switch(e.type){
    case 'privacy': m.setPrivacy(e.on,t); break;
    case 'down': m.down(e.code,t); v.key(e.code,t); break;
    case 'up': m.up(e.code,t); break;
    case 'pointer': m.observeCursor(e.x,e.y,t); break;
    case 'mouse': v.cancel(t);m.moveMouse(e.x,e.y,t,true);m.setButtons(e.buttons,t);break;
    case 'wheel': m.scroll(e.steps,t);break;
    case 'pat': v.act('pat',t,e.x);break;
    case 'star': v.act('chase',t);break;
    default: v.act(e.type,t);
  }
}
let prev='',i=0,peak=0,last;
for(let f=-warm;f<=end;f++){
  const t=(f+warm)/fps, at=f/fps;
  if(f===0){
    if(prop==='star'||prop==='guest')input({type:prop==='star'?'star':'visit'},t);
    if(forced){
      const d=p.director;
      d.name=p.personality;d.owner=m.lastInput;d.call=null;d.game=null;
      d.restAt=action==='nap'?0:100;
      const choose=d.choose;
      d.choose=()=>action;
      d.start(p,t);
      d.choose=choose;
      valid(d.game.id===action,'Director refused forced action');
      log.push({type:'forced',action,at});
    }
  }
  while(i<events.length && events[i].at<=at+1e-9)input(events[i++],t);
  v.setAutonomy(!m.privacy && state!=='quiet' && state!=='focus');
  p.buddy=prop!=='none' && p.autonomous;
  m.step(t,true);v.render(m,t);
  if(prev!==p.idleAct){
    log.push({at,type:'idleChange',from:prev,to:p.idleAct});
    prev=p.idleAct;
  }
  if(f<0)continue;
  p.draw(t,cam.width,cam.height,cam);
  const friend=p.magic.friend.body;
  const visible=o=>o.visible && o.scale.x>0 ? o.position.toArray():null;
  const point=visible(friend);
  if(last && point)peak=Math.max(peak,Math.hypot(...point.map((x,j)=>x-last[j])));
  last=point;
  trace.push({at,mode:m.mode,private:m.privacy,held:m.held.size,buttons:m.buttons,
    action:p.idleAct,goal:p.director.call?.goal??null,head:p.headAt.toArray(),
    screenHeadNDC:p.headAt.clone().project(p.cam).toArray(),eyes:p.face.eyes.map(e=>e.args.slice(0,3)),
    paws:p.arms.map(a=>a.palm.position.toArray()),friend:point,star:visible(p.magic.star)});
}
const report={synthetic:true,forced,scope:forced?'FORCED TEST ONLY. Not natural behavior evidence.':
  'Unforced director with scripted synthetic inputs. Simulation only, no rasterization or real input.',
  scene:c,sourceHashes,simulatedWarmupSeconds:warm/fps,steps:warm+end+1,
  peakVisibleBuddyStep:peak,events:log,trace};
const data=JSON.stringify(report,(_,x)=>{
  if(typeof x!=='number')return x;
  valid(Number.isFinite(x),'Nonfinite trajectory');
  return +x.toFixed(7);
});
fs.mkdirSync(out,{recursive:true});
fs.writeFileSync(path.join(out,'scene.json'),data+'\n');
console.log('scene.json',report.scope,'peakVisibleBuddyStep',peak);

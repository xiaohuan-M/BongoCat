// Run the shipping geometry, character, atlas and shader programs on the local EGL sink.
// The only inputs are generated here. Never attach to the desktop event hook.
'use strict';
const fs=require('node:fs'), path=require('node:path');
const [root,target,mode,width,height]=process.argv.slice(2);
const web=path.resolve(root,'web');
global.THREE=require(web+'/vendor/three.min.js');
global.PawMotion=require(web+'/motion.js');
global.document={createElement:()=>require('@napi-rs/canvas').createCanvas(1,1)};
for(const f of ['paint','idle','pet']) require(web+'/star/'+f+'.js');
const W=Number(width),H=Number(height),ms=4;
const b=arr=>Buffer.from(arr.buffer,arr.byteOffset,arr.byteLength),i=(...a)=>b(Int32Array.from(a)),f=arr=>b(Float32Array.from(arr));
function str(s){const B=Buffer.from(s);return [i(B.length),B]}
function send(x){let n=0;while(n<x.length)n+=fs.writeSync(1,x,n,x.length-n)}
const atlas=PAW.atlas(),ctx=atlas.getContext('2d');
send(Buffer.concat([i(W,H,ms),...str(PAW.vs),...str(PAW.fs),i(atlas.width,atlas.height),b(ctx.getImageData(0,0,atlas.width,atlas.height).data)]));
const timeline=[];
function clip(role,seed,start,count,step,opts={}){
 const p=new PAW.Pet({seed}), loaded=new Set();
 p.personality=opts.personality||'curious'; p.coat=opts.coat||0; p.dark=opts.night?1:0;
 if(role==='gaze')p.star(0);
 if(opts.quiet)p.autonomous=false;
 for(let n=0;n<=start+(count-1)*step;n++){
  const t=n/60;
  if(opts.interrupt&&n===opts.interrupt)p.m.down('KeyA',t);
  if(opts.interrupt&&n===opts.interrupt+6)p.m.up('KeyA',t);
  p.simulate(t);
  if(n<start||(n-start)%step)continue;
  const scene=p.draw(t,W,H,{yaw:opts.yaw??.135,pitch:.33});
  let chunks=[],updates=0;
  for(const g of scene.geo){
    if(loaded.has(g)&&!g.dynamic)continue;
    const verts=PAW.pack(g),ind=loaded.has(g)?new Uint32Array():g.ix;
    chunks.push(i(g.id,verts.length,ind.length),b(verts),b(ind));loaded.add(g);updates++
  }
  chunks.unshift(i(updates));chunks.push(f(scene.params),i(scene.cmd.length));
  for(const d of scene.cmd)chunks.push(i(d.geo.id,d.flags),f(d.data));
  send(Buffer.concat(chunks));
  const star=(role==='gaze'?p.magic.star:p.magic.friend.body);
  timeline.push({frame:timeline.length,role,seed,t,act:p.idleAct,goal:p.director.goal||null,
    star:star.visible?star.position.toArray():null,z:star.rotation.z,
    eyes:p.face.eyes.map(e=>e.args.slice(0,3)),head:p.headAt.toArray(),paws:p.arms.map(arm=>arm.palm.position.toArray())});
 }
}
if(mode==='film'){
 clip('gaze',23,216,51,2);
 clip('spin',0,432,60,2);
 clip('handoff',6,342,66,2,{interrupt:378,coat:1});
 clip('invitation',0,555,180,2);
}else if(mode==='bench')clip('throughput',0,150,100,3);
else if(mode==='startup')clip('startup',0,0,1,1);
else if(mode==='phone')clip('phone',0,314,1,1,{night:1,coat:2});
else if(mode==='small')clip('small',6,386,1,1,{coat:1,yaw:-.34});
else if(mode==='sleep')clip('sleep',23,1243,1,1,{night:1,quiet:true});
else throw Error('Unregistered camera');
send(i(-1));
fs.writeFileSync(target,JSON.stringify(timeline,(k,x)=>typeof x==='number'?+x.toFixed(5):x));

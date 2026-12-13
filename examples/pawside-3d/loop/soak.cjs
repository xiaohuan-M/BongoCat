// Supplemental wall-clock stress sample of the product's CPU path. No browser,
// no GL context and no device hooks. Measures work before the driver boundary.
'use strict';
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const [root,file,seconds='90'] = process.argv.slice(2), duration=+seconds;
if (!root || !file || !Number.isFinite(duration) || duration<20 || duration>28800)
 throw Error('usage: node --expose-gc loop/soak.cjs project destination.json [20 to 28800 seconds]');
if(!global.gc) throw Error('explicit --expose-gc required to compare retained heaps');
const web=path.resolve(root,'web');
global.THREE=require(web+'/vendor/three.min.js');
global.PawMotion=require(web+'/motion.js');
global.document={createElement:()=>require('@napi-rs/canvas').createCanvas(1,1)};
for (const f of ['paint','idle','pet']) require(web+'/star/'+f+'.js');
const atlas=PAW.atlas(),p=new PAW.Pet({seed:0}),cached=new WeakSet();
const rate=30, samples=[], tags=[], delays=[], elapsed=[], viewport=[384,320];
const now=()=>performance.now(),mib=x=>+(x/1048576).toFixed(2);
function draw(t){
 p.simulate(t);
 const scene=p.draw(t,...viewport);
 for(const g of scene.geo) if(!cached.has(g)||g.dynamic){PAW.pack(g);cached.add(g)}
 if(!scene.params.every(Number.isFinite)||!scene.cmd.length)throw Error('bad submission');
}
draw(0);global.gc();
const start=now(),cpu=process.cpuUsage();
let frames=0,target=0,sampleAt=0,last='';
function sample(t){
 global.gc();
 const m=process.memoryUsage();
 samples.push({t,heap:mib(m.heapUsed),rss:mib(m.rss),arrayBuffers:mib(m.arrayBuffers),geom:p.scene.children.length});
}
function quantile(arr,q){return +arr.slice().sort((a,b)=>a-b)[Math.floor(q*arr.length)].toFixed(3)}
function tick(){
 const at=now(),t=(at-start)/1000;
 if(t>=duration){
   sample(t);
   const used=process.cpuUsage(cpu);
   const drift=+(samples.at(-1).heap-samples[1].heap).toFixed(2);
   fs.writeFileSync(file,JSON.stringify({environment:{node:process.version,cpu:os.cpus()[0].model,platform:os.platform(),arch:os.arch(),seed:0,viewport,rate,duration},
     scope:'Real elapsed time, CPU scene preparation only; no display FPS, GPU, or system input. GC every 10 seconds outside the timed work.',
     frames,actualSeconds:t,cpuSeconds:(used.user+used.system)/1e6,submissionP95Ms:quantile(elapsed,.95),
     scheduleLagP95Ms:quantile(delays,.95),heapChangeAfterWarmupMiB:drift,heapWarning:drift>8,
     maxRSSMiB:Math.max(...samples.map(v=>v.rss)),leakFree:null,samples,tags},null,2));
   return;
 }
 delays.push(t*1000-target);
 draw(t);elapsed.push(now()-at);
 if(p.idleAct!==last)tags.push([t,last=p.idleAct]);
 frames++;
 if(t>=sampleAt){sample(t);sampleAt+=10}
 target=Math.max(target+1000/rate,now()-start);
 setTimeout(tick,Math.max(0,start+target-now()));
}
tick();

'use strict';
// node loop/rest.cjs <productRoot> <outDir>
// Fixed-clock, companion off, no input. Extend the awake interval to see two
// old blink phrases, then let Motion and IdleDirector put Pet to sleep normally.
const fs=require('node:fs'), path=require('node:path');
const {createHash}=require('node:crypto');
if(process.argv.length!==4) throw Error('rest.cjs <productRoot> <outDir>');
const web=path.resolve(process.argv[2],'web'),out=path.resolve(process.argv[3]);
global.THREE=require(path.join(web,'vendor/three.min.js'));
global.PawMotion=require(path.join(web,'motion.js'));
global.PAW={};
require(path.join(web,'star/idle.js'));
require(path.join(web,'star/pet.js'));
const fps=60,seed=23,deg=180/Math.PI,awakeEnd=42,deepStart=47,end=80;
const limits={
  earEventPitchDeg:.35, awakeEarMin:4, awakeEarMax:14, minGapSpreadSec:.6,
  minSleepEarSpanDeg:.2,maxSleepEarSpanDeg:2,maxSleepEarRateRatio:.55,
  minBlinkCount:7,maxBlinkCount:16,oldPhraseSec:18.57,matchWindowSec:.65,maxMatchRate:.65,
  maxOpeningStep:.48, minBreathSpan:.04,maxBreathSpan:.12,minSleepPeriodRatio:1.15,maxSleepPeriodRatio:1.75
};
const sha=f=>createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const pet=new PAW.Pet({seed});
pet.autonomous=false;
pet.m.sleepAfter=awakeEnd;
const bucket=()=>({ear:[[],[]],pitch:[[],[]],heights:[],inhale:[]});
const awake=bucket(),sleep=bucket(),blinks=[];
let prev=1,peak=0,leaks=0;
for(let n=0;n<=fps*end;n++){
  const t=n/fps;
  pet.simulate(t);
  // Skip only subsequent cord mesh re-tessellation, never the pose update.
  if(!n) for(const o of [pet.tail,pet.desk.cable,...pet.arms.map(a=>a.sleeve)])o.shape=()=>{};
  const {eyes,ears,h}=pet.face,opening=eyes[0].args[2];
  peak=Math.max(peak,Math.abs(prev-opening));
  if(t<awakeEnd&&opening<.15&&prev>=.15)blinks.push(t);
  prev=opening;
  if(t>=deepStart&&(pet.lastSleep<.99||eyes.some(e=>e.args[2]>.02)))leaks++;
  const s=t<awakeEnd?awake:t>=deepStart?sleep:null;
  if(!s)continue;
  // Remove the standing ear pose, .165 sleep pitch and ±.168 head-follow pitch.
  ears.forEach((e,j)=>{
    const pitch=deg*(e.rotation.x+.105+.165*pet.lastSleep-(j?1:-1)*.168*h.rotation.y/.321);
    if(pitch>=limits.earEventPitchDeg&&(s.pitch[j].at(-1)??0)<limits.earEventPitchDeg)s.ear[j].push(t);
    s.pitch[j].push(pitch);
  });
  const y=h.position.y-3.087+.51*pet.lastSleep;
  if(y>=0&&s.heights.at(-1)<0)s.inhale.push(t);
  s.heights.push(y);
}
const gaps=a=>a.slice(1).map((v,i)=>v-a[i]);
const span=a=>a.length?Math.max(...a)-Math.min(...a):0;
const mean=a=>a.reduce((x,y)=>x+y,0)/Math.max(1,a.length);
const probes=blinks.filter(t=>t+limits.oldPhraseSec+limits.matchWindowSec<awakeEnd);
const matches=probes.filter(t=>blinks.some(u=>Math.abs(u-t-limits.oldPhraseSec)<limits.matchWindowSec));
const metrics={
 awakeEarEvents:awake.ear.map(a=>a.length),sleepEarEvents:sleep.ear.map(a=>a.length),
 awakeEarGapSpreadSec:awake.ear.map(a=>span(gaps(a))),
 sleepEarPitchSpanDeg:sleep.pitch.map(span),
 sleepEarRateRatio:sleep.ear.flat().length*awakeEnd/((end-deepStart)*Math.max(1,awake.ear.flat().length)),
 blinkCount:blinks.length,blinkRepeatRate:matches.length/Math.max(1,probes.length),
 maxOpeningStep:peak,sleepOpenFrames:leaks,
 awakePeriodSec:mean(gaps(awake.inhale)),sleepPeriodSec:mean(gaps(sleep.inhale)),
 breathSpans:[span(awake.heights),span(sleep.heights)]
};
const m=metrics,L=limits;
const checks={
 earTiming:m.awakeEarEvents.every(n=>n>=L.awakeEarMin&&n<=L.awakeEarMax)&&m.awakeEarGapSpreadSec.every(s=>s>=L.minGapSpreadSec),
 sleepEars:m.sleepEarPitchSpanDeg.every(s=>s>=L.minSleepEarSpanDeg&&s<=L.maxSleepEarSpanDeg)&&m.sleepEarRateRatio<=L.maxSleepEarRateRatio,
 blinkTiming:probes.length>=4&&m.blinkCount>=L.minBlinkCount&&m.blinkCount<=L.maxBlinkCount&&m.blinkRepeatRate<=L.maxMatchRate,
 lids:m.maxOpeningStep<=L.maxOpeningStep&&!leaks,
 breath:m.awakePeriodSec>=1.75&&m.awakePeriodSec<=2.75&&m.sleepPeriodSec>=L.minSleepPeriodRatio*m.awakePeriodSec&&m.sleepPeriodSec<=L.maxSleepPeriodRatio*m.awakePeriodSec&&m.breathSpans.every(v=>v>=L.minBreathSpan&&v<=L.maxBreathSpan)
};
const details={fps,seed,awakeEnd,deepStart,end,limits,evaluatorSHA256:sha(__filename),petSHA256:sha(path.join(web,'star/pet.js')),
  awakeEarsSec:awake.ear,sleepEarsSec:sleep.ear,blinksSec:blinks,probes:probes.length,matches:matches.length,inhaleSec:[awake.inhale,sleep.inhale]};
fs.mkdirSync(out,{recursive:true});
const report=JSON.stringify({metrics,checks,details},(_,v)=>typeof v==='number'?+v.toFixed(5):v,2);
fs.writeFileSync(path.join(out,'rest.json'),report+'\n');
console.log(JSON.stringify(checks));

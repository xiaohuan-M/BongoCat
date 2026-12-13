'use strict';
// node loop/vitality.cjs <productRoot> <outDir>
// Exercise the selected product's actual Pet, without HTML, GPU, or synthetic OS events.
// Failures are data. A missing module or an unwritable output is a harness error.
const path = require('node:path');
const fs = require('node:fs');
const web = path.resolve(process.argv[2], 'web');
const out = path.resolve(process.argv[3]);
global.THREE = require(path.join(web,'vendor/three.min.js'));
global.PawMotion = require(path.join(web,'motion.js'));
global.PAW = {};
require(path.join(web,'star/idle.js'));
require(path.join(web,'star/pet.js'));
const fps = 60, deg = 180 / Math.PI;
const limits = {
  spinWindowLocalSec: .65, minTurnDeg: 270, maxEndTravelDeg: 90, maxEndDegSec: 270,
  maxExitStep: .25, minFadeFrames: 3, maxFadeSec: .6,
  gazeFirstFrame: 280, gazeLastFrame: 288, maxMeanGazeX: -.075, maxMeanGazeY: -.03,
  warnSleepEarDeg: 3
};
const metrics = {}, checks = {}, details = {fps, limits, warnings: []};
const mean = a => a.reduce((s,v) => s+v,0) / Math.max(1,a.length);

// Never force the director. Missing performances, hidden stars and deleted spins fail too.
// Use the shortest angular delta so 2π→0 does not count as a reverse turn.
function spin(seed, id) {
  const pet = new PAW.Pet({seed});
  let last, started = false, complete = false, visible = true, ending = false;
  let turn = 0, endTravel = 0, endNet = 0, peak = 0, endFrames = 0;
  for (let i=0; i<=fps*13; i++) {
    pet.simulate(i/fps);
    const star = pet.magic.friend.body;
    if (pet.idleAct === id) {
      started = true;
      ending = pet.idleTime >= pet.director.game.duration - limits.spinWindowLocalSec;
    } else if (started) complete = true;
    if (started) {
      visible &&= star.visible && star.scale.x > .1;
      const z = star.rotation.z;
      if (last !== undefined) {
        const d = deg * Math.atan2(Math.sin(z-last), Math.cos(z-last));
        if (ending) {
          endFrames++;
          endTravel += Math.abs(d);
          endNet += d;
          peak = Math.max(peak, Math.abs(d)*fps);
        } else turn += d;
      }
      last = z;
    }
    if (complete) break; // include first frame back at rest
  }
  const pass = complete && visible && endFrames >= 20 && Math.abs(turn) >= limits.minTurnDeg
    && endTravel <= limits.maxEndTravelDeg && peak <= limits.maxEndDegSec;
  return {seed,id,complete,visible,turn,endFrames,endTravel,endNet,peak,pass};
}
details.spin = [[0,'peek'],[6,'tailride'],[16,'orbit']].map(([seed,id]) => spin(seed,id));
metrics.spinEndTravelDeg = Math.max(...details.spin.map(x=>x.endTravel));
metrics.spinPeakDegSec = Math.max(...details.spin.map(x=>x.peak));
checks.spin = details.spin.every(x=>x.pass);

// Interrupt midway through a real tail ride. Retain the last visible-to-visible step
// even at tiny scale, before the friend eventually reappears at its home position.
{
  const pet = new PAW.Pet({seed:6});
  let last, down = -1, hidden = -1, peak = 0, peakFrame = -1, visibleFrames = 0;
  let reappeared = false, startedVisible = false;
  for (let i=0; i<=fps*13; i++) {
    const t = i/fps;
    if (down < 0 && pet.idleAct === 'tailride' && pet.idleTime >= 3.1) {
      down = i;
      startedVisible = !!last;
      pet.m.down('KeyA',t);
    }
    if (down >= 0 && i === down+6) pet.m.up('KeyA',t);
    pet.simulate(t);
    const star = pet.magic.friend.body;
    const point = star.visible && star.scale.x>0 ? star.position.clone() : null;
    if (down >= 0) {
      if (!point && hidden < 0) hidden = i-down;
      if (point && hidden >= 0) reappeared = true;
      if (last && point) {
        visibleFrames++;
        const step = point.distanceTo(last);
        if (step > peak) { peak = step; peakFrame = i-down; }
      }
      if (i-down >= .75*fps) break;
    }
    last = point;
  }
  metrics.exitMaxStep = peak;
  metrics.exitFadeFrames = hidden;
  details.exit = {seed:6, down, peakFrame, startedVisible, visibleFrames, reappeared};
  checks.exit = down >= 0 && startedVisible && visibleFrames >= limits.minFadeFrames
    && hidden >= 0 && hidden/fps <= limits.maxFadeSec && !reappeared && peak <= limits.maxExitStep;
}

// Compare actual star offsets with the binocular mean sent to the eye shader.
// The sample window covers the final left/down flight before the fade is complete.
{
  const pet = new PAW.Pet({seed:23}), samples = [];
  pet.star(0);
  for (let i=0; i<=limits.gazeLastFrame; i++) {
    pet.simulate(i/fps);
    if (i<limits.gazeFirstFrame) continue;
    const {eyes,h} = pet.face, star = pet.magic.star;
    const delta = star.position.clone().sub(h.position);
    const [x,y,opening] = [0,1,2].map(j=>mean(eyes.map(e=>e.args[j])));
    samples.push({frame:i, visible:star.visible && star.scale.x>.1, dx:delta.x, dy:delta.y, x,y,opening});
  }
  details.gaze = {seed:23, samples};
  metrics.gazeMeanX = mean(samples.map(x=>x.x));
  metrics.gazeMeanY = mean(samples.map(x=>x.y));
  metrics.gazeAlignedFrames = samples.filter(s=>s.x<0 && s.y<0).length;
  checks.gaze = samples.length>0 && samples.every(s=>s.visible && s.dx<0 && s.dy<0 && s.opening>.2)
    && metrics.gazeMeanX <= limits.maxMeanGazeX && metrics.gazeMeanY <= limits.maxMeanGazeY
    && metrics.gazeAlignedFrames >= .75*samples.length;
}

// Advisory only. Remove the opposite yaw-driven pitch of each ear in the quiet pose.
// Pet couples head yaw and ear pitch with gains .321 and ±.168, respectively.
{
  const pet = new PAW.Pet({seed:23}), traces = [[],[]];
  pet.autonomous = false;
  for (let i=0; i<=30*30; i++) {
    pet.simulate(i/30);
    if (i >= 18*30 && pet.lastSleep>.98) {
      const yawPitch = pet.face.h.rotation.y * .168/.321;
      pet.face.ears.forEach((ear,j)=>traces[j].push((ear.rotation.x-(j?1:-1)*yawPitch)*deg));
    }
  }
  const spans = traces.map(a=>a.length ? Math.max(...a)-Math.min(...a) : 0);
  details.sleep = {seed:23, fps:30, samples:traces[0].length, spans};
  metrics.sleepEarSpanDeg = Math.max(...spans);
  if (!traces[0].length) details.warnings.push('No deep sleep samples');
  else if (metrics.sleepEarSpanDeg > limits.warnSleepEarDeg) details.warnings.push('Large ear pitch variation in deep sleep');
}
fs.mkdirSync(out,{recursive:true});
const report = JSON.stringify({metrics,checks,details},(k,v)=>typeof v==='number' ? +v.toFixed(6) : v,2);
fs.writeFileSync(path.join(out,'vitality.json'),report+'\n');
console.log(JSON.stringify(JSON.parse(report).checks));

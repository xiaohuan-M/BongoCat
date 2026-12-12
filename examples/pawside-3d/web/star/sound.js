/* Procedural Foley. Both exports use the same contact events, never typed text. */
(function(P){
'use strict';
const sr=48000, tau=2*Math.PI, {sin,exp,tanh}=Math;
const library=new Map();
P.sampleRate=sr;
P.sound=function(name) {
 if(library.has(name))return library.get(name);
 const [kind,note]=name.split('/'),f=+note || 1;
 let seed=7171,low=0,prev=0;
 const make=(dur,fn)=>{
  let y=new Float32Array(Math.ceil(sr*dur));
  for(let i=0;i<y.length;i++){
   seed=(Math.imul(seed,1664525)+1013904223)>>>0;
   let w=seed/2147483648-1;
   low+=.28*(w-low);
   prev+=.068*(low-prev);
   const t=i/sr;
   y[i]=Math.min(1,(dur-t)*80)*fn(t,t*tau,low-prev,prev);
  }
  return y;
 };
 let data;
 switch(kind){
  case 'key':
  case 'mouse':
   data=make(.125,(t,x,w,b)=>{
    const k=kind==='mouse'?1.68:f,h=Math.max(0,t-.054);
    const v=.29*exp(-t*65)*sin(x*k*(273+62*exp(-t*84)))+.21*exp(-t*95)*sin(x*596*k)
      +.53*exp(-t*178)*w+.29*b*exp(-t*54)+.08*sin(x*1188*k)*exp(-t*215);
    return (.92*tanh(v*1.7)*Math.min(1,t*3700)+.16*(sin(h*tau*664*k)+w)*exp(-h*139)*Math.min(1,h*2750));
   });break;
  case 'bell':
   data=make(1.1,(t,x)=>Math.min(1,t*182)*(.32*exp(-5.8*t)*sin(x*f)+.096*exp(-9*t)*sin(x*f*2.003)+.051*exp(-15*t)*sin(x*f*3.99)));break;
  case 'pop':
   data=make(.22,(t,x)=>Math.min(1,t*520)*exp(-27*t)*(.44*sin(x*f*(1+t*5.3))+.107*sin(x*f*2*(1+t*5.3))));break;
  case 'rush':
   data=make(.42,(t,x,w,b)=>sin(t/.42*Math.PI)**2*(.16*w+.54*b));break;
  case 'purr':
   data=make(1.55,(t,x,w,b)=>{
    const breath=sin(Math.PI*t/1.55)**.72,grain=(.56+.44*sin(x*25+.5*sin(x*2.2)))**2;
    return breath*grain*(.138*sin(x*117+sin(x*2))+.081*sin(x*222)+.27*b+.06*w);
   });break;
  case 'paw':
   // A small felted thump, with a separate pad and fur decay.
   data=make(.235,(t,x,w,b)=>{
    const pad=sin(x*f+.85*(1-exp(-t*65)));
    return (1-exp(-t*750))*(.33*pad*exp(-t*30)+.17*sin(x*f*2.13)*exp(-t*51)
      +.54*b*exp(-t*42)+.12*w*exp(-t*93));
   });break;
  case 'tine':
   data=make(.94,(t,x,w,b)=>(1-exp(-t*310))*(.30*sin(x*f)*exp(-5.4*t)
     +.061*sin(x*2.012*f)*exp(-11*t)+.038*sin(x*3.96*f)*exp(-27*t)+.23*b*exp(-46*t)));break;
  case 'flutter':
   data=make(.63,(t,x,w,b)=>{
    const flap=sin(x*6.5+.34*sin(x*1.66));
    return sin(Math.PI*t/.63)**2*((.72+.25*flap)*(.44*b+.092*w)
      +.089*sin(x*f+1.5*sin(x*2))*exp(-1.9*t));
   });break;
  case 'yawn':
   data=make(1.31,(t,x,w,b)=>{
    const u=t/1.31,breath=sin(Math.PI*u)**1.45;
    // Integrate a smooth pitch rise and fall, with just a little vibrato.
    const phase=x*221+47*(1-Math.cos(tau*u))+.18*sin(x*4.5);
    return breath*(.115*sin(phase)+.054*sin(2*phase)+.023*sin(3*phase)+.28*b+.042*w);
   });break;
 }
 library.set(name,data);
 return data;
};
const melody=[
 [.153,'pop/302',.66],[.279,'bell/659.26',.53],[.41,'bell/987.77',.35],
 [.812,'bell/1174.66',.49],[1.25,'rush',.49],[1.49,'bell/880',.32],
 [1.91,'pop/201',.74],[2.016,'bell/587.33',.34],[2.13,'bell/739.99',.36],
 [2.68,'rush',.33],[2.724,'bell/880',.43],[2.834,'bell/987.77',.35],[3.00,'bell/1174.66',.39],
 [3.45,'pop/377',.56],[3.535,'bell/1318.51',.52],[4.01,'rush',.54],[4.34,'bell/987.77',.41],
 [4.46,'bell/1174.66',.38],[4.59,'bell/1479.98',.41],[4.74,'bell/1975.53',.23]
];
// Times are local to the animated action. No timers survive an interruption.
const idleTracks=new Map(Object.entries({
 volley:[[1.32,'paw/251',.28],[1.34,'tine/587.33',.13],[2.56,'paw/287',.26],
   [2.58,'tine/739.99',.13],[3.77,'paw/263',.29],[3.8,'tine/880',.15]],
 peek:[[2.5,'pop/383',.26],[2.58,'tine/987.77',.15],[3.76,'pop/487',.27]],
 snuggle:[[1.95,'purr',.59],[2.75,'tine/659.26',.23],[2.89,'tine/987.77',.13]],
 cradle:[[1.66,'paw/217',.32],[1.71,'tine/554.37',.16],[2.7,'purr',.63]],
 tailride:[[2.03,'paw/193',.29],[3.21,'pop/272',.23],[4.1,'flutter/739.99',.43],[4.2,'tine/1108.73',.12]],
 stretch:[[1.8,'yawn',.36]],
 orbit:[[1.42,'flutter/880',.43],[1.54,'tine/880',.14],[3.2,'flutter/1174.66',.41],[3.29,'tine/1174.66',.11]],
 tune:[[1.12,'tine/493.88',.31],[1.99,'tine/659.26',.27],[2.86,'tine/739.99',.29],
   [3.73,'tine/987.77',.24],[4.6,'tine/880',.28]]
}));
P.Conductor=class{
 constructor(play){this.play=play;this.reset()}
 reset(){
  this.done=0;this.star=-30;this.pat=-30;this.nose=-30;this.puff=-30;this.guest=-30;this.step=0;this.buttons=0;
  this.idleSerial=-1;this.idleAct='';this.idleNext=0;
 }
 idle(p){
  if(this.idleSerial!==p.idleSerial||this.idleAct!==p.idleAct){
   this.idleSerial=p.idleSerial;this.idleAct=p.idleAct;this.idleNext=0;
  }
  const track=idleTracks.get(this.idleAct),now=p.idleTime;
  if(!track||!Number.isFinite(now))return;
  if(p.autonomous===false||p.m.privacy||p.m.buttons||p.m.held?.size){
   this.idleNext=track.length;
   return;
  }
  while(this.idleNext<track.length&&track[this.idleNext][0]<=now){
   const [at,name,gain]=track[this.idleNext++];
   if(now-at<.14)this.play(name,gain);
  }
 }
 update(p,t){
  const m=p.m;
  this.idle(p);
  for(const h of m.hits)if(h.phase>this.done&&t>=h.at){
   let k=h.code==='Enter'?.82:h.code==='Backspace'?.9:[.972,1.11,1,1.032,.936,1.064][h.phase%6];
   this.play('key/'+k,.41+.28*h.weight);
   this.done=h.phase;
  }
  if(m.buttons&&!this.buttons)this.play('mouse',.39);
  this.buttons=m.buttons;
  if(this.star!==p.starAt){
   this.star=p.starAt;
   this.step=0;
  }
  if(p.guestAt>=0&&this.guest!==p.guestAt){
   this.guest=p.guestAt;this.play('bell/739.99',.36);
  }
  if(p.sneezeAt>=0&&this.nose!==p.sneezeAt){
   this.nose=p.sneezeAt;this.play('pop/619',.27);
  }
  if(this.nose>=0&&t-this.nose>.335&&this.puff!==this.nose){
   this.puff=this.nose;this.play('rush',1.29);this.play('pop/206',.51);
  }
  if(this.star>=0&&t<p.exitAt)while(this.step<melody.length&&t-this.star>=melody[this.step][0]){
   const [at,name,gain]=melody[this.step++];
   if(t-this.star-at<.135)this.play(name,gain);
  }
  if(p.patAt>=0 && p.patAt-this.pat>.5){
   this.play('pop/'+(p.patAt-this.pat>1.51?429:539),.44);
   if(p.patAt-this.pat>1.51)this.play('purr',1);
   this.pat=p.patAt;
  }
 }
};
})(PAW);

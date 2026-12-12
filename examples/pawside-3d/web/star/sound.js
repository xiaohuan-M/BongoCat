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
P.Conductor=class{
 constructor(play){this.play=play;this.reset()}
 reset(){this.done=0;this.star=-30;this.pat=-30;this.nose=-30;this.puff=-30;this.guest=-30;this.step=0;this.buttons=0;}
 update(p,t){
  const m=p.m;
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

/* A 24 second performance. All actions use the same input as live mode. */
(function(P){
const keys=Array.from('FJKDASLJFKDJAJDKSLFA');
P.duration=24;
P.events=[[.23,'KeyF'],[.59,'KeyJ'],[1.01,'KeyD'],[1.31,'KeyK'],...keys.map((c,i)=>[1.55+i*.106,'Key'+c]),[4.95,'Enter'],[10.56,'Backspace',.966],[13.1,'click',.157],[14.034,'click',.09],[15.46,'pet'],[16.05,'pet'],[17.68,'visit'],[22.47,'pet']];
const ramp=(a,b,t)=>PawMotion.ease((t-a)/(b-a));
const hit=(a,b,c,d,t)=>ramp(a,b,t)*(1-ramp(c,d,t));
P.Take=class{
 constructor(pet){this.pet=pet;this.camera={};this.reset()}
 reset(){
  this.time=0;this.events=P.events.flatMap(([t,k,d=.068])=>(k==='pet'||k==='visit')?[[t,k,1]]:[[t,k,1],[t+d,k,0]]).sort((a,b)=>a[0]-b[0]);
  let p=this.pet;p.m.reset(0);p.resetPose(0);
 }
 update(t){
  if(t<this.time)this.reset();
  let p=this.pet;
  while(this.events.length&&this.events[0][0]<=t){
   let [at,k,down]=this.events.shift();
   if(k==='pet')p.touch(at,.85);
   else if(k==='visit')p.visit(at);
   else if(k==='click')p.m.setButtons(down,at);
   else if(down){p.m.down(k,at);if(k==='Enter')p.star(at);}
   else p.m.up(k,at);
  }
  if(t>12.436&&t<14.348){
   let dt=t-12.436;p.m.moveMouse(.827*Math.sin(dt*4.14),.63*Math.cos(dt*3.43),t);
  }
  this.time=t;
  if(!this.lockCoat)p.coat=hit(11.89,12.61,19.65,20.49,t)+2*hit(19.65,20.49,22.95,23.94,t);
  if(!this.lockLight)p.dark=hit(18.904,20.377,22.93,23.996,t);
  p.simulate(t);
  this.camera={yaw:-.355*hit(15.3,16.4,16.89,18.11,t)+.275*Math.cos(t*.542)-.019+.278*hit(10,12.8,13.8,16.5,t),
   pitch:.321+.063*Math.sin(t*.763)+.125*hit(11.6,12.6,14.4,15.7,t),
   zoom:1.001+.025*hit(16.51,17.96,19.62,21.038,t)+.016*Math.sin(t*1.17)-.042*hit(12.02,12.67,14.43,15.52,t)};
 }
};
})(PAW);

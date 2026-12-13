// Guard immutable cable geometry without ever reading the real mouse.
'use strict';
const T=global.THREE=require(require('path').resolve(process.argv[2],'web/vendor/three.min.js'));
const web=require('path').resolve(process.argv[2],'web');
global.PawMotion=require(web+'/motion.js');global.PAW={};
for(const n of ['idle','pet'])require(web+'/star/'+n+'.js');
const p=new PAW.Pet({seed:0}),c=p.desk.cable,f=c.shape;
let calls=0;
c.shape=(...args)=>{calls++;return f(...args)};
const hash=()=>require('crypto').createHash('sha256').update(c.geom.attributes.position.array).digest('hex');
for(let i=0;i<240;i++)p.simulate(i/30);
const quiet=calls,before=hash();p.m.moveMouse(.81,-.42,8.1,true);
for(let i=0;i<10;i++)p.simulate(8.1+i/30);
const after=hash(),mouse=calls-quiet;
const geometry=before==='78a0b147a1d3f20da01fdda9032484bb0e923a7d854b464c3c60446da5bf6674'&&after==='155198440cbafec31de968838898e4d6025e88fe450629d8c9d8776dd0685a11'&&mouse>0;
require('fs').writeFileSync(require('path').resolve(process.argv[3],'cable.json'),JSON.stringify({quiet,mouse,before,after,geometry,stationaryReuse:quiet<=1}));
if(!geometry)process.exitCode=1;

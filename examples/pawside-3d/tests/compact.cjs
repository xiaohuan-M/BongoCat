// Pass each snapshot in a new process to isolate Three geometry ids.
const web=require('path').resolve(process.argv[2],'web');
global.THREE=require(web+'/vendor/three.min.js');
global.PawMotion=require(web+'/motion.js');global.PAW={};
for(const n of ['idle','pet'])require(web+'/star/'+n+'.js');
const pet=new PAW.Pet({seed:0});pet.simulate(4);
const tally=(w,h)=>pet.draw(4,w,h).cmd.reduce((s,{geo:g})=>s+(g.index?.count||g.attributes.position.count)/3,0);
const large=tally(720,600),desk=tally(320,240),bench=tally(384,320),portrait=tally(390,844);
if(large!==tally(720,600)||desk!==tally(320,240))throw Error('LOD not reversible');
console.log(JSON.stringify({large,desk,bench,portrait}));

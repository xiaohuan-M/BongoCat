/* Pawside • 星落键盘. A procedural 3D character, built in desk units with +Z towards us. */
(function(P,T){
'use strict';
const {sin,cos,PI,sqrt,abs,pow,exp,atan2,max,min}=Math, TAU=PI*2;
const {clamp,ease,mix,layout}=PawMotion;
const V=(...a)=>new T.Vector3(...a), pv=a=>V(...a);
const rgb=hex=>[hex>>16&255,hex>>8&255,hex&255].map(x=>x/255);
const ink=0x332c42,dark=0x282535,blue=0x78879f,slate=0x6b7890,lite=0xb0c1d1,cream=0xfff9e8,
 gold=0xffbd3d,pink=0xf78976,green=0x168982,deep=0x215161,foam=0x83dac5;
const ball=new T.SphereGeometry(1,26,18),tiny=new T.SphereGeometry(1,14,10),plane=new T.PlaneGeometry(2,2);
// Lower tessellation only for subpixel curves at desk scale.
ball.compact=new T.SphereGeometry(1,16,12);
tiny.compact=new T.SphereGeometry(1,10,8);
function group(parent,x=0,y=0,z=0){
 const g=new T.Object3D();g.position.set(x,y,z);if(parent)parent.add(g);return g;
}
function obj(parent,geo,c,x=0,y=0,z=0,k=0,a=[0,0,0,0],outline=0,flags=0){
 const m=group(parent,x,y,z); m.geom=geo;m.ink=outline;m.paint=[...rgb(c),k];m.args=a;m.flags=flags;return m;
}
function oval(parent,c,x,y,z,w,h,d,o=0,k=0,a=[0,0,0,0]){
 let m=obj(parent,max(w,h,d)<.16?tiny:ball,c,x,y,z,k,a,o);m.scale.set(w,h,d);return m;
}
function grid(nx,ny,fn,geo=null){
 const num=(nx+1)*(ny+1), init=!geo;
 if(init){geo=new T.BufferGeometry();geo.setAttribute('position',new T.BufferAttribute(new Float32Array(num*3),3));geo.setAttribute('uv',new T.BufferAttribute(new Float32Array(num*2),2));}
 const pos=geo.attributes.position,uv=geo.attributes.uv,ix=[];
 for(let j=0;j<=ny;j++)for(let i=0;i<=nx;i++){
   const u=i/nx,v=j/ny,k=j*(nx+1)+i,p=fn(u,v,j,i);
   pos.setXYZ(k,p[0],p[1],p[2]);uv.setXY(k,p[3]??u,p[4]??v);
   if(init&&i<nx&&j<ny){let z=k+nx+1;ix.push(k,k+1,z,k+1,z+1,z);}
 }
 if(init)geo.setIndex(ix);
 geo.computeVertexNormals();
 const nn=geo.attributes.normal;
 for(let j=0;j<=ny;j++){
  let a=j*(nx+1),b=a+nx;
  if(abs(pos.getX(a)-pos.getX(b))+abs(pos.getZ(a)-pos.getZ(b))<.0002){
   let n=V().fromBufferAttribute(nn,a).add(V().fromBufferAttribute(nn,b)).normalize();
   nn.setXYZ(a,n.x,n.y,n.z);nn.setXYZ(b,n.x,n.y,n.z);
  }
 }
 return geo;
}
const spow=(x,t)=>Math.sign(x)*pow(abs(x),t);
function loft(rows,num=32,power=1){
 return grid(num,rows.length-1,(u,v,j)=>{
  let [y,w,d,x=0,z=0]=rows[j];return [x+spow(sin(u*TAU),power)*w,y,z+spow(cos(u*TAU),power)*d];
 });
}
function cord(parent,c,pts,width,o=0,k=0,segments=16,sides=9,dynamic=false){
 let curve=new T.CatmullRomCurve3(pts.map(pv),false,'catmullrom',.54);
 let m=group(parent);m.ink=o;m.paint=[...rgb(c),k];m.args=[0,0,0,0];m.flags=0;
 m.shape=(pt)=>{
  if(pt)curve.points=pt.map(pv);
  let last,U,W,center,rad;
  m.geom=grid(sides,segments,(u,v,j,i)=>{
   if(!i){center=curve.getPoint(v);const normal=curve.getTangent(v);
    if(j==0)last=abs(normal.z)<.86?V(0,0,1):V(0,1,0);
    U=V().crossVectors(normal,last).normalize();W=V().crossVectors(U,normal).normalize();last=W;
    rad=typeof width==='number'?width:width(v);}
   const a=TAU*u, q=center.clone().addScaledVector(U,sin(a)*rad).addScaledVector(W,cos(a)*rad);
   return [q.x,q.y,q.z];
  },m.geom);m.geom.dynamic=dynamic;
 };m.shape();return m;
}
const stroke=(parent,c,pts,w)=>cord(parent,c,pts,u=>w*(.025+pow(max(0,sin(PI*u)),.34)),0,1,12,7);
function tuft(parent,c,origin,vector,width,depth,bulge=0,o=0){
 const g=loft([[-.4,.02,.02],[-.28,.83,.71],[0,1,1],[.31,.80,.81,bulge*.19],[.66,.38,.41,bulge*.45],[.925,.11,.12,bulge*.85],[1,.02,.02,bulge]],18);
 const m=obj(parent,g,c,...origin,0,[0,0,0,0],o);
 const v=pv(vector);m.scale.set(width,v.length(),depth);m.quaternion.setFromUnitVectors(V(0,1,0),v.normalize());return m;
}
function shadow(parent,x,y,z,w,d,str=.28,c=0x713832,fall=2){
 const m=obj(parent,plane,c,x,y,z,2,[str,fall,0,0],0,3);m.rotation.x=-PI/2;m.scale.set(w,d,1);return m;
}
function roundBox(w,h,d,r,bevel=.026,steps=5){
 const a=w/2,b=d/2,geo=[];
 const rings=[[-h/2,bevel],[-h/2+.29*bevel,.29*bevel],[-h/2+bevel,0],[h/2-bevel,0],[h/2-.29*bevel,.29*bevel],[h/2,bevel]];
 for(let [y,p] of rings){let pts=[];for(let j=0;j<4;j++)for(let l=0;l<=steps;l++){let ang=(j+l/steps)*PI/2;
   pts.push([(j<2?1:-1)*(a-r)+(r-p)*sin(ang),y,(j==0||j==3?1:-1)*(b-r)+(r-p)*cos(ang)]);}geo.push(pts);}
 const count=4*(steps+1),q=grid(count,rings.length+1,(u,v,j,i)=>{
  let pt=geo[clamp(j-1,0,rings.length-1)][i%count];
  if(j===0||j===rings.length+1)return [pt[0]*.0001,pt[1],pt[2]*.0001];return pt;});return q;
}
function badge(parent,r,depth,c,o,points=4,inner=.51,round=.14){
 const p=[];for(let j=0;j<points*2;j++){let a=j*PI/points,d=j%2?inner:1;p.push(new T.Vector2(r*d*sin(a),r*d*cos(a)))}
 const sh=new T.Shape(),N=p.length;
 p.forEach((v,j)=>{let a=v.clone().lerp(p[(j+N-1)%N],round),b=v.clone().lerp(p[(j+1)%N],round);if(!j)sh.moveTo(a.x,a.y);else sh.lineTo(a.x,a.y);sh.quadraticCurveTo(v.x,v.y,b.x,b.y);});sh.closePath();
 const geo=new T.ExtrudeGeometry(sh,{depth,bevelEnabled:true,bevelSegments:3,steps:1,bevelThickness:r*.1,bevelSize:r*.086,curveSegments:4});geo.translate(0,0,-depth/2);
 const m=obj(parent,geo,c,0,0,0,11,[0,0,0,0],o);return m;
}
function desk(root){
 const g=group(root);
 shadow(g,.42,-.015,1.86,2.99,1.36,.32);
 const board=group(g,.42,0,1.89);
 function deck(c,y,w,h,d,r,o){return obj(board,roundBox(w,h,d,r,.022),c,0,y,0,0,[.09,0,0,0],o);}
 deck(deep,.064,4.47,.114,1.6,.16,.018);
 deck(0x629297,.135,4.45,.103,1.586,.156,.014);
 deck(0x254b59,.18,4.285,.046,1.425,.098,0);
 const keys=new Map(),types=new Map();
 for(let key of layout.values()){
  const special=['Escape','Backspace','Enter','Space'].indexOf(key.code),edge=key.width>.29||key.code.startsWith('Arrow');
  const c=[pink,0xff9b82,gold,0x8fdcc8][special]||(edge?0xa5d9d4:cream);
  const w=key.width;if(!types.has(w)){
   const keycap=roundBox(w,.143,.238,.043,.025);
   keycap.compact=roundBox(w,.143,.238,.043,.025,2);
   types.set(w,keycap);
  }
  let b=obj(board,types.get(w),c,key.x-.42,.271,key.z-1.89,5,[key.index,3.84,.93/w,(special===0||special===1)?1:0],0);
  keys.set(key.code,{key,b,c:rgb(c)});
 }
 const mouse=group(g,-2.32,.006,1.83);
 shadow(mouse,.025,0,.06,.71,.79,.39);
 oval(mouse,deep,0,.096,.0,.372,.105,.489,.014);
 oval(mouse,cream,0,.175,0,.365,.17,.477,.014);
 const wheel=oval(mouse,green,0,.336,-.075,.052,.041,.108,.006);
 stroke(mouse,deep,[[0,.207,-.46],[0,.302,-.31],[0,.34,-.16]],.011);
 oval(mouse,0xf2ac43,0,.321,.197,.037,.015,.042,0,1);
 const cable=cord(g,deep,[[-2.32,.10,2.24],[-2.35,.055,2.64],[-2.95,.05,2.83],[-3.1,.05,2.49],[-2.91,.05,2.24],[-2.78,.05,1.12],[-2.34,.05,.81],[-1.56,.05,1.47]],.026,.006,0,48,8,true);
 return {keys,mouse,wheel,cable};
}
const HY=1.381,HX=1.682,HZ=1.356;
function slice(y){
 let t=clamp(y/HY,-1,1),s=pow(max(.00001,1.-t*t),.485);
 return [HX*s*(1.-.133*t+.077*exp(-((t+.28)**2)/.097)),HZ*s*(1.-.052*t),-.033*t];
}
function front(x,y){
 let [w,d,z]=slice(y);return z+d*pow(max(.00001,1.-pow(min(1,abs(x/w)),2.17)),1/2.17);
}
// Extend the actual skin near the sides. A soft ridge followed by a shorter
// ridge reads as long hair in silhouette, and does not float off in profile.
function headGeo(cols=108,rows=116){return grid(cols,rows,(u,v)=>{
 const a=TAU*u,y=HY*sin((v-.5)*PI),[w,d,z]=slice(y),q=cos(a);
 const edge=exp(-((q-.046)**2)/.109);
 const ridge=(center,spread)=>exp(-(((y-center-.046*cos(q*5.3))/spread)**2));
 const crest=(.177*ridge(-.219,.113)+.205*ridge(-.533,.107)
   +.172*ridge(-.815,.098)+.086*ridge(-1.018,.084))*edge;
 return [(w+crest)*spow(sin(a),2/2.17),y-crest*.413,z+d*spow(q,2/2.17)-.069*crest];});}
function ear(head,side){
 let e=group(head,side*1.092,.716,-.12);
 const shell=loft([[-.55,.12,.171,0],[-.33,.55,.44],[.04,.605,.46],[.358,.537,.39,side*.054],[.765,.357,.26,side*.154],[1.083,.185,.159,side*.252],[1.208,.094,.09,side*.29],[1.261,.01,.01,side*.31]],36,.87);
 obj(e,shell,slate,0,0,0,14,[.05,0,0,0],.021);
 const inner=loft([[-.221,.02,.08],[-.102,.41,.14],[.14,.433,.155,side*.027],[.51,.310,.12,side*.113],[.839,.157,.065,side*.21],[1.038,.014,.026,side*.274]],32,.88);
 let pad=obj(e,inner,pink,0,.01,.349,10,[0,0,0,0],.009);pad.rotation.x=-.216;
 tuft(e,ink,[side*.286,1.113,.01],[side*.07,.529,-.104],.093,.062,-side*.48);
 tuft(e,ink,[side*.31,1.16,-.012],[side*.194,.285,-.048],.052,.042,-side*.55);
 tuft(e,ink,[side*.262,1.16,-.021],[-side*.031,.341,-.073],.043,.035,side*.3);
 e.fluff=group(e);
 for(let [x,y,dx,dy,w] of [[-.075,.246,.214,.396,.096],[-.042,.14,.407,.358,.153],[.143,.09,.351,.096,.139],[.147,.084,.259,.238,.072]]){
   tuft(e.fluff,cream,[x*side,y,.413],[dx*side,dy,.032],w,.088,side*.25,.009);}
 cord(e,0xffebc9,[[side*.29,1.088,.134],[side*.428,.755,.207],[side*.514,.325,.31],[side*.511,.026,.305]],u=>.019*sin(PI*u)+.001,0,1);
 return e;
}
// One tapered lock swept along a quadratic spine. The width follows its bend;
// the depth is independent so overlapping layers still read from the side.
function lock(parent,side,a,b,c,w,d,material=13,tone=0,color=cream){
 const mesh=grid(12,12,(u,t)=>{
  const bend=i=>a[i]*(1-t)**2+2*b[i]*t*(1-t)+c[i]*t*t;
  const slope=i=>(b[i]-a[i])*(1-t)+(c[i]-b[i])*t;
  const dx=side*slope(0),dy=slope(1),length=Math.hypot(dx,dy);
  const radius=.004+(1.29-.86*t)*pow(sin(PI*t),material===0?.66:.48);
  const across=w*radius*sin(TAU*u)/max(.001,length);
  return [side*bend(0)+dy*across,bend(1)-dx*across,bend(2)+d*radius*cos(TAU*u)];
 });
 obj(parent,mesh,color,0,0,0,material,[tone,0,0,7]);
}
// Sections run from the buried root to the swept tip (x, y, z, width, depth).
// Keep each lock broad where it leaves the collar and flatten its exposed
// edge against the next lock. The existing groom follows the tipward UVs.
function bibLock(parent,side,sections){
 const mesh=grid(16,sections.length-1,(u,t,j)=>{
  const [x,y,z,w,d]=sections[j],across=-sin(TAU*u);
  return [side*x+w*across,y,z+d*(cos(TAU*u)-.3*side*across)];
 });
 obj(parent,mesh,cream,0,0,0,8,[0,0,0,7]);
}
// Silver-only detail, drawn on the existing head, ear and chest pivots.
// No pose or hit-test node needs to know about the extra volume.
function silverTrim(face,cat){
 const {h,ears,nose,mouth}=face;
 const parts=[];
 const attach=(parent,...xyz)=>{
  const root=group(parent,...xyz);parts.push(root);return root;
 };
 const snout=attach(h,0,-.62,1.226);
 const jaw=loft([[-.493,.084,.073],[-.475,.207,.117],[-.431,.346,.16],[-.35,.448,.18],[-.19,.501,.211],[-.05,.418,.192],[.04,.19,.09]],28,.78);
 obj(snout,jaw,cream,0,0,-.052,13,[.81,0,0,0]);
 const bridge=loft([[-.03,.11,.075],[.119,.242,.166],[.241,.20,.16],[.289,.155,.089],[.34,.064,.03]],24);
 obj(snout,bridge,cream,0,0,.098,13,[.67,0,0,0]);
 const pad=loft([[-.205,.052,.058],[-.171,.196,.144],[-.098,.274,.19],[.01,.292,.218],[.132,.262,.173],[.191,.148,.096],[.202,.052,.023]],28,.82);
 for(const s of [-1,1]){
  obj(snout,pad,cream,s*.245,0,.101,13,[.92,0,0,0]);
  const tip=attach(ears[s>0?1:0],s*.286,1.066,.026);
  // Warm guard hairs over the charcoal undercoat; keep the inner wisp in shade.
  lock(tip,s,[-.051,-.071,.03],[.031,.336,.035],[.399,.58,-.062],.087,.061,0,0,0x887477);
  lock(tip,s,[.04,.006,.011],[.072,.322,.023],[.434,.358,-.011],.064,.046,0,0,0x796970);
  lock(tip,s,[-.11,-.078,.022],[.022,.201,.066],[.078,.525,.022],.058,.048,0,0,0x665d6a);
  const plume=attach(ears[s>0?1:0],s*.025,.248,.42);
  lock(plume,s,[-.168,-.102,.012],[.053,.337,.05],[.259,.401,-.033],.094,.068,13,.59);
  lock(plume,s,[-.173,-.136,.026],[.139,.244,.157],[.371,.139,.049],.098,.074,13,.75);
  lock(plume,s,[-.144,-.137,.024],[.136,.041,.181],[.434,-.085,.065],.106,.064,13,.55);
  const cheek=attach(h,s*1.291,-.541,.59);
  lock(cheek,s,[-.224,.147,.03],[.398,-.05,.033],[.86,.383,-.22],.196,.21,14,.66);
  lock(cheek,s,[-.213,.056,.178],[.488,.062,.03],[.685,-.445,-.149],.228,.204,14,.85);
  lock(cheek,s,[-.571,-.096,.38],[.171,.117,.421],[.302,-.5,.18],.166,.137,13,.33);
  // Side ruff sweeps out behind the forelegs. The lower bib stays on the chest.
  const ruff=attach(cat.trunk,s*.874,1.902,.364);
  lock(ruff,s,[-.269,.392,.063],[.704,-.872,.267],[1.124,-.38,.088],.322,.328,13,.48);
  lock(ruff,s,[-.21,.217,.127],[.485,-.127,.376],[.823,-1.044,.195],.352,.282,13,.78);
  lock(ruff,s,[-.319,.308,.42],[.377,-.831,.571],[.869,-.737,.387],.281,.273,13,.94);
  lock(ruff,s,[-.381,.133,.673],[-.318,-.359,1.283],[.182,-.897,.813],.29,.217,8);
  const bib=attach(cat.bib,s*.322,-.035,.679);
  bibLock(bib,s,[
   [.069,.364,-.036,.02,.02],[.073,.242,.076,.229,.17],
   [.092,.127,.175,.317,.277],[.127,-.027,.249,.351,.283],
   [.162,-.182,.34,.339,.257],[.188,-.357,.376,.297,.207],
   [.193,-.505,.356,.218,.153],[.171,-.626,.298,.136,.097],
   [.121,-.718,.241,.069,.055],[.048,-.813+.032*s,.207,.004,.004]
  ]);
 }
 const fringe=attach(cat.bib,0,-.17,.736);
 bibLock(fringe,1,[
  [-.022,.274,.003,.031,.03],[-.015,.181,.137,.271,.158],
  [.001,.052,.211,.384,.188],[.038,-.112,.284,.403,.193],
  [.037,-.267,.308,.37,.175],[.014,-.421,.292,.307,.153],
  [-.032,-.568,.263,.211,.132],[-.058,-.703,.225,.124,.099],
  [-.056,-.824,.189,.056,.051],[-.028,-.928,.157,.004,.004]
 ]);
 const noseZ=nose.position.z,mouthZ=mouth.position.z;
 const hairs=face.whisk.flatMap(w=>w.children),base=hairs[0].paint.slice(0,3),warm=rgb(0xa29a90);
 let lastCoat;
 return coat=>{
  if(lastCoat===coat)return;
  lastCoat=coat;
  const silver=1-ease(coat);
  for(const ear of ears){ear.fluff.visible=silver<.999;ear.fluff.scale.setScalar(1-silver)}
  for(const hair of hairs)for(let j=0;j<3;j++)hair.paint[j]=mix(base[j],warm[j],silver);
  for(const p of parts){
   p.visible=silver>.001;
   p.scale.setScalar(silver);
  }
  nose.position.z=noseZ+.178*silver;
  nose.scale.set(1+.37*silver,1+.27*silver,1);
  mouth.position.z=mouthZ+.224*silver;
  mouth.position.y=-.593-.085*silver;
 };
}
function face(parent){
 const h=group(parent);const skin=obj(h,headGeo(),lite,0,0,0,3,[0,0,0,0],.024);
 let eyes=[],ears=[],brows=[],whisk=[];
 for(const side of [-1,1]){
  const s=side;ears.push(ear(h,side));
  const eyePatch=grid(28,24,(u,v)=>{
   const a=(u-.5)*2.16,b=(v-.5)*2.16,x=s*.713+a*.491,y=-.08+b*.501+s*a*.028;
   return [x,y,front(x,y)+.021+.054*max(0,1-a*a-b*b),a,b];});
  let eye=obj(h,eyePatch,0,0,0,0,4,[0,0,1,0]);eye.paint=[s,.23,0,4];eyes.push(eye);
  const brow=group(h,s*.763,.536,front(.763,.536)+.018);
  brow.rotation.y=s*.335;
  stroke(brow,ink,[[-.141,-.022,0],[0,.009,0],[.141,-.021,0]],.029);brows.push(brow);
  const wh=group(h,s*.546,-.546,front(.546,-.546)+.009);whisk.push(wh);
  for(let i=0;i<3;i++){
   let pts=[[.25*s,.035-.09*i,-.093],[.907*s,.116-.111*i,-.111],[1.312*s,.18-.19*i,-.156],[s*(1.672-i*.095),.225-.262*i,-.221]];
   cord(wh,0x4c3c4b,pts,v=>.013*(1-.77*v)+.002,0,1,18,7);
  }
  for(let [x,y] of [[.442,-.55],[.537,-.633],[.38,-.658]]){
   oval(h,0x9b6c61,s*x,y,front(x,y)+.012,.027,.024,.023,0,1);
  }
 }
 for(const [x,y,dx,dy,w,tone] of [[-.287,1.183,-.068,.282,.159,.31],[-.187,1.196,.204,.332,.203,.55],[.058,1.184,.289,.252,.208,.66]]){
   const lock=tuft(h,lite,[x,y,.025],[dx,dy,-.194],w,.186,.42,.011);
   lock.paint[3]=14;lock.args[0]=tone;
 }
 const nose=group(h,0,-.403,front(0,-.403)+.047);
 const noseGeo=loft([[-.079,.015,.04],[-.049,.072,.057],[.015,.126,.07],[.057,.097,.045],[.062,.061,.024]],24);
 obj(nose,noseGeo,pink,0,0,0,0,[.1,0,0,0],.017);
 oval(nose,cream,-.035,.026,.066,.026,.014,.013,0,1);
 let mouth=group(h,0,-.593,front(0,-.593)+.053);
 mouth.rotation.x=.32;
 stroke(mouth,dark,[[0,.118,-.006],[0,.077,.008],[0,.034,.015]],.018);
 const jaw=group(mouth,0,-.017,.008);
 oval(jaw,0x672e46,0,-.129,-.015,.163,.168,.038,.013,1);
 oval(jaw,0xff8273,0,-.206,.007,.122,.075,.023,0,1);
 for(let s of [-1,1]){
   obj(jaw,loft([[-.104,.004,.008],[.006,.044,.03],[.045,.035,.026]],14),cream,s*.103,-.023,.021,1,[0,0,0,0],.005);
   stroke(mouth,dark,[[0,.057,.036],[s*.061,.003,.046],[s*.148,-.019,.035],[s*.224,.009,.018],[s*.269,.071,-.013]],.023);
 }
 return {h,eyes,ears,whisk,brows,mouth,jaw,skin,nose};
}
function torso(root){
 let trunk=group(root);
 for(let s of [-1,1]){
  oval(root,slate,s*.825,.568,-.03,.555,.548,.727,.023,14,[0,.5,.24,0]);
  oval(root,cream,s*.932,.181,.353,.369,.183,.411,.014);
  shadow(root,s*.881,.001,.09,.813,.92,.29);
 }
 let body=obj(trunk,loft([[.023,.15,.201],[.103,.871,.7],[.27,1.066,.834],[.68,1.203,.952],[1.12,1.163,.953],[1.522,1.024,.769],[1.909,.868,.734],[2.34,.59,.463],[2.42,.094,.084]],52),blue,0,0,0,14,[.082,.81,.82,0],.026);
 oval(trunk,cream,0,1.079,.359,.802,.96,.658,.003,0,[0,.59,.88,0]);
 const bib=group(trunk,0,1.41,.077);
 oval(bib,cream,0,.065,.43,1.03,.639,.588,.016,8);
 for(let s of [-1,1]){
  for(let [x,y,z,dx,dy,dz,w,d] of [[.814,.266,.416,.497,-.301,.082,.324,.355],[.709,.074,.537,.443,-.452,.083,.357,.319],[.47,-.06,.726,.314,-.535,.072,.278,.238],[.218,-.163,.773,.247,-.472,.102,.252,.171]]){
    tuft(bib,cream,[x*s,y,z],[dx*s,dy,dz],w,d,s*.17,.006).paint[3]=8;
  }
 }
 tuft(bib,cream,[0,-.224,.81],[.02,-.576,.089],.293,.242,.33).paint[3]=8;
 const scarf=group(trunk,0,1.785,.126);
 let collar=grid(64,16,(u,v)=>{
  let a=TAU*u,b=TAU*v,d=cos(a),rad=1.067+.151*cos(b);
  return [rad*sin(a),-.159*pow(max(d,0),9.)+.197*sin(b)+.029*sin(a),.155+rad*d*.934];});
 obj(scarf,collar,green,0,0,0,12,[.042,.22,0,0],.013);
 const broach=group(scarf,.023,-.203,1.302);
 oval(broach,0x3b4e4b,0,-.032,-.03,.26,.248,.065,.009);
 for(let s of [-1,1]){
   oval(broach,0xfab447,.311*s,.016,-.043,.029,.029,.038,.005);
 }

 oval(broach,0x945333,0,0,0,.239,.24,.07,.012);
 oval(broach,gold,0,0,.018,.226,.223,.087,0,0,[.48,0,0,0]);
 oval(broach,0xdf7c32,0,0,.053,.177,.171,.079);
 const badgeStar=badge(broach,.162,.024,0xffed91,0,5,.557,.17);badgeStar.position.z=.137;
 oval(broach,0xffefb4,-.07,.18,.078,.04,.018,.012,0,1).rotation.z=.36;
 return {trunk,bib,scarf,broach};
}
function arm(root,s){
 const sign=s;
 const sleeve=cord(root,blue,[[s*.77,1.57,.327],[s*1.1,1.159,.586],[s*.81,.744,1.14],[s*.596,.412,1.44]],t=>.258-.042*t+.069*sin(t*PI),.016,6,25,18,true);
 const palm=group(root);oval(palm,cream,0,0,.004,.297,.223,.317,.017);
 for(let j=-1;j<=1;j++)oval(palm,cream,j*.154,-.037,.181-.041*abs(j),.136,.166,.157,0);
 for(let x of [-.085,.085])stroke(palm,0x79626a,[[x,-.092,.314],[x,.009,.312],[x,.069,.282]],.0091);
 oval(palm,0xff8d84,0,-.211,-.03,.116,.022,.091);
 for(let j=-1;j<=1;j++)oval(palm,pink,.129*j,-.194,.128-.024*abs(j),.041,.02,.052);
 const pad=shadow(root,0,.356,0,.54,.476,.29,0x604338,2);
 function move(start,end,curl,roll,pitch=0){
  const w=pv(start),q=pv(end);
  const bend=w.clone().lerp(q,.43);
  bend.x+=s*(.267+.136*curl);bend.y-=.212*curl+.079;bend.z+=.169;
  const wrist=q.clone().lerp(bend,.255);wrist.y+=.051;wrist.z+=.043;
  const p=w.clone().lerp(bend,.39);p.x+=s*.082;p.z+=.05;
  const exit=q.clone().lerp(wrist,.31);
  sleeve.shape([w,p,bend,wrist,exit].map(v=>v.toArray()));
  palm.position.copy(q);palm.rotation.set(pitch,s*-.025,roll,'ZXY');
  pad.position.x=q.x;pad.position.z=q.z;
  pad.args[0]=(q.x< -1.65?0:1)*clamp(1.24-q.y)*.42*ease((q.z-1.04)/.3);
 }
 return {sleeve,palm,move,pad};
}
// A tiny winged star. The flying companion and the reward share one design.
function sprite(root){
 const body=group(root),wings=[],eyes=[];
 const shape=badge(body,.378,.115,0xffb631,.013,5,.637,.222);
 const inner=badge(body,.31,.033,0xffde67,0,5,.667,.231);inner.position.z=.088;
 for(const side of [-1,1]){
  const hinge=group(body,side*.268,.028,-.019);
  wings.push(hinge);
  for(let j=0;j<3;j++){
   const feather=oval(hinge,0xfffaec,side*(.161-.026*j),.085-.09*j,0,.209-.026*j,.072,.056,.008);
   feather.rotation.z=side*(.55-.30*j);
  }
  const eye=group(body,side*.095,.018,.143);
  oval(eye,0x543139,0,0,0,.032,.054,.019,0,1);
  oval(eye,cream,-.006,.018,.017,.011,.014,.006,0,1);
  eyes.push(eye);
  oval(body,0xff8558,side*.167,-.03,.125,.041,.026,.016,0,1);
 }
 stroke(body,0x73392b,[[-.048,-.034,.14],[0,-.06,.148],[.048,-.034,.14]],.012);
 function beat(t,strength,asleep){
  for(let i=0;i<2;i++){
   const sign=i?1:-1;
   wings[i].rotation.z=sign*(.154+.55*strength*sin(22*t)-.49*asleep);
   wings[i].rotation.y=sign*(.18+.45*(1-strength));
   eyes[i].scale.y=max(.093,1-asleep-.91*pulse(1.4,1.469,1.49,1.606,t%3.29));
  }
 }
 return {body,beat,shape};
}
function magic(root){
 const flyer=sprite(root),star=flyer.body,base=flyer.shape;
 const friend=sprite(root);
 const halo=obj(root,plane,0xffdd4e,0,0,0,9,[.58,0,0,0],0,3);
 const flecks=[];
 for(let j=0;j<19;j++){
  const spark=badge(root,.11,.008,[0xffc22e,0xffee9b,0xff924f,0xfffbdf][j%4],0,4,.248,.06);
  flecks.push(spark);
 }
 return {star,base,halo,flecks,friend,flyer};
}
const rise=(a,b,t)=>ease((t-a)/(b-a)),pulse=(a,b,c,d,t)=>rise(a,b,t)*(1-rise(c,d,t));
const between=(A,B,t)=>A.map((x,i)=>mix(x,B[i],t));
function arc(t,t1,t2,a,b,h){
 let u=clamp((t-t1)/(t2-t1)),q=between(a,b,u);
 q[1]+=h*4*u*(1-u);return q;
}
// Positive compresses the star in its own axes; negative stretches on release.
// Derive all axes from this frame's base size so interruptions leave no residue.
function starShape(body,size,press){
 body.scale.set(size*(1+.11*press),size*(1-.175*press),size*(1+.08*press));
}
// Small, reusable meshes for the companion's music, glints and dreams.
function companions(root){
 const groupFX=group(root),note=group(groupFX),zz=group(groupFX);
 const tone=0x107a80;
 oval(note,tone,-.064,-.12,0,.114,.081,.052,.009).rotation.z=.49;
 cord(note,tone,[[.022,-.108,0],[.021,.176,0],[.116,.148,0],[.176,.039,0]],.025,.007);
 const trail=Array.from({length:7},(_,i)=>badge(groupFX,.088,.023,i%2?0xffcc3d:0xffffbf,.004,4,.27,.13));
 const glints=Array.from({length:6},()=>badge(groupFX,.086,.013,0xffdf65,.004,4,.29,.093));
 const dreams=[];
 for(let i=0;i<3;i++){
  const glyph=group(zz);
  const w=.133,h=.131;
  for(const [a,b] of [[[-w,h,0],[w,h,0]],[[w,h,0],[-w,-h,0]],[[-w,-h,0],[w,-h,0]]])
   cord(glyph,0x6389ba,[a,b],.035,.007);
  dreams.push(glyph);
 }
 const history=[];
 return {update(f,friend,head,dt,t){
  note.visible=f.notes.length>0&&f.amount>.003;
  if(note.visible){
   const {v,x,z,index}=f.notes[0];
   note.position.set(x+.21*sin(v*4+index),.5+v*1.312,z+.496);
   note.rotation.set(-.29,0,.21*sin(v*6));
   note.scale.setScalar(.001+f.amount*pow(sin(v*PI),.57));
  }
  if(f.trail>.002&&friend.visible){
   history.unshift([t,friend.position.clone()]);
   while(history.length&&history[history.length-1][0]<t-.398)history.pop();
   if(history.length>96)history.length=96;
  }else history.length=0;
  trail.forEach((glow,j)=>{
   const at=t-.049*(j+1);
   const k=history.findIndex(([stamp])=>stamp<=at);
   glow.visible=k>0;
   if(!glow.visible)return;
   const [a,v]=history[k],[b,w]=history[k-1];
   glow.position.copy(v).lerp(w,clamp((at-a)/max(.0001,b-a)));
   glow.position.y+=.091*sin(7*t+j);glow.rotation.z=6*t+j;
   glow.scale.setScalar(f.trail*(1.1-.141*j));
  });
  glints.forEach((g,i)=>{
   g.visible=f.sparks>.006&&friend.visible;
   if(!g.visible)return;
   const theta=TAU*i/6+.163*f.elapsed,dist=.45+.38*(1-f.sparks);
   g.position.set(...f.contact);g.position.x+=dist*cos(theta);g.position.y+=dist*sin(theta)-.19;
   g.position.z+=.28;g.rotation.set(-.32,0,theta+.64);g.scale.setScalar(f.sparks);
  });
  // A single small dream now and then; the sleep hold itself stays quiet.
  const dream=(f.elapsed+f.variant)%9.137;
  dreams.forEach((g,i)=>{
   const u=(dream-.49*i-3.4)/2.38;
   g.visible=f.nap>.5&&u>0&&u<1;
   if(!g.visible)return;
   g.position.set(head.position.x-f.side*(1.81+.823*u),head.position.y+.41+1.503*u,.936);
   g.rotation.set(-.221,0,f.side*(.16+.22*sin(u*4)));
   g.scale.setScalar((.98+.34*u)*sin(PI*u)*f.nap);
  });
 }};
}
class Pet{
 constructor({seed}={}){
   this.personality='curious';this.autonomous=true;
   this.director=new P.IdleDirector(seed);
   this.m=new PawMotion.Motion('silvercoon',{sleepAfter:13});
   this.clock=0;this.dark=0;this.starAt=-30;this.patAt=-10;
   this.scene=group(null);this.cam=new T.OrthographicCamera(-5,5,3.5,-3.5,.1,65);
   this.back=obj(this.scene,plane,0,0,0,0,-2);
   shadow(this.scene,.07,-.013,.046,2.212,1.517,.36);
   shadow(this.scene,.45,-.019,.7,3.81,2.246,.137);
   shadow(this.scene,1.8,-.001,-.086,1.58,.755,.245);
   this.desk=desk(this.scene);
   this.tail=cord(this.scene,slate,[[.63,.38,-.42],[1.644,.42,-.354],[2.438,.85,-.207],[2.56,1.882,-.24]],
    t=>(.237+.229*rise(0,.56,t)-.088*t)*sqrt(1-pow(clamp((t-.798)/.202),2))+.004,.022,7,48,22,true);
   this.cat=torso(this.scene);this.face=face(this.scene);
   this.trim=silverTrim(this.face,this.cat);
   this.arms=[arm(this.scene,-1),arm(this.scene,1)];
   this.magic=magic(this.scene);
   this.idleEffects=companions(this.scene);
   this.buddy=true;
   this.puffs=Array.from({length:9},(_,i)=>{
    const puff=i%3===0?badge(this.scene,.115,.012,0xffc950,0,4,.31,.15):oval(this.scene,cream,0,0,0,.067,.067,.067,.006);
    return puff;
   });
   this.sparks=[];
   for(let j=0;j<3;j++){
    let heart=new T.Shape();
    heart.moveTo(0,.147);heart.bezierCurveTo(-.22,.486,-.63,.102,0,-.353);heart.bezierCurveTo(.63,.102,.22,.486,0,.147);
    let geo=new T.ExtrudeGeometry(heart,{steps:1,depth:.016,bevelSegments:2,bevelThickness:.031,bevelSize:.018,curveSegments:12});
    this.sparks.push(obj(this.scene,geo,0xff7968,0,0,0,0,[.22,0,0,0],.012));
   }
   this.lastAnim=0;this.touchX=0;this.wakeAt=-10;
   this.coat=0;this.resetPose(0);this.headAt=V();this.yaw=.135;this.pitch=.33;this.zoom=1;this.mini=false;
 }
 resetPose(t=0){
  this.director.reset(t);this.coverFrom=null;this.idleGoal='';
  this.idleAct=this.idleLabel='';this.idleSerial=this.director.serial;
  this.idleMoving=this.dozing=false;this.idleTime=0;
  this.lastFriend=null;this.gazeLead=[0,0];this.aim=[0,0];this.witness=[];
  this.carryTail=0;this.carryTip=0;
  this.starAt=this.startPat=this.patAt=this.wakeAt=this.sneezeAt=-100;
  this.exitAt=Infinity;this.lastAnim=t;this.lastSleep=0;this.wild=0;this.tossFrom=null;
  this.touchX=this.lean=0;this.anon=this.friendAmount=this.shy=this.readiness=0;this.guestAt=-100;this.anonPhase=0;
  this.flights=[{queue:[]},{queue:[]}];this.lastHit=0;
 }
 star(t,automatic=false){
  if(this.m.privacy||t-this.starAt<.45)return;
  if(t-this.starAt<4.85&&this.exitAt===Infinity)return;
  this.starAt=t;this.exitAt=Infinity;this.tossFrom=null;
  // A gift must not reset the post-typing blink's clock.
  if(!automatic)this.m.lastInput=t;
  this.m.mouseUntil=t;this.m.huntUntil=t;
 }
 cancelStar(t){
  if(t-this.starAt>=0&&t-this.starAt<5.15&&this.exitAt===Infinity)this.exitAt=t;
 }
 touch(t,side=0){
  if(this.m.privacy)return;
  this.cancelStar(t);
  if(t-this.patAt>.45)this.startPat=t;
  this.patAt=t;this.touchX=side;this.m.strokeHead(t);
 }
 visit(t){
  if(this.m.privacy)return;
  this.m.lastInput=t;this.cancelStar(t);
  this.guestAt=t;
 }
 sneeze(t){
  if(this.m.privacy||t-this.sneezeAt<1.12)return;
  this.cancelStar(t);this.sneezeAt=t;this.m.lastInput=t;
 }
 // Contact targets stay in chronological order, even when the next key
 // is pressed before this paw arrives. Only travel is eased, never contact.
 plan(t){
  const m=this.m;
  if(m.hitSerial<this.lastHit){this.lastHit=0;this.flights=[{queue:[]},{queue:[]}];}
  for(const h of m.hits){
   if(h.phase<=this.lastHit)continue;
   this.lastHit=h.phase;
   const key=layout.get(h.code);
   if(!key||t-h.at>.09)continue;
   let side=m.paws.findIndex(p=>p.code===h.code&&abs(p.start+p.duration-h.at)<.0001);
   if(side<0)side=key.side;
   const p=m.paws[side],slot=this.flights[side];
   const dest=p.code===h.code?p.dest:{x:key.x,z:key.z};
   slot.queue.push({code:h.code,x:dest.x,z:dest.z,at:h.at,start:min(t,h.at-p.duration),lift:p.lift});
  }
 }
 place(i,t,end,dt){
  const s=this.flights[i],p=this.m.paws[i],q=s.queue;
  const prev=this.arms[i].palm.position.toArray();
  let key=q[0];
  if(key){
   if(!key.origin){
    key.origin=s.ready?prev:end.slice();
    key.start=max(key.start,t-min(dt,.022));
   }
   let u=rise(key.start,max(key.start+.0001,key.at),t);
   if(t>=key.at)u=1;
   const y=.568-this.m.keyDepth(key.code,t)*.056;
   const goal=[key.x,y,key.z];
   const span=pv(key.origin).distanceTo(pv(goal));
   end=between(key.origin,goal,u);
   end[1]+=min(.358,key.lift,.128+span*.18)*sin(PI*u);
   if(u>=1){s.contact=key;q.shift()}
  }else if(s.contact){
   key=s.contact;
   const prevDown=this.m.held.has(key.code);
   const linger=key.at+.069;
   if(t<linger||prevDown&&p.code===key.code){
    end=[key.x,.568-this.m.keyDepth(key.code,t)*.056,key.z];
   }else{
    const r=rise(linger,linger+.242,t);
    const from=[key.x,.542,key.z];
    end=between(from,end,r);end[1]+=.186*sin(PI*r);
    if(r===1)s.contact=null;
   }
  }else if(s.ready){
   const maxStep=dt*9.5,delta=pv(prev).distanceTo(pv(end));
   if(delta>maxStep&&delta>.0001)end=between(prev,end,maxStep/delta);
  }
  s.ready=true;
  return end;
 }
 simulate(t,stepped=false){
  const m=this.m;
  if(!stepped)m.step(t,true);
  if(!this.flights||t<this.lastAnim)this.resetPose(t);
  const dt=clamp(t-this.lastAnim,0,.12);this.lastAnim=t;
  if(m.privacy){
   if(!this.privatePose){
    // Forget input immediately. Retain only the visible head transform for the cover.
    const h=this.face.h;
    this.resetPose(t);this.privatePose=true;
    if(this.headAt.lengthSq()>0){
     this.coverFrom={at:t,pos:h.position.clone(),rot:h.quaternion.clone()};
     for(const slot of this.flights)slot.ready=true;
    }
   }
  }else {this.privatePose=false;this.plan(t)}
  const soften=(a,b,k)=>mix(a,b,1-exp(-k*dt));
  this.shy=soften(this.shy,+m.privacy,16);
  this.lean=soften(this.lean,this.touchX,11);
  this.readiness=soften(this.readiness,1-rise(.23,.74,t-m.lastStrike),11);
  this.anon=soften(this.anon,Number(t<m.anonUntil),t<m.anonUntil?12:8);
  this.anonPhase+=dt*(11+3*(m.anonLevel||0));
  const idle=this.director.update(this,t);
  this.dozing=idle.asleep>.61;
  if(this.lastSleep>.58&&idle.asleep<this.lastSleep&&t-this.wakeAt>2)this.wakeAt=t;
  this.lastSleep=idle.asleep;
  const a=t-this.starAt;
  const weight=1-rise(0,.175,t-this.exitAt);
  const cue=(start,peak,release,end)=>weight*pulse(start,peak,release,end,a);
  const act=cue(.13,.38,4.71,5.07),leap=cue(1.35,1.71,1.804,2.245);
  const ready=cue(.89,1.33,1.38,1.65),catchIt=cue(1.85,2.17,2.43,2.87);
  const hug=cue(1.48,1.90,2.69,3.06),high=cue(2.67,3.36,4.21,4.68);
  const flick=cue(3.88,4.12,4.32,4.69),hit=cue(3.33,3.48,3.52,3.8);
  const strafe=cue(.48,.96,1.04,1.673);
  // Enter: absorb the landing together, settle, then dip before the crown toss.
  const cushion=cue(1.943,2.014,2.046,2.19),rebound=cue(2.046,2.155,2.19,2.36);
  const load=cue(2.51,2.606,2.625,2.68),send=cue(2.632,2.714,2.745,2.936);
  const give=-.135*cushion+.134*rebound-.113*load;
  const visitAge=t-this.guestAt;
  const visit=pulse(.02,.48,2.53,3.22,visitAge);
  const nudge=pulse(.43,1.11,1.18,1.82,visitAge);
  if(visitAge>1.04&&visitAge<1.39&&this.sneezeAt<this.guestAt)this.sneeze(this.guestAt+1.04);
  const noseTime=t-this.sneezeAt;
  const sniff=pulse(.015,.28,.31,.48,noseTime),achoo=pulse(.325,.478,.509,.765,noseTime);
  const ring=noseTime>.48&&noseTime<1.37?sin((noseTime-.48)*22)*exp(-4.6*(noseTime-.48)):0;
  const sleepy=max(this.shy,achoo);
  const type=m.drive*(1-act),sleep=idle.asleep*(1-act),fond=m.nuzzle*(1-act);
  const smile=max(m.hello*(1-act),fond);
  const mad=m.rage*(1-act);
  this.wild=soften(this.wild,mad*max(.0,(m.frustration-1)/3),14);
  const wild=this.wild;
  const look=m.lookup*(1-act);
  const bounce=m.landing*(1-act),quiver=m.earBounce*(1-act);
  const mouse=m.mouseLean*(1-act);
  const heat=m.hunt*(1-act);
  const tail=m.pique*(1-act);
  const wake=t-this.wakeAt, shake=(wake<1?sin(wake*32)*exp(-wake*3.75)*.225:0);
  // Offset each blink within its own window without drawing from the director.
  const cycle=Math.floor(t/4.27),lid=t%4.27-1.76-.92*sin(2.391*cycle-.71)-.41*sin(1.395*cycle);
  const blink=max(pulse(0,.1,.152,.32+.047*sin(cycle*1.69),lid),
    cos(cycle*1.827+.63)>.87?pulse(.41,.5,.54,.685,lid):0)*(1-idle.focus);
  const breath=mix(sin(2.844*t-.1+.128*cos(t*1.5))*(.033+.003*sin(.71*t)),
    sin(1.94*t+.19*sin(.63*t))*(.045+.004*sin(.49*t)),sleep);
  
  const positionX=-.086+.132*m.balance-.384*mouse, positionY=3.087+breath-.192*type-.106*bounce-.51*sleep+.118*smile+.112*look-.133*mad-.085*heat;
  const sway=fond*(.125*sin(6.6*t)+.13*this.lean);
  const tilt=.167*smile+.068*look-.08*mad+.081*mouse+.071*wild*sin(18.94*(t-m.rageStart));
  let hx=positionX+sway+act*(.218*leap-.175*strafe)+.327*flick*sin(18.6*a-.5);
  let hy=positionY+.16*sniff-.32*achoo+.066*ring-.205*this.shy-.39*ready+.187*leap-.205*catchIt-.209*hit-.183*high+flick*.133;
  let hz=.296-.074*sniff+.235*achoo+.114*type+.195*sleep+.11*mouse+.05*mad+.18*leap+.125*fond;
  hx+=idle.hx;hy+=idle.hy;hz+=idle.hz;
  const {trunk,bib,scarf,broach}=this.cat;
  trunk.position.set(hx*.694,(leap*.12)-.028*sleep,.0);
  trunk.rotation.z=-hx*.103;
  trunk.scale.y=1+(hy-3.197)*.339;
  trunk.scale.x=1-(hy-3.197)*.103;
  trunk.rotation.z+=idle.tilt*.29;
  this.carryTail=soften(this.carryTail,idle.tilt,6);
  scarf.rotation.z=-.31*this.carryTail+.017*sin(t*2)+.08*m.balance-.08*sway;
  broach.rotation.z=.62*this.carryTail+.047*sin(t*3.2)-.134*m.balance+.12*bounce-.381*leap+.35*flick*sin(19*a);
  const {h,eyes,ears,brows,mouth,whisk,jaw}=this.face;
  const x0=layout.get('Enter').x,z0=layout.get('Enter').z;
  const start=[x0,.487,z0],A=[-2.431,3.53,1.881],B=[2.238,3.188,2.189],C=[.08,1.364,2.287],D=[-.021,1.54,2.394];
  const E=[-.159,4.64,.215];
  let starPos= a<.808? arc(a,.139,.808,start,A,.88):a<1.486?arc(a,.808,1.486,A,B,1.52):
   a<1.989?arc(a,1.486,1.989,B,C,.40):a<2.68?arc(a,1.989,2.68,C,D,-.057):arc(a,2.68,3.457,D,E,.521);
  
  starPos[1]+=give+.15*cue(1.82,1.977,2.25,2.54);
  // Resolve the release once for the eye shader and the flying prop.
  // The head lags behind the gaze. The flight starts at the last real crown pose.
  const launched=a>=4.177&&a<5.3;
  if(launched){
    const swing=sin(clamp((a-4.177)/.646)*PI);
    starPos=arc(a,4.177,4.823,this.tossFrom||E,[-2.57,.782,1.73],.776);
    starPos[0]-=.447*swing;starPos[2]+=1.16*swing;
  }
  const alignX=clamp((starPos[0]-hx)*.46+high*.115,-1,1);
  const alignY=clamp((starPos[1]-hy)*.762,-1,1);
  // Eyes lock on first. The head catches up, then the pendant and ears.
  const goalX=clamp((idle.pos[0]-hx)*.49,-1,1);
  const goalY=clamp((idle.pos[1]-hy)*.67,-1,1);
  for(let i=0;i<2;i++){
    this.gazeLead[i]=soften(this.gazeLead[i],i?goalY:goalX,26);
    this.aim[i]=soften(this.aim[i],this.gazeLead[i],8.4);
  }
  const interest=idle.follow*(1-visit)*(1-act);
  this.lookX=launched?soften(this.lookX??alignX,alignX,14):alignX;
  this.lookY=launched?soften(this.lookY??alignY,alignY,14):alignY;
  const trackY=mix(mix(mix(m.head[1],.07-.44*nudge,visit),this.lookY,act),this.aim[1],interest);
  const trackX=mix(mix(mix(m.head[0],-.74*(1-nudge),visit),this.lookX,act),this.aim[0],interest);
  const tiltHead=idle.tilt+tilt+sway*.79+shake+.198*high+.172*catchIt-.068*trackX+.272*flick*sin(18.6*a);
  h.position.set(hx,hy,hz);
  h.rotation.set(idle.nod-.211-.183*sniff+.37*achoo+.08*ring-.186*trackY+.099*type+.447*sleep-.15*smile+.051*bounce-.102*high+.021*mad,.321*trackX-.165*mouse+.207*flick*sin(18.6*a)+.10*sway,tiltHead,'YXZ');
  const stretch=idle.stretch+.026*leap-.039*ready-.045*hit+.012*breath-.021*bounce;
  h.scale.set(1.032-.72*stretch+.041*achoo,1.019+stretch-.06*achoo,1.02);
  if(this.coverFrom){
    const c=this.coverFrom,r=rise(0,.155,t-c.at);
    h.position.lerp(c.pos,1-r);h.quaternion.slerp(c.rot,1-r);
    if(r>=1||!m.privacy)this.coverFrom=null;
  }
  this.headAt.copy(h.position);
  for(let i=0;i<2;i++){
    let side=i?1:-1;
    const attention=.72+.23*side*trackX+.11*interest-.08*this.director.fatigue;
    const earTime=t+.82+i*2.23+.73*sin(.51*t+i)+.39*sin(.36*t);
    const twitch=mix(attention*pulse(0,.11,.16,.43,earTime%(4.78+.26*i)),
      .21*pulse(0,.18,.23,.58,(t+7*i+1.2*sin(.48*t+i))%14.9),sleep);
    const flop=idle.perk+wild*.832+.366*achoo+.222*ring+.19*this.shy+.384*mad+.362*sleep+.23*fond+.24*ready+.34*hit+.21*type+.237*quiver;
    ears[i].rotation.z=-side*(.037+flop-.081*act+.18*twitch+(.025-.021*sleep)*sin(3.03*t+i))+.117*trackX;
    ears[i].rotation.x=-.105+side*.168*trackX-.165*sleep+.079*twitch-.12*leap;
    whisk[i].rotation.z=side*(.046*sin(3.29*t+i)+.133*smile-.148*mad-.09*sleep+.05*bounce);
    whisk[i].rotation.y=side*(.087*sleep-.145*heat);
    const happy=max(idle.smile,idle.lid[i],smile,sleep,hit,catchIt*.99,sleepy);
    const opening=(1-.275*type-.168*wild-.143*ready)*(1-max(blink*(1-act),m.reliefBlink,happy));
    eyes[i].paint[1]=clamp(.28+.31*idle.focus+.49*act+.56*heat-.18*mad+.155*look);
    eyes[i].paint[2]=max(sleep,sleepy);
    eyes[i].args=[mix(mix(m.gaze[0]*.221,-.218*(1-nudge),visit),alignX*.241,act)-side*(.052+.132*hug+.165*nudge),mix(mix(m.gaze[1]*.176-.021-.049*type,.02-.196*nudge,visit),alignY*.229,act),opening,clamp(mad*.911+type*.21+.23*ready)];
    eyes[i].args[0]=mix(eyes[i].args[0],.269*this.gazeLead[0]-side*.056,interest);
    eyes[i].args[1]=mix(eyes[i].args[1],.225*this.gazeLead[1]-.016,interest);
    brows[i].rotation.z=side*(.49*mad+.16*type-.18-.184*high);
    brows[i].position.y=.537+.069*act+.057*smile-.191*mad+.023*side*trackX;
    brows[i].position.z=front(.755,brows[i].position.y)+.032;
  }
  const open=max(idle.open,.32*sniff,.98*achoo,smile*.74,mad*.92,act*.68*(1-catchIt),.025*type,.38*look);
  jaw.visible=open>.085;jaw.scale.set(.62+.34*open,open,.72);
  if(a>=2.68&&a<4.177){
    const crown=V(.124,1.7,.222).multiply(h.scale).applyQuaternion(h.quaternion).add(h.position).toArray();
    if(a<3.457){
      let u=clamp((a-2.68)/.777);
      starPos=between(D,crown,rise(.51,1,u));
      starPos[1]=mix(D[1],crown[1],u)+6.03*u*(1-u);
      starPos[2]+=.19*sin(u*PI);
    }else if(a<4.177){
      starPos=crown;
      starPos[1]+=.125*sin(rise(3.457,3.707,a)*PI);
      this.tossFrom=[...starPos];this.releaseAngle=tiltHead-.183;
    }
  }
  const fx=this.magic;
  fx.flyer.beat(t,1-.93*hug,.881*catchIt);
  const friend=fx.friend.body;
  const show=m.privacy?0:max(visit,idle.friend)*(1-act);
  // Tail and companion share a tip in 3D. This also works looking from the side.
  const beat=sin(t*2.27-.761+.21*sin(.53*t))+.2*sin(t*5.46);
  const snap=sin((t-m.rageStart)*12.35)*tail;
  const fy=(.984+.284*beat+.432*act-.291*sleep+.256*snap-.32*m.tailBeat)+idle.tail;
  const tipx=2.291+.209*cos(t*2.47)+.155*snap-.081*high+idle.tip;
  const tailTip=V(tipx-.168,1.115+fy*1.005+.087*beat,-.284+.155*snap);
  const seat=V(tipx-.074,tailTip.y+.603,tailTip.z+.153);
  friend.visible=show>.002;
  if(friend.visible){
   // When the cat dozes the little star curls up between its ears.
   const home=V(.018,1.695,.097).multiply(h.scale).applyQuaternion(h.quaternion).add(h.position);
   const nose=V(-.206,-.343,1.90).multiply(h.scale).applyQuaternion(h.quaternion).add(h.position);
   const drift=pv(idle.pos);
   const perch=idle.perch;
   drift.lerp(home,perch);
   drift.y+=sin(PI*perch)*1.315;
   drift.z+=sin(PI*perch)*1.619;
   drift.lerp(seat,idle.seat);
   const cheek=V(idle.side*1.621,-.31,1.462).multiply(h.scale).applyQuaternion(h.quaternion).add(h.position);
   drift.lerp(cheek,idle.cheek);
   drift.y+=idle.cheek*.04*sin(4.49*idle.elapsed);
   // When a user interrupts, the star folds at its current point. It must never
   // re-cross the face to reach the neutral position before disappearing.
   const out=this.director.game?.exit!=null;
   if(out&&this.lastFriend)drift.copy(this.lastFriend);
   this.lastFriend=drift.clone();
   const path=V(-2.46-.176*sin(1.87*t),3.27+.217*sin(2.56*t)+.44*achoo,.821+.13*cos(t*1.82));
   path.lerp(nose,nudge);path.y+=.291*sin(PI*nudge);
   drift.lerp(path,visit);
   const size=show*(.793+.149*visit-.128*perch+.096*idle.amount);
   friend.position.copy(drift);
   if(!out)friend.rotation.set(-.223,.29*cos(t*1.48),idle.tiltStar+idle.spin+achoo*.52-.22*perch);
   starShape(friend,size,idle.squash);
   fx.friend.beat(t,(1-idle.fold)*(.77+.21*cos(t*1.46)),idle.blink);
  }else this.lastFriend=null;
  this.idleEffects.update(idle,friend,h,dt,t);
  this.puffs.forEach((o,j)=>{
   const b=(noseTime-.396-.016*(j%4))/.586;
   o.visible=b>.005&&b<1;
   if(o.visible){
    const theta=j*2.399;
    const at=V(0,-.49,1.42).multiply(h.scale).applyQuaternion(h.quaternion).add(h.position);
    const r=(.78+.189*(j%3))*b;
    o.position.set(at.x+cos(theta)*r,at.y-.214+sin(theta)*r+.38*b,at.z+.34+b*1.08);
    o.scale.setScalar((j%3?.064:1)*(.1+sin(PI*b)**.69));
    o.rotation.set(-.27,0,theta+b*3);
   }
  });
  fx.star.visible=a>.135&&a<4.853&&weight>.002;
  fx.halo.visible=fx.star.visible;
  fx.star.position.set(...starPos);
  fx.star.rotation.set(-.211,.447*sin(a*7.5),a<1.99?-.216-TAU*1.65*(1-rise(.139,1.99,a)):a<2.68?-.216+.099*sin((a-1.99)*TAU/.69):a<3.457?mix(-.216,tiltHead-.183,rise(2.68,3.457,a))+TAU*rise(2.68,3.457,a):a>4.177?(this.releaseAngle??0)+7*(a-4.177):tiltHead-.183);
  let starScale=weight*(1+.109*hug)*rise(.135,.32,a)*(1-rise(4.748,4.853,a))*(1-.133*hit+.045*sin(11.28*a));
  starShape(fx.star,max(.001,starScale),cushion-.55*rebound+.42*load-.62*send);
  fx.halo.scale.setScalar(starScale*.94+.016);fx.halo.position.copy(fx.star.position);fx.halo.position.z+=.117;
  fx.flecks.forEach((m,i)=>{
    let burst=i<10?1.934:4.74;
    let u=(a-burst-.014*(i%4))/.718;
    m.visible=u>=0&&u<1&&weight>.002;
    if(m.visible){
     let q=(i*2.4)+.6,rad=(.24+1.744*pow(u,.746))*(.77+.33*sin(i+37));
     let x=burst<2?.134:-2.512,y=burst<2?1.31:1.157;
     m.position.set(x+rad*cos(q)*(burst<2?1:.52),y+rad*sin(q)*.845+.577*u-.49*u*u,2.276+sin(q)*.298);
     m.scale.setScalar(weight*(.025+pow(sin(PI*u),.771)*(1.063+.445*cos(i*72.7))));
     m.rotation.set(-.34,0,q+u*3.);
    }else if(i<6&&a>.267&&a<1.983&&weight>.002){
      m.visible=true;let b=a-.042*(i+1);
      let q=b<.808? arc(b,.139,.808,start,A,.88):b<1.486?arc(b,.808,1.486,A,B,1.52):arc(b,1.486,1.989,B,C,.40);
      m.position.set(...q);m.scale.setScalar(weight*(6-i)*.147);m.rotation.z=4*a;
    }
  });
  this.sparks.forEach((p,j)=>{
   const fromPat=t-(this.startPat??-100);
   const gift=idle.heart>0&&idle.amount>.001;
   let v=((gift?idle.elapsed-idle.heart:fromPat)-j*.3)/1.331;
   p.visible=v>0&&v<1;
   if(p.visible){let s=j%2?1:-1;p.position.set(s*(1.56+v*.53)+hx,3.998+v*1.25-j*.142,.96);p.rotation.set(-.32,0,-s*.189+.099*sin(t*5));p.scale.setScalar((gift?idle.amount:1)*(.031+pow(sin(v*PI),.59)*(.751-.117*j)));}
  });
  for(let i=0;i<2;i++){
   const side=i?1:-1,p=m.paws[i];
   if(p.code&&!p.returning&&!this.flights[i].queue.length&&
       this.flights[i].contact?.code!==p.code&&m.held.has(p.code)){
    this.flights[i].queue.push({code:p.code,x:p.dest.x,z:p.dest.z,at:p.start+p.duration,start:p.start,lift:p.lift});
   }
   const busy=this.readiness;
   const u=1-busy;
   let end=[side*(.805-.16*busy)+hx*.254,.677+.34*busy+.039*sin(2.9*t+i*.6)-.051*sleep,1.076+.394*busy];
   if(m.lastSprint===m.lastStrike&&m.lastStrike>-.5&&i===m.lastSide){
    const wait=pulse(.044,.172,.436,.772,t-m.lastStrike);
    end[1]+=.194*wait;end[0]+=.149*side*wait;end[2]+=.211*wait;
   }
   if(this.anon>.0001){
    const wave=(1+cos(this.anonPhase+i*PI))*.5;
    end=between(end,[i?.91:-.46,.565+.34*wave,1.404+.07*wave],this.anon);
   }
   if(i===0){
    let reach=clamp(mouse);end=between(end,[-2.32+m.mouseOffset[0],.536-.046*m.press[0],1.83+m.mouseOffset[1]],reach);
    end[1]+=.19*sin(reach*PI);
   }
   if(i===1)end=between(end,[.712,.59+abs(sin(t*11.4))*.251,1.52],wild*.742);
   let hold=cue(.874,1.32,2.82,3.29);
   let grasp=[side*(.726-.301*hug)+.204*leap+.061*catchIt, .60+.657*hug+.323*leap+.175*pulse(2.1,2.68,2.916,3.23,a),1.433+.701*hug];
   grasp[1]+=give+.207*send;
   end=between(end,grasp,hold);
   if(idle.paw[i]){
     const {xyz,faceSpace,v}=idle.paw[i];
     const target=faceSpace?pv(xyz).multiply(h.scale).applyQuaternion(h.quaternion).add(h.position).toArray():xyz;
     end=between(end,target,v);
   }
   end=between(end,[hx+side*.52,hy-.43,hz+1.42],this.shy);
   end=this.place(i,t,end,dt);
   let roll=side*(-.11-.30*hug+.135*u);
   let pitch=idle.palm[i]-.205*hug+.036*wild-.47*this.shy;
   this.arms[i].move([side*.787+hx*.83,1.418*trunk.scale.y,.535+hz*.34],end,u,roll,pitch);
  }
  this.tail.shape([[.59,.462,-.644],[1.107,.363,-.771],[1.717,.375,-.769],[2.276,.579,-.755],
   [2.647,.945+fy*.045,-.693],[2.776,1.123+fy*.363,-.624],[2.723,1.203+fy*.70,-.522],[2.538+(tipx-2.31)*.45,1.178+fy*.966,-.423],tailTip.toArray()]);
  const {mouse:mo,keys,wheel,cable}=this.desk;
  mo.position.set(-2.32+m.mouseOffset[0],.01-m.press[0]*.025,1.83+m.mouseOffset[1]);mo.rotation.y=-m.mouseOffset[0]*.72;
  wheel.rotation.x=m.wheelAngle*.098;
  let ox=mo.position.x,oz=mo.position.z;
  // Cable path depends only on mouse translation and yaw (derived from x).
  // Ignore stationary and button-only frames. Keep the same mesh and UVs.
  if(ox!==this.cableX||oz!==this.cableZ){
    this.cableX=ox;this.cableZ=oz;
    cable.shape([[ox+.43*sin(mo.rotation.y),.1,oz+.425],[ox-.036,.056,oz+.75],[-2.942,.052,2.759],[-3.09,.052,2.496],[-2.957,.048,2.098],[-2.83,.046,1.189],[-2.186,.044,.79],[-1.56,.049,1.47]]);
  }
  for(let [key,def] of keys){
    let amount=m.privacy?0:max(m.keyDepth(key,t),idle.hit?.code===key?idle.hit.weight:0);def.b.position.y=.271-.056*amount;let flash=[1,.66,.151];
    def.c.forEach((value,i)=>def.b.paint[i]=mix(value,flash[i],amount));
  }
 }
 draw(t,w,h,settings={}){
  const cam=this.cam,aspect=w/h;
  const yaw=settings.yaw??this.yaw,pitch=settings.pitch??this.pitch;
  const focus=V(settings.x??-.023,settings.y??2.503,settings.z??.56);
  let view=max(7.394,7.53/aspect)/(settings.zoom??this.zoom);if(settings.mini)view=max(view,7.394*h/(settings.size||240));
  // Preserve the mouse cable margin when orbiting from high above a shoulder.
  view*=1+.167*rise(.277,.629,pitch)*rise(.134,.58,abs(yaw));
  cam.top=view/2;cam.bottom=-cam.top;cam.right=cam.top*aspect;cam.left=-cam.right;
  const lift=(settings.offsetY||0)*view;cam.top+=lift;cam.bottom+=lift;
  const slide=(settings.offsetX||0)*view*aspect;cam.left-=slide;cam.right-=slide;cam.updateProjectionMatrix();
  let dir=V(sin(yaw)*cos(pitch),sin(pitch),cos(yaw)*cos(pitch));cam.position.copy(focus).addScaledVector(dir,19);cam.lookAt(focus);cam.updateMatrixWorld();
  this.trim(this.coat);
  this.scene.updateMatrixWorld(true);
  const vp=new T.Matrix4().multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse);
  const params=[...vp.elements,...dir.toArray(),view,w,h,t,this.dark,...this.arms.flatMap(a=>[...a.palm.position.toArray(),1]),...this.headAt.toArray(),this.coat];
  let geo=new Set(),opaque=[],alpha=[],outline=[];
  this.back.visible=!settings.cutout;
  // Choose by projected pixels per unit. Keep animation, shaders and outlines identical.
  const compact=h/view<56;
  if(compact)this.face.skin.geom.compact??=headGeo(56,76);
  this.scene.traverseVisible(m=>{
   if(!m.geom)return;
   const g=compact && m.geom.compact || m.geom;geo.add(g);
   (m.flags&1?alpha:opaque).push({geo:g,flags:m.flags,data:[...m.matrixWorld.elements,...m.paint,...m.args]});
   if(m.ink>0)outline.push({geo:g,flags:4,data:[...m.matrixWorld.elements,.176,.152,.223,-1,m.ink,0,0,0]});
  });
  
  return {params,geo,cmd:[...opaque,...outline,...alpha]};
 }
}
P.Pet=Pet;
})(PAW,THREE);

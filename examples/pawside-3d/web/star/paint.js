/* Pawside • hand-tinted WebGL 2 character shading. All colors here are display RGB. */
(function(P){
P.vs=`#version 300 es
precision highp float;
layout(location=0) in vec3 point;
layout(location=1) in vec3 normal;
layout(location=2) in vec2 uv;
uniform mat4 vp, model;
uniform vec4 paint,arg;
out vec3 world,N,p;
out vec2 coord;
void main(){
 world=(model*vec4(point,1.)).xyz;
 N=normalize(transpose(inverse(mat3(model)))*normal);
 p=point;coord=uv;
 if(paint.w==-1.)world+=arg.x*N;
 gl_Position=paint.w==-2.?vec4(point.xy,0.99999,1.):vp*vec4(world,1.);
}`;
P.fs=`#version 300 es
precision highp float;
uniform sampler2D atlas;
uniform vec4 eye,frame,paint,arg,paws[2],head;
in vec3 world,N,p;
in vec2 coord;
out vec4 color;
const vec3 ink=vec3(.158,.148,.218);
const vec3 milk=vec3(1.,.971,.884);
// Palette is shared by the whole coat, including the tail and wrists.
vec3 dye(vec3 silver,vec3 apricotCoat,vec3 blueCoat){
 return mix(mix(silver,apricotCoat,smoothstep(.0,1.,head.w)),blueCoat,smoothstep(1.,2.,head.w));
}
#define graphite dye(vec3(.246,.25,.353),vec3(.69,.315,.168),vec3(.164,.155,.313))
#define slate dye(vec3(.537,.612,.728),vec3(.962,.604,.298),vec3(.356,.368,.593))
#define iced dye(vec3(.775,.824,.881),vec3(1.,.824,.576),vec3(.668,.677,.888))
const vec3 apricot=vec3(1.,.59,.51);
float sat(float x){return clamp(x,0.,1.);}
float s(float a,float b,float x){return smoothstep(a,b,x);}
float r(float a,float b,float x){return 1.-s(a,b,x);}
float sq(float x){return x*x;}
float oval(vec2 uv,vec2 at,vec2 size){return length((uv-at)/size);}
float grain(vec2 p){return fract(52.982*fract(dot(p,vec2(.06711056,.00583715))))-.5;}
float stripe(float d,float t,float w){return r(w-.012,w+.012,abs(d))*s(0.,.09,t);}
vec3 tint(vec3 base,vec3 n,float ao,float gloss){
 float ndv=sat(dot(n,eye.xyz));
 vec3 sun=normalize(vec3(-.62,.81,.55));
 float ndl=dot(n,sun);
 float light=s(-.84,.96,ndl)*.68+.23*s(-.11,.09,ndl)+.09*s(.42,.9,ndl);
 vec3 c=base*mix(vec3(.627,.616,.743),vec3(1.044,1.025,.99),light);
 c+=vec3(.018,.009,.014)*(1.-light);
 c+=vec3(.16,.10,.054)*pow(sat(-n.y*.87-.07),2.3);
 float edge=pow(1.-ndv,3.6);
 float top=s(-.06,.72,-n.x*.64+n.y-.3*n.z);
 c+=vec3(1.,.903,.666)*(.44*edge+.20*s(.65,.99,edge))*top;
 c+=vec3(.38,.53,.73)*.32*edge*sat(n.x-n.z);
 c+=gloss*(.24*pow(sat(dot(n,normalize(sun+eye.xyz))),22.)+.15*s(.875,.9,dot(n,sun)))*vec3(1.,.93,.69);
 return c*mix(vec3(.65,.602,.651),vec3(1.),ao);
}
float cloud(vec2 a){return exp(-dot(a,a));}
// Silver is a distinct coat, not a colder version of the other two presets.
// Broad hand-painted marks remain legible at 420px; the small domain warp is local,
// so the tips stay attached to the head rather than shimmering in screen space.
float silverMark(float d,float span,float halfWidth){
 float aa=max(.012,.8*fwidth(d));
 float gate=s(.0,.13,span)*r(.87,1.02,span);
 return r(halfWidth-aa,halfWidth+aa,abs(d))*gate;
}
vec3 silverFace(vec3 local,vec3 n){
 float x=abs(local.x), y=local.y;
 float front=s(.04,.65,local.z);
 vec3 silver=vec3(.706,.721,.753);
 vec3 charcoal=vec3(.317,.335,.382);
 vec3 cream=vec3(.911,.878,.815);
 vec3 coolRoot=vec3(.411,.459,.535);
 vec3 fur=mix(silver,coolRoot,.59*s(.39,1.41,y));
 float flow=.006*sin(31.*x+11.*y)+.004*cos(51.*x-23.*y);
 float crest=y+.042*sin(x*6.);
 // At the inner edge the two brow bands join into a notch. The outer strokes
 // open gradually toward the ear; parallel vertical bars flatten the forehead.
 float mt=(x+.018)/1.02;
 float mPath=.62+.48*sin(3.23*mt)-.26*mt+flow;
 float inkWidth=.042+.037*s(.06,.26,mt)*r(.61,.94,mt);
 float m=r(inkWidth-.018,inkWidth+.037,abs(crest-mPath))*r(.74,.92,mt)*s(.31,.65,front);
 float downStroke=r(.026,.075,abs(x-.16-.26*(y-.56)+flow))
                 *s(.48,.66,y)*r(.80,.94,y)*front;
 m=max(m,.47*downStroke);
 float temple=(y-.36)/.86;
 float upper=1.04-.35*temple+.06*sin(temple*7.);
 float stripes=max(m,.73*silverMark(x-upper+flow,temple,.09-.035*temple)*front);
 float cheek=(x-.61)/1.35;
 float bend=y+.11+.50*cheek-.48*cheek*cheek+flow;
 float lower=y+.46+.42*cheek-.54*cheek*cheek+flow*.67;
 float cheeks=max(silverMark(bend,cheek,.081-.031*cheek),
                  .83*silverMark(lower,cheek-.06,.065-.029*cheek));
 fur=mix(fur,charcoal,sat(stripes*.85+cheeks*.81));
 float pad=oval(vec2(x,y),vec2(.24,-.62),vec2(.53,.27));
 float jaw=r(-.64,-.33,y)*r(.68,.98,x);
 fur=mix(fur,cream,front*max(jaw*.92,r(.83,1.08,pad)*.94));
 float softness=cloud(vec2(x-.49,y-.07)/vec2(.62,.84));
 fur+=.012*sin(34.*x+7.*y+.55*sin(y*9.))*softness*(1.-.70*front);
 float earShade=.31*cloud((vec2(x,y)-vec2(1.06,1.00))/vec2(.49,.33));
 return tint(fur,n,1.-earShade,0.);
}
// Use the lock's surface coordinates, never screen-space speckle. Fine strands
// taper away below the footprint of a pixel while the broad groom stays visible.
vec3 groom(vec3 base,vec2 st,float strength){
 float u=st.x,t=st.y;
 float rails=u+.026*sin(5.0*t+5.1*u);
 float fade=1.-s(.55,1.4,fwidth(rails)*38.);
 float ribbons=.025*cos(6.283*(7.*rails+.15*t))
       +.016*sin(6.283*(17.*rails+.085*sin(8.*t)))
       +.018*fade*cos(6.283*(38.*rails+.105*t));
 float sheen=.025*s(.34,.83,t);
 return base*(1.+(ribbons+sheen)*strength);
}
void main(){
 float k=paint.w;
 float silverMix=r(0.,1.,head.w);
 vec3 n=normalize(N),c=paint.rgb;
 if(k==-2.){
  vec2 uv=coord; vec2 u=(uv-.5)*vec2(frame.x/frame.y,1.);
  float ray=u.x-.48*u.y;
  vec3 day=mix(vec3(1.,.840,.593),vec3(1.,.94,.812),uv.y);
  day+=.052*cloud((u+vec2(.16,.08))*vec2(1.7,2.));
  float edge=s(.43,1.21,length(u*vec2(.94,1.15)));
  float blinds=.46*r(-.67,-.52,ray)+.55*s(.39,.52,ray)+.28*s(.7,.75,ray);
  float crossbar=r(.032,.079,abs(u.y+u.x*.15-.18))+.7*r(.022,.068,abs(ray+.35));
  day-=vec3(.042,.11,.112)*(edge*.68+blinds+.49*crossbar);
  day+=vec3(.016,.036,.019)*s(-.64,-.55,ray)*r(-.55,-.18,ray);
  vec3 night=mix(vec3(.085,.124,.204),vec3(.188,.232,.316),uv.y)+vec3(.09,.08,.075)*cloud(u*2.5)-.041*blinds-.026*crossbar;
  // Soft light through the window. Particles are kept to the edges of the desk.
  day=mix(day,vec3(.998,.759,.574),.21*r(.04,.29,uv.y));
  day+=vec3(.018,.032,.043)*s(.51,.99,uv.y);
  night+=vec3(.04,.073,.102)*cloud((u-vec2(.29,.31))/.37);
  vec2 v=u*5.1+vec2(.055,.078)*frame.z;
  vec2 ij=floor(v);
  float seed=fract(52.982*fract(dot(ij,vec2(.06711056,.00583715))));
  vec2 dd=fract(v)-.5-.28*vec2(cos(seed*76.+.29*frame.z),sin(seed*35.));
  float dust=r(.005,.022+.032*seed*seed,length(dd))*(.53+.4*sin(seed*67.+frame.z*1.45));
  dust*=s(.09,.39,length(u))*s(.24,.67,uv.y);
  color=vec4(mix(day,night,frame.w)+grain(gl_FragCoord.xy)*.013+dust*vec3(.39,.36,.28),1.);return;
 }
 if(k==-1.||k==1.){color=vec4(c,1.);return;}
 if(k==2.){float a=length(coord*2.-1.);color=vec4(c,arg.x*pow(max(0.,1.-a*a),arg.y));return;}
 if(k==3.){ // Breed-specific silver coat; the other palettes keep their original paint.
  if(silverMix>=1.)c=silverFace(p,n);
  else {
   float x=abs(p.x),y=p.y,z=p.z;
   float front=s(-.06,.43,z);
   float rim=y+.21+.21*cos(x*2.15)+.035*cos(x*5.5);
   c=mix(iced,slate,s(.03,1.45,y)*.88);
   c=mix(c,mix(iced,milk,.22),r(-.36,.33,y)*.74);
   // Draw the fur flow in local coordinates, so it stays attached while turning.
   float flow=x*(1.-.26*y)+.058*y*y;
   float tuft=.005*sin(96.*flow+.72*sin(y*10.))+.0031*cos(211.*flow-y*15.);
   y+=tuft;
   x+=.008*sin(89.*y-6.*x)*r(0.,.35,y);
   float t=y-.42;
   float stripes=max(stripe(x-.154-.161*t+tuft,.061+t,.013+.122*s(0.,.81,t)),stripe(x-.511-.297*t+tuft,t-.07,.01+.117*s(.12,.68,t)));
   stripes=max(stripes,stripe(x-.89-.52*t,t-.18,.025+.085*s(.18,.51,t)));
   c=mix(c,graphite,stripes*.88);
   c=mix(c,graphite,.71*stripe(x-.38-.191*t+tuft,t-.342,.045*s(.345,.71,t)));
   c+=.048*max(0.,sin(flow*40.+1.3))*s(.48,.84,y)*stripes;
   c=mix(c,milk,.44*front*cloud((vec2(x,y)-vec2(.766,.508))/vec2(.215,.113)));
   float cheek=x-1.07;
   float lineA=y+.21-.37*cheek;
   float lineB=y+.47-.21*(cheek-.13);
   float bars=max(stripe(lineA,cheek,.008+.16*max(cheek,0.)),stripe(lineB,cheek-.09,.006+.17*max(cheek-.09,0.)));
   c=mix(c,graphite,bars*.88);
   c=mix(c,iced,.3*s(1.61,1.998,x));
   float chin=y+.696+.061*cos(x*4.55)-.145*s(.7,1.34,x)+tuft*1.7;
   float mask=r(-.025,.025,chin);
   float bridge=.061+.147*r(-.09,.27,y)+.31*r(-.41,-.22,y)+tuft*.83;
   mask=max(mask,front*r(bridge-.02,bridge+.02,x)*r(.08,.44,y));
   float muzzle=oval(vec2(x,y),vec2(.28,-.584),vec2(.543,.374));
   mask=max(mask,r(.96,1.04,muzzle)*front);
   c=mix(c,milk,mask);
   vec2 blush=vec2(x,y)-vec2(1.056,-.512);
   c=mix(c,vec3(1.,.525,.496),.89*front*cloud(blush/vec2(.304,.14)));
   c=mix(c,vec3(1.,.846,.735),.63*front*cloud(blush/vec2(.155,.082))*s(.27,.82,cos(61.*blush.x-29.*blush.y)));
   c+=.09*front*cloud((vec2(x,y)-vec2(.24,-.516))/vec2(.32,.096));
   c=mix(c,graphite,.36*s(.19,.86,y)*s(.82,1.29,x));
   float earOccl=cloud(vec2((x-1.04)/.54,(y-1.01)/.27))*.34;
   c=tint(c,n,1.-earOccl,0.);
   c=mix(c,vec3(.267,.206,.289),.44*r(-1.28,-1.17,y));
   c+=vec3(.09,.08,.05)*s(.74,.975,abs(dot(n,eye.xyz)))*s(.12,1.23,y);
   if(silverMix>0.)c=mix(c,silverFace(p,n),silverMix);
  }
 }else if(k==4.){ // iris. x/y look, opening, temper. No eye motion distorts the skull
  vec2 q=coord;
  float side=paint.x, look=paint.z;
  float radius=length(q*vec2(1.022,.995));
  if(silverMix>0.){
   vec2 almond=vec2(q.x,q.y+.135*side*q.x);
   radius=mix(radius,length(almond*vec2(1.26,1.51))+.052*abs(q.x*q.x*q.x),silverMix);
  }
  float d=.022;
  float top=mix(-.19+.22*(1.-q.x*q.x),1.02,arg.z) + side*q.x*arg.w*.53 - .56*arg.w;
  float bottom=mix(.03-.22*q.x*q.x,-1.,arg.z) + .055*arg.w;
  float closedCurve=mix(.06,-.16,look)+mix(-.48,.42,look)*q.x*q.x;
  top=mix(closedCurve+.07,top,s(.04,.4,arg.z));
  bottom=mix(closedCurve-.07,bottom,s(.04,.4,arg.z));
  float lid=s(.03,.388,arg.z);
  float lidWidth=.095*pow(sat(1.-sq(q.x/.995)),.51);
  top=mix(closedCurve+lidWidth,top,lid);
  bottom=mix(closedCurve-lidWidth,bottom,lid);
  if(radius>1.04||q.y>top+.043*lid||q.y<bottom-.034*lid) discard;
  vec2 gaze=arg.xy;
  vec2 v=q-gaze;
  float edge=length(q);
  vec3 glass,quietGlass;
  if(silverMix>0.){
   // A softer olive iris and one window reflection; brow and blinking stay as before.
   vec3 olive=mix(vec3(.244,.316,.179),vec3(.658,.704,.408),s(-.57,.68,-q.y));
   olive+=.045*sin(atan(v.y,v.x)*27.)*s(.68,.81,length(v));
   float quietPupil=length(v/vec2(.416+.134*paint.y,.547+.067*paint.y));
   quietGlass=mix(vec3(.092,.111,.099),olive,s(.973,1.034,quietPupil));
   quietGlass*=1.-.25*s(.24,.91,q.y);
   quietGlass=mix(quietGlass,vec3(.956,.945,.855),r(.112,.143,length(q-vec2(-.265,.389)-gaze*.25)));
  }
  if(silverMix<1.){
   vec3 iris=mix(dye(vec3(.095,.308,.335),vec3(.335,.178,.086),vec3(.155,.345,.611)),dye(vec3(.353,.826,.717),vec3(.99,.592,.136),vec3(.368,.812,.978)),s(-.6,.51,-q.y));
   iris=mix(iris,vec3(1.,.904,.473),s(.412,.94,-q.y)*.91);
   iris+=vec3(.08,.088,.026)*s(.59,.72,length(v))*sin(atan(v.y,v.x)*31.)*.38;
   iris+=vec3(.11,.115,.065)*r(.023,.068,abs(length(v)-.78))*r(-.6,-.24,v.y);
   vec3 pupil=mix(vec3(.054,.05,.126),vec3(.255,.154,.204),s(.02,.76,-q.y));
   float pupilD=length(v/vec2(.626+.209*paint.y,.764+.071*paint.y));
   glass=mix(pupil,iris,s(.987,1.027,pupilD));
   glass*=1.-.29*s(.29,.85,q.y);
   glass+=vec3(.12,.146,.178)*r(.67,.72,length((v-vec2(-.13,.51))*vec2(.98,1.65)));
   glass+=vec3(.14,.17,.134)*r(.6,.66,length((v-vec2(.16,-.665))*vec2(1.28,3.36)));
   glass=mix(glass,vec3(1.,.994,.941),r(.18,.202,length(q-vec2(-.299,.377)-gaze*.32)));
   glass=mix(glass,milk,r(.066,.091,length(q-vec2(-.05,.552)-gaze*.28)));
   glass=mix(glass,vec3(1.,.94,.78),r(.025,.05,length(q-vec2(.537,-.211)-gaze*.44)));
   // Four point catchlight and little prismatic reflections.
   vec2 star=abs(q-gaze*.59-vec2(.32,-.36));
   float aperture=1.-s(.44,.52,sqrt(star.x)+sqrt(.79*star.y));
   glass=mix(glass,vec3(1.,.98,.792),aperture*.93);
   glass+=vec3(.22,.174,.09)*cloud((q-gaze*.59-vec2(.32,-.36))/.189);
   glass+=vec3(.25,.19,.13)*r(.029,.051,length(q-vec2(-.399,-.613)));
   glass+=vec3(.245,.12,.093)*r(.039,.068,length(q-vec2(-.215,-.733)));
   glass+=vec3(.032,.062,.116)*cloud((q-vec2(-.09,.21))/.42);
  }
  if(silverMix>=1.)glass=quietGlass;
  else if(silverMix>0.)glass=mix(glass,quietGlass,silverMix);
  float eyeBorder=s(.874,.924,radius)+s(top-.118,top-.074,q.y)+r(bottom+.028,bottom+.068,q.y);
  c=mix(glass,vec3(.099,.087,.142),sat(eyeBorder+1.-s(.17,.44,arg.z)));
 }else if(k==5.){ // keyboard
  float ao=.59+.37*s(-.047,.061,p.y);
  for(int i=0;i<2;i++){
   vec3 v=world-paws[i].xyz;
   ao-=.55*cloud(v.xz/vec2(.345,.32))*r(.03,.89,-v.y);
  }
  c=tint(c,n,ao,.102);
  if(arg.x>=0.&&n.y>.65){
   vec2 q=vec2(-p.x,p.z)*arg.zy;
   float l=textureLod(atlas,(vec2(mod(arg.x,8.),floor(arg.x/8.))+.5+q)/8.,1.26).a;
   if(max(abs(q.x),abs(q.y))<.497)c=mix(c,mix(vec3(.212,.249,.296),milk,arg.w),l*.91);
  }
 }else if(k==6.){ // mittens and sleeves
  float u=coord.y;
  c=mix(slate,iced,s(.11,.66,u));
  c=mix(c,graphite,.66*(s(.29,.32,u)-s(.385,.406,u)+s(.485,.506,u)-s(.565,.60,u)));
  c=mix(c,milk,s(.687,.71,u));
  if(silverMix>0.){
   float bandA=s(.235,.30,u)*r(.37,.435,u);
   float bandB=s(.45,.515,u)*r(.57,.655,u);
   vec3 soft=mix(mix(vec3(.476,.509,.567),vec3(.704,.704,.722),s(.15,.72,u)),
         vec3(.362,.386,.443),.49*(bandA+bandB));
   c=mix(c,mix(soft,vec3(.928,.889,.803),s(.66,.738,u)),silverMix);
  }
  c=tint(c,n,.48+.52*s(.03,.66,u),0.);
 }else if(k==7.){
  float t=coord.y+.0029*cos(coord.x*214.-coord.y*12.);
  float rings=s(-.15,.07,cos(t*27.+.37*cos(coord.x*6.283)));
  c=mix(slate,graphite,.83*rings); c=mix(c,milk,s(.824,.842,t));
  if(silverMix>0.){
   float band=cos(t*23.4+.58*cos(coord.x*6.283)+.17*sin(t*23.));
   vec3 soft=mix(vec3(.603,.621,.671),vec3(.351,.377,.442),s(-.14,.43,band)*.72);
   c=mix(c,mix(soft,vec3(.761,.754,.744),s(.89,.995,t)*.63),silverMix);
  }
  c=tint(c,n,.64+.36*s(.12,.5,t),0.);
 }else if(k==8.){
  float low=s(-.34,.64,p.y);
  c=tint(mix(vec3(.906,.861,.8),milk,low),n,.51+.432*r(1.16,1.975,world.y)+.17*s(.84,1.14,abs(world.x-head.x)),0.);
  c*=1.-.28*r(1.22,1.84,length(world-head.xyz));
  if(arg.w==7.)c=groom(c,coord,1.);
 }else if(k==9.){
  float d=length(coord*2.-1.);
  color=vec4(c,arg.x*pow(sat(1.-d),2.32));return;
 }else if(k==10.){
  float inside=s(-.97,.59,p.y);
  vec3 lining=mix(mix(vec3(1.,.674,.565),vec3(.884,.356,.425),inside),
                  mix(vec3(.827,.647,.604),vec3(.635,.391,.420),inside),silverMix);
  c=tint(lining,n,1.,.0);
 }else if(k==12.){ // textured ribbon with double edge piping
  float dist=sin(coord.y*6.283);
  float seam=s(.63,.72,abs(dist))*r(.84,.92,abs(dist));
  vec3 velvet=mix(vec3(.017,.299,.332),vec3(.075,.68,.612),s(-1.,1.,dist));
  velvet=mix(velvet,vec3(.735,.944,.783),.55*seam*s(-.28,.08,cos(521.*coord.x)));
  velvet+=vec3(.058,.051,.038)*s(.87,.98,abs(dist));
  float ao=1.-.415*r(1.24,1.995,length(world-head.xyz));
  if(silverMix>0.){
   vec3 muted=mix(vec3(.122,.238,.232),vec3(.337,.475,.414),s(-1.,1.,dist));
   muted+=vec3(.12,.104,.062)*seam*s(-.28,.08,cos(521.*coord.x));
   velvet=mix(velvet,muted,silverMix);
  }
  c=tint(velvet,n,ao,.041);
 }else if(k==13.){ // crown and cheeks
  vec3 fleece=mix(mix(iced,milk,arg.x),
                  mix(vec3(.656,.665,.708),vec3(.947,.897,.811),arg.x),silverMix);
  c=tint(fleece,n,.96,0.);
  if(arg.w==7.)c=groom(c,coord,1.);
 }else if(k==14.){
  vec3 fleece=mix(mix(slate,iced,arg.x),
                  mix(vec3(.424,.455,.518),vec3(.744,.743,.745),arg.x),silverMix);
  c=tint(fleece,n,.89,.0);
  if(arg.w==7.)c=groom(c,coord,1.);
 }else if(k==11.){
  c=tint(c,n,.96,.45)+vec3(.18,.081,.002);
 }else{
  float ao=1.;
  if(arg.y>0.)ao-=arg.y*r(1.26,2.20,length(world-head.xyz));
  for(int i=0;i<2;i++)ao-=.26*arg.z*cloud((world.xy-paws[i].xy)/.44)*r(.06,1.33,paws[i].z-world.z);
  c=tint(c,n,ao,arg.x);
  if(arg.w>0.)c*=mix(vec3(.67,.6,.58),vec3(1.),s(1.14,1.905,length(world-head.xyz))*.83+.17);
 }
 color=vec4(c+grain(gl_FragCoord.xy)*.009,1.);
}`;
P.atlas=function(){
 const canvas=document.createElement('canvas');canvas.width=canvas.height=1024;
 const ctx=canvas.getContext('2d');ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='#fff';
 let i=0;for(let key of PawMotion.layout.values()){
   let t=key.label;const x=(i%8)*128+64,y=Math.floor(i/8)*128+64;
   const symbols={Backspace:'←',Enter:'✦',ShiftLeft:'↑',ShiftRight:'↑',Escape:'●',Space:'PAWSIDE',MetaLeft:'◆',Backslash:'/'};
   t=symbols[key.code]||t;
   let size=t.length===1?64:t.length<5?38:25;
   if(['Enter','Backspace'].includes(key.code))size=85;
   ctx.font='bold '+size+'px "DejaVu Sans","Arial",sans-serif';
   ctx.fillText(t,x,y+3,121);key.index=i++;
 }
 return canvas;
};
P.pack=g=>{
 const n=g.getAttribute('position'),a=g.getAttribute('normal'),u=g.getAttribute('uv');
 let v=g.buffer||(g.buffer=new Float32Array(n.count*8));
 for(let i=0;i<n.count;i++){let j=i*8;v[j]=n.getX(i);v[j+1]=n.getY(i);v[j+2]=n.getZ(i);v[j+3]=a.getX(i);v[j+4]=a.getY(i);v[j+5]=a.getZ(i);v[j+6]=u?.getX(i)||0;v[j+7]=u?.getY(i)||0}
 if(!g.ix)g.ix=g.index?new Uint32Array(g.index.array):Uint32Array.from({length:n.count},(_,i)=>i);
 return v;
};
})(globalThis.PAW={});

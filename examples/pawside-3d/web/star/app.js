(function(P,T){
 'use strict';
 const $=s=>document.getElementById(s),canvas=$('scene'),notice=$('notice');
 const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
 const coarse=window.matchMedia('(pointer: coarse)').matches;
 const clamp=PawMotion.clamp;
 const idleHint=coarse?'轻点鼻尖、摸摸头，拖动空白处转身':'敲键盘 · 点鼻尖 · 摸摸头 · 拖动空白处转视角';
 const inform=s=>{if($('hint').textContent!==s)$('hint').textContent=s};
 const pressed=(id,yes)=>$(id).setAttribute('aria-pressed',String(yes));
 const bind=(id,fn)=>$(id).addEventListener('click',e=>{fn();if(e.detail)canvas.focus({preventScroll:true})});
 let renderer;
 try{
 const atlas=P.atlas();
 renderer=new P.Renderer(canvas,atlas);
 const p=new P.Pet(),m=p.m,take=new P.Take(p);
 let t=0,last=-1,paused=false,available=true,playing=false,night=0,mini=false,w=0,h=0,dpr=1;
 let audio,master,enabled=false,buffers=new Map();
 function play(name,level){
  if(!enabled||!audio||audio.state!=='running')return;
  let buf=buffers.get(name);
  if(!buf){
   const a=P.sound(name);buf=audio.createBuffer(1,a.length,P.sampleRate);
   buf.copyToChannel(a,0);buffers.set(name,buf);
  }
  const voice=audio.createBufferSource(),gain=audio.createGain();
  voice.buffer=buf;gain.gain.value=level;voice.connect(gain).connect(master);voice.start();
 }
 const score=new P.Conductor(play);
 bind('sound',()=>{
  try{
   if(!audio){
    audio=new (window.AudioContext||window.webkitAudioContext)();
    master=audio.createGain();master.connect(audio.destination);
   }
   if(audio.state!=='running')audio.resume().catch(()=>pressed('sound',enabled=false));
   enabled=!enabled;pressed('sound',enabled);master.gain.setTargetAtTime(enabled?.93:0,audio.currentTime,.01);
   if(enabled)play('bell/987.77',.35);
  }catch(e){inform('当前环境无法播放声音，可继续无声体验。')}
 });
 const coats=['silver','orange','berry'];
 let focusOn=false,coat=0,snapAt=-100;
 try{const c=Number(window.localStorage.getItem('pawside.3d.starCoat'));if([0,1,2].includes(c))coat=c}catch{}
 p.coat=coat;
 function setSwatches(v){
  coats.forEach((id,i)=>pressed(id,i===Math.round(v)));
 }
 setSwatches(coat);
 const origin={yaw:.135,pitch:.33,zoom:1},view={...origin},goal={...origin};
 let drag=null,autoup=new Map(),burst=-50,prevGift=-50,lastDraw=-10,needsFrame=true;
 const moods=['curious','sweet','mellow'];
 const personalityKey='pawside.3d.starPersonality',quietKey='pawside.3d.starQuiet';
 const readSetting=key=>{try{return JSON.parse(window.localStorage.getItem(key))}catch{return null}};
 const writeSetting=(key,v)=>{try{window.localStorage.setItem(key,JSON.stringify(v))}catch{}};
 let personality=readSetting(personalityKey),quiet=readSetting(quietKey)===true;
 function syncAutonomy(){
  p.autonomous=!playing&&!focusOn&&!quiet&&!reduced.matches;
  p.buddy=p.autonomous;
  if(!p.autonomous)burst=-50;
 }
 function syncPersonality(){
  if(!moods.includes(personality))personality='curious';
  p.personality=personality;
  for(const id of moods)pressed(id,personality===id);
  pressed('quiet',quiet);
  syncAutonomy();
  needsFrame=true;
 }
 for(const id of moods)bind(id,()=>{
  live();personality=id;writeSetting(personalityKey,id);syncPersonality();
 });
 bind('quiet',()=>{
  live();quiet=!quiet;writeSetting(quietKey,quiet);syncPersonality();
 });
 window.addEventListener('storage',e=>{
  if(e.key===personalityKey||e.key===null)personality=readSetting(personalityKey);
  if(e.key===quietKey||e.key===null)quiet=readSetting(quietKey)===true;
  syncPersonality();
 });
 reduced.addEventListener?.('change',syncPersonality);
 syncPersonality();
 function release(){
  for(const code of [...m.held.keys()])m.up(code,t);
  m.setButtons(0,t);autoup.clear();drag=null;
 }
 function mode(flag){
  playing=flag;syncAutonomy();pressed('play',flag);
  $('play').querySelector('span').textContent=flag?'结束演示':'看演示';
  if(!flag)$('play').querySelector('i').style.transform='scaleX(0)';
  burst=-50;needsFrame=true;
 }
 function show(){
  release();t=0;prevGift=-50;lastDraw=-10;
  take.reset();take.lockLight=false;take.lockCoat=false;score.reset();mode(true);
  last=-1;
 }
 function live(){
  if(playing){
   Object.assign(goal,view);
   release();mode(false);p.cancelStar(t);p.guestAt=-50;
   m.mouseUntil=t;m.rageUntil=t;m.huntUntil=t;m.tailUntil=t;
   p.sneezeAt=-50;
  }
  needsFrame=true;
 }
 function popStar(automatic=false){
  p.star(t,automatic);prevGift=t;burst=-50;
 }
 function cancelStar(){
  const age=t-p.starAt;
  if(age>=0&&age<5.07)p.cancelStar(t);
  p.guestAt=-50;
  burst=-50;
 }
 function down(code,repeat=false){
  live();
  if(!repeat&&!m.held.has(code)){
   if(code==='Enter')popStar();
   else cancelStar();
  }
  m.down(code,t,repeat);
  if(!repeat&&code.startsWith('Key')&&m.kps>=6.4)burst=t;
 }
 function tap(code,duration=.09){
  down(code);autoup.set(code,t+duration);
 }
 function pet(side=.6){live();cancelStar();p.touch(t,side)}
 bind('play',()=>playing?live():show());
 bind('star',()=>tap('Enter'));
 bind('erase',()=>tap('Backspace',.98));
 bind('pat',()=>pet());
 bind('visit',()=>{live();cancelStar();p.visit(t)});
 for(const [n,id] of coats.entries())bind(id,()=>{
  live();coat=n;setSwatches(coat);
  try{window.localStorage.setItem('pawside.3d.starCoat',String(coat))}catch{}
 });
 bind('photo',()=>{
  const old=[canvas.width,canvas.height];
  try {
   canvas.width=canvas.height=1536;
   renderer.draw(p.draw(t,1536,1536,{...view,zoom:Math.min(1,view.zoom),cutout:true}));
   const save=document.createElement('a');
   save.download='Pawside-'+coats[Math.round(p.coat)]+'.png';
   save.href=canvas.toDataURL('image/png');save.click();snapAt=t;
  }finally{
   canvas.width=old[0];canvas.height=old[1];needsFrame=true;
   renderer.draw(p.draw(t,w,h,{...view,zoom:view.zoom*(mini?1:fit),mini,offsetY:offset,offsetX:shift,size}));
  }
 });
 bind('theme',()=>{
  take.lockLight=true;night=p.dark>.5?1:0;
  night=1-night;pressed('theme',!!night);
  document.body.classList.toggle('night',!!night);needsFrame=true;
 });
 bind('mini',()=>{
  mini=!mini;pressed('mini',mini);resize();
 });
 bind('home',()=>{
  live();Object.assign(goal,origin);pressed('mini',mini=false);resize();
 });
 function normalized(e){return e.code==='NumpadEnter'?'Enter':e.code}
 window.addEventListener('keydown',e=>{
  const code=normalized(e);
  if(e.defaultPrevented||e.isComposing||e.ctrlKey||e.altKey||e.metaKey||code==='Tab'||!m.layout.has(code))return;
  if(e.target.tagName==='BUTTON'&&['Space','Enter'].includes(code))return;
  if(code==='Escape'){live();release();cancelStar();Object.assign(goal,origin);return}
  e.preventDefault();autoup.delete(code);down(code,e.repeat);
 });
 window.addEventListener('keyup',e=>{
  if(!playing){const code=normalized(e);m.up(code,t);autoup.delete(code);needsFrame=true}
 });
 const ray=new T.Raycaster(),plane=new T.Plane(new T.Vector3(0,1,0),-.338);
 function pick(e){
  const mx=e.clientX/w*2-1,my=1-e.clientY/h*2;
  const center=p.headAt.clone().project(p.cam);
  const dx=(mx-center.x)*(p.cam.right-p.cam.left)/2,dy=(my-center.y)*(p.cam.top-p.cam.bottom)/2;
  const x=clamp(dx*.48,-1,1),y=clamp(dy*.58,-1,1);
  const nose=new T.Vector3(0,-.403,1.36).applyMatrix4(p.face.h.matrixWorld).project(p.cam);
  const unit=(p.cam.top-p.cam.bottom)*.5;
  if(Math.hypot((mx-nose.x)*(p.cam.right-p.cam.left)/2,(my-nose.y)*unit)<.175)return {type:'nose',x,y};
  const pal=p.magic.friend.body;
  if(pal.visible){
   const pos=pal.position.clone().project(p.cam);
   if(Math.hypot((mx-pos.x)*(p.cam.right-p.cam.left)/2,(my-pos.y)*unit)<.48)return {type:'guest',x,y};
  }
  if((dx/1.73)**2+(dy/1.48)**2<=1||Math.abs(dx)<1.57&&dy>.97&&dy<2.09)return {type:'head',x,y};
  ray.setFromCamera(new T.Vector2(mx,my),p.cam);
  const pt=ray.ray.intersectPlane(plane,new T.Vector3());
  if(pt){
   const u=p.desk.mouse.position;
   if((pt.x-u.x)**2/.218+(pt.z-u.z)**2/.53<=1)return {type:'mouse',x,y};
   for(const [code,{key}] of p.desk.keys){
    if(Math.abs(pt.x-key.x)<key.width/2+.014&&Math.abs(pt.z-key.z)<.133)return {type:'key',code,x,y};
   }
  }
  return {type:'orbit',x,y};
 }
 canvas.addEventListener('pointerdown',e=>{
  if(!e.isPrimary||drag||e.button!==0||!w)return;
  const hit=pick(e);
  live();canvas.setPointerCapture(e.pointerId);canvas.focus({preventScroll:true});
  drag={...hit,id:e.pointerId,px:e.clientX,py:e.clientY,start:t,angle:view.yaw,pitch:view.pitch};
  if(hit.type==='head')pet(hit.x);
  if(hit.type==='nose'){cancelStar();p.sneeze(t)}
  if(hit.type==='guest'){cancelStar();p.visit(t)}
  if(hit.type==='key')down(hit.code);
  if(hit.type==='mouse'){cancelStar();m.moveMouse(0,0,t,true);m.setButtons(1,t)}
  canvas.style.cursor=hit.type==='orbit'?'grabbing':'pointer';
 });
 canvas.addEventListener('pointermove',e=>{
  if(!e.isPrimary||!w||playing||!available)return;
  if(!drag){
   const hit=pick(e);m.observeCursor(hit.x,hit.y,t);
   canvas.style.cursor=hit.type==='orbit'?'grab':'pointer';needsFrame=true;
   return;
  }
  if(e.pointerId!==drag.id)return;
  const dx=(e.clientX-drag.px)/Math.min(w,h),dy=(e.clientY-drag.py)/Math.min(w,h);
  if(drag.type==='orbit'){
   goal.yaw=clamp(drag.angle-dx*2.9,-.93,.93);
   goal.pitch=clamp(drag.pitch+dy*1.8,.16,.665);
  }else if(drag.type==='head'){
   drag.x=pick(e).x;pet(drag.x);
  }else if(drag.type==='mouse'){
   m.moveMouse(clamp(dx*6,-1,1),clamp(-dy*6,-1,1),t);
  }else if(drag.type==='key'){
   const hit=pick(e);
   if(hit.type==='key'&&hit.code!==drag.code){
    m.up(drag.code,t);drag.code=hit.code;down(hit.code);
   }
  }
  needsFrame=true;
 });
 function finish(e){
  if(!drag||e.pointerId!==drag.id)return;
  if(drag.type==='mouse')m.setButtons(0,t);
  if(drag.type==='key')m.up(drag.code,t);
  drag=null;canvas.style.cursor='grab';needsFrame=true;
 }
 for(const name of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(name,finish);
 canvas.addEventListener('pointerleave',()=>{if(!playing)m.leaveCursor(t)});
 canvas.addEventListener('wheel',e=>{
  if(e.ctrlKey||e.metaKey||!w)return;
  e.preventDefault();live();
  if(pick(e).type==='mouse')m.scroll(Math.sign(e.deltaY),t);
  else goal.zoom=clamp(goal.zoom*Math.exp(-e.deltaY*.00083),.72,1.17);
 },{passive:false});
 window.addEventListener('blur',()=>{if(!playing)release()});
 document.addEventListener('visibilitychange',()=>{
  paused=document.hidden;last=-1;
  if(!playing&&paused){release();m.leaveCursor(t)}
  if(master)master.gain.setTargetAtTime((!paused&&enabled)?.93:0,audio.currentTime,.01);
 });
 canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();available=false;notice.hidden=false;notice.textContent='画面暂停，正在恢复…'});
 canvas.addEventListener('webglcontextrestored',()=>{
  renderer=new P.Renderer(canvas,atlas);last=-1;available=needsFrame=true;notice.hidden=true;
 });
 let fit=1,offset=0,shift=0,size=240;
 function resize(){
  w=Math.max(canvas.clientWidth,1);h=Math.max(canvas.clientHeight,1);
  dpr=Math.min(window.devicePixelRatio||1,2,Math.sqrt(2750000/(w*h)));
  canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
  const flat=h<=510&&w>h;
  // Fit between the last row of controls and the hint; on phones this
  // includes the personality selector, on wide screens all share one row.
  const top=flat?0:Math.max(document.querySelector('header').getBoundingClientRect().bottom,
    $('company').getBoundingClientRect?.().bottom||0,$('skins').getBoundingClientRect?.().bottom||0)-4;
  const bottom=h-document.querySelector('footer').getBoundingClientRect().top-2;
  const avail=Math.max(h*.45,h-top-bottom);
  const left=flat?($('company').getBoundingClientRect?.().right||0)+8:0;
  const right=flat?w-($('skins').getBoundingClientRect?.().left??w)+8:0;
  const width=Math.max(1,w-left-right);
  fit=Math.max(7.394,7.53*h/w)/Math.max(7.394*h/avail,7.53*h/width);
  offset=(top-bottom)/(2*h);shift=(left-right)/(2*w);size=240;needsFrame=true;
  $('compare').hidden=!mini;
  if(mini){
   const row=flat||width>=555||width>avail*1.1;
   size=Math.min(240,row?width*.416:width*.83,row?avail-35:(avail-58)/2);
   size=Math.max(48,size);
   const gapX=row?Math.min(width*.234,size*.73):0;
   const gapY=row?0:(size+31)*.5;
   const mid=h*.5+offset*h-11;
   for(const [id,sign] of [['prior',-1],['current',1]]){
    const el=$(id);el.style.width=el.style.height=size+'px';
    el.style.left=(w*(.5+shift)+sign*gapX)+'px';el.style.top=(mid+sign*gapY)+'px';
   }
   offset=(mid+gapY)/h-.5;shift+=gapX/w;
  }
 }
 window.addEventListener('resize',resize);resize();
 function announce(){
  let msg=idleHint;
  if(t-snapAt<1.68)msg='正在保存透明照片';
  else if(playing)msg=t<1.5?'轻敲一下，看看爪子落在哪里':t<3.85?'打字越快，耳朵就压得越低':t<4.96?'停下来，它会抬头看你':t<10.32?'按下回车，星星会落在哪里？':t<12.44?'长按退格，小猫也会着急':t<15.3?'按住小鼠标，左右拖一拖':t<17.56?'摸摸它的头，听听呼噜声':t<20.6?'星星碰到了鼻尖…':t<22.42?'天黑了，换上蓝莓色':'晚安，明天见';
  else if(t-p.sneezeAt<1.3)msg='阿嚏！';
  else if(t-p.guestAt<2.7)msg='星星想来碰个鼻子';
  else if(focusOn)msg='专注中 · 小猫会安静陪你';
  else if(t-p.starAt<5&&t<p.exitAt)msg='看看它能不能接住这颗星星';
  else if(t-p.patAt<1.45)msg=enabled?'呼噜呼噜…':'打开右上角的声音，可以听到呼噜声';
  else if(drag?.type==='orbit')msg='松手保留视角 · 按 Esc 复位';
  else if(quiet)msg='安静模式 · 小猫仍会回应你';
  else if(reduced.matches)msg='已减少动态效果 · 可手动互动';
  else if(mini)msg='桌宠尺寸对比 · 再点尺寸按钮恢复';
  else if(t-m.lastInput>1.2&&!p.idleAct&&t-m.lastInput<8)msg='放下键盘，它会自己找小星星玩';
  else if(p.dozing??(m.sleep>.65))msg='嘘，睡着了。轻轻敲个键试试';
  inform(msg);
 }
 function frame(ms){
  requestAnimationFrame(frame);
  if(!available||paused)return;
  const dt=last<0?0:Math.max(0,Math.min(.1,(ms-last)/1000));last=ms;t+=dt;
  let moving=Math.abs(p.dark-night)>.002||Math.abs(p.coat-coat)>.003;
  syncAutonomy();
  if(!playing)p.coat+=(coat-p.coat)*(1-Math.exp(-10*dt));
  p.dark+=(night-p.dark)*(1-Math.exp(-10*dt));
  if(playing){
   take.update(t);Object.assign(view,take.camera);
   setSwatches(p.coat);
   document.body.classList.toggle('night',p.dark>.5);
   pressed('theme',p.dark>.5);
   $('play').querySelector('i').style.transform='scaleX('+Math.min(1,t/P.duration)+')';
   if(t>=P.duration){release();mode(false);setSwatches(coat);Object.assign(goal,origin);prevGift=t-8}
  }else{
   document.body.classList.toggle('night',!!night);pressed('theme',!!night);
   for(let name of ['yaw','pitch','zoom']){
    moving=moving||Math.abs(view[name]-goal[name])>.0006;
    view[name]+=(goal[name]-view[name])*(1-Math.exp(-15*dt));
   }
   for(const [code,until] of autoup)if(t>=until){m.up(code,t);autoup.delete(code)}
   if(drag?.type==='head'&&t-p.patAt>.18)p.touch(t,drag.x);
   // A quiet pause after a fast run can trigger one reward per 20 seconds.
   if(p.autonomous&&t-burst>.93&&t-burst<1.28&&!m.held.size&&!drag&&t-prevGift>20)popStar(true);
   const cap=p.idleMoving?0:m.idleFrameRate(t);
   if(cap&&!moving&&!drag&&!needsFrame&&t-p.guestAt>3.4&&t-p.sneezeAt>1.5&&t-p.starAt>5.3&&t-lastDraw<1/cap-.003)return;
   p.simulate(t);
  }
  score.update(p,t);
  renderer.draw(p.draw(t,w,h,{...view,zoom:view.zoom*(mini?1:fit),mini,offsetY:offset,offsetX:shift,size}));
  announce();lastDraw=t;needsFrame=false;
 }
 P.mountFocus({host:$('focusHost'),onChange:state=>{
  focusOn=state.phase==='running';
  if(focusOn){live();cancelStar();burst=-50}
  syncAutonomy();
 },onFinish:()=>{focusOn=false;syncAutonomy();if(p.autonomous)popStar()}});
 // Start with the live companion. Only the explicit play button runs the score.
 mode(false);
 frame(performance.now());notice.hidden=true;
 }catch(err){
  console.error(err);notice.hidden=false;notice.textContent='小猫暂时无法显示。请用支持 WebGL 2 的 Chrome 或 Safari 打开。'+err.message;
 }
})(PAW,THREE);

'use strict';
// Integration tests for the workshop's actual controls, event handlers and pet.
// DOM, GL driver and Electron transport use local test doubles.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const vm = require('node:vm');
const source = f => fs.readFileSync(path.resolve(__dirname, '../web', f), 'utf8');

function workshop({mini = false, inline = false, unsupported = false, reduced = false, search = '',
    storage = new Map(), protocol = 'file:', width = 420, height = 288} = {}) {
  const ui = new Map(), nodes = [];
  let seconds = 1, paint, enabled, remote, rate;
  const element = tag => {
    const events = new Map(), classes = new Set(), children = [];
    const el = {
      tagName: tag.toUpperCase(), dataset: {}, style: {setProperty() {}}, lastChild: {}, children,
      classList: {toggle(k,v) { v ? classes.add(k) : classes.delete(k); }, contains:k => classes.has(k)},
      setAttribute(k,v) { this[k] = v; }, append(...els) { children.push(...els); },
      add() {}, replaceChildren() {}, remove() { this.removed = true; }, focus() {}, closest() {},
      addEventListener(k,f) { events.set(k,f); }, removeEventListener(k) { events.delete(k); },
      event(k,e) { events.get(k)?.(e); }, getBoundingClientRect: () => ({width,height}),
      showModal() { this.open = true; }, close() { this.open = false; this.event('close'); },
      querySelector: tag => children.find(c => !c.removed && c.tagName === tag.toUpperCase()),
      getContext: () => ({fillText() {}}),
    };
    nodes.push(el);
    return el;
  };
  const html = source('index.html');
  for (const [,tag,attrs] of html.matchAll(/<(\w+)\b([^>]*)>/g)) {
    const el = element(tag), id = attrs.match(/\bid="([^"]+)"/)?.[1];
    if (id) ui.set('#'+id, el);
    for (const [,key,v] of attrs.matchAll(/data-([\w-]+)="([^"]*)"/g))
      el.dataset[key.replace(/-(\w)/g, (_,s) => s.toUpperCase())] = v;
  }
  function all(selector) {
    return selector.split(',').flatMap(part => {
      if (part.startsWith('#')) return [ui.get(part)];
      const [,attr,value] = part.match(/^\[data-([\w-]+)(?:=([\w-]+))?\]$/) || [];
      const key = attr?.replace(/-(\w)/g, (_,s) => s.toUpperCase());
      return nodes.filter(n => key in n.dataset && (!value || n.dataset[key] === value));
    });
  }
  const $ = selector => all(selector)[0];
  class Legacy {
    constructor() { this.mode = 'paper'; this.inspection = 'desk'; }
    select() {} skin() {} render() {} resize() {}
    setStyle(s) {this.mode=s;return true;} inspect(s) { this.inspection = s; }
  }
  const doc = Object.assign(element('document'), {
    body:element('body'), documentElement:element('html'), createElement:element,
    querySelector: $, querySelectorAll:all, currentScript:{src:inline?'':'studio.js'},
  });
  const win = Object.assign(element('window'), {
    document:doc, location:{search:mini?'?desktop=1':search,protocol}, devicePixelRatio:1,
    ResizeObserver:class { observe(){} }, MutationObserver:class { observe(){} }, Option:class {},
    localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},
    console: {warn(...args) { if(!unsupported) console.warn(...args); }},
    matchMedia:query=>({matches:reduced && query.includes('prefers-reduced-motion')}), performance:{now:()=>seconds*1000}, URLSearchParams,
    PawDrawing:{StudioView:Legacy,portrait(){}}, Paw2D:{pet:{name:'银杏'},ready:Promise.resolve()},
    PawFrames:{createFrameLoop(callback, cap) {
      paint=callback;rate=cap; return {wake(){},setEnabled(v){enabled=v;}};
    }},
    pawDesktop:mini?{onInput(fn){remote=fn;}}:undefined,
  });
  win.window=win;
  const ctx=vm.createContext(win);
  for (const [,file] of html.matchAll(/<script src="([^"]+)"><\/script>/g)) {
    if (!/^(vendor\/three.min|motion|looks|reference|star\/.+|studio)\.js$/.test(file)) continue;
    if (file==='star/webgl.js') {
      win.PAW.Renderer=class {
        constructor() { if(unsupported)throw Error('no WebGL 2'); this.gl={getExtension:()=>null}; }
        draw(frame) { assert.ok(frame.params.every(Number.isFinite)); }
      };
    } else vm.runInContext(source(file),ctx,{filename:file});
  }
  return {win, doc, $, storage, review:win.pawReview, enabled:()=>enabled, remote, rate:()=>rate(),
    tick(dt=.02) { seconds+=dt; if(enabled)paint(); }};
}

test('star switches cleanly, plays and leaves the original appearance unchanged', () => {
  const {review, $, tick, enabled} = workshop();
  const before=review.state();
  $('#star-switch').onclick();
  assert.equal(review.state().starActive,true);
  const v=review.view, motion=v.pet.m;
  const step = motion.step.bind(motion);
  let count=0;
  motion.step=(...args)=>{count++;return step(...args);};
  tick(); assert.equal(count,1);
  $('[data-star-coat=2]').onclick();
  assert.equal(review.state().starCoat,2);
  $('[data-star-act=chase]').onclick();
  tick(.22);
  assert.ok(v.pet.starAt>0);
  assert.equal(motion.held.size,0);
  const center = v.pet.headAt.clone().project(v.pet.cam);
  assert.equal(v.hit(center.x,center.y),'head');
  $('#star-cinema').onclick();
  assert.equal(enabled(),false);
  const modal=$('#star-theater'), child=modal.querySelector('iframe');
  assert.equal(child.src,'star/index.html');
  modal.close();
  assert.ok(child.removed && enabled());
  $('#star-back').onclick();
  assert.ok(v.surface.removed);
  assert.equal(review.state().starActive,false);
  assert.deepEqual(review.state().appearance,before.appearance);
  assert.equal(review.state().renderStyle,before.renderStyle);
});

test('mini handles anonymous rhythm without key codes, privacy and explicit exit', () => {
  const {review,$,remote,tick}=workshop({mini:true});
  remote({type:'status',enabled:true});
  $('#star-mini').onclick();
  assert.equal($('#switch').textContent,'换毛色');
  $('#switch').onclick();
  assert.equal(review.state().starCoat,1);
  const {pet}=review.view;
  remote({type:'activity',level:3}); tick(.40);
  assert.equal(pet.m.mode,'anonymous');
  remote({type:'activity',level:3}); tick(.96);
  assert.ok(pet.starAt>0 && !pet.m.hits.length && !pet.m.contacts.size);
  remote({type:'privacy',on:true}); tick();
  remote({type:'down',code:'Enter'}); tick();
  assert.ok(review.state().protected && pet.starAt<0 && !pet.m.held.size);
  remote({type:'privacy',on:false});
  remote({type:'down',code:'Enter'}); tick();
  assert.ok(pet.starAt>0);
  remote({type:'reset'}); tick();
  assert.ok(!pet.m.held.size && pet.starAt<0);
  $('#star-mini').onclick();
  assert.equal(review.state().starActive,false);
  assert.equal($('#flat-canvas').hidden,false);
  assert.equal($('#switch').textContent,'换同桌');
});

test('offline builds hide the external scene, GL failure leaves original preview available', () => {
  const {$,review}=workshop({inline:true, unsupported:true});
  assert.equal($('#star-cinema').hidden,true);
  $('#star-switch').onclick();
  assert.equal(review.state().starActive,false);
  assert.equal($('#fail').hidden,false);
});

test('explicit local inputs work, and entering a sensitive field clears every key', () => {
  const {win,doc,review,$,tick}=workshop({inline:true});
  $('#star-switch').onclick();
  assert.equal($('#star-cinema').hidden,true);
  const {pet}=review.view;
  const target=$('#scene');
  win.event('keydown',{target,code:'Enter',preventDefault(){}});
  tick();
  assert.ok(pet.starAt>0 && pet.m.held.has('Enter'));
  doc.activeElement={closest:()=>true};
  doc.event('focusin',{});
  win.event('keydown',{target,code:'KeyA',preventDefault(){}});
  assert.ok(review.state().protected && pet.starAt<0 && !pet.m.hits.length && !pet.m.held.size);
  doc.activeElement=null;
  doc.event('focusin',{});
  $('[data-style=pixel]').onclick();
  assert.ok(!review.state().starActive && review.state().renderStyle==='pixel');
});

test('deep link, narrow canvas, camera toggle, reload and return to saved non-star style', () => {
  const {review,$,storage}=workshop({search:'?star=1',protocol:'https:',width:290,height:263});
  const star=review.view;
  assert.equal(review.state().starActive,true);
  assert.equal($('#flat-canvas').hidden && $('#volume-canvas').hidden,true);
  assert.equal(star.pet.back.visible,false);
  assert.ok($('#scene').children.includes(star.surface));
  $('#peek-face').onclick();
  assert.equal(star.inspection,'face');
  $('#peek-face').onclick();
  assert.equal(star.inspection,'desk');
  const q=star.pet.desk.keys.get('KeyJ').key;
  const pt=star.pet.headAt.clone().set(q.x,.338,q.z).project(star.pet.cam);
  assert.equal(star.hit(pt.x, pt.y),'KeyJ');
  $('[data-style=pixel]').onclick();
  $('#star-switch').onclick();
  $('[data-star-coat=1]').onclick();
  const later=workshop({storage});
  assert.equal(later.review.state().starCoat,1);
  assert.equal(later.$('#star-cinema').hidden,false);
  later.$('#star-back').onclick();
  assert.equal(later.review.state().renderStyle,'pixel');
  assert.equal(workshop({storage}).review.state().starActive,false);
});

test('no parent typing under the dialog, reference replay completes and releases controls', () => {
  const {win,review,$,tick}=workshop({search:'?star=1'});
  $('#star-cinema').onclick();
  $('#star-cinema').onclick();
  assert.equal($('#star-theater').children.length,1);
  win.event('keydown',{target:$('#scene'),code:'Enter',preventDefault(){}});
  assert.equal(review.view.pet.m.held.size,0);
  $('#star-theater').close();
  $('[data-act=reference]').onclick();
  tick(2.13);
  assert.equal(review.state().script,'reference');
  tick(15.2);
  const after=review.state();
  assert.ok(!after.script && !after.held.length && !after.buttons && after.kps===0);
  win.event('keydown',{target:$('#scene'),code:'Enter',preventDefault(){}});
  tick();
  assert.ok(review.view.pet.starAt>0);
});

test('star personality and quiet mode survive reload and follow another window', () => {
  const {review,$,storage}=workshop({search:'?star=1'});
  const mini=workshop({storage,mini:true});
  mini.$('#star-mini').onclick();
  assert.equal(review.view.pet.personality,'curious');
  assert.equal(review.view.pet.autonomous,true);
  $('[data-star-mood=sweet]').onclick();
  mini.win.event('storage',{key:'pawside.3d.starPersonality'});
  assert.equal(mini.review.view.pet.personality,'sweet');
  assert.equal(mini.$('[data-star-mood=sweet]')['aria-pressed'],'true');
  $('#star-quiet').onclick();
  mini.win.event('storage',{key:'pawside.3d.starQuiet'});
  assert.equal(mini.review.view.pet.autonomous,false);
  mini.remote({type:'activity',level:3}); mini.tick(.4);
  mini.remote({type:'activity',level:3}); mini.tick(.96);
  assert.ok(mini.review.view.pet.starAt<0);
  assert.equal(mini.review.view.pet.m.hits.length,0);
  const later=workshop({storage});
  assert.equal(later.review.view.pet.personality,'sweet');
  assert.equal(later.review.view.pet.autonomous,false);
  later.$('[data-star-act=chase]').onclick();
  assert.ok(later.review.view.pet.starAt>0);
  later.$('#star-quiet').onclick();
  assert.equal(later.review.view.pet.autonomous,true);
});

test('rehearsal, timer and reduced motion silence autonomous play, not manual controls', () => {
  const {review,$,tick,storage,win}=workshop({search:'?star=1'});
  const {pet}=review.view;
  $('[data-act=demo]').onclick();
  tick(.1);
  assert.equal(pet.autonomous,false);
  $('[data-act=demo]').onclick();
  tick();
  assert.equal(pet.autonomous,true);
  const timer='pawside.focus.v1';
  storage.set(timer,JSON.stringify({phase:'running',until:Date.now()+60000}));
  win.event('storage',{key:timer});
  assert.equal(pet.autonomous,false);
  storage.set(timer,JSON.stringify({phase:'running',until:Date.now()-1}));
  win.event('storage',{key:timer});
  tick();
  assert.equal(pet.autonomous,true);
  const reduced=workshop({reduced:true,search:'?star=1'});
  assert.equal(reduced.review.view.pet.autonomous,false);
  reduced.$('[data-star-act=visit]').onclick();
  assert.ok(reduced.review.view.pet.guestAt>0);
});

test('window blur releases holds without starting over; idle action has priority in frame loop', () => {
  const {win,doc,review,$,tick,rate}=workshop({search:'?star=1'});
  const {pet}=review.view;
  const time=pet.m.lastInput;
  tick(.41); win.event('blur');
  assert.equal(pet.m.lastInput,time);
  win.event('keydown',{target:$('#scene'),code:'KeyJ',preventDefault(){}});
  tick(.1); win.event('blur');
  assert.equal(pet.m.held.size,0);
  doc.hidden=true; doc.event('visibilitychange');
  doc.hidden=false; doc.event('visibilitychange');
  for (let j=0;j<60 && !pet.idleMoving;j++) tick(.1);
  assert.ok(pet.idleMoving && pet.idleAct && pet.idleLabel);
  assert.equal($('#state').textContent, pet.idleLabel);
  assert.ok(pet.m.idleFrameRate(pet.m.t)>0);
  assert.equal(rate(),0);
  const act = pet.idleAct;
  win.event('blur');tick();
  assert.equal(pet.idleAct, act);
  $('#star-quiet').onclick(); tick();
  assert.equal(pet.autonomous,false);
  assert.ok(!pet.idleAct);
});

// Load the immersive entry in document order, with the actual Pet, Motion,
// score and control handlers. Only browser/GL and timer callbacks are mocked.
function immersive(storage=new Map()){
  let draw,stamp=0,pet,focus;
  const nodes=new Map();
  function el(id){
    if(nodes.has(id))return nodes.get(id);
    const n={style:{},classList:{toggle(){}},clientWidth:390,clientHeight:844,
      addEventListener(k,fn){this[k]=fn;},setAttribute(k,v){this[k]=v;},focus(){},
      getBoundingClientRect:()=>({bottom:144,top:737}),
      querySelector:sel=>el(id+sel),getContext:()=>({fillText(){}})};
    nodes.set(id,n);return n;
  }
  const html=source('star/index.html');
  const ids=new Set(Array.from(html.matchAll(/ id="([^"]+)"/g),m=>m[1]));
  const win=Object.assign(el('window'),{
    console,performance:{now:()=>stamp},requestAnimationFrame(fn){draw=fn;},
    localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},
    matchMedia:()=>({matches:false}),
    document:Object.assign(el('document'),{
      getElementById:id=>ids.has(id)?el(id):null,querySelector:el,body:el('body'),createElement:el
    })
  });
  win.window=win;
  const ctx=vm.createContext(win);
  for(const [,file] of html.matchAll(/<script src="([^"]+)"><\/script>/g)){
    if(file==='webgl.js')win.PAW.Renderer=class{draw(f){assert.ok(f.params.every(Number.isFinite));}};
    else if(file==='focus.js')win.PAW.mountFocus=handlers=>{focus=handlers};
    else vm.runInContext(source('star/'+file),ctx,{filename:file});
    if(file==='pet.js')win.PAW.Pet=class extends win.PAW.Pet{constructor(){super();pet=this;}};
  }
  assert.equal(el('notice').hidden,true,el('notice').textContent);
  return {pet,focus,el,click:id=>el(id).click({detail:1}),tick(){stamp+=50;draw(stamp);}};
}

test('immersive view starts live, uses saved temperament, and only plays demo on request', () => {
  const storage=new Map(), ui=immersive(storage);
  for (let j=0;j<15;j++)ui.tick();
  assert.equal(ui.pet.m.hitSerial,0);
  assert.equal(ui.el('play')['aria-pressed'],'false');
  assert.equal(ui.pet.autonomous,true);
  for(let j=0;j<110&&!ui.pet.idleMoving;j++)ui.tick();
  assert.ok(ui.pet.idleMoving && ui.pet.idleAct);
  assert.equal(ui.pet.m.hitSerial,0);
  ui.click('mellow');ui.click('quiet');ui.tick();
  const next=immersive(storage);
  assert.equal(next.pet.personality,'mellow');
  assert.equal(next.pet.autonomous,false);
  next.click('quiet');
  assert.equal(next.pet.autonomous,true);
  next.focus.onChange({phase:'running'});next.tick();
  assert.equal(next.pet.autonomous,false);
  next.focus.onChange({phase:'paused'});next.tick();
  assert.equal(next.pet.autonomous,true);
  next.click('play');next.tick();
  assert.equal(next.pet.autonomous,false);
  next.click('play');next.tick();
  assert.equal(next.pet.autonomous,true);
});

// These cases drive shipped event handlers and the 3D pose, not OS hooks,
// hardware presentation or native latency. Use synthetic input only.
function wakeWithFirstKey(pet, down, up, tick) {
  const { m } = pet;
  const { key, b } = pet.desk.keys.get('KeyJ');
  const before = m.hitSerial;
  down(false);
  assert.ok(m.held.has('KeyJ'));
  assert.equal(m.idleFrameRate(m.lastInput), 0, 'leave idle throttling on the first key');
  tick();
  assert.equal(pet.idleAct, '');
  assert.equal(pet.idleGoal, '');
  assert.equal(m.hitSerial, before + 1);
  down(true);
  for (let n = 0; n < 7; n++) tick();
  assert.equal(m.hitSerial, before + 1, 'repeat must not make a second strike');
  assert.ok(b.position.y < .23, 'the displayed key went down');
  const palm = pet.arms[key.side].palm.position;
  assert.ok(Math.hypot(palm.x - key.x, palm.z - key.z) < .06, 'same key and paw');
  for (let n = 0; n < 18; n++) tick();
  assert.ok(!pet.dozing && !pet.idleAct && m.held.has('KeyJ'));
  assert.equal(m.mode, 'slow');
  up();
  for (let n = 0; n < 10; n++) tick();
  assert.equal(m.held.size + m.contacts.size, 0, 'no stuck key after release');
  assert.ok(b.position.y > .26);
}

for (const state of ['idle', 'nap', 'quiet sleep']) {
  test('studio first strike from ' + state + ' (simulated controls)', () => {
    const { win, review, $, tick } = workshop({ search: '?star=1' });
    const { pet } = review.view;
    // Fixed seed, normal game selection and sleep clocks. No forced actions.
    pet.director = new win.PAW.IdleDirector(73);
    if (state === 'quiet sleep') $('#star-quiet').onclick();
    if (state === 'nap') $('[data-star-mood=mellow]').onclick();
    if (state === 'idle') {
      for (let i = 0; i < 24; ++i) tick(.1);
      assert.ok(!pet.idleAct && !pet.dozing);
    } else {
      for (let i = 0; i < 750 && pet.lastSleep < .99; ++i) tick(.1);
      assert.ok(pet.lastSleep >= .99 && pet.dozing);
      assert.equal(pet.idleAct, state === 'nap' ? 'nap' : '');
    }
    assert.ok(pet.m.idleFrameRate(pet.m.t) > 0);
    const event = { target: $('#scene'), code: 'KeyJ', preventDefault() {} };
    wakeWithFirstKey(pet, repeat => win.event('keydown', { ...event, repeat }),
      () => win.event('keyup', event), tick);
  });
}

test('mini sleep wakes on anonymous activity without inventing key data (mock IPC)', () => {
  const { remote, review, $, tick } = workshop({ mini: true });
  remote({ type: 'status', enabled: true });
  $('#star-mini').onclick();
  $('#star-quiet').onclick();
  const { pet } = review.view;
  for (let n = 0; n < 350 && pet.lastSleep < .99; ++n) tick(.1);
  assert.ok(pet.dozing && pet.lastSleep >= .99);
  remote({ type: 'activity', level: 1 });
  tick();
  assert.equal(pet.m.mode, 'anonymous');
  for (let n = 0; n < 20; ++n) tick();
  assert.ok(!pet.dozing && pet.anon > .5);
  assert.equal(pet.m.hitSerial + pet.m.hits.length + pet.m.contacts.size + pet.m.held.size, 0);
  assert.equal($('#speed').textContent, '—');
  remote({ type: 'privacy', on: true });
  remote({ type: 'activity', level: 3 });
  tick();
  assert.ok(review.state().protected && !pet.anon && !pet.m.held.size);
});

test('immersive quick tap between frames still lands once after quiet sleep (simulated controls)', () => {
  const ui = immersive(), { pet } = ui, m = pet.m;
  ui.click('quiet');
  for (let i = 0; i < 400 && pet.lastSleep < .99; ++i) ui.tick();
  assert.ok(pet.dozing && pet.lastSleep >= .99);
  const event = { code: 'KeyJ', target: { tagName: 'CANVAS' }, preventDefault() {} };
  const w = ui.el('window'), { key, b } = pet.desk.keys.get('KeyJ');
  w.keydown(event);
  w.keyup(event);
  assert.equal(m.held.size, 0);
  let landed = false;
  for (let n = 0; n < 12; ++n) {
    ui.tick();
    const palm = pet.arms[key.side].palm.position;
    if (b.position.y < .23 && Math.hypot(palm.x - key.x, palm.z - key.z) < .06)
      landed = true;
  }
  assert.ok(landed && !pet.dozing);
  assert.equal(m.hitSerial, 1);
  assert.equal(m.contacts.size, 0);
});

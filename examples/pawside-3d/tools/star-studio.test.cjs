'use strict';
// Integration tests for the workshop's actual controls, event handlers and pet.
// DOM, GL driver and Electron transport use local test doubles.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const vm = require('node:vm');
const source = f => fs.readFileSync(path.resolve(__dirname, '../web', f), 'utf8');

function workshop({mini = false, inline = false, unsupported = false, search = '',
    storage = new Map(), protocol = 'file:', width = 420, height = 288} = {}) {
  const ui = new Map(), nodes = [];
  let seconds = 1, paint, enabled, remote;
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
    matchMedia:()=>({matches:false}), performance:{now:()=>seconds*1000}, URLSearchParams,
    PawDrawing:{StudioView:Legacy,portrait(){}}, Paw2D:{pet:{name:'银杏'},ready:Promise.resolve()},
    PawFrames:{createFrameLoop(callback) {
      paint=callback; return {wake(){},setEnabled(v){enabled=v;}};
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
  return {win, doc, $, storage, review:win.pawReview, enabled:()=>enabled, remote,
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

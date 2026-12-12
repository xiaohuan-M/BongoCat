// Run with node --test features/focus.test.cjs. No DOM or clock dependency.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const assert = require('node:assert/strict');
const source = fs.readFileSync(path.join(__dirname, '../web/star/focus.js'), 'utf8');
const key = 'pawside.focus.v1';

function setup({ at = new Date(2026, 0, 1, 14).getTime(), disabled = false, lang = 'zh-CN' } = {}) {
  let now = at, root, instance;
  const timers = new Map(), stored = new Map(), changes = [], finished = [];
  class El {
    constructor() {
      this.attrs = {}; this.dataset = {}; this.style = {}; this.events = {};
      this.nodes = {}; this.children = [];
    }
    set innerHTML(value) {
      this.querySelector('.ps-focus-panel').hidden = /<section hidden/.test(value);
      this.querySelector('.ps-focus-choices').children =
        Array.from(value.matchAll(/<button type="button" aria-label="\d+ /g), () => new El());
    }
    appendChild(el) { root = el; }
    remove() {}
    focus() {}
    blur() {}
    contains() { return false; }
    querySelector(name) { return this.nodes[name] ??= new El(); }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    addEventListener(k, f) { this.events[k] = f; }
    removeEventListener(k) { delete this.events[k]; }
    fire(k, e = {}) { this.events[k]?.(e); }
    click() { this.fire('click', {detail: 1}); }
  }
  const document = Object.assign(new El(), {createElement: () => new El(), documentElement: {lang}});
  const window = Object.assign(new El(), {localStorage: {
    getItem(k) { if (disabled) throw Error('disabled'); return stored.get(k); },
    setItem(k, v) { if (disabled) throw Error('disabled'); stored.set(k, v); }
  }});
  const context = { PAW: {}, window, document, Date: class extends Date { static now() { return now; } },
    setTimeout(cb, delay) { timers.set(cb, now + delay); return cb; }, clearTimeout(cb) { timers.delete(cb); } };
  vm.runInNewContext(source, context);
  const mount = () => {
    instance?.destroy();
    instance = context.PAW.mountFocus({host:new El(), onChange:s=>changes.push(s), onFinish:s=>finished.push(s)});
  };
  mount();
  function advance(ms) {
    now += ms; // Deliver overdue events once, as after a sleeping laptop wakes.
    for (const [cb, deadline] of [...timers]) if (deadline <= now && timers.delete(cb)) cb();
  }
  const get = name => root.querySelector('.ps-focus-' + name);
  const click = name => get(name).click();
  return { advance, mount, stored, get, click, changes, finished, window, document, timers,
    state: () => instance.snapshot(), destroy: () => instance.destroy() };
}

test('select, start, pause and resume after remount; natural completion grants exactly one star', () => {
  const t = setup();
  assert.equal(t.state().minutes, 25);
  t.click('trigger');
  assert.equal(t.get('choices').children.length, 4);
  t.get('choices').children[0].click();
  t.click('start');
  assert.equal(t.get('panel').hidden, true);
  assert.equal(t.get('trigger span').textContent, '05:00');
  t.advance(23345);
  assert.equal(t.get('trigger span').textContent, '04:37');
  t.click('trigger'); t.click('start');
  assert.equal(t.state().leftMs, 276655);
  t.advance(80000); t.mount();
  assert.equal(t.state().phase, 'paused');
  assert.equal(t.state().leftMs, 276655);
  t.click('trigger'); t.click('start');
  t.advance(276657);
  assert.equal(t.state().phase, 'done');
  assert.equal(t.state().todayMinutes, 5);
  assert.equal(t.state().todayCount, 1);
  assert.equal(t.get('toast').textContent, '收获一颗星，伸个懒腰吧。');
  t.advance(6800);
  assert.equal(t.get('toast').textContent, '');
  t.mount(); t.window.fire('pageshow');
  assert.equal(t.finished.length, 1);
  t.click('trigger'); t.click('stop');
  assert.equal(t.state().phase, 'idle');
  t.destroy();
  assert.equal(t.timers.size, 0);
  assert.equal(Object.keys(t.document.events).length, 0);
});

test('background timer resumes from an absolute deadline, with no per-second state callbacks', () => {
  const t = setup();
  t.click('trigger'); t.click('start');
  t.advance(2015); t.advance(3918);
  assert.equal(t.changes.length, 2);
  t.mount(); assert.equal(t.state().leftMs, 25 * 60000 - 5933);
  t.document.hidden = true; t.document.fire('visibilitychange');
  t.advance(1600000);
  assert.equal(t.finished.length, 0);
  t.document.hidden = false; t.document.fire('visibilitychange');
  t.document.fire('visibilitychange');
  assert.equal(t.finished.length, 1);
  assert.equal(t.finished[0].todayMinutes, 25);
});

test('manual stop, disabled storage, keyboard and pointer dismissal, optional English', () => {
  const t = setup({disabled:true, lang:'en'});
  t.click('trigger');
  assert.equal(t.get('start').textContent, 'Start');
  let stopped = false;
  t.document.fire('keydown', {key:'Escape',stopPropagation(){stopped=true;},preventDefault(){}});
  assert.equal(stopped, true);
  assert.equal(t.get('panel').hidden, true);
  t.click('trigger'); t.document.fire('pointerdown');
  assert.equal(t.get('panel').hidden, true);
  t.click('trigger'); t.click('start'); t.advance(4000);
  t.click('trigger'); t.click('stop'); t.advance(2500000);
  assert.equal(t.state().phase, 'idle');
  assert.equal(t.finished.length, 0);
  assert.equal(t.state().todayMinutes, 0);
  assert.equal(t.stored.size, 0);
});

test('cross-midnight completion, multitab reset, malformed persisted data', () => {
  const t = setup({at:new Date(2026, 0, 1, 23, 50).getTime()});
  t.click('trigger'); t.click('start');
  t.advance(25 * 60000 + 2);
  assert.equal(t.state().todayMinutes, 25);
  t.advance(86400000);
  t.click('trigger');
  assert.equal(t.state().todayMinutes, 0);
  t.stored.set(key, '{oops'); t.window.fire('storage', {key});
  assert.equal(t.state().phase, 'idle');
  t.stored.set(key, JSON.stringify({minutes: -4, phase: 'oops'}));
  t.mount(); assert.equal(t.state().minutes, 25);
});

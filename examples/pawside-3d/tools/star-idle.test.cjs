'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
global.THREE = require('../web/vendor/three.min.js');
const { Motion } = global.PawMotion = require('../web/motion.js');
for (const file of ['paint', 'idle', 'pet', 'sound']) require('../web/star/' + file + '.js');
const { IdleDirector, Pet, Conductor, atlas, idleNames } = global.PAW;
global.document = { createElement: () => ({ getContext: () => ({ fillText() {} }) }) };
try { atlas(); } finally { delete global.document; }

function player(personality) {
  return { m: new Motion(), personality, autonomous: true, buddy: true,
    starAt: -100, patAt: -100, sneezeAt: -100, guestAt: -100 };
}

function trace(personality, fps, seconds, seed = 73) {
  const state = player(personality), director = new IdleDirector(seed);
  const history = [], played = [];
  let serial = 0;
  for (let i = 0; i <= seconds * fps; ++i) {
    const pose = director.update(state, i / fps);
    assert.ok(pose.pos.every(Number.isFinite));
    if (state.idleSerial === serial) continue;
    assert.equal(state.idleSerial, ++serial);
    history.push(state.idleAct);
    if (state.idleAct === 'nap') continue;
    assert.ok(!played.slice(-3).includes(state.idleAct), state.idleAct);
    played.push(state.idleAct);
  }
  return { history, played };
}

test('a half hour per personality has different pacing, natural wakeups and no recent repeats', () => {
  const sessions = ['curious', 'sweet', 'mellow'].map(mood => trace(mood, 20, 1800));
  for (const { history } of sessions) {
    const nap = history.indexOf('nap');
    assert.ok(nap > 0 && nap + 1 < history.length);
    assert.notEqual(history[nap + 1], 'nap');
  }
  const [a, b, c] = sessions.map(s => s.played.length);
  assert.ok(a > b && b > c);
  assert.deepEqual(new Set(sessions.flatMap(s => s.history)), new Set(idleNames));
});

test('frame rate changes and background pauses do not reshuffle the next games', () => {
  const sequence = fps => trace('curious', fps, 150).history.slice(0, 9);
  assert.deepEqual(sequence(15), sequence(60));
  const state = player('sweet'), director = new IdleDirector(5);
  for (let i = 0; i <= 120; ++i) director.update(state, i / 20);
  const { idleAct, idleTime } = state;
  assert.ok(idleAct);
  director.update(state, 3600);
  assert.equal(state.idleAct, idleAct);
  assert.equal(state.idleTime, idleTime);
  director.reset(3600);
  for (let i = 0; i <= 120; ++i) director.update(state, 3600 + i / 20);
  assert.ok(state.idleAct && state.idleAct !== idleAct);
});

test('recent petting favours affection without bypassing the recent game exclusion', () => {
  const state = player('curious'), director = new IdleDirector(6);
  director.name = state.personality;
  function count(patAt) {
    state.patAt = patAt;
    let affectionate = 0;
    for (let i = 0; i < 100; ++i) {
      director.rand = () => (i + .5) / 100;
      const action = director.choose(state, 6);
      if (['snuggle', 'cradle'].includes(action)) ++affectionate;
    }
    return affectionate;
  }
  assert.ok(count(1) > count(-100));
  director.recent = ['snuggle', 'cradle'];
  assert.equal(count(1), 0);
});

test('both mirrored duets land on five visual keys with five notes and never send input', () => {
  for (const seed of [73, 7]) {
    const pet = new Pet({ seed }), notes = [], caps = new Set();
    const audio = new Conductor(name => notes.push(name));
    for (let n = 0; n <= 12 * 30; ++n) {
      const t = n / 30;
      pet.simulate(t);
      audio.update(pet, t);
      assert.equal(pet.m.lastInput, 0);
      assert.equal(pet.m.hits.length + pet.m.held.size + pet.m.contacts.size, 0);
      for (const [code, { key, b }] of pet.desk.keys) {
        if (.271 - b.position.y < .047) continue;
        caps.add(code);
        const actors = [pet.magic.friend.body, ...pet.arms.map(arm => arm.palm)];
        assert.ok(actors.some(({ position: p }) => Math.hypot(p.x - key.x, p.z - key.z) < .06));
      }
    }
    assert.equal(caps.size, 5);
    assert.equal(notes.filter(name => name.startsWith('tine/')).length, 5);
  }
});

test('typing takes control during peekaboo, held input blocks play and privacy hides the star', () => {
  const pet = new Pet({ seed: 2 });
  let frame = 0;
  while (frame < 600 && pet.idleTime < 1.3) pet.simulate(++frame / 60);
  assert.equal(pet.idleAct, 'peek');
  const head = pet.headAt.clone();
  pet.m.down('KeyJ', (frame + 1) / 60);
  pet.simulate(++frame / 60);
  assert.equal(pet.idleAct, '');
  assert.ok(head.distanceTo(pet.headAt) < .1);
  for (let n = 0; n < 18; ++n) pet.simulate(++frame / 60);
  assert.equal(pet.director.game, null);
  assert.ok(pet.m.held.has('KeyJ'));
  for (let n = 0; n < 70; n++) pet.simulate((frame += 6) / 60);
  assert.equal(pet.idleAct, '');
  pet.m.up('KeyJ', frame / 60);
  for (let n = 0; n < 60; ++n) pet.simulate((frame += 6) / 60);
  assert.ok(pet.idleAct && pet.idleAct !== 'peek');
  pet.m.setPrivacy(true, frame / 60);
  pet.simulate(++frame / 60);
  assert.equal(pet.idleAct, '');
  assert.equal(pet.magic.friend.body.visible, false);
});

test('all three volley beats sink with the receiving palm, then lift off in time with the audio', () => {
  for (const [seed, side, fps] of [[9, 1, 30], [13, -1, 60]]) {
    const pet = new Pet({ seed }), star = pet.magic.friend.body, hits = [];
    const audio = new Conductor(name => { if (name.startsWith('paw/')) hits.push(pet.idleTime); });
    const beats = [1.32, 2.56, 3.77].map(at => ({ at, caught: [], sent: [] }));
    for (let n = 0; n <= 9 * fps; ++n) {
      const t = n / fps;
      pet.simulate(t);
      audio.update(pet, t);
      if (pet.idleAct !== 'volley') continue;
      assert.equal(pet.m.lastInput + pet.m.hitSerial + pet.m.held.size, 0);
      for (const [j, beat] of beats.entries()) {
        const age = pet.idleTime - beat.at;
        if (age < 0 || age >= .24) continue;
        const hand = side * (j % 2 ? -1 : 1) > 0 ? 1 : 0;
        const palm = pet.arms[hand].palm.position;
        const ratio = star.scale.y / star.scale.x;
        if (age < .10) {
          assert.ok(star.visible && star.position.distanceTo(palm) < .49,
            `missed paw at ${fps} fps, beat ${j}, age ${age}`);
          beat.caught.push({ height: palm.y, ratio });
        } else if (age > .165) {
          beat.sent.push({ lift: star.position.y - palm.y, ratio });
        }
      }
    }
    assert.equal(hits.length, 3);
    for (const [j, { at, caught, sent }] of beats.entries()) {
      assert.ok(hits[j] >= at && hits[j] - at < 1.2 / fps);
      assert.ok(caught.length >= 2 && caught.some(p => p.ratio < .82));
      assert.ok(Math.max(...caught.map(p => p.height)) - Math.min(...caught.map(p => p.height)) > .04);
      assert.ok(sent.some(p => p.lift > .73 && p.ratio > 1.08));
    }
  }
});

test('Enter in the studio cushions the star with both paws, rebounds and releases it', () => {
  require('../web/star/studio-view.js');
  const pet = new Pet({ seed: 23 }), { m, magic: { star } } = pet;
  const view = Object.assign(Object.create(global.StarStudioView.prototype), { pet, draw() {} });
  view.reset(0);
  const beats = new Map();
  for (let n = 0; n <= 3.3 * 60; ++n) {
    const t = n / 60;
    if (n === 12) { m.down('Enter', t); view.key('Enter', t); }
    if (n === 18) m.up('Enter', t);
    m.step(t, true);
    view.render(m, t);
    if (![116, 121, 129, 157, 164, 180].includes(n - 12)) continue;
    assert.ok(star.visible);
    const [left, right] = pet.arms.map(arm => arm.palm.position);
    if (n - 12 === 121) {
      assert.ok(left.x < star.position.x && star.position.x < right.x);
      assert.ok(Math.max(left.distanceTo(star.position), right.distanceTo(star.position)) < .6);
    }
    beats.set(n - 12, { y: (left.y + right.y) / 2, ratio: star.scale.y / star.scale.x });
  }
  assert.ok(beats.get(121).ratio < .82 && beats.get(121).y < beats.get(116).y - .09);
  assert.ok(beats.get(129).ratio > 1.08 && beats.get(129).y > beats.get(121).y + .08);
  assert.ok(beats.get(164).y > beats.get(157).y + .18);
  assert.equal(beats.get(180).ratio, 1);
});

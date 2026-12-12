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

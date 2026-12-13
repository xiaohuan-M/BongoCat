'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const T = global.THREE = require('../web/vendor/three.min.js');
const motion = global.PawMotion = require('../web/motion.js');
require('../web/star/paint.js');
require('../web/star/idle.js');
require('../web/star/pet.js');
require('../web/star/score.js');
const { Pet, Take, atlas, pack } = global.PAW;

// Only the layout indices are needed here. No browser or GPU is required.
global.document = { createElement: () => ({ getContext: () => ({ fillText() {} }) }) };
try {
  atlas();
} finally {
  delete global.document;
}

function pawFloor(palm) {
  palm.updateWorldMatrix(true, true);
  let low = Infinity;
  const point = new T.Vector3();
  palm.traverseVisible(node => {
    if (!node.geom) return;
    const pos = node.geom.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      point.fromBufferAttribute(pos, i).applyMatrix4(node.matrixWorld);
      low = Math.min(low, point.y);
    }
  });
  return low;
}

// Check the actual visible paw on the frame that triggers the click sound.
// A centered paw can still hover over the cap, so check its lowest vertex too.
function checkContact(pet, code) {
  const { b: cap, key } = pet.desk.keys.get(code);
  if (!cap.geom.boundingBox) cap.geom.computeBoundingBox();
  const top = cap.localToWorld(new T.Vector3(0, cap.geom.boundingBox.max.y, 0));
  const palm = pet.arms.map(a => a.palm).find(({ position: p }) =>
    Math.abs(p.x - top.x) <= key.width / 2 && Math.abs(p.z - top.z) <= 0.119
  );
  assert.ok(palm, code + ' missed the keycap');
  const gap = pawFloor(palm) - top.y;
  assert.ok(Math.abs(gap) <= 0.025, code + ' paw to cap gap: ' + gap);
}

function playKeys(keys, fps, interval) {
  const pet = new Pet();
  const seen = [];
  for (let n = 0; n <= keys.length * interval + fps / 4; n++) {
    const t = n / fps;
    const code = keys[Math.floor(n / interval)];
    if (code && n % interval === 0) pet.m.down(code, t);
    if (code && n % interval === 2) pet.m.up(code, t);
    pet.simulate(t);
    for (const hit of pet.m.hits) {
      if (hit.phase <= seen.length || hit.at > t) continue;
      assert.equal(hit.phase, seen.length + 1);
      checkContact(pet, hit.code);
      seen.push(hit.code);
    }
  }
  assert.deepEqual(seen, keys);
}

test('all 62 keycaps receive a physical strike at 30 fps', () => {
  assert.equal(motion.layout.size, 62);
  playKeys([...motion.layout.keys()], 30, 6);
});

test('12 keys/s, including successive strikes by the same paw, retain every contact', () => {
  playKeys([...'ASDFGHJKLZXCVBNM'].map(c => 'Key' + c), 60, 5);
});

test('mouse and Backspace poses yield to a new key without missing it', () => {
  const pet = new Pet();
  const m = pet.m;
  let maxEarTurn = 0;
  const ear = pet.face.ears[0];
  for (let n = 0; n <= 135; n++) {
    const t = n / 60;
    if (n === 0) m.moveMouse(0.79, 0.2, t);
    if (n === 32) m.down('KeyK', t);
    if (n === 42) m.up('KeyK', t);
    if (n === 60) m.down('Backspace', t);
    if (n === 109) m.up('Backspace', t);
    if (n === 121) m.down('KeyR', t);
    const prev = ear.quaternion.clone();
    pet.simulate(t);
    if (n === 39) checkContact(pet, 'KeyK');
    if (n === 128) checkContact(pet, 'KeyR');
    if (n >= 60 && n < 109) maxEarTurn = Math.max(maxEarTurn, prev.angleTo(ear.quaternion));
  }
  assert.ok(maxEarTurn < Math.PI / 12, 'ear jumped more than 15 degrees in one frame');
});

test('anonymous activity blends in and out without identifying a key', () => {
  const pet = new Pet();
  pet.simulate(0);
  const start = pet.arms[0].palm.position.clone();
  let travel = 0;
  for (let n = 1; n <= 60; n++) {
    const t = n / 60;
    const before = pet.arms.map(a => a.palm.position.clone());
    if (n === 5) pet.m.anonymous(t, 3);
    pet.simulate(t);
    for (const [i, { palm }] of pet.arms.entries()) {
      assert.ok(palm.position.distanceTo(before[i]) < 0.2, 'anonymous mode caused a pose cut');
    }
    travel = Math.max(travel, start.distanceTo(pet.arms[0].palm.position));
    assert.equal(pet.m.hits.length, 0);
    assert.equal(pet.m.contacts.size, 0);
  }
  assert.ok(travel > 0.2);
});

test('interrupting a star catch blends the pose and returns control to the keyboard', () => {
  const pet = new Pet();
  pet.star(0);
  for (let n = 0; n < 134; n++) pet.simulate(n / 60);
  assert.ok(pet.magic.star.visible);
  const start = pet.arms.map(a => a.palm.position.clone());
  const eye = pet.face.eyes[0];
  const opening = eye.args[2];
  pet.cancelStar(134 / 60);
  pet.m.down('KeyK', 134 / 60);
  pet.simulate(134 / 60);
  assert.ok(Math.abs(eye.args[2] - opening) < 0.25);
  pet.arms.forEach(({ palm }, i) => assert.ok(palm.position.distanceTo(start[i]) < 0.2));
  for (let n = 135; n <= 147; n++) {
    pet.simulate(n / 60);
    if (n === 141) checkContact(pet, 'KeyK');
  }
  assert.equal(pet.magic.star.visible, false);
});

test('privacy cancels a pending hit and suppresses input and visible effects', () => {
  const pet = new Pet();
  pet.star(0);
  pet.simulate(0.5);
  assert.ok(pet.magic.star.visible);
  pet.m.down('KeyF', 0.52);
  pet.simulate(0.52);
  pet.m.setPrivacy(true, 0.54);
  pet.simulate(0.54);
  pet.m.down('KeyR', 0.6);
  pet.m.anonymous(0.6, 3);
  pet.star(0.6);
  pet.touch(0.6);
  pet.sneeze(0.6);
  pet.visit(0.6);
  for (let n = 36; n <= 62; n++) {
    pet.simulate(n / 60);
    assert.equal(pet.magic.star.visible, false);
    assert.equal(pet.magic.friend.body.visible, false);
    assert.ok(pet.sparks.every(s => !s.visible));
    assert.equal(pet.m.held.size + pet.m.contacts.size + pet.m.hits.length, 0);
    for (const { b } of pet.desk.keys.values()) assert.equal(b.position.y, 0.271);
  }
  assert.ok(pet.shy > 0.95);
  pet.m.setPrivacy(false, 1.1);
  pet.m.down('KeyJ', 1.12);
  pet.simulate(1.12);
  pet.simulate(1.24);
  checkContact(pet, 'KeyJ');
});

test('a visiting companion triggers one sneeze, then leaves', () => {
  const pet = new Pet();
  pet.visit(0);
  pet.simulate(0.5);
  assert.ok(pet.magic.friend.body.visible);
  pet.simulate(1.1);
  const onset = pet.sneezeAt;
  assert.ok(onset >= 1 && onset <= 1.1);
  pet.simulate(1.25);
  assert.equal(pet.sneezeAt, onset);
  pet.simulate(1.52);
  assert.ok(pet.face.eyes.every(eye => eye.args[2] < 0.05));
  pet.simulate(3.5);
  assert.equal(pet.magic.friend.body.visible, false);
});

test('silver-only shaping changes the visible coat but not the animated pose', () => {
  const pet = new Pet({ seed: 9 });
  const t = 0.5;
  pet.m.down('KeyJ', 0.32);
  pet.simulate(t);
  const anchors = [
    pet.face.h, ...pet.face.ears, ...pet.face.eyes, pet.cat.trunk,
    ...pet.arms.map(a => a.palm), pet.tail, pet.magic.friend.body
  ];
  const pose = () => anchors.map(n => [
    n.visible, ...n.position.toArray(), ...n.quaternion.toArray(), ...n.scale.toArray()
  ]);
  const silhouette = draw => draw.cmd.map(d => [d.geo.id, d.flags, ...d.data]);
  const originalPose = pose();
  const motionState = [pet.m.hitSerial, ...pet.m.held.keys(), pet.idleAct];
  const make = coat => {
    pet.coat = coat;
    const draw = pet.draw(t, 800, 600);
    assert.equal(draw.params[35], coat);
    assert.deepEqual(pose(), originalPose);
    assert.deepEqual([pet.m.hitSerial, ...pet.m.held.keys(), pet.idleAct], motionState);
    return draw;
  };
  const silver = make(0), apricot = make(1), berry = make(2);
  assert.deepEqual(silver.params.slice(0, 35), apricot.params.slice(0, 35));
  assert.deepEqual(apricot.params.slice(0, 35), berry.params.slice(0, 35));
  assert.deepEqual(silhouette(apricot), silhouette(berry));
  assert.ok(silver.geo.size > apricot.geo.size, 'silver ruff must have visible geometry');
  assert.deepEqual(silhouette(make(0)), silhouette(silver), 'switching back restores the silver sculpt');
});

test('sampled demo poses have finite buffers, valid indices and fit the frame', () => {
  const pet = new Pet();
  const take = new Take(pet);
  const matrix = new T.Matrix4(), point = new T.Vector3();
  for (const t of [0, 2, 5.8, 7.1, 8.4, 10.36, 11.3, 13.2, 16.1, 18.4, 18.84, 19.22, 20.1, 21.1, 23.95]) {
    take.update(t);
    const { params, cmd, geo } = pet.draw(t, 1440, 1200, take.camera);
    const vp = new T.Matrix4().fromArray(params);
    assert.ok(params.every(Number.isFinite));
    for (const g of geo) {
      const vertices = pack(g);
      assert.ok(vertices.every(Number.isFinite), 'invalid geometry at ' + t);
      assert.ok(g.ix.length > 0 && g.ix.length % 3 === 0);
      assert.ok(g.ix.every(i => i < vertices.length / 8));
    }
    let extent = 0;
    for (const d of cmd) {
      assert.ok(d.data.every(Number.isFinite));
      // Skip the fullscreen plane, soft shadows and duplicate outline passes.
      if ((d.flags & 5) || d.data[19] === -2) continue;
      const pos = d.geo.getAttribute('position');
      matrix.fromArray(d.data).premultiply(vp);
      for (let i = 0; i < pos.count; i++) {
        point.fromBufferAttribute(pos, i).applyMatrix4(matrix);
        extent = Math.max(extent, Math.abs(point.x), Math.abs(point.y), Math.abs(point.z));
      }
    }
    assert.ok(extent > 0 && extent <= 1.001, 'clip-space extent ' + extent + ' at ' + t);
  }
});

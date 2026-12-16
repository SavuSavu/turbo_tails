import test from 'node:test';
import assert from 'node:assert/strict';
import { circuit, start, step, tracks } from '../src/sim.js';
import { itemOrder } from '../src/powerups.js';

const dt = 1 / 120;
const idle = { steer: 0 },
  use = { steer: 0, use: true };
function duo() {
  const game = start(circuit(0), 2);
  game.time = 1;
  game.cars.length = 2;
  const [a, b] = game.cars;
  a.s = 225;
  b.s = 240;
  a.x = b.x = 0;
  return { game, a, b };
}
function run(game, seconds, inputs = [idle, idle]) {
  for (let i = 0; i < Math.round(seconds / dt); i++) step(game, inputs, dt);
}

test('every row offers each item and a held button does not spend the new item', () => {
  for (const index of tracks.keys()) {
    const track = circuit(index);
    for (const s of new Set(track.pickups.map((p) => p.s))) {
      const row = track.pickups.filter((p) => p.s === s);
      assert.deepEqual(new Set(row.map((p) => p.kind)), new Set(itemOrder));
    }
    for (const p of track.pickups.slice(0, 4)) {
      const game = start(track, 1);
      game.time = 1;
      const car = game.cars[0];
      car.s = p.s;
      car.x = p.x;
      run(game, 0.12, [use]);
      assert.equal(car.item, p.kind);
      assert.ok(p.cool > 0);
    }
  }
});

test('banana traps one rival, spares the owner, and works across laps', () => {
  const { game, a, b } = duo();
  b.item = 'banana';
  b.s = game.track.length + 1;
  a.s = -10;
  step(game, [idle, use], dt);
  assert.equal(game.peels.length, 1);
  const peel = game.peels[0];
  assert.ok(peel.s < b.s);
  b.s = peel.s;
  step(game, [], dt);
  assert.equal(b.spin, 0);
  b.s += 10;
  a.s = peel.s - game.track.length;
  step(game, [], dt);
  assert.equal(a.spinCause, 'banana');
  assert.ok(a.spin > 0);
  assert.equal(game.peels.length, 0);
  run(game, 1);
  assert.equal(a.spin, 0);
  assert.ok(Math.abs(a.x) < 0.1);
});

test('unclaimed bananas expire, and new races have no leftover items', () => {
  const { game, b } = duo();
  b.item = 'banana';
  step(game, [idle, use], dt);
  assert.equal(start(game.track, 2).peels.length, 0);
  run(game, 14.1);
  assert.equal(game.peels.length, 0);
});

test('rocket follows the closest racer across the lap line, warns, then spins them', () => {
  const { game, a, b } = duo();
  a.s = game.track.length - 13;
  b.s = game.track.length + 6;
  b.x = 6;
  const third = { ...b, i: 2, human: false, s: b.s + 20 };
  game.cars.push(third);
  a.item = 'rocket';
  step(game, [use, idle], dt);
  assert.ok(b.incoming && !third.incoming);
  assert.equal(game.rockets[0].target, b.i);
  run(game, 0.52);
  assert.ok(!b.spin && b.incoming);
  run(game, 0.27);
  assert.ok(b.spin > 0 && !b.incoming && !third.spin);
  assert.equal(b.spinCause, 'rocket');
  assert.equal(game.rockets.length, 0);
});

test('rocket without a racer in range becomes a short dash', () => {
  const { game, b } = duo();
  b.item = 'rocket';
  step(game, [idle, use], dt);
  assert.ok(b.boost > 1 && b.boost < 2 && !b.item);
  assert.equal(game.rockets.length, 0);
});

test('a late shield can stop a rocket and absorbs only one hit', () => {
  const { game, a, b } = duo();
  a.item = 'rocket';
  b.item = 'shield';
  step(game, [use, idle], dt);
  run(game, 0.6);
  step(game, [idle, use], dt);
  assert.ok(b.shield > 6 && b.incoming);
  run(game, 0.2);
  assert.ok(!b.spin && !b.shield && b.blockFlash > 0);
  game.peels.push({ s: b.s, x: b.x, owner: a.i, age: 0 });
  step(game, [], dt);
  assert.ok(b.spin > 0);
});

test('same-frame shield and banana activation works in both player orders', () => {
  for (const i of [0, 1]) {
    const { game } = duo();
    const owner = game.cars[i],
      victim = game.cars[1 - i];
    owner.item = 'banana';
    victim.item = 'shield';
    victim.s = owner.s - 3.1;
    step(game, [use, use], dt);
    assert.ok(!victim.spin && !victim.shield && victim.blockFlash > 0);
    assert.equal(game.peels.length, 0);
  }
});

test('shield bounces a kart clear of the cat at speed and expires after seven seconds', () => {
  const { game, a, b } = duo();
  a.item = b.item = 'shield';
  a.s = game.cats[0].s - 5.1;
  a.v = 32;
  step(game, [use, use], dt);
  assert.ok(!a.spin && !a.shield && Math.abs(a.x) > 5 && a.v > 30);
  run(game, 6.9);
  assert.ok(b.shield > 0);
  run(game, 0.2);
  assert.equal(b.shield, 0);
});

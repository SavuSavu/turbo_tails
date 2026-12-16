import test from 'node:test';
import assert from 'node:assert/strict';
import { ControllerSlots, keys, poll, readInput } from '../src/input.js';
import { circuit, tracks, start, step } from '../src/sim.js';

const dt = 1 / 120;
function pad(index) {
  return { axes: [0, 0], buttons: Array.from({ length: 16 }, () => ({ value: 0 })), index };
}
test('independent keyboard layouts and standard controller bindings', () => {
  keys.add('KeyW');
  keys.add('ArrowDown');
  keys.add('ArrowRight');
  keys.add('ShiftLeft');
  keys.add('Enter');
  assert.deepEqual(readInput(0, 2), { throttle: 1, brake: 0, steer: 0, drift: true, use: false });
  assert.deepEqual(readInput(1, 2), { throttle: 0, brake: 1, steer: 1, drift: false, use: true });
  keys.clear();
  const one = pad(0),
    two = pad(1);
  one.buttons[7].value = 0.8;
  one.axes[0] = -0.7;
  two.buttons[1].value = 1;
  two.buttons[5].value = 1;
  two.buttons[3].value = 1;
  const a = readInput(0, 2, one),
    b = readInput(1, 2, two);
  assert.ok(a.steer < -0.6 && a.throttle === 0.8 && !a.brake);
  assert.ok(b.drift && b.brake && b.use && !b.throttle);
  const events = [];
  poll([one, two], (v) => events.push(v));
  poll([one, two], (v) => events.push(v));
  assert.deepEqual(events, ['Back']);
});
test('countdown holds both karts, then accepts simultaneous inputs', () => {
  const game = start(circuit(0), 2);
  const pos = game.cars.map((c) => c.s);
  const input = [
    { throttle: 1, steer: -0.5 },
    { throttle: 0.6, steer: 0.25 },
  ];
  for (let i = 0; i < 380; i++) step(game, input, dt);
  assert.deepEqual(
    game.cars.map((c) => c.s),
    pos,
  );
  for (let i = 0; i < 240; i++) step(game, input, dt);
  const [a, b] = game.cars;
  assert.ok(a.s > b.s && b.s > pos[1] && a.x < -3 && b.x > 3);
});
test('pickups are shared, turbo is consumed and drifting charges a boost', () => {
  const track = circuit(0),
    game = start(track, 2),
    [a, b] = game.cars;
  game.time = 1;
  a.s = b.s = track.pickups[0].s;
  a.x = b.x = track.pickups[0].x;
  step(game, [], dt);
  assert.ok(a.item && !b.item);
  step(game, [{ steer: 0, use: true }], dt);
  assert.ok(a.boost > 2 && !a.item);
  a.boost = 0;
  a.s = 2;
  a.x = 0;
  a.v = 23;
  for (let i = 0; i < 75; i++) step(game, [{ drift: true, steer: 0.4, throttle: 1 }], dt);
  assert.ok(a.drift > 0.5);
  step(game, [], dt);
  assert.ok(a.boost > 0);
});
for (const [index, spec] of tracks.entries())
  test(spec.name + ' supports a full 3-lap, eight-kart race', () => {
    const track = circuit(index),
      game = start(track, 2);
    for (let frame = 0; frame < 24000 && game.finished < 8; frame++) {
      const inputs = game.cars.slice(0, 2).map((c, i) => ({
        throttle: i ? 0.92 : 1,
        use: frame % 40 === 0,
        steer: Math.sign(track.at(c.s + 9).turn * 535 - c.x * 2 - c.angle * 20),
      }));
      step(game, inputs, dt);
      for (const c of game.cars) {
        assert.ok(Math.abs(c.x) <= 10.151 && Number.isFinite(c.s));
        if (c.finish) assert.ok(c.s >= 3 * track.length);
      }
    }
    assert.equal(game.finished, 8);
    assert.deepEqual(
      game.cars
        .slice()
        .sort((a, b) => a.finish - b.finish)
        .map((c) => c.rank),
      [1, 2, 3, 4, 5, 6, 7, 8],
    );
  });

test('two identical gamepads steer and accelerate separate karts in the same frame', () => {
  const slots = new ControllerSlots();
  const a = pad(1),
    b = pad(4);
  a.id = b.id = 'Standard Controller';
  a.axes[0] = -0.6;
  b.axes[0] = 0.65;
  a.buttons[7].value = 1;
  b.buttons[7].value = 0.7;
  slots.sync([a, b]);
  const game = start(circuit(0), 2);
  game.time = 0;
  for (let i = 0; i < 220; i++) step(game, slots.inputs(2), dt);
  const [first, second] = game.cars;
  assert.ok(first.v > second.v && second.v > 0);
  assert.ok(first.x < -3 && second.x > 3);
  const freshB = pad(b.index);
  freshB.buttons[6].value = 1;
  freshB.buttons[2].value = 1;
  slots.sync([freshB, a]);
  const inputs = slots.inputs(2);
  assert.equal(inputs[0].throttle, 1);
  assert.equal(inputs[0].brake, 0);
  assert.equal(inputs[0].drift, false);
  assert.equal(inputs[1].throttle, 0);
  assert.equal(inputs[1].brake, 1);
  assert.equal(inputs[1].drift, true);
});

test('swaps, hot plugging and replacement preserve the other controller’s player', () => {
  const slots = new ControllerSlots();
  const a = pad(3),
    b = pad(7),
    replacement = pad(0);
  a.buttons[0].value = 1;
  slots.sync([a]);
  slots.swap();
  slots.sync([a]);
  assert.deepEqual(slots.players, [null, a]);
  assert.equal(slots.inputs(1)[0].throttle, 1);
  slots.sync([a, b]);
  assert.deepEqual(slots.players, [b, a]);
  slots.sync([a]);
  assert.deepEqual(slots.players, [null, a]);
  assert.deepEqual(
    slots.inputs(2).map((i) => i.throttle),
    [0, 1],
  );
  slots.sync([a, replacement]);
  assert.deepEqual(slots.players, [replacement, a]);
  slots.swap();
  slots.sync([replacement, a]);
  assert.deepEqual(slots.players, [a, replacement]);
});

test('joining with A cannot launch a race and simultaneous Start pauses only once', () => {
  const a = pad(5),
    b = pad(6),
    events = [];
  const handle = (key) => events.push(key);
  a.buttons[0].value = b.buttons[0].value = 1;
  poll([a, b], handle, true);
  assert.deepEqual(events, []);
  a.buttons[0].value = b.buttons[0].value = 0;
  poll([a, b], handle);
  a.buttons[9].value = b.buttons[9].value = 1;
  a.axes[1] = -1;
  poll([a, b], handle);
  poll([a, b], handle);
  assert.deepEqual(events, ['Start']);
});

test('both players see the cat, but only a center hit loses speed and turbo', () => {
  const race = start(circuit(0), 2);
  race.time = 1;
  const [a, b] = race.cars;
  const cat = race.cats[0];
  const events = [];
  for (const car of [a, b]) {
    car.s = cat.s - 76;
    car.x = car === a ? 0 : 6.5;
  }
  for (let i = 0; i < 120; i++)
    step(race, [], dt, (name, seat) => {
      if (name === 'meow') events.push(seat);
    });
  assert.deepEqual(events, [0, 1]);
  assert.ok(a.warning && b.warning && cat.age > 0.9);
  for (const car of [a, b]) {
    car.s = cat.s - 5.1;
    car.v = 38;
    car.boost = 0.75;
    car.item = 'turbo';
  }
  step(race, [], dt);
  assert.ok(a.spin > 0 && !a.item && !a.boost && a.v === 0);
  assert.ok(!b.spin && b.item && b.boost > 0 && b.v > 37);
  for (let i = 0; i < 125; i++) step(race, [], dt);
  assert.ok(!a.spin && Math.abs(a.x) > 5 && a.v > 0);
});

test('both sides of every cat are open and each encounter resets on later laps', () => {
  for (const index of tracks.keys()) {
    const race = start(circuit(index), 2);
    race.time = 1;
    for (const bot of race.cars.slice(2)) bot.s = 0;
    const humans = race.cars.slice(0, 2);
    for (let lap = 0; lap < 3; lap++)
      for (const cat of race.cats) {
        const site = cat.s + lap * race.track.length;
        for (const driver of humans) {
          driver.s = site - 64;
          driver.x = driver.i ? 6.5 : -6.5;
          driver.v = 0;
        }
        step(race, [], dt);
        assert.ok(cat.age > 0 && humans.every((c) => c.warning));
        for (const driver of humans) driver.s = site;
        step(race, [], dt);
        assert.ok(humans.every((c) => !c.spin));
        for (const driver of humans) driver.s = site + 30;
        step(race, [], dt);
        assert.equal(cat.age, 0);
      }
  }
});

test('lead CPU can finish Riviera Run in under 85 seconds on the harder settings', () => {
  const race = start(circuit(0), 1);
  while (race.time < 85 && !race.finished) step(race, [], dt);
  assert.ok(race.cars.some((c) => !c.human && c.finish > 0 && c.finish < 85));
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { screenTilt, tiltInput, TiltSteering, TouchInput } from '../src/mobile.js';
import { readInput } from '../src/input.js';
import { start, step, circuit } from '../src/sim.js';

function device(permission) {
  const host = Object.assign(new EventTarget(), {
    screen: { orientation: { angle: 0 } },
    isSecureContext: true,
    DeviceOrientationEvent: permission ? { requestPermission: permission } : {},
  });
  const sample = (beta, gamma) =>
    host.dispatchEvent(Object.assign(new Event('deviceorientation'), { beta, gamma }));
  return { host, sample, tilt: new TiltSteering(host) };
}
test('phone roll works in portrait, inverted portrait and both landscape orientations', () => {
  for (const [angle, beta, gamma] of [
    [0, 0, 20],
    [180, 0, -20],
    [90, 20, 0],
    [270, -20, 0],
    [-90, -20, 0],
  ]) {
    assert.ok(Math.abs(screenTilt(beta, gamma, angle) - 20) < 0.001);
    assert.ok(Math.abs(screenTilt(-beta, -gamma, angle) + 20) < 0.001);
  }
  assert.equal(tiltInput(-1), 0);
  assert.equal(tiltInput(2.5), 0);
  assert.equal(tiltInput(13.5), 0.5);
  assert.equal(tiltInput(-50), -1);
  assert.equal(tiltInput(50), 1);
  assert.equal(screenTilt(null, 0, 0), null);
  assert.equal(screenTilt(0, NaN, 0), null);
});
test('tilt calibrates from valid samples and resets after rotation or manual recenter', async () => {
  const { host, sample, tilt } = device(async () => 'granted');
  await tilt.start();
  sample(null, null);
  assert.ok(tilt.waiting && !tilt.enabled);
  sample(0, 8);
  assert.ok(tilt.enabled && !tilt.waiting);
  assert.equal(tilt.steer, 0);
  sample(0, 25);
  assert.ok(tilt.steer > 0.6);
  tilt.recenter();
  assert.equal(tilt.steer, 0);
  sample(0, 8);
  assert.ok(tilt.steer < -0.6);
  host.screen.orientation.angle = 90;
  sample(4, 42);
  assert.equal(tilt.steer, 0);
  sample(36, 42);
  assert.equal(tilt.steer, 1);
  tilt.stop();
  sample(40, 0);
  assert.ok(!tilt.enabled && tilt.steer === 0);
});
test('denied permission or unavailable device falls back to touch', async () => {
  for (const permission of [
    async () => 'denied',
    async () => {
      throw new Error('denied');
    },
    null,
  ]) {
    const { host, tilt, sample } = device(permission);
    if (!permission) host.DeviceOrientationEvent = undefined;
    await tilt.start();
    sample(0, 10);
    assert.ok(!tilt.waiting && !tilt.enabled);
    assert.match(tilt.message, /Touch steering is active/);
  }
});
test('cancelling an in-flight permission request does not reactivate tilt', async () => {
  let finish;
  const { sample, tilt } = device(() => new Promise((resolve) => (finish = resolve)));
  const pending = tilt.start();
  tilt.stop();
  finish('granted');
  await pending;
  sample(3, 10);
  assert.ok(!tilt.enabled && !tilt.waiting);
});
test('multi-touch players steer independently, brake overrides auto gas, quick item tap fires once', () => {
  const touch = new TouchInput();
  const inputs = () => [0, 1].map((i) => touch.merge(readInput(i, 2), i, true, i === 0 ? 0.8 : 0));
  touch.press(1, 0, 'left');
  touch.press(2, 0, 'drift');
  touch.press(3, 1, 'brake');
  touch.press(4, 1, 'right');
  touch.press(5, 1, 'use');
  touch.release(5);
  const [a, b] = inputs();
  assert.deepEqual(a, { steer: -1, throttle: 1, brake: 0, drift: true, use: false });
  assert.deepEqual(b, { steer: 1, throttle: 0, brake: 1, drift: false, use: true });
  assert.equal(inputs()[1].use, false);
  touch.release(1);
  assert.equal(inputs()[0].steer, 0.8);
  touch.clear();
  assert.deepEqual(inputs()[1], { steer: 0, throttle: 1, brake: 0, drift: false, use: false });
});
test('tilt and manual gas drive real race physics alongside a second touch player', async () => {
  const touch = new TouchInput();
  const { tilt, sample } = device();
  await tilt.start();
  sample(0, 0);
  sample(0, -14);
  touch.press(1, 0, 'gas');
  touch.press(2, 1, 'right');
  const race = start(circuit(0), 2);
  race.time = 0;
  for (let i = 0; i < 180; i++) {
    const inputs = [
      touch.merge(readInput(0, 2), 0, false, tilt.steer),
      touch.merge(readInput(1, 2), 1, true, 0),
    ];
    step(race, inputs, 1 / 120);
  }
  const [a, b] = race.cars;
  assert.ok(a.v > 15 && b.v > 15 && a.x < -3 && b.x > 3);
  touch.release(1);
  assert.equal(touch.merge(readInput(0, 2), 0, false, 0).throttle, 0);
  tilt.stop();
});

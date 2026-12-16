import { spinDuration, itemOrder, hit, useItems, updateItems } from './powerups.js';
import { Vector3, CatmullRomCurve3 } from 'three';
export const tracks = [
  {
    name: 'Riviera Run',
    catSites: [82, 522],
    sky: 0x1289f6,
    haze: 0xfff6de,
    water: 0x02bcdc,
    land: 0x78c240,
    points: [
      [0, 3, 0],
      [0, 3, -95],
      [32, 5, -150],
      [123, 12, -178],
      [177, 16, -137],
      [152, 12, -55],
      [186, 6, -13],
      [258, 4, 0],
      [282, 4, 57],
      [239, 7, 100],
      [146, 11, 68],
      [96, 6, 104],
      [30, 3, 97],
    ],
  },
  {
    name: 'Sunset Heights',
    catSites: [82, 786],
    sky: 0x5b62bf,
    haze: 0xffbd85,
    water: 0x5c99c5,
    land: 0xa5bc4c,
    points: [
      [0, 4, 0],
      [0, 5, -85],
      [-54, 8, -141],
      [-23, 13, -212],
      [60, 17, -228],
      [105, 13, -175],
      [78, 10, -97],
      [125, 6, -65],
      [198, 4, -117],
      [253, 5, -72],
      [223, 10, 9],
      [135, 19, 55],
      [89, 10, 135],
      [25, 4, 110],
    ],
  },
  {
    name: 'Alpine Loop',
    catSites: [88, 817],
    sky: 0x156ccc,
    haze: 0xe9f9ff,
    water: 0x318fc6,
    land: 0x4ca281,
    points: [
      [0, 3, 0],
      [0, 3, -113],
      [50, 8, -161],
      [130, 18, -132],
      [193, 24, -197],
      [251, 22, -150],
      [226, 15, -75],
      [287, 9, -14],
      [274, 8, 55],
      [221, 6, 75],
      [157, 7, -8],
      [107, 6, 12],
      [105, 11, 91],
      [39, 9, 142],
      [-22, 6, 108],
    ],
  },
];
export const names = ['Finn', 'Bandit', 'Pip', 'Dot', 'Jax', 'Storm', 'Coco', 'Mochi'];
export const paint = [0xf42918, 0x1386ff, 0xffba04, 0xc731de, 0x35cc59, 0x32d4db, 0xfd6517, 0xf94189];
export const mod = (v, n) => ((v % n) + n) % n;
const clamp = (x, a, b) => Math.max(a, Math.min(x, b));

export const catClearance = 4.85;
export const catDistance = (track, cat, car) =>
  mod(cat.s - car.s + track.length / 2, track.length) - track.length / 2;
export function circuit(index) {
  const spec = tracks[index];
  const curve = new CatmullRomCurve3(
    spec.points.map((p) => new Vector3(...p)),
    true,
  );
  curve.arcLengthDivisions = 2400;
  const length = curve.getLength(),
    n = Math.ceil(length);
  const samples = curve.getSpacedPoints(n);
  for (let i = 0; i < n; i++) {
    const p = samples[i],
      d = samples[(i + 1) % n]
        .clone()
        .sub(samples[mod(i - 1, n)])
        .normalize();
    p.yaw = Math.atan2(d.x, -d.z);
    p.slope = Math.asin(d.y);
  }
  for (let i = 0; i < n; i++) {
    const diff = samples[(i + 3) % n].yaw - samples[mod(i - 3, n)].yaw;
    samples[i].turn = Math.atan2(Math.sin(diff), Math.cos(diff)) / 6;
  }
  function at(s, x = 0, h = 0) {
    const t = (mod(s, length) / length) * n,
      i = Math.floor(t) % n,
      u = t - Math.floor(t),
      a = samples[i],
      b = samples[(i + 1) % n];
    let diff = b.yaw - a.yaw;
    if (Math.abs(diff) > Math.PI) diff -= Math.sign(diff) * 2 * Math.PI;
    const yaw = a.yaw + diff * u,
      turn = a.turn + (b.turn - a.turn) * u,
      bank = -clamp(turn * 2.9, -0.115, 0.115);
    const p = new Vector3(
      a.x + (b.x - a.x) * u + x * Math.cos(yaw),
      a.y + (b.y - a.y) * u + h + bank * x,
      a.z + (b.z - a.z) * u + x * Math.sin(yaw),
    );
    return Object.assign(p, { yaw, turn, bank, slope: a.slope + (b.slope - a.slope) * u });
  }
  const pads = [0.13, 0.37, 0.59, 0.82].map((f, i) => ({ s: f * length, x: i % 2 ? 3 : -3 }));
  const pickups = [0.032, 0.175, 0.3, 0.435, 0.55, 0.7, 0.78, 0.92].flatMap((f, row) =>
    [-6, -2, 2, 6].map((x, lane) => ({ s: f * length, x, cool: 0, kind: itemOrder[(lane + row) % 4] })),
  );
  return { spec, at, length, pads, pickups, samples };
}
export function start(track, count) {
  for (const pickup of track.pickups) pickup.cool = 0;
  const cats = track.spec.catSites.map((s) => ({ s, age: 0 }));
  const cars = names.map((name, i) => ({
    i,
    name,
    human: i < count,
    s: -6 - 5.6 * (3 - Math.floor(i / 2)),
    x: (i % 2 ? 1 : -1) * 2.55,
    v: 0,
    steer: 0,
    angle: 0,
    slide: 0,
    drift: 0,
    boost: 0,
    item: null,
    shield: 0,
    blockFlash: 0,
    noticeTime: 0,
    nextPickup: i < count ? 0 : 4,
    incoming: false,
    spinTo: 0,
    finish: 0,
    rank: 7 - 2 * Math.floor(i / 2) + (i % 2),
    bump: 0,
    spin: 0,
    spinSide: 0,
    spinFrom: 0,
    warning: false,
  }));
  return { track, count, cars, cats, peels: [], rockets: [], time: -3.35, finished: 0 };
}
export function step(game, inputs, dt, sound = () => {}) {
  const { track, cars, cats } = game,
    { at, length, pads, pickups } = track;
  const previous = game.time;
  game.time += dt;
  if (Math.ceil(previous) !== Math.ceil(game.time) && previous < -0.001)
    sound(previous < -1 ? 'tick' : 'go');
  if (game.time < 0) return;
  // Each ambush stays in the shared world until the last approaching kart passes.
  for (const cat of cats) {
    const active = cars.some((car) => {
      if (car.finish) return false;
      const gap = catDistance(track, cat, car);
      return gap < 78 && gap > -24;
    });
    cat.age = active ? cat.age + dt : 0;
  }
  useItems(game, inputs, dt, sound);
  for (const p of pickups) p.cool = Math.max(0, p.cool - dt);
  for (const c of cars) {
    const ai = !c.human || c.finish;
    const input = inputs[c.i] || { steer: 0 };
    const road = at(c.s);
    c.boost = Math.max(0, c.boost - dt);
    c.bump = Math.max(0, c.bump - dt);
    let gap = Infinity;
    for (const cat of cats) {
      if (!cat.age) continue;
      const distance = catDistance(track, cat, c);
      if (Math.abs(distance) < Math.abs(gap)) gap = distance;
    }
    const warning = !ai && gap > 5 && gap < 78;
    if (warning && !c.warning) sound('meow', c.i);
    c.warning = warning;
    if (c.spin > 0) {
      c.spin = Math.max(0, c.spin - dt);
      const t = 1 - c.spin / spinDuration;
      c.x = c.spinFrom + (c.spinTo - c.spinFrom) * t * t * (3 - 2 * t);
      c.v = 7 * t;
    } else if (ai) {
      const side = c.i % 2 ? 1 : -1;
      const bend = at(c.s + 15).turn;
      // Take the inside of bends, aim for boost pads, then split around the cat.
      let target = side * (2.4 + 1.4 * Math.sin(c.s * 0.024 + c.i * 3.1)) + clamp(bend * 84, -3, 3);
      for (const pad of pads) {
        const ahead = mod(pad.s - c.s, length);
        if (ahead < 49 && (side === Math.sign(pad.x) || c.i === 7)) target = pad.x;
      }
      if (gap < 66 && gap > -9) target = side * (5.8 + (c.i % 3) * 0.86);
      c.slide += (clamp((target - c.x) * 3.6, -11, 11) - c.slide) * dt * 7;
      c.angle = c.slide * 0.026;
      const speed = c.finish
        ? 22
        : 36.3 +
          ((c.i * 7) % 5) * 0.85 +
          Math.sin(c.s * 0.043 + c.i) -
          Math.min(9, Math.abs(bend) * 203);
      c.v += clamp(speed + (c.boost ? 10 : 0) - c.v, -17 * dt, dt * (13 + c.i * 0.27));
      c.steer = clamp(road.turn * 22, -1, 1);
    } else {
      const off = Math.abs(c.x) > 8.25;
      const steer = input.steer ?? 0;
      const drift = input.drift && c.v > 12 && Math.abs(steer) > 0.2 && !off;
      c.steer += (steer - c.steer) * (1 - Math.exp(-dt * 9));
      if (drift) c.drift = Math.min(2, c.drift + dt);
      else {
        if (c.drift > 0.48) {
          c.boost = Math.max(c.boost, 0.3 + c.drift * 0.52);
          sound('boost', c.i);
        }
        c.drift = 0;
      }
      const accel = (input.throttle || 0) * 16 - (input.brake || 0) * (c.v > 0 ? 30 : 10);
      const drag =
        (off ? 0.046 : 0.0096) * c.v * Math.abs(c.v) +
        Math.sign(c.v) * (1.1 + (drift ? 2 : 0) + (input.throttle || input.brake ? 0 : 3));
      c.v = clamp(c.v + dt * (accel - drag - 8 * road.slope + (c.boost ? 26 : 0)), -8, 52);
      if (!accel && Math.abs(c.v) < 0.15) c.v = 0;
      const ratio = clamp(Math.abs(c.v) / 15, 0, 1);
      const yawRate = c.steer * (drift ? 1.97 : 1.46) * ratio * Math.sign(c.v);
      c.angle = clamp(
        c.angle + dt * (yawRate - road.turn * c.v * 0.82 - c.angle * (drift ? 1.95 : 3.1)),
        -0.84,
        0.84,
      );
      c.slide += (Math.sin(c.angle) * c.v - c.slide) * (1 - Math.exp(-dt * (drift ? 5 : 12)));
    }
    c.x += dt * c.slide;
    const before = c.s;
    c.s += (dt * c.v * Math.cos(c.angle)) / clamp(1 - c.x * road.turn, 0.73, 1.3);
    c.s = Math.max(c.s, -38);
    const remaining = gap - (c.s - before);
    if (!c.finish && Math.abs(remaining) < 5 && Math.abs(c.x) < catClearance && !c.spin) {
      hit(c, 'cat', sound);
    }
    for (const p of pads) {
      if (mod(c.s - p.s, length) < c.s - before && Math.abs(c.x - p.x) < 2.65) {
        c.boost = Math.max(c.boost, 1.38);
        if (!ai) sound('boost', c.i);
      }
    }
    // Two rivals compete for the same pickups, with a cooldown to leave lanes open.
    const canCollect = !c.finish && !c.spin && !c.item && game.time >= c.nextPickup;
    if (canCollect && (c.human || c.i === 3 || c.i === 6)) {
      for (const p of pickups) {
        if (
          p.cool ||
          Math.abs(c.x - p.x) > 2 ||
          Math.abs(mod(c.s - p.s + length / 2, length) - length / 2) >= 1.4
        )
          continue;
        c.item = p.kind;
        p.cool = 2.4;
        c.nextPickup = game.time + (c.human ? 0.55 : 10);
        if (c.human) sound('item', c.i);
        else c.useAt = game.time + 1.05;
        break;
      }
    }
    if (!c.finish && c.s >= 3 * length) {
      c.finish = game.time;
      c.rank = ++game.finished;
      if (!ai) sound('go', c.i);
    }
  }
  for (let i = 0; i < cars.length; i++) {
    const a = cars[i];
    for (const b of cars.slice(i + 1)) {
      const dz = mod(b.s - a.s + length / 2, length) - length / 2,
        dx = b.x - a.x;
      if (Math.abs(dz) > 2.8 || Math.abs(dx) > 2.1 || a.finish || b.finish || a.spin || b.spin) continue;
      const push = Math.sign(dx || 1) * (2.1 - Math.abs(dx)) * 0.5;
      a.x -= push;
      b.x += push;
      if (a.bump + b.bump === 0) {
        a.slide -= Math.sign(push) * 3;
        b.slide += Math.sign(push) * 3;
        if (a.human || b.human) sound('bump');
        a.bump = b.bump = 0.22;
      }
    }
    if (Math.abs(a.x) > 10.15) {
      const dir = Math.sign(a.x);
      a.x = dir * 10.15;
      if (dir * a.slide > 0) {
        if (!a.bump) {
          a.v *= 0.76;
          if (a.human) sound('bump');
          a.bump = 0.45;
        }
        a.angle = -dir * 0.23 * Math.sign(a.v);
        a.slide = -dir * 3;
      }
    }
  }
  updateItems(game, dt, sound);
  const sorted = cars.filter((c) => !c.finish).sort((a, b) => b.s - a.s);
  sorted.forEach((c, i) => (c.rank = game.finished + i + 1));
}

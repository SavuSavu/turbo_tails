// The same silhouettes are used on track tokens and in both players' HUDs.
export const items = {
  turbo: {
    color: '#ff7516',
    label: 'Turbo',
    path: 'M6 22 16 15 26 22V28L16 21 6 28ZM6 11 16 4 26 11V17L16 10 6 17Z',
  },
  rocket: {
    color: '#fb3869',
    label: 'Rocket',
    path: 'M11 14Q16 3 29 3Q29 16 18 21L11 14ZM19 10a2.6 2.6 0 1 0 5.2 0a2.6 2.6 0 1 0-5.2 0ZM10 13 3 16 9 10 14 9ZM19 22 16 29 22 23 23 18ZM8 16 16 24 13 26 6 19ZM5 22 10 27 2 30Z',
  },
  shield: {
    color: '#19bcff',
    label: 'Shield',
    path: 'M16 2Q21 6 28 6V13Q28 24 16 30Q4 24 4 13V6Q11 6 16 2ZM16 7V25Q24 20 24 13V10Z',
  },
  banana: {
    color: '#ffdd18',
    label: 'Banana',
    path: 'M14 3H20L18 7Q18 19 29 19L31 16Q32 26 20 23L24 28Q18 31 15 22Q10 29 1 24Q12 21 14 12Q8 19 3 14Q10 14 14 7Z',
  },
};
export const itemOrder = Object.keys(items);
export const spinDuration = 0.86;
export const shieldDuration = 7;

function notify(car, text) {
  car.notice = text;
  car.noticeTime = 1.1;
}

function block(car, sound) {
  car.shield = 0;
  car.blockFlash = 0.38;
  notify(car, 'BLOCKED!');
  if (car.human) sound('block', car.i);
}

export function hit(car, kind, sound) {
  if (car.finish || car.spin) return;
  if (car.shield > 0) {
    block(car, sound);
    if (kind === 'cat') {
      // Bounce clear of the paws and keep the kart's forward speed.
      car.x = (Math.sign(car.x) || (car.i % 2 ? 1 : -1)) * 6.35;
      car.angle = car.slide = car.steer = 0;
    }
    return;
  }
  car.noticeTime = 0;
  car.spin = spinDuration;
  car.spinSide = Math.sign(car.x) || (car.i % 2 ? 1 : -1);
  car.spinFrom = car.x;
  car.spinTo = kind === 'cat' ? car.spinSide * 6.35 : car.x;
  car.spinCause = kind;
  car.angle = car.steer = car.slide = car.boost = car.drift = car.v = 0;
  if (kind === 'cat') car.item = null;
  if (car.human) sound(kind === 'banana' ? 'slip' : 'bump', car.i);
}

const wrap = (v, length) => ((v % length) + length) % length;
function nextRacer(game, owner) {
  let nearest = null,
    gap = 180;
  for (const other of game.cars) {
    if (other === owner || other.finish || other.spin) continue;
    const distance = wrap(other.s - owner.s, game.track.length);
    if (distance > 0.1 && distance < gap) {
      nearest = other;
      gap = distance;
    }
  }
  return nearest;
}

function activate(game, car, sound) {
  const kind = car.item;
  if (kind === 'rocket') {
    const target = nextRacer(game, car);
    if (!target) {
      car.boost = Math.max(car.boost, 1.1);
      notify(car, 'ROCKET DASH');
    } else {
      game.rockets.push({ owner: car.i, target: target.i, s: car.s, x: car.x, age: 0 });
      notify(car, 'CHASING ' + target.name.toUpperCase());
      if (target.human) sound('incoming', target.i);
    }
  } else if (kind === 'banana') {
    game.peels.push({ owner: car.i, s: car.s - 3.1, x: car.x, age: 0 });
    notify(car, 'PEEL DROPPED');
  } else if (kind === 'shield') {
    car.shield = shieldDuration;
  } else if (kind === 'turbo') {
    car.boost = Math.max(2.15, car.boost);
  }
  car.item = null;
  if (car.human) sound(kind === 'turbo' ? 'boost' : kind, car.i);
}

// Resolve all button presses before resolving any hits, regardless of player order.
export function useItems(game, inputs, dt, sound) {
  for (const car of game.cars) {
    car.shield = Math.max(0, car.shield - dt);
    car.blockFlash = Math.max(0, car.blockFlash - dt);
    car.noticeTime = Math.max(0, car.noticeTime - dt);
    if (car.finish) continue;
    const held = !!inputs[car.i]?.use;
    const pressed = held && !car.using;
    car.using = held;
    if (!car.item || car.spin) continue;
    if (car.human ? pressed : game.time >= car.useAt) activate(game, car, sound);
  }
}

export function updateItems(game, dt, sound) {
  const {
    cars,
    track: { length },
  } = game;
  for (const c of cars) c.incoming = false;
  for (let i = game.peels.length - 1; i >= 0; i--) {
    const peel = game.peels[i];
    peel.age += dt;
    const victim = cars.find(
      (c) =>
        c.i !== peel.owner &&
        !c.finish &&
        !c.spin &&
        Math.abs(c.x - peel.x) < 1.9 &&
        Math.abs(wrap(c.s - peel.s + length / 2, length) - length / 2) < 1.55,
    );
    if (victim) {
      const blocked = victim.shield > 0;
      hit(victim, 'banana', sound);
      notify(cars[peel.owner], blocked ? 'PEEL BLOCKED' : victim.name.toUpperCase() + ' SLIPPED!');
    }
    if (victim || peel.age >= 14) game.peels.splice(i, 1);
  }
  for (let i = game.rockets.length - 1; i >= 0; i--) {
    const rocket = game.rockets[i],
      target = cars[rocket.target];
    rocket.age += dt;
    if (target.finish || target.spin || rocket.age > 6) {
      game.rockets.splice(i, 1);
      continue;
    }
    // Use the nearest copy of the target on the closed circuit at the lap seam.
    const gap = wrap(target.s - rocket.s + length / 2, length) - length / 2;
    const travel = Math.min(86 * dt, gap);
    rocket.s += travel;
    rocket.x += (target.x - rocket.x) * Math.min(1, dt * 12);
    if (gap - travel < 1.6 && rocket.age >= 0.72) {
      const blocked = target.shield > 0;
      hit(target, 'rocket', sound);
      notify(cars[rocket.owner], blocked ? 'ROCKET BLOCKED' : 'HIT ' + target.name.toUpperCase() + '!');
      game.rockets.splice(i, 1);
    } else target.incoming = true;
  }
}

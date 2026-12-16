let ctx,
  gain,
  motors,
  muted = false;
export function unlock() {
  if (!window.AudioContext) return;
  if (!ctx) {
    ctx = new AudioContext();
    gain = ctx.createGain();
    gain.connect(ctx.destination);
    gain.gain.value = muted ? 0 : 0.32;
    motors = [-1, 1].map((side) => {
      const pan = ctx.createStereoPanner();
      pan.connect(gain);
      const volume = ctx.createGain();
      volume.gain.value = 0;
      volume.connect(pan);
      const filter = ctx.createBiquadFilter();
      filter.frequency.value = 350;
      filter.connect(volume);
      const motor = ctx.createOscillator();
      motor.type = 'sawtooth';
      motor.connect(filter);
      motor.start();
      const friction = ctx.createGain();
      friction.gain.value = 0;
      friction.connect(pan);
      const tire = ctx.createOscillator();
      tire.type = 'triangle';
      tire.connect(friction);
      tire.start();
      return { volume, motor, side, pan, tire, friction };
    });
  }
  if (ctx.state === 'suspended') ctx.resume();
}
export function mute() {
  muted = !muted;
  if (gain) gain.gain.value = muted ? 0 : 0.32;
  return muted;
}
export function engine(game) {
  if (!ctx) return;
  const t = ctx.currentTime;
  motors.forEach(({ motor, volume, pan, side, tire, friction }, i) => {
    const c = game && i < game.count ? game.cars[i] : null;
    pan.pan.setTargetAtTime(game?.count === 2 ? side * 0.64 : 0, t, 0.05);
    volume.gain.setTargetAtTime(c ? (game.count === 2 ? 0.12 : 0.19) : 0, t, 0.057);
    friction.gain.setTargetAtTime(c?.drift ? 0.075 : 0, t, 0.036);
    if (!c) return;
    tire.frequency.setTargetAtTime(615 + Math.sin(31 * t) * 49 + Math.sin(53 * t) * 96, t, 0.015);
    motor.frequency.setTargetAtTime(
      43 + Math.abs(c.v) * 2.1 + (Math.abs(c.v * 4) % 32) + Math.sin(21 * t) * 2 + i * 3,
      t,
      0.04,
    );
  });
}
export function sound(event) {
  if (!ctx || muted) return;
  const params = {
    tick: [460, 460, 0.15],
    go: [900, 960, 0.44],
    meow: [430, 290, 0.62],
    item: [660, 1760, 0.19],
    boost: [170, 750, 0.54],
    shield: [290, 1350, 0.6],
    block: [1190, 620, 0.38],
    rocket: [360, 1650, 0.48],
    incoming: [1260, 550, 0.45],
    banana: [440, 145, 0.23],
    slip: [920, 95, 0.53],
    bump: [93, 27, 0.22],
    select: [400, 800, 0.1],
    move: [570, 420, 0.055],
  }[event];
  const [f, end, d] = params,
    t = ctx.currentTime;
  const o = ctx.createOscillator(),
    v = ctx.createGain();
  o.type = event === 'bump' ? 'sawtooth' : 'triangle';
  o.frequency.setValueAtTime(f, t);
  if (event === 'meow') {
    o.frequency.exponentialRampToValueAtTime(810, t + 0.105);
    o.frequency.exponentialRampToValueAtTime(685, t + 0.245);
  }
  o.frequency.exponentialRampToValueAtTime(end, t + d);
  v.gain.setValueAtTime(0.42, t);
  if (event === 'meow') v.gain.linearRampToValueAtTime(0.32, t + 0.32);
  v.gain.exponentialRampToValueAtTime(0.001, t + d);
  o.connect(v);
  v.connect(gain);
  o.start();
  o.stop(t + d);
}

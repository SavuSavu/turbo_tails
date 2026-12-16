export const keys = new Set();
export function pads() {
  try {
    return Array.from(navigator.getGamepads?.() || []).filter((p) => p && p.connected !== false);
  } catch {
    return [];
  } // Some embedded pages disable the Gamepad API.
}
// Browser indices distinguish even identical controllers. Read a fresh snapshot
// each frame, keeping the surviving player's seat if one device goes away.
export class ControllerSlots {
  players = [null, null];

  sync(list) {
    const remaining = new Map(list.map((p) => [p.index, p]));
    this.players = this.players.map((old) => {
      if (!old) return null;
      const current = remaining.get(old.index);
      remaining.delete(old.index);
      return current ?? null;
    });
    for (const pad of remaining.values()) {
      const seat = this.players.indexOf(null);
      if (seat < 0) break;
      this.players[seat] = pad;
    }
  }

  swap() {
    this.players.reverse();
  }

  inputs(count) {
    if (count === 1) return [readInput(0, 1, this.players[0] ?? this.players[1])];
    return this.players.map((pad, i) => readInput(i, 2, pad));
  }
}
const press = (pad, i) => pad?.buttons[i]?.value || 0;
export function readInput(i, count, pad) {
  const held = (...codes) => codes.some((k) => keys.has(k));
  const p1 = i === 0,
    p2 = i === 1 || count === 1;
  const stick = pad?.axes[0] || 0;
  const digital = (a, b) => Number((p1 && held(a)) || (p2 && held(b)));
  return {
    steer:
      digital('KeyD', 'ArrowRight') - digital('KeyA', 'ArrowLeft') ||
      press(pad, 15) - press(pad, 14) ||
      (Math.abs(stick) > 0.16 ? (Math.sign(stick) * (Math.abs(stick) - 0.16)) / 0.84 : 0),
    throttle: Math.max(digital('KeyW', 'ArrowUp'), press(pad, 7), press(pad, 0)),
    brake: Math.max(digital('KeyS', 'ArrowDown'), press(pad, 6), press(pad, 1)),
    drift: !!(digital('ShiftLeft', 'ShiftRight') || press(pad, 5) || press(pad, 2)),
    use: !!(digital('Space', 'Enter') || press(pad, 4) || press(pad, 3)),
  };
}
let previous = new Map();
export function poll(list, action, ignoreJoinPress = false) {
  const next = new Map();
  let command;
  for (const pad of list) {
    const down = [
      press(pad, 12) || pad.axes[1] < -0.6,
      press(pad, 13) || pad.axes[1] > 0.6,
      press(pad, 0),
      press(pad, 1),
      press(pad, 9),
      press(pad, 14),
      press(pad, 15),
    ];
    const prev = previous.get(pad.index) ?? (ignoreJoinPress ? down : []);
    next.set(pad.index, down);
    down.forEach((v, i) => {
      if (!v || prev[i]) return;
      if (i === 4) command = 'Start';
      else command ??= ['ArrowUp', 'ArrowDown', 'Enter', 'Back', 'Start', 'ArrowLeft', 'ArrowRight'][i];
    });
  }
  previous = next;
  // Two Start presses on one frame should pause once, never immediately resume.
  if (command) action(command);
}

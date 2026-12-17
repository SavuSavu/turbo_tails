// Project gravity onto the right edge of the current screen. This also handles a
// phone held nearly upright, where gamma alone can flip or be very noisy.
export function screenTilt(beta, gamma, angle) {
  if (![beta, gamma, angle].every(Number.isFinite)) return null;
  const r = Math.PI / 180;
  const sideways =
    Math.cos(beta * r) * Math.sin(gamma * r) * Math.cos(angle * r) +
    Math.sin(beta * r) * Math.sin(angle * r);
  return Math.asin(Math.max(-1, Math.min(1, sideways))) / r;
}
export function tiltInput(degrees) {
  if (Math.abs(degrees) <= 2.5) return 0;
  return Math.sign(degrees) * Math.min(1, (Math.abs(degrees) - 2.5) / 22);
}
export class TiltSteering {
  enabled = false;
  waiting = false;
  message = '';
  reading = null;
  center = null;
  steer = 0;
  generation = 0;
  constructor(host) {
    this.host = host;
  }
  onSample = (event) => {
    const angle = this.host.screen.orientation?.angle ?? this.host.orientation ?? 0;
    const value = screenTilt(event.beta, event.gamma, angle);
    if (value === null) return;
    if (this.angle !== angle || this.center === null) {
      this.center = value;
      this.steer = 0;
      this.angle = angle;
    }
    this.reading = value;
    this.steer = tiltInput(value - this.center);
    if (!this.enabled) {
      clearTimeout(this.timer);
      this.waiting = false;
      this.enabled = true;
      this.message = '';
    }
  };
  recenter() {
    this.center = this.reading;
    this.steer = 0;
  }
  stop(message = '') {
    this.generation++;
    clearTimeout(this.timer);
    this.host.removeEventListener('deviceorientation', this.onSample);
    this.reading = this.center = null;
    this.steer = 0;
    this.waiting = this.enabled = false;
    this.message = message;
  }
  async start() {
    this.stop();
    const id = this.generation;
    const api = this.host.DeviceOrientationEvent;
    if (!this.host.isSecureContext || !api) {
      this.stop('Tilt needs motion sensors and HTTPS. Touch steering is active.');
      return;
    }
    this.waiting = true;
    try {
      // Safari requires this call directly in the button's activation handler.
      if (typeof api.requestPermission === 'function') {
        const result = await api.requestPermission();
        if (id !== this.generation) return;
        if (result !== 'granted') throw new Error('motion permission');
      }
      this.host.addEventListener('deviceorientation', this.onSample);
      this.timer = setTimeout(() => {
        if (id === this.generation && !this.enabled)
          this.stop('No tilt readings received. Touch steering is active.');
      }, 2600);
    } catch {
      if (id === this.generation) this.stop('Motion access unavailable. Touch steering is active.');
    }
  }
}

export class TouchInput {
  held = new Map();
  taps = new Set();
  clear() {
    this.held.clear();
    this.taps.clear();
  }
  press(id, seat, control) {
    this.held.set(id, { seat, control });
    if (control === 'use') this.taps.add(seat);
  }
  release(id) {
    this.held.delete(id);
  }
  down(seat, control) {
    for (const entry of this.held.values()) {
      if (entry.seat === seat && entry.control === control) return true;
    }
    return false;
  }
  merge(input, seat, automatic, tilt) {
    const held = (control) => this.down(seat, control);
    const turn = Number(held('right')) - Number(held('left'));
    input.steer = turn || input.steer || tilt;
    input.brake = held('brake') ? 1 : input.brake;
    if (input.brake) input.throttle = 0;
    else if (automatic || held('gas')) input.throttle = 1;
    input.drift ||= held('drift');
    input.use = this.taps.delete(seat) || input.use;
    return input;
  }
}

// Pointer capture keeps each thumb paired with its player even across the split.
export function attachPad(view, seat, touch) {
  const panel = document.createElement('div');
  panel.className = 'drive';
  const arrow = '<svg viewBox="0 0 32 32"><path d="M24 3h-9L3 16l12 13h9L12 16z"/></svg>';
  panel.innerHTML = `
    <div class="turns">
      <button data-drive="left" aria-label="Steer left">${arrow}</button>
      <button data-drive="right" aria-label="Steer right">${arrow}</button>
    </div>
    <div class="pedals">
      <button data-drive="brake">Brake</button>
      <button data-drive="drift">Drift</button>
      <button data-drive="gas">Gas</button>
      <button data-drive="use" aria-label="Use item" hidden></button>
    </div>`;
  view.append(panel);
  const buttons = Array.from(panel.querySelectorAll('button'));
  const turns = panel.querySelector('.turns');
  const refresh = () =>
    buttons.forEach((b) => b.classList.toggle('pressed', touch.down(seat, b.dataset.drive)));
  panel.addEventListener('pointerdown', (e) => {
    const button = e.target.closest('button');
    if (!button || e.button !== 0) return;
    e.preventDefault();
    // Touch gets implicit capture on the pressed button. Capture mouse drags as well.
    if (e.pointerType === 'mouse' && e.isTrusted) panel.setPointerCapture?.(e.pointerId);
    touch.press(e.pointerId, seat, button.dataset.drive);
    refresh();
  });
  panel.addEventListener('pointermove', (e) => {
    const held = touch.held.get(e.pointerId);
    if (!held || !['left', 'right'].includes(held.control)) return;
    const over = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-drive]');
    if (panel.contains(over) && ['left', 'right'].includes(over.dataset.drive)) {
      held.control = over.dataset.drive;
      refresh();
    }
  });
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    panel.addEventListener(name, (e) => {
      touch.release(e.pointerId);
      refresh();
    });
  }
  panel.oncontextmenu = (e) => e.preventDefault();
  return {
    panel,
    use: panel.querySelector('[data-drive="use"]'),
    refresh,
    indicate(value) {
      turns.classList.toggle('tilt-left', value < -0.09);
      turns.classList.toggle('tilt-right', value > 0.09);
    },
  };
}

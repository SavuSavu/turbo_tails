import { tracks, names, paint, circuit, start, step } from './sim.js';
import { keys, pads, ControllerSlots, poll } from './input.js';
import { items, itemOrder } from './powerups.js';
import { unlock, sound, engine, mute } from './audio.js';
import { createWorld, createRenderer } from './world.js';
const $ = (s) => document.querySelector(s),
  home = $('#home'),
  race = $('#race'),
  shade = $('#shade'),
  modal = $('#modal'),
  hud = $('#hud');
const icon = (id) => '<svg aria-hidden="true"><use href="#' + id + '"/></svg>';
const save = (k, v) => {
  try {
    localStorage.setItem('tt-' + k, v);
  } catch {}
};
const get = (k) => {
  try {
    return Number(localStorage.getItem('tt-' + k)) || 0;
  } catch {
    return 0;
  }
};
const clock = (t) => {
  const cs = Math.round(t * 100);
  return Math.floor(cs / 6000) + ':' + ((cs % 6000) / 100).toFixed(2).padStart(5, '0');
};
const ordinal = (n) => n + (['', 'st', 'nd', 'rd'][n] || 'th');
const courses = tracks.map((_, i) => circuit(i));
let index = Math.abs(Math.trunc(get('track'))) % tracks.length,
  mode = 'menu',
  num = 1,
  selected = 0,
  buttons = [],
  cancel,
  game,
  world,
  renderer,
  views = [];
const controllers = new ControllerSlots();
function select(i, beep = true) {
  if (!buttons.length) return;
  const next = (i + buttons.length) % buttons.length;
  if (beep && next !== selected) sound('move');
  selected = next;
  buttons.forEach((btn, j) => btn.classList.toggle('active', selected === j));
  if (mode !== 'menu') buttons[next].scrollIntoView({ block: 'nearest' });
}
function choices(parent, list, initial = 0) {
  buttons = list.map(([text, fn]) => {
    const b = document.createElement('button');
    b.className = parent === modal ? 'action' : 'choice';
    b.innerHTML = text;
    const i = parent.querySelectorAll('.choice,.action').length;
    b.onpointerenter = () => select(i);
    b.onclick = () => {
      unlock();
      sound('select');
      fn();
    };
    parent.append(b);
    return b;
  });
  select(initial, false);
}
function menu() {
  modal.replaceChildren();
  mode = 'menu';
  cancel = null;
  shade.hidden = true;
  home.hidden = false;
  race.hidden = true;
  $('#pauseBtn').hidden = true;
  world?.dispose();
  world = null;
  game = null;
  keys.clear();
  engine(null);
  $('#course span').textContent = tracks[index].name;
  const nav = $('#menu');
  nav.innerHTML = '';
  const button = (img, label) =>
    icon(img) + '<span>' + label + '</span>' + icon('next').replace('<svg', '<svg class="go"');
  choices(
    nav,
    [
      [button('person', 'Single Player'), () => launch(1)],
      [button('people', 'Split Screen'), split],
      [button('pad', 'Controls'), () => controls(menu)],
    ],
    num - 1,
  );
}
function panel(title, body, options, back, initial = 0) {
  shade.hidden = false;
  cancel = back;
  modal.innerHTML =
    '<h2>' + title + '</h2>' + body + (back ? '<button class="close" aria-label="Back">×</button>' : '');
  if (back) modal.querySelector('.close').onclick = back;
  choices(modal, options, initial);
  modal.scrollTop = 0;
}
function pickupIcon(kind) {
  const { color, path } = items[kind];
  return `<svg viewBox="0 0 32 32" aria-hidden="true"><path fill="${color}" fill-rule="evenodd" d="${path}"/></svg>`;
}
const help = {
  turbo: 'Burst of speed',
  banana: 'Drop a peel behind you',
  rocket: 'Chase a rival or dash',
  shield: 'Block one hit for 7s',
};
function controls(back) {
  mode = 'controls';
  const rows = [
    ['Action', 'P1', 'P2', 'Pad'],
    ['Accelerate', 'W', '↑', 'RT / A'],
    ['Brake / Rev.', 'S', '↓', 'LT / B'],
    ['Steer', 'A D', '← →', 'Stick'],
    ['Drift', 'L Shift', 'R Shift', 'RB / X'],
    ['Use item', 'Space', 'Enter', 'LB / Y'],
    ['Pause', 'Esc', 'Esc', 'Start'],
  ];
  panel(
    'Controls',
    rows
      .map(
        (r, i) =>
          '<div class="row ' +
          (i ? '' : 'head') +
          '">' +
          r.map((v) => '<span>' + v + '</span>').join('') +
          '</div>',
      )
      .join('') +
      '<div class="guide">' +
      itemOrder
        .map(
          (kind) =>
            `<div>${pickupIcon(kind)}<span><b>${items[kind].label}</b>${help[kind]}</span></div>`,
        )
        .join('') +
      '</div>' +
      '<p>Drive through a token to store one item. Orange arrows boost you instantly. Hold drift through a turn, then release for a boost.</p><p>When money falls, dodge the cat or use a shield. Solo racers can use either set of keys.</p>',
    [['Back', back]],
    back,
  );
}
function split() {
  mode = 'split';
  num = 2;
  panel(
    'Split Screen',
    '<div class="row head"><span>Racer</span><span>Drive</span><span>Drift</span><span>Use item</span></div><div class="row"><span class="red">P1 • Finn</span><span>WASD</span><span>L Shift</span><span>Space</span></div><div class="row"><span class="blue">P2 • Bandit</span><span>Arrows</span><span>R Shift</span><span>Enter</span></div>' +
      devicePanel,
    [['Start Race', () => launch(2)], swapOption, ['Controls', () => controls(split)]],
    menu,
  );
  showDevices();
}
const devicePanel = `
  <div id="devices" aria-live="polite">
    <div class="red">${icon('pad')} P1 <span></span></div>
    <div class="blue">${icon('pad')} P2 <span></span></div>
  </div>
  <p id="padHint"></p>`;
const swapOption = [
  'Swap Controllers',
  () => {
    controllers.swap();
    showDevices();
  },
];
function showDevices() {
  const count = controllers.players.filter(Boolean).length;
  const badges = $('#devices').children;
  controllers.players.forEach((pad, i) => {
    const badge = badges[i];
    update(badge.querySelector('span'), pad ? 'Gamepad ' + (pad.index + 1) : 'Keyboard');
    const active =
      pad && (pad.buttons.some((b) => b.pressed || b.value > 0.2) || Math.abs(pad.axes[0]) > 0.25);
    badge.classList.toggle('receiving', !!active);
  });
  update(
    $('#padHint'),
    count === 2
      ? 'Both controllers are ready. Squeeze a trigger to check your player.'
      : count === 1
        ? 'Press a trigger on a second controller to join, or use the keyboard.'
        : 'Share a keyboard or press a trigger on each controller to join.',
  );
  buttons[1].hidden = !count;
  update(buttons[1], count === 2 ? 'Swap Controllers' : 'Switch Controller');
  if (buttons[selected].hidden) select(0);
}
function projection(track) {
  const xs = track.samples.map((p) => p.x),
    zs = track.samples.map((p) => p.z);
  const x = Math.min(...xs),
    z = Math.min(...zs),
    w = Math.max(...xs) - x,
    h = Math.max(...zs) - z;
  return { w: w + 52, h: h + 52, xy: (p) => [p.x - x + 26, p.z - z + 26] };
}
function trackList() {
  mode = 'track';
  panel(
    'Choose Circuit',
    '<p>3 laps &nbsp; / &nbsp; 8 racers</p>',
    courses.map((t, i) => {
      const { w, h, xy } = projection(t),
        best = get('best' + i);
      const line = t.samples
        .filter((_, k) => k % 9 === 0)
        .map((p) => xy(p).map(Math.round).join(','))
        .join(' ');
      return [
        '<svg viewBox="0 0 ' +
          w +
          ' ' +
          h +
          '"><polygon points="' +
          line +
          '" stroke="currentColor" fill="none" stroke-width="16" stroke-linejoin="round"/></svg>' +
          t.spec.name +
          '<small>' +
          (best ? clock(best) : Math.round(t.length) + ' m') +
          '</small>',
        () => {
          index = i;
          save('track', i);
          menu();
        },
      ];
    }),
    menu,
    index,
  );
}
function launch(count) {
  num = count;
  mode = 'running';
  cancel = null;
  keys.clear();
  shade.hidden = true;
  home.hidden = true;
  race.hidden = false;
  $('#pauseBtn').hidden = false;
  world?.dispose();
  world = null;
  remainder = 0;
  game = start(courses[index], num);
  try {
    if (!renderer) {
      renderer = createRenderer();
      race.prepend(renderer.domElement);
    }
    world = createWorld(renderer, game);
  } catch (e) {
    console.error(e);
    mode = 'error';
    panel(
      'Graphics unavailable',
      '<p>This game needs WebGL 2. Enable hardware acceleration or try another browser.</p>',
      [['Main menu', menu]],
      menu,
    );
    return;
  }
  hud.className = num === 2 ? 'split' : '';
  hud.innerHTML = '';
  views = game.cars.slice(0, num).map((c) => {
    const el = document.createElement('div');
    el.className = 'view';
    el.innerHTML =
      '<div class="stat"></div><div class="item"></div><div class="speed"></div><canvas class="map" width="460" height="360"></canvas><div class="message"></div><div class="warning" hidden></div>';
    hud.append(el);
    const ctx = el.querySelector('canvas').getContext('2d'),
      { xy, w, h } = projection(game.track);
    const scale = Math.min(450 / w, 350 / h);
    ctx.setTransform(scale, 0, 0, scale, 230 - (w * scale) / 2, 180 - (h * scale) / 2);
    const path = new Path2D();
    game.track.samples.forEach((p) => path.lineTo(...xy(p)));
    path.closePath();
    return {
      c,
      ctx,
      path,
      xy,
      w,
      h,
      stat: el.children[0],
      item: el.children[1],
      speed: el.children[2],
      msg: el.children[4],
      alert: el.children[5],
    };
  });
  last = performance.now();
  draw();
}
function pause() {
  if (mode !== 'running') return;
  mode = 'paused';
  keys.clear();
  engine(null);
  panel(
    'Paused',
    '<p>' +
      tracks[index].name +
      ' &nbsp; / &nbsp; ' +
      (num === 2 ? 'Split Screen' : 'Single Player') +
      '</p>' +
      (num === 2 ? devicePanel : ''),
    [
      ['Resume', resume],
      ...(num === 2 ? [swapOption] : []),
      ['Restart Race', () => launch(num)],
      ['Controls', () => controls(pauseFromControls)],
      ['Main Menu', menu],
    ],
    resume,
  );
  if (num === 2) showDevices();
}
function pauseFromControls() {
  mode = 'running';
  pause();
}
function resume() {
  shade.hidden = true;
  mode = 'running';
  cancel = null;
  keys.clear();
  last = performance.now();
}
function results() {
  mode = 'results';
  engine(null);
  const places = game.cars.slice().sort((a, b) => a.rank - b.rank);
  const winner = places[0];
  const best = Math.min(...game.cars.slice(0, num).map((c) => c.finish));
  const record = !get('best' + index) || get('best' + index) > best;
  if (record) save('best' + index, best);
  const msg =
    num === 1
      ? winner.human
        ? 'Victory!'
        : ordinal(game.cars[0].rank) + ' Place'
      : winner.human
        ? 'Player ' + (winner.i + 1) + ' wins!'
        : winner.name + ' wins!';
  panel(
    msg,
    '<p>' +
      tracks[index].name +
      (record ? ' &nbsp; • &nbsp; New personal best!' : '') +
      '</p>' +
      places
        .map(
          (c) =>
            '<div class="row ' +
            (c.human ? 'head' : '') +
            '"><span>' +
            ordinal(c.rank) +
            '</span><span>' +
            names[c.i] +
            '</span><span>' +
            (c.human ? 'P' + (c.i + 1) : 'CPU') +
            '</span><span>' +
            (c.finish ? clock(c.finish) : 'Racing') +
            '</span></div>',
        )
        .join(''),
    [
      ['Race Again', () => launch(num)],
      ['Main Menu', menu],
    ],
    menu,
  );
}
function update(el, str) {
  if (el._html !== str) {
    el.innerHTML = str;
    el._html = str;
  }
}
function draw() {
  world.render();
  const t = game.time;
  for (const { stat, speed, item, msg, alert, c, ctx, path, xy, w, h } of views) {
    const lap = Math.max(1, Math.min(3, 1 + Math.floor(c.s / game.track.length)));
    update(
      stat,
      '<strong>' +
        c.rank +
        '<small>' +
        ordinal(c.rank).slice(1) +
        '</small></strong><div>' +
        (num > 1
          ? '<span class="' + (c.i ? 'blue' : 'red') + '">P' + (c.i + 1) + '</span> &nbsp;'
          : '') +
        'LAP ' +
        lap +
        ' / 3</div>',
    );
    update(speed, '<b>' + Math.round(Math.abs(c.v) * 3.6) + '</b> KM/H');
    const info = [];
    if (c.item) {
      const pad = controllers.players[c.i] || (num === 1 && controllers.players[1]);
      const key = pad ? 'LB / Y' : c.i ? 'ENTER' : 'SPACE';
      info.push(`<div class="held">${pickupIcon(c.item)}${items[c.item].label}<kbd>${key}</kbd></div>`);
    }
    if (c.shield > 0)
      info.push(`<div class="guard">${pickupIcon('shield')}SHIELD ${Math.ceil(c.shield)}s</div>`);
    if (c.noticeTime) info.push('<div>' + c.notice + '</div>');
    if (c.boost || c.drift)
      info.push(
        '<div>' + (c.boost ? 'BOOST!' : c.drift > 0.48 ? 'DRIFT • CHARGED' : 'DRIFT') + '</div>',
      );
    item.hidden = !info.length || !!c.finish;
    update(item, info.join(''));
    update(
      msg,
      c.finish
        ? ordinal(c.rank) + ' PLACE<small>' + clock(c.finish) + '</small>'
        : t < 0
          ? Math.min(3, Math.ceil(-t)) + '<small>' + tracks[index].name.toUpperCase() + '</small>'
          : t < 0.84
            ? 'GO!'
            : '',
    );
    alert.hidden = !(c.spin || c.warning || c.incoming) || !!c.finish;
    alert.classList.toggle('hit', c.spin > 0 || c.incoming);
    const reason =
      c.spinCause === 'banana' ? 'SLIPPED!' : c.spinCause === 'rocket' ? 'ROCKET HIT!' : 'SPINOUT!';
    update(alert, c.spin ? reason : c.incoming ? 'ROCKET INCOMING!' : '← &nbsp; DODGE THE CAT &nbsp; →');
    ctx.clearRect(-250, -250, w + 500, h + 500);
    ctx.lineWidth = 23;
    ctx.strokeStyle = '#07152ecd';
    ctx.stroke(path);
    ctx.lineWidth = 10;
    ctx.strokeStyle = '#ffffffed';
    ctx.stroke(path);
    for (const cat of game.cats) {
      if (!cat.age) continue;
      const [x, y] = xy(game.track.at(cat.s));
      ctx.beginPath();
      ctx.arc(x, y, 13, 0, Math.PI * 2);
      ctx.fillStyle = '#ff4326';
      ctx.fill();
      ctx.fillStyle = 'white';
      ctx.fillRect(x - 2, y - 9, 4, 10);
      ctx.fillRect(x - 2, y + 4, 4, 4);
    }
    for (const r of [...game.cars.filter((k) => k !== c), c]) {
      const [a, b] = xy(game.track.at(r.s));
      ctx.beginPath();
      ctx.arc(a, b, r === c ? 15 : r.human ? 12 : 7, 0, Math.PI * 2);
      ctx.fillStyle = '#' + paint[r.i].toString(16).padStart(6, '0');
      ctx.fill();
      ctx.strokeStyle = r === c ? 'white' : '#121834';
      ctx.lineWidth = r === c ? 5 : 3;
      ctx.stroke();
    }
  }
}
function action(key) {
  if (mode === 'running') {
    if (key === 'Escape' || key === 'Start') pause();
    return;
  }
  if (key === 'Escape' || key === 'Back') {
    cancel?.();
    return;
  }
  if (key === 'Enter' || key === 'Space' || key === 'Start') {
    buttons[selected]?.click();
    return;
  }
  const dir = key === 'ArrowDown' || key === 'KeyS' ? 1 : key === 'ArrowUp' || key === 'KeyW' ? -1 : 0;
  if (dir) {
    let i = selected;
    do {
      i = (i + dir + buttons.length) % buttons.length;
    } while (buttons[i].hidden);
    select(i);
  }
  if (mode === 'menu' && (key === 'ArrowRight' || key === 'ArrowLeft')) trackList();
}
window.addEventListener('gamepaddisconnected', ({ gamepad }) => {
  const seat = controllers.players.findIndex((p) => p?.index === gamepad.index);
  if (seat >= 0 && (num === 2 || seat === 0 || !controllers.players[0])) pause();
});
document.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.altKey || e.metaKey) return;
  unlock();
  keys.add(e.code);
  if (
    [
      'Space',
      'Enter',
      'Escape',
      'ArrowUp',
      'ArrowDown',
      'ArrowLeft',
      'ArrowRight',
      'ShiftRight',
      'ShiftLeft',
    ].includes(e.code)
  )
    e.preventDefault();
  if (!e.repeat) action(e.code);
});
document.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => {
  keys.clear();
  pause();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pause();
});
document.addEventListener('pointerdown', unlock);
$('#course').onclick = trackList;
$('#pauseBtn').innerHTML = icon('pause');
$('#pauseBtn').onclick = pause;
const audio = $('#audio'),
  full = $('#fullscreen');
audio.innerHTML = icon('sound');
audio.onclick = () => {
  const off = mute();
  audio.innerHTML = icon(off ? 'mute' : 'sound');
  audio.ariaLabel = off ? 'Unmute' : 'Mute';
  if (!off) sound('select');
};
function fullscreenIcon() {
  const on = !!document.fullscreenElement;
  full.innerHTML = icon(on ? 'restore' : 'full');
  full.ariaLabel = on ? 'Exit full screen' : 'Full screen';
}
fullscreenIcon();
document.onfullscreenchange = fullscreenIcon;
full.hidden = !document.fullscreenEnabled;
full.onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch {
    full.hidden = true;
  }
};
let last = performance.now(),
  remainder = 0;
function loop(now) {
  const list = pads();
  controllers.sync(list);
  poll(list, action, mode === 'split' || mode === 'paused');
  if (mode === 'split' || (mode === 'paused' && num === 2)) showDevices();
  if (mode === 'menu') {
    const hints = $('.hints');
    update(
      hints,
      list.length
        ? '<span><kbd>↕</kbd> Navigate</span><span><kbd>A</kbd> Select</span><span><kbd>←</kbd><kbd>→</kbd> Circuit</span>'
        : '<span><kbd>↑</kbd><kbd>↓</kbd> Navigate</span><span><kbd>Enter</kbd> Select</span>',
    );
  }
  if (mode === 'running') {
    remainder += Math.max(0, Math.min((now - last) / 1000, 0.15));
    const inputs = controllers.inputs(num);
    while (remainder >= 1 / 120) {
      step(game, inputs, 1 / 120, sound);
      remainder -= 1 / 120;
    }
    engine(game);
    draw();
    if (views.every((v) => v.c.finish)) results();
  }
  last = now;
  requestAnimationFrame(loop);
}
menu();
requestAnimationFrame(loop);

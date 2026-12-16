import * as T from 'three';
import { paint, mod } from './sim.js';
import { items, itemOrder, spinDuration } from './powerups.js';
const PI = Math.PI,
  TAU = PI * 2;
const white = 0xffffff,
  black = 0x14182b,
  steel = 0xa9bbce,
  red = 0xf73831;
const cube = new T.BoxGeometry(),
  ball = new T.SphereGeometry(1, 12, 8),
  rock = new T.IcosahedronGeometry(1, 0);
const tubes = new Map();
function tube(top = 1, n = 12) {
  const key = top + ':' + n;
  if (!tubes.has(key)) tubes.set(key, new T.CylinderGeometry(top, 1, 1, n));
  return tubes.get(key);
}
// Combine solid parts into a single draw call per scenery section or moving object.
class Batch {
  pos = [];
  norm = [];
  rgb = [];
  idx = [];
  add(geo, color, x, y, z, w, h, d, rx = 0, ry = 0, rz = 0) {
    const matrix = new T.Matrix4().compose(
      new T.Vector3(x, y, z),
      new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz, 'YXZ')),
      new T.Vector3(w, h, d),
    );
    const normal = new T.Matrix3().getNormalMatrix(matrix);
    const c = new T.Color(color),
      v = new T.Vector3(),
      start = this.pos.length / 3;
    const { position, normal: n } = geo.attributes;
    for (let i = 0; i < position.count; i++) {
      v.fromBufferAttribute(position, i).applyMatrix4(matrix);
      this.pos.push(v.x, v.y, v.z);
      v.fromBufferAttribute(n, i).applyNormalMatrix(normal);
      this.norm.push(v.x, v.y, v.z);
      this.rgb.push(c.r, c.g, c.b);
    }
    if (geo.index) for (const j of geo.index.array) this.idx.push(start + j);
    else for (let j = 0; j < position.count; j++) this.idx.push(start + j);
  }
  box(...args) {
    this.add(cube, ...args);
  }
  oval(...args) {
    this.add(ball, ...args);
  }
  mesh(gloss = false) {
    const g = new T.BufferGeometry();
    for (const [k, v] of [
      ['position', this.pos],
      ['normal', this.norm],
      ['color', this.rgb],
    ])
      g.setAttribute(k, new T.Float32BufferAttribute(v, 3));
    g.setIndex(this.idx);
    return new T.Mesh(
      g,
      gloss
        ? new T.MeshPhongMaterial({ vertexColors: true, shininess: 35, specular: 0x313137 })
        : new T.MeshLambertMaterial({ vertexColors: true }),
    );
  }
}
function texture(w, h, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  draw(ctx, w, h);
  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}
function asphalt(random) {
  return texture(1024, 512, (c, w, h) => {
    const data = c.createImageData(w, h);
    for (let i = 0; i < w * h; i++) {
      const x = i % w,
        y = (i / w) | 0;
      const value =
        96 +
        random() * 38 -
        18 * Math.pow(Math.sin(x * 0.01227), 8) +
        4 * Math.cos(x * 0.47) +
        3 * Math.sin(y * 0.08 + x * 0.21);
      data.data.set([value - 9, value - 5, value + 5, 255], i * 4);
    }
    c.putImageData(data, 0, 0);
    c.fillStyle = '#fffcde';
    c.fillRect(17, 0, 10, h);
    c.fillRect(w - 27, 0, 10, h);
    c.fillStyle = '#ffffff88';
    c.fillRect(508, 0, 8, 184);
  });
}
// Paint shadows and rubber marks in track coordinates so they follow the banking.
function markings(scene, track) {
  const { length, at } = track;
  const mask = texture(256, 4096, (c, w, h) => {
    c.translate(w / 2, h);
    c.scale(w / 22, -h / length);
    c.lineCap = 'round';
    for (let j = 0; j < length; j += 10) {
      for (const side of [-1, 1]) {
        if ((j + side * 10) % 50 !== 0 && !(side === 1 && j % 30 === 0)) continue;
        const yaw = at(j).yaw,
          dx = Math.cos(yaw) * 6 + Math.sin(yaw) * 4,
          dz = Math.sin(yaw) * 6 - Math.cos(yaw) * 4;
        c.save();
        c.translate(side * 14, j);
        c.strokeStyle = '#09122e88';
        c.lineWidth = 0.49;
        c.beginPath();
        c.moveTo(0, 0);
        c.lineTo(dx, dz);
        c.stroke();
        c.translate(dx, dz);
        c.fillStyle = '#0611336b';
        for (let k = 0; k < 9; k++) {
          c.rotate(2.4);
          c.beginPath();
          c.ellipse(2, 0, 2.7, 0.67, 0, 0, TAU);
          c.fill();
        }
        c.restore();
      }
    }
    for (let j = 0; j < length; j += 4) {
      const turn = at(j).turn;
      if (Math.abs(turn) < 0.014) continue;
      c.strokeStyle = '#03071722';
      c.lineWidth = 0.32;
      for (const side of [-1, 1]) {
        c.beginPath();
        for (let s = j; s <= j + 13; s += 0.5)
          c.lineTo(side * 0.93 + Math.sign(turn) * 2.5 + Math.sin(s / 16) * 1.75, s);
        c.stroke();
      }
    }
    c.fillStyle = '#0c112f70';
    c.fillRect(-10.9, -4, 21.8, 2.2);
  });
  const g = new T.PlaneGeometry(22, length, 1, Math.ceil(length));
  const coords = g.attributes.position;
  for (let i = 0; i < coords.count; i++) {
    const p = at(coords.getY(i) + length * 0.5, coords.getX(i), 0.06);
    coords.setXYZ(i, p.x, p.y, p.z);
  }
  scene.add(
    new T.Mesh(
      g,
      new T.MeshBasicMaterial({
        map: mask,
        transparent: true,
        side: T.DoubleSide,
        depthWrite: false,
        forceSinglePass: true,
      }),
    ),
  );
}
function road(scene, track, rng) {
  const { at, length } = track;
  const n = Math.ceil(length / 2) * 2;
  function strip(x1, x2, y1, y2, colors, tex = null, start = 0, size = length, steps = n, rep = 1) {
    const pts = [],
      uv = [],
      rgb = [];
    for (let i = 0; i < steps; i++) {
      const a = start + (size * i) / steps,
        b = start + (size * (i + 1)) / steps;
      const color = new T.Color(colors[Math.floor(i / rep) % colors.length]);
      const left = at(a, x1, y1),
        right = at(a, x2, y2),
        end = at(b, x2, y2),
        far = at(b, x1, y1);
      for (const p of [left, right, end, left, end, far]) {
        pts.push(p.x, p.y, p.z);
        rgb.push(color.r, color.g, color.b);
        uv.push(
          p === left || p === far ? 0 : 1,
          ((p === left || p === right ? i : i + 1) / steps) *
            (tex && size === length ? Math.round(size / 9) : 1),
        );
      }
    }
    const g = new T.BufferGeometry();
    for (const [k, v, s] of [
      ['position', pts, 3],
      ['uv', uv, 2],
      ['color', rgb, 3],
    ])
      g.setAttribute(k, new T.Float32BufferAttribute(v, s));
    g.computeVertexNormals();
    scene.add(
      new T.Mesh(g, new T.MeshBasicMaterial({ vertexColors: true, map: tex, side: T.DoubleSide })),
    );
  }
  strip(-8, 8, 0, 0, [white], asphalt(rng));
  for (const side of [-1, 1]) {
    const x = side * 11.4;
    strip(8 * side, 8.85 * side, 0.015, 0.1, [white, red], null, 0, length, n, 3);
    strip(
      8.85 * side,
      x,
      0.09,
      -0.01,
      [track.spec.land, track.spec.land - 0x050405],
      null,
      0,
      length,
      n,
      8,
    );
    strip(x, side * 17, 0, -0.8, [track.spec.land]);
    strip(side * 17, side * 21, -0.8, -25, [0xa48b76, 0xb7a088, 0xc0ad95], null, 0, length, n, 7);
    strip(x, x, 0, 0.24, [0x485574]);
    strip(x, x, 0.24, 0.87, [0xf4f5f4, 0x2188d3], null, 0, length, n, 6);
    strip(x, x, 0.87, 1.05, [0x495b78]);
    strip(x, side * 11.85, 1.05, 1.05, [0xe9f3ff]);
  }
  const checker = texture(512, 64, (c) => {
    for (let i = 0; i < 16; i++)
      for (let j = 0; j < 2; j++) {
        c.fillStyle = (i + j) % 2 ? 'white' : '#101326';
        c.fillRect(i * 32, j * 32, 32, 32);
      }
  });
  strip(-8, 8, 0.032, 0.032, [white], checker, -1, 2, 4);
  const boost = texture(256, 256, (c) => {
    c.fillStyle = '#f64b09';
    c.fillRect(0, 0, 256, 256);
    c.fillStyle = '#ffb912';
    c.fillRect(10, 0, 236, 256);
    c.strokeStyle = 'white';
    c.lineWidth = 26;
    for (let i = 0; i < 3; i++) {
      c.beginPath();
      c.moveTo(20, 88 + i * 83);
      c.lineTo(128, 26 + i * 83);
      c.lineTo(236, 88 + i * 83);
      c.stroke();
    }
  });
  for (const pad of track.pads)
    strip(pad.x - 2.45, pad.x + 2.45, 0.055, 0.055, [white], boost, pad.s - 3, 6, 6);
  for (let i = 0; i < 8; i++) {
    const x = (i % 2 ? 1 : -1) * 2.55,
      s = -6 - 5.6 * (3 - Math.floor(i / 2));
    strip(x - 1.6, x + 1.6, 0.035, 0.035, [0xeeeeee], null, s + 1.6, 0.15, 1);
    for (let k of [-1, 1])
      strip(x + k * 1.6 - 0.07, x + k * 1.6 + 0.07, 0.035, 0.035, [white], null, s + 0.74, 0.95, 1);
  }
}
function surroundings(scene, track, rng) {
  const { spec, at, length } = track,
    alpine = spec.name.includes('Alpine');
  const fog = new T.Color(spec.haze);
  scene.fog = new T.Fog(fog, 50, 245);
  const clouds = texture(4096, 1024, (ctx, w, h) => {
    const base = ctx.createLinearGradient(0, 0, 0, h);
    base.addColorStop(0, '#' + new T.Color(spec.sky).getHexString());
    base.addColorStop(0.58, '#' + new T.Color(spec.sky).lerp(fog, 0.15).getHexString());
    base.addColorStop(1, '#' + fog.getHexString());
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 36; i++) {
      const x = rng() * w,
        y = 600 + rng() * 345,
        r = 25 + rng() * 70;
      const shade = ctx.createLinearGradient(0, y - r * 1.35, 0, y + 0.42 * r);
      shade.addColorStop(0, '#fffefce8');
      shade.addColorStop(0.6, '#fffaedf5');
      shade.addColorStop(1, '#cee5fc00');
      ctx.fillStyle = shade;
      ctx.beginPath();
      for (let j = -4; j <= 4; j++) {
        const size = r * (1.15 - Math.abs(j) * 0.19) * (0.65 + 0.45 * rng());
        ctx.moveTo(x + j * r * 0.53 + size, y);
        ctx.arc(x + j * r * 0.53, y, size, 0, TAU);
      }
      ctx.fill();
    }
  });
  clouds.wrapT = T.ClampToEdgeWrapping;
  const sky = new T.Mesh(
    new T.SphereGeometry(480, 40, 32),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      uniforms: { clouds: { value: clouds } },
      vertexShader:
        'varying vec3 v;varying vec2 t;void main(){v=position;t=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `varying vec3 v;varying vec2 t;uniform sampler2D clouds;void main(){vec3 d=normalize(v);float s=pow(max(0.,dot(d,normalize(vec3(.6,.36,-1.)))),85.);gl_FragColor=vec4(texture2D(clouds,vec2(t.x,d.y*1.55)).rgb+vec3(1.,.79,.4)*s,1.);
   #include <colorspace_fragment>
   }`,
    }),
  );
  sky.renderOrder = -2;
  scene.add(sky);
  const surface = texture(512, 512, (c) => {
    c.fillStyle = '#ccdfff';
    c.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 1400; i++) {
      c.fillStyle = i % 4 ? '#ffffff65' : '#87afd055';
      c.fillRect(rng() * 512, rng() * 512, 2 + rng() * 22, rng() * 3);
    }
  });
  surface.repeat.set(50, 50);
  const sea = new T.Mesh(
    new T.PlaneGeometry(1200, 1200),
    new T.MeshBasicMaterial({ color: spec.water, map: surface }),
  );
  sea.rotation.x = -PI / 2;
  scene.add(sea);
  let env = new Batch();
  for (let i = 0; i < 32; i++) {
    const a = (i / 32) * TAU,
      x = 120 + Math.cos(a) * (274 + rng() * 76),
      z = -35 + Math.sin(a) * (285 + rng() * 84),
      h = alpine ? 30 + rng() * 58 : 8 + rng() * 32;
    env.add(rock, alpine ? 0x687b9c : 0x699da5, x, -2, z, 39, h, 46);
    if (alpine) env.add(rock, white, x, h * 0.55, z, 35, h * 0.52, 36);
  }
  scene.add(env.mesh());
  function palm(b, p, k) {
    if (alpine) {
      b.box(0x684431, p.x, p.y + 2, p.z, 0.6, 5, 0.6);
      for (let j = 0; j < 3; j++)
        b.add(
          tube(0.03, 9),
          [0x14564c, 0x19705d, 0x318265][j],
          p.x,
          p.y + (4 + j * 2) * k,
          p.z,
          (3 - j * 0.5) * k,
          5 * k,
          (3 - j * 0.5) * k,
        );
      return;
    }
    const h = 7 * k;
    b.add(tube(0.58, 8), 0x93542f, p.x, p.y + h / 2 - 0.45, p.z, 0.38 * k, h + 1, 0.38 * k, 0, 0, 0.11);
    const cx = p.x - h * 0.055;
    for (let j = 0; j < 10; j++) {
      const a = j * 2.4,
        r = k * (1.9 + rng() * 0.42),
        l = j % 2 ? -0.23 : 0.32;
      b.add(
        rock,
        [0x3e9831, 0x59b835, 0x217739, 0x82c935][j % 4],
        cx + Math.sin(a) * r,
        p.y + h + l * r,
        p.z + Math.cos(a) * r,
        k * 0.98,
        0.33 * k,
        r * 1.36,
        -l,
        a,
      );
    }
    for (let j = 0; j < 3; j++)
      b.add(
        rock,
        0x9b5626,
        cx + 0.35 * Math.cos(j * 2.1),
        p.y + h - 0.4,
        p.z + 0.36 * Math.sin(j * 2.1),
        0.43,
        0.46,
        0.43,
      );
  }
  function house(b, p) {
    const h = rng() * 7 + 4,
      w = 5 + rng() * 4;
    b.box(
      [0xffc48c, 0xffe6c0, 0xff9473, 0xffdf8b][(rng() * 4) | 0],
      p.x,
      p.y + h / 2 - 2,
      p.z,
      w,
      h + 4,
      w,
    );
    b.add(
      tube(0.48, 4),
      alpine ? 0xeaf5ff : 0xb84a2a,
      p.x,
      p.y + h + 1,
      p.z,
      w * 0.84,
      2,
      w * 0.84,
      0,
      PI / 4,
    );
    for (let y = 2; y < h - 1; y += 3)
      for (let f of [-1, 1])
        for (let t of [-1, 1]) {
          b.box(0x295469, p.x + t * 1.65, p.y + y, p.z + (f * w) / 2, 1.28, 1.9, 0.13);
          b.box(0x295469, p.x + (f * w) / 2, p.y + y, p.z + t * 1.65, 0.13, 1.9, 1.28);
        }
  }
  for (let s = 0; s < length; s += 60) {
    const b = new Batch();
    for (let j = s; j < Math.min(length, s + 60); j += 10) {
      for (const side of [-1, 1]) {
        let p = at(j, side * 14);
        if ((j + side * 10) % 50 === 0 || (side === 1 && j % 30 === 0)) palm(b, p, 0.8 + 0.56 * rng());
        else if (side === 1 && j > 40) {
          p = at(j, 19);
          b.add(rock, alpine ? 0x758498 : 0xbb976a, p.x, p.y - 4, p.z, 10, 6, 9);
          if (j % 30 !== 10) house(b, p);
        } else {
          b.add(rock, alpine ? 0x287a5e : 0x62a135, p.x, p.y - 0.17, p.z, 1.65, 1.35, 1.45);
          for (let q = 0; q < 7; q++)
            b.add(
              rock,
              j % 30 ? 0xff3880 : 0xffe53a,
              p.x + rng() * 2 - 1,
              p.y + 0.5 + rng() * 0.64,
              p.z + rng() * 2 - 1,
              0.27,
              0.25,
              0.27,
            );
        }
        if (j % 20 === 0) {
          p = at(j, side * 11.8);
          b.add(tube(1, 6), steel, p.x, p.y + 2.35, p.z, 0.07, 5, 0.07);
          b.box(
            [0xff3943, 0xffcf11, 0x078aff][mod(j / 20, 3)],
            p.x,
            p.y + 3.46,
            p.z,
            1.05,
            2.52,
            0.07,
            0,
            -p.yaw + 0.4,
          );
          for (let l = 0; l < 3; l++)
            b.box(white, p.x, p.y + 3 + l * 0.31, p.z, 0.8, 0.14, 0.08, 0, -p.yaw + 0.4, 0.26);
        }
      }
    }
    scene.add(b.mesh());
  }
  const b = new Batch();
  for (const side of [-1, 1]) {
    const p = at(0, side * 10.6);
    b.box(black, p.x, p.y + 3.9, p.z, 0.85, 8, 0.95);
    for (let j = 0; j < 6; j++) b.box(j % 2 ? white : red, p.x, p.y + 0.55 + j, p.z, 0.94, 1, 0.99);
  }
  const sign = texture(1536, 192, (c, w, h) => {
    c.fillStyle = '#102448';
    c.fillRect(0, 0, w, h);
    for (let i = 0; i < 32; i++)
      for (let j = 0; j < 4; j++)
        if (i < 7 || i > 24) {
          c.fillStyle = (i + j) % 2 ? 'white' : '#10162a';
          c.fillRect(i * 48, j * 48, 48, 48);
        }
    c.fillStyle = '#ffdf23';
    c.font = 'italic 800 164px Race, sans-serif';
    c.textAlign = 'center';
    c.fillText('TURBO TAILS', 768, 152, 815);
  });
  const arch = new T.Mesh(new T.BoxGeometry(22.5, 2.8, 1.22), new T.MeshBasicMaterial({ map: sign }));
  const pos = at(0, 0, 7.63);
  arch.position.copy(pos);
  arch.rotation.y = -pos.yaw;
  scene.add(arch);
  for (const s of [0.085, 0.58]) {
    const p = at(length * s, -26);
    b.add(rock, 0xab957b, p.x, -2, p.z, 14, 10, 13);
    for (let i = 0; i < 6; i++)
      b.add(
        tube(0.93),
        i % 2 ? red : white,
        p.x,
        7 + 3.45 * i,
        p.z,
        3.8 - i * 0.25,
        3.5,
        3.8 - i * 0.25,
      );
    b.add(tube(), black, p.x, 26.4, p.z, 3.3, 0.55, 3.3);
    b.add(tube(), 0xffd544, p.x, 28, p.z, 2, 3, 2);
    b.add(tube(0.06), red, p.x, 30.5, p.z, 3.1, 2.4, 3.1);
  }
  for (let i = 0; i < 20; i++) {
    const a = (i * TAU) / 20,
      x = 125 + Math.sin(a) * 202,
      z = -23 + Math.cos(a) * 222;
    b.add(rock, white, x, 0.38, z, 2, 1.35, 5);
    b.box(black, x, 5, z, 0.12, 10, 0.12);
    b.add(tube(0, 3), i % 3 ? white : red, x + 1.7, 5, z, 2.3, 9, 0.3);
  }
  scene.add(b.mesh());
  return sky;
}
function kart(i, shadow) {
  const group = new T.Group(),
    b = new Batch(),
    color = paint[i],
    fur = [0xff7115, 0x737685, 0xefc058, 0xf5dfd4, 0xa1663d, 0x333956, 0xb95632, 0xffefd8][i];
  b.oval(black, 0, 0.37, 0, 0.93, 0.21, 1.37);
  b.box(color, 0, 0.51, 0, 1.56, 0.37, 2.38);
  b.oval(color, 0, 0.64, -0.83, 0.77, 0.32, 0.78);
  b.box(black, 0, 0.84, 0.48, 1.13, 0.97, 0.29, 0.12);
  for (const side of [-1, 1]) {
    b.box(color, side * 0.77, 0.49, 0, 0.42, 0.46, 1.03);
    b.box(white, side * 0.99, 0.55, 0, 0.02, 0.1, 1.01);
    b.box(steel, side * 0.64, 0.6, 1.05, 0.12, 0.87, 0.13);
    b.box(white, side * 0.37, 0.56, 1.2, 0.14, 0.33, 0.06);
    b.box(0x410d11, side * 0.52, 0.48, 1.25, 0.4, 0.18, 0.1);
    b.box(0xff3524, side * 0.52, 0.5, 1.31, 0.29, 0.1, 0.06);
    for (const z of [0.85, -0.91]) {
      const r = z > 0 ? 0.46 : 0.38;
      b.add(tube(1, 20), 0x171929, side * 0.91, r, z, r, 0.51, r, 0, 0, PI / 2);
      b.add(tube(1, 16), steel, side * 1.17, r, z, r * 0.65, 0.05, r * 0.65, 0, 0, PI / 2);
      b.add(tube(1, 12), black, side * 1.2, r, z, r * 0.44, 0.06, r * 0.44, 0, 0, PI / 2);
      b.add(tube(1, 8), color, side * 1.24, r, z, 0.1, 0.065, 0.1, 0, 0, PI / 2);
    }
    b.add(tube(), steel, side * 0.26, 0.33, 1.3, 0.14, 0.36, 0.14, PI / 2);
    b.add(tube(), black, side * 0.26, 0.33, 1.49, 0.1, 0.04, 0.1, PI / 2);
  }
  b.box(color, 0, 1.03, 1.13, 1.78, 0.11, 0.44, 0.08);
  b.box(white, 0, 1.03, 1.13, 0.38, 0.12, 0.46, 0.08);
  for (const s of [-1, 1]) b.box(color, s * 0.9, 1.05, 1.13, 0.07, 0.28, 0.48);
  b.oval(color, 0, 1.02, 0, 0.58, 0.64, 0.47);
  b.oval(white, 0, 1.39, 0, 0.52, 0.11, 0.43);
  for (const side of [-1, 1]) {
    b.oval(color, side * 0.5, 1.08, -0.32, 0.19, 0.2, 0.39, 0, -side * 0.41);
    b.oval(black, side * 0.39, 1.11, -0.68, 0.17, 0.17, 0.17);
    b.oval(white, side * 0.44, 1.7, -0.12, 0.34, 0.245, 0.31);
    b.add(tube(0.05, 5), fur, side * 0.51, 2.51, 0.02, 0.37, 0.87, 0.32, 0, 0, -side * 0.39);
    b.add(tube(0.02, 5), black, side * 0.64, 2.83, 0.02, 0.126, 0.31, 0.116, 0, 0, -side * 0.35);
  }
  b.oval(fur, 0, 1.98, 0, 0.74, 0.65, 0.68);
  for (let j = 0; j < 3; j++)
    b.add(
      tube(0.02, 5),
      fur,
      (j - 1) * 0.14,
      2.59 - (j % 2) * 0.08,
      0.12,
      0.17,
      0.42,
      0.19,
      0.54,
      0,
      -0.52,
    );
  for (const side of [-1, 1]) {
    b.add(tube(0.1, 5), white, side * 0.61, 1.73, 0.14, 0.21, 0.53, 0.2, 0.34, 0, -side * 1.3);
    b.box(steel, side * 0.68, 0.78, 1.28, 0.17, 0.07, 0.17);
    b.box(0x272b38, side * 0.925, 0.59, 0.9, 0.51, 0.28, 0.05);
    for (const dx of [-0.14, 0.14])
      b.add(tube(1, 20), 0x080c16, side * 0.91 + dx, 0.46, 0.85, 0.464, 0.03, 0.464, 0, 0, PI / 2);
  }
  b.box(0x282837, 0, 0.58, 1.221, 0.62, 0.27, 0.12);
  for (let j = -2; j <= 2; j++) b.box(steel, j * 0.108, 0.58, 1.29, 0.033, 0.21, 0.035);
  b.add(tube(0.76, 9), fur, 0.47, 1.28, 0.84, 0.21, 0.62, 0.21, 0.86, 0, -0.64);
  b.add(tube(0.05, 9), white, 0.67, 1.49, 1.07, 0.18, 0.39, 0.18, 0.86, 0, -0.64);
  b.oval(white, 0, 1.75, -0.53, 0.39, 0.24, 0.31);
  b.oval(black, 0, 1.82, -0.82, 0.12, 0.08, 0.08);
  b.add(tube(0.98, 20), black, 0, 2.13, 0, 0.75, 0.16, 0.695);
  b.box(steel, 0, 2.13, 0.695, 0.27, 0.15, 0.035);
  b.box(black, 0, 2.13, 0.72, 0.16, 0.08, 0.02);
  for (const side of [-1, 1]) {
    b.oval(0x1d2332, side * 0.31, 2.12, -0.57, 0.356, 0.24, 0.118, 0, -side * 0.35);
    b.oval(0x36bdef, side * 0.31, 2.13, -0.617, 0.294, 0.184, 0.128, 0, -side * 0.35);
  }
  const body = b.mesh(true);
  group.add(body);
  const shade = new T.Mesh(
    new T.PlaneGeometry(3.9, 4.5),
    new T.MeshBasicMaterial({ map: shadow, transparent: true, depthWrite: false }),
  );
  shade.rotation.x = -PI / 2;
  shade.position.set(0.13, 0.065, 0.15);
  group.add(shade);
  const flames = new T.Group();
  for (const x of [-0.26, 0.26])
    for (const j of [0, 1]) {
      const fire = new T.Mesh(
        tube(0.03, 9),
        new T.MeshBasicMaterial({ color: j ? 0xfff7a3 : 0xff7512, transparent: true, opacity: 0.88 }),
      );
      fire.position.set(x, 0.34, 0.72 - j * 0.25);
      fire.rotation.x = PI / 2;
      fire.scale.set(0.23 - j * 0.05, 1.48 - j * 0.5, 0.23 - j * 0.05);
      flames.add(fire);
    }
  flames.position.z = 1.44;
  group.add(flames);
  const sparks = new T.Group();
  for (const side of [-1, 1])
    for (let j = 0; j < 7; j++) {
      const spark = new T.Mesh(cube, new T.MeshBasicMaterial({ color: j % 2 ? 0x4feaff : white }));
      spark.position.set(side * (0.91 + j * 0.07), 0.1 + (j % 3) * 0.1, 1.4 + (j % 4) * 0.26);
      spark.scale.set(0.048, 0.048, 0.3 + j * 0.063);
      spark.rotation.set(-0.21, side * j * 0.065, 0);
      sparks.add(spark);
    }
  group.add(sparks);
  return { group, body, flames, sparks };
}
// A waving lucky cat, built in sections so the paw, face and body move independently.
function luckyCat(shadow) {
  const root = new T.Group(),
    cat = new T.Group();
  const cream = 0xfff1cc,
    apricot = 0xff8920,
    ink = 0x251d31,
    pink = 0xff7587,
    gold = 0xffbe12;
  const body = new Batch(),
    head = new Batch(),
    paw = new Batch();
  const shade = new T.Mesh(
    new T.PlaneGeometry(12, 10),
    new T.MeshBasicMaterial({ map: shadow, transparent: true, depthWrite: false }),
  );
  shade.rotation.x = -PI / 2;
  shade.position.y = 0.12;
  root.add(cat, shade);
  // Seated haunches, white bib, paws and embroidered collar.
  body.oval(cream, 0, 3, -0.48, 3.54, 3.65, 2.7);
  body.oval(white, 0, 2.7, 1.52, 2.35, 2.55, 1.02);
  body.oval(ink, -2.62, 3.15, -0.1, 1.15, 1.5, 1.86);
  body.oval(apricot, 2.67, 2.2, -0.18, 1.12, 1.62, 1.58);
  for (const s of [-1, 1]) {
    body.oval(cream, s * 2.35, 1.05, 1, 1.57, 1.22, 1.72);
    for (let i = -1; i <= 1; i++) body.oval(white, s * 2.35 + i * 0.68, 0.69, 2.18, 0.54, 0.67, 0.67);
  }
  body.oval(0xe82430, 0, 5, 0.05, 3.25, 0.78, 2.63);
  body.oval(gold, 0, 4.59, 2.71, 0.81, 0.81, 0.81);
  body.oval(0xffe777, 0, 4.65, 2.71, 0.87, 0.13, 0.86);
  body.oval(ink, 0, 4.4, 3.51, 0.13, 0.13, 0.05);
  body.box(ink, 0, 4.22, 3.46, 0.07, 0.29, 0.07);
  // Lucky coin tucked under the front paw.
  body.add(tube(1, 32), 0xff8a00, -1.62, 2.45, 2.38, 1.62, 0.45, 1.62, PI / 2, -0.15);
  body.add(tube(1, 32), gold, -1.65, 2.45, 2.58, 1.49, 0.18, 1.49, PI / 2, -0.15);
  body.box(0xc65b0c, -1.66, 2.45, 2.75, 1.16, 1.16, 0.11, 0, -0.15, 0.22);
  body.box(0xffef86, -1.68, 2.45, 2.82, 0.81, 0.81, 0.11, 0, -0.15, 0.22);
  body.oval(cream, -3.04, 3.38, 1.8, 0.91, 1.22, 0.93, 0, 0, -0.38);
  for (let i = 0; i < 3; i++)
    body.oval(white, -3.45 + i * 0.46, 3.45 - i * 0.17, 2.48, 0.35, 0.55, 0.42, 0, 0, -0.4);
  // The head faces oncoming racers (+Z). Make the eyes readable from far away.
  head.oval(cream, 0, 0, 0, 3.89, 3.03, 2.79);
  for (const s of [-1, 1]) {
    const patch = s < 0 ? apricot : ink;
    head.add(tube(0.04, 4), patch, s * 2.67, 2.37, 0, 1.94, 3.85, 1.52, 0, 0, -s * 0.35);
    head.add(tube(0.025, 4), pink, s * 2.77, 2.72, 0.56, 1.1, 2.22, 1.12, 0, 0, -s * 0.35);
    head.oval(patch, s * 2.01, 1.46, 0.18, 1.74, 1.37, 2.06, 0, 0, -s * 0.31);
    head.oval(ink, s * 1.41, 0.03, 2.48, 0.69, 0.8, 0.28, 0, s * 0.32);
    head.oval(0x44d5ae, s * 1.41, -0.04, 2.55, 0.59, 0.65, 0.31, 0, s * 0.32);
    head.oval(ink, s * 1.41, 0.035, 2.68, 0.37, 0.59, 0.22, 0, s * 0.32);
    head.oval(white, s * 1.41 - 0.13, 0.34, 2.89, 0.16, 0.16, 0.095);
    head.oval(white, s * 1.41 + 0.11, -0.16, 2.9, 0.063, 0.063, 0.045);
    head.oval(0xff9a8b, s * 2.38, -0.7, 2.09, 0.57, 0.3, 0.2, 0, s * 0.42);
    head.oval(white, s * 0.59, -0.84, 2.62, 0.82, 0.62, 0.47);
    for (let i = -1; i <= 1; i++)
      head.box(ink, s * 3.01, -1.06 + i * 0.36, 2.38, 2.47, 0.085, 0.085, 0, s * 0.15, s * i * 0.22);
    head.box(ink, s * 0.34, -1.13, 3.045, 0.76, 0.092, 0.084, 0, 0, -s * 0.5);
    head.box(ink, s * 0.81, -1.25, 3, 0.4, 0.09, 0.08, 0, 0, s * 0.53);
  }
  head.oval(ink, 0, -1.39, 2.69, 0.49, 0.5, 0.18);
  head.oval(pink, 0, -1.59, 2.83, 0.34, 0.21, 0.08);
  head.add(tube(0.02, 3), 0xfa6075, 0, -0.68, 3.08, 0.44, 0.47, 0.23, PI);
  paw.oval(cream, 0, 0.92, 0, 0.83, 1.85, 0.94);
  paw.oval(cream, 0, 2.52, 0.38, 1.13, 1.37, 1.05);
  paw.oval(pink, 0, 2.46, 1.36, 0.63, 0.54, 0.15);
  for (let i = -1; i <= 1; i++) {
    paw.oval(white, i * 0.68, 3.38 - 0.24 * i * i, 0.52, 0.52, 0.65, 0.74);
    paw.oval(pink, i * 0.65, 3.43 - 0.24 * i * i, 1.21, 0.26, 0.31, 0.16);
  }
  const face = head.mesh(),
    arm = paw.mesh();
  face.position.y = 7.49;
  arm.position.set(3.21, 3.67, 1.58);
  cat.add(body.mesh(), face, arm);
  const ring = new T.Mesh(
    new T.RingGeometry(0.87, 1, 48),
    new T.MeshBasicMaterial({
      color: 0xffe964,
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
    }),
  );
  ring.rotation.x = -PI / 2;
  ring.position.y = 0.2;
  root.add(ring);
  function animate(age, time) {
    const landing = 0.65;
    const fall = Math.min(1, age / landing);
    const bounce = Math.max(0, age - landing);
    cat.position.y = 18 * (1 - fall * fall);
    cat.scale.y = 1 - 0.18 * Math.cos(17 * bounce) * Math.exp(-7 * bounce) * Number(age >= landing);
    shade.material.opacity = 0.35 + 0.65 * fall;
    arm.rotation.z = -0.42 + 0.26 * Math.cos(time * 4);
    arm.rotation.x = 0.15 + 0.41 * Math.sin(time * 5);
    face.rotation.z = 0.074 * Math.sin(time * 2.6);
    face.position.y = 7.52 + 0.08 * Math.sin(time * 4);
    ring.visible = age >= landing && bounce < 0.52;
    ring.scale.setScalar(3.5 + 14 * bounce);
    ring.material.opacity = 1 - bounce / 0.52;
  }
  return { root, animate };
}

// A single instanced mesh of curled, double-sided banknotes per encounter.
function cashRain(rng, track, site) {
  const note = texture(256, 128, (c, w, h) => {
    c.fillStyle = '#b9ff9b';
    c.fillRect(0, 0, w, h);
    c.strokeStyle = '#006843';
    c.lineWidth = 7;
    c.strokeRect(7, 7, 242, 114);
    c.lineWidth = 2;
    c.strokeRect(14, 14, 228, 100);
    c.fillStyle = '#007553';
    c.beginPath();
    c.ellipse(128, 64, 48, 53, 0, 0, TAU);
    c.fill();
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = '900 30px sans-serif';
    for (const x of [49, 207]) {
      c.fillText('100', x, 64);
      for (const y of [28, 100]) c.fillRect(x - 25, y - 3, 50, 6);
    }
    c.fillStyle = '#efffae';
    c.font = '900 84px sans-serif';
    c.fillText('$', 128, 70);
  });
  const paper = new T.PlaneGeometry(1.48, 0.74, 6, 1);
  const pos = paper.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setZ(i, 0.085 * Math.sin(5.2 * pos.getX(i)));
  const count = 350;
  const bills = new T.InstancedMesh(
    paper,
    new T.MeshBasicMaterial({ map: note, side: T.DoubleSide }),
    count,
  );
  // Fade down the size of close notes in camera space. Each view has its own
  // sightline even when the two racers are side by side in the same shower.
  bills.material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `
      #include <begin_vertex>
      vec3 center = (modelViewMatrix * instanceMatrix[3]).xyz;
      float depth = -center.z;
      float edge = smoothstep(0.06, 0.32, length(center.xy) / max(depth, 0.1));
      transformed *= smoothstep(3.5, 11., depth) * mix(.42, 1., edge);
    `,
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_fragment>',
      `
      vec2 uv = vMapUv;
      if (!gl_FrontFacing) uv.x = 1.0 - uv.x;
      diffuseColor *= texture2D(map, uv);
    `,
    );
  };
  bills.frustumCulled = false;
  bills.instanceMatrix.setUsage(T.DynamicDrawUsage);
  const temp = new T.Object3D();
  const drops = Array.from({ length: count }, () => {
    const s = site + 18 - rng() * 105;
    const x = (rng() - 0.5) * 27;
    return {
      base: track.at(s, x),
      phase: rng() * TAU,
      speed: 3.4 + rng() * 3.2,
      height: rng() * 16,
      size: 0.72 + rng() * 0.49,
    };
  });
  function animate(age) {
    for (let i = 0; i < drops.length; i++) {
      const { base, phase, speed, height, size } = drops[i];
      const y = mod(height - speed * age, 16),
        wave = phase + age * speed * 0.59;
      temp.position.set(base.x + 1.25 * Math.sin(wave), base.y + y, base.z + 0.72 * Math.cos(wave));
      temp.rotation.set(
        0.85 * Math.sin(wave * 1.6),
        -base.yaw + 0.97 * Math.cos(wave),
        phase + wave * 0.56,
        'YXZ',
      );
      temp.scale.setScalar(size * Math.min(1, y * 2, age * 2));
      temp.updateMatrix();
      bills.setMatrixAt(i, temp.matrix);
    }
    bills.instanceMatrix.needsUpdate = true;
  }
  return { bills, animate };
}

function token(kind) {
  const { color, path } = items[kind];
  const art = texture(192, 192, (ctx) => {
    ctx.scale(6, 6);
    const fill = ctx.createLinearGradient(0, 0, 0, 32);
    fill.addColorStop(0, '#ffffff');
    fill.addColorStop(0.24, color);
    fill.addColorStop(1, color);
    ctx.fillStyle = fill;
    ctx.fillRect(0, 0, 32, 32);
    ctx.beginPath();
    ctx.arc(16, 16, 14, 0, TAU);
    ctx.fillStyle = '#111941';
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 0.85;
    ctx.stroke();
    ctx.translate(3.2, 3.2);
    ctx.scale(0.8, 0.8);
    ctx.fillStyle = color;
    ctx.fill(new Path2D(path), 'evenodd');
  });
  const group = new T.Group();
  const rim = new T.Mesh(tube(1, 12), new T.MeshPhongMaterial({ color, shininess: 80 }));
  rim.rotation.x = PI / 2;
  rim.scale.set(1.05, 0.38, 1.05);
  const badge = new T.Mesh(new T.CircleGeometry(1.04, 12), new T.MeshBasicMaterial({ map: art }));
  badge.position.z = 0.2;
  group.add(rim, badge);
  return group;
}

function bananaPeel() {
  const b = new Batch();
  const peel = 0xffd600;
  b.add(tube(0.44, 9), peel, 0, 0.64, 0, 0.42, 1.08, 0.42, 0, 0, -0.16);
  b.add(tube(0.92, 8), 0x6a3719, 0.102, 1.22, 0, 0.18, 0.17, 0.18, 0, 0, -0.16);
  for (let i = 0; i < 4; i++) {
    const angle = (i * PI) / 2 + 0.5;
    const x = Math.sin(angle),
      z = Math.cos(angle);
    b.oval(peel, x * 0.53, 0.24, z * 0.53, 0.33, 0.17, 0.64, 0, angle);
    b.oval(0xfff099, x * 0.56, 0.33, z * 0.56, 0.27, 0.12, 0.58, 0, angle);
    b.oval(peel, x * 0.99, 0.37, z * 0.99, 0.24, 0.14, 0.4, -0.63, angle);
  }
  return b.mesh();
}
function comet() {
  const b = new Batch();
  b.oval(0xff4063, 0, 0, 0, 0.48, 0.48, 0.98);
  b.add(tube(1, 16), white, 0, 0, 0.16, 0.49, 0.5, 0.49, PI / 2);
  b.add(tube(1, 16), 0x3c214f, 0, 0, 0.83, 0.44, 0.28, 0.44, PI / 2);
  for (let j = 0; j < 3; j++) {
    const angle = (j * TAU) / 3;
    b.oval(0xff3847, Math.cos(angle) * 0.49, Math.sin(angle) * 0.49, 0.62, 0.18, 0.32, 0.6, 0, 0, angle);
  }
  b.oval(0x9af5ff, 0, 0.379, -0.25, 0.25, 0.135, 0.29);
  const group = new T.Group(),
    trail = new Batch();
  for (let j = 0; j < 8; j++) {
    const r = 0.42 - j * 0.045;
    trail.oval(
      j % 2 ? 0xff8126 : 0xffe738,
      Math.sin(j * 3) * 0.1,
      Math.cos(j * 2) * 0.1,
      j * 0.51,
      r,
      r,
      0.56,
    );
  }
  const fire = trail.mesh();
  fire.position.z = 1;
  group.add(b.mesh(), fire);
  return group;
}
function shieldBubble() {
  const group = new T.Group();
  const shell = new T.Mesh(
    new T.SphereGeometry(1, 32, 20),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexShader: `
      varying float rim;
      void main(){
        vec4 mv=modelViewMatrix*vec4(position,1.);
        rim=1.-clamp(dot(normalize(normalMatrix*normal),normalize(-mv.xyz)),0.,1.);
        gl_Position=projectionMatrix*mv;
      }`,
      fragmentShader: `
      varying float rim;
      void main(){
        float glow = pow(rim,2.);
        gl_FragColor=vec4(mix(vec3(.015,.46,1.),vec3(.62,1.,1.),glow),.09+.9*glow);
        #include <colorspace_fragment>
      }`,
    }),
  );
  shell.scale.set(2.03, 1.94, 2.4);
  group.add(shell);
  const band = new T.Mesh(
    new T.TorusGeometry(1, 0.018, 5, 48),
    new T.MeshBasicMaterial({ color: 0x84f6ff, transparent: true, opacity: 0.8, depthWrite: false }),
  );
  band.scale.set(2, 2.37, 2);
  band.rotation.x = PI / 2;
  group.add(band);
  group.position.y = 1.48;
  return group;
}

// Grow the effect pools only when several racers deploy items together.
function effectPool(scene, build) {
  const pool = [];
  return (list, place) => {
    while (pool.length < list.length) {
      const model = pool.length ? pool[0].clone() : build();
      scene.add(model);
      pool.push(model);
    }
    pool.forEach((m, i) => {
      m.visible = i < list.length;
      if (m.visible) place(m, list[i]);
    });
  };
}

export function createRenderer() {
  const canvas = document.createElement('canvas'),
    probe = canvas.getContext('webgl2');
  if (!probe) throw new Error('WebGL 2 unavailable');
  const ext = probe.getExtension('WEBGL_debug_renderer_info');
  const software = ext && /swiftshader|llvmpipe/i.test(probe.getParameter(ext.UNMASKED_RENDERER_WEBGL));
  probe.getExtension('WEBGL_lose_context')?.loseContext();
  const renderer = new T.WebGLRenderer({ antialias: !software, powerPreference: 'high-performance' });
  renderer.software = software;
  renderer.setScissorTest(true);
  return renderer;
}
export function createWorld(renderer, game) {
  const scene = new T.Scene(),
    { track, cars, count } = game;
  let seed = 34123;
  const rng = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  scene.add(new T.HemisphereLight(0xfffaff, 0x9ca5c3, 1.64));
  const sun = new T.DirectionalLight(track.spec.name.includes('Sunset') ? 0xffab68 : 0xfff1d8, 2.04);
  sun.position.set(-80, 120, -53);
  scene.add(sun);
  road(scene, track, rng);
  markings(scene, track);
  const sky = surroundings(scene, track, rng);
  const shadow = texture(128, 128, (c) => {
    const g = c.createRadialGradient(64, 64, 28, 64, 64, 64);
    g.addColorStop(0, '#00031adb');
    g.addColorStop(0.33, '#04051699');
    g.addColorStop(1, '#00000000');
    c.fillStyle = g;
    c.fillRect(0, 0, 128, 128);
  });
  const ambushes = game.cats.map((site) => {
    const cat = luckyCat(shadow),
      rain = cashRain(rng, track, site.s);
    const p = track.at(site.s);
    cat.root.position.copy(p);
    cat.root.rotation.set(p.slope, -p.yaw, p.bank, 'YXZ');
    scene.add(cat.root, rain.bills);
    return { site, cat, rain };
  });
  const models = cars.map((c) => {
    const m = kart(c.i, shadow);
    m.shield = shieldBubble();
    m.group.add(m.shield);
    scene.add(m.group);
    return m;
  });
  const tokens = Object.fromEntries(itemOrder.map((kind) => [kind, token(kind)]));
  const drawPeels = effectPool(scene, bananaPeel),
    drawRockets = effectPool(scene, comet);
  const pickups = track.pickups.map((p) => {
    const m = tokens[p.kind].clone();
    scene.add(m);
    return m;
  });
  const cams = Array.from({ length: count }, () => new T.PerspectiveCamera(62, 1, 0.12, 600));
  let width,
    height,
    vertical,
    frames = 0,
    since = 0,
    quality = renderer.software ? 0.54 : 1;
  function resize() {
    width = innerWidth;
    height = innerHeight;
    vertical = width / height <= 0.8;
    renderer.setPixelRatio(
      Math.min(1.6, devicePixelRatio, Math.sqrt(2100000 / (width * height))) * quality,
    );
    renderer.setSize(width, height, false);
  }
  resize();
  function render() {
    const time = game.time;
    if (width !== innerWidth || height !== innerHeight) resize();
    const now = performance.now();
    if (!since) since = now;
    if (++frames > 10 && now - since > 1000) {
      const fps = (1000 * frames) / (now - since);
      const next =
        fps < 32
          ? Math.max(renderer.software ? 0.36 : 0.59, quality - 0.13)
          : fps > 55
            ? Math.min(1, quality + 0.05)
            : quality;
      if (next !== quality) {
        quality = next;
        resize();
      }
      frames = 0;
      since = now;
    }
    for (const { site, cat, rain } of ambushes) {
      cat.root.visible = rain.bills.visible = site.age > 0;
      if (!site.age) continue;
      cat.animate(site.age, time);
      rain.animate(site.age);
    }
    for (const c of cars) {
      const m = models[c.i],
        p = track.at(c.s, c.x, 0.022);
      m.group.position.copy(p);
      m.group.rotation.set(p.slope, -p.yaw, p.bank, 'YXZ');
      m.body.rotation.y = -c.angle - (c.drift ? c.steer * 0.22 : 0);
      if (c.spin) m.body.rotation.y += (TAU * c.spinSide * c.spin) / spinDuration;
      m.body.position.y = c.spin ? 0.72 * Math.sin((PI * c.spin) / spinDuration) : 0;
      m.body.rotation.z = -c.steer * c.v * 0.0016;
      m.shield.visible = c.shield > 0 || c.blockFlash > 0;
      if (m.shield.visible) {
        m.shield.children[1].rotation.y = 0.22 * Math.sin(time * 4);
        m.shield.scale.setScalar(
          c.blockFlash
            ? 1 + 0.8 * (0.38 - c.blockFlash)
            : 1 + 0.02 * Math.sin(time * (c.shield < 2 ? 21 : 6)),
        );
      }
      m.flames.visible = c.boost > 0;
      m.flames.scale.z = 0.95 + 0.2 * Math.sin(time * 42);
      m.sparks.visible = c.drift > 0.18;
      m.sparks.scale.z = 1 + 0.22 * Math.sin(time * 54);
    }
    drawPeels(game.peels, (model, peel) => {
      const p = track.at(peel.s, peel.x, 0.06 + Math.max(0, 1 - peel.age * 3) ** 2);
      model.position.copy(p);
      model.rotation.set(p.slope, -p.yaw, p.bank, 'YXZ');
    });
    drawRockets(game.rockets, (model, rocket) => {
      const arc = Math.min(1, rocket.age / 0.72);
      const p = track.at(rocket.s, rocket.x, 1.55 + Math.sin(arc * PI) * 2.65);
      model.position.copy(p);
      model.rotation.set(
        p.slope + (arc < 1 ? 0.5 * Math.cos(arc * PI) : 0),
        -p.yaw,
        rocket.age * 8,
        'YXZ',
      );
      model.children[1].scale.z = 1 + 0.22 * Math.sin(time * 49);
    });
    pickups.forEach((m, i) => {
      const p = track.pickups[i];
      m.visible = !p.cool;
      const pos = track.at(p.s, p.x, 1.5 + Math.sin(time * 3 + i) * 0.16);
      m.position.copy(pos);
      m.rotation.set(pos.slope, -pos.yaw + 0.32 * Math.sin(time * 3 + i), pos.bank, 'YXZ');
    });
    cams.forEach((cam, i) => {
      const c = cars[i],
        w = width / (vertical ? 1 : count),
        h = height / (vertical ? count : 1);
      const behind = 7.65 + (w / h < 1 ? 1.12 : 0) + Math.max(-time - 1.6, 0) * 2;
      const eye = track.at(c.s - behind, c.x - Math.sin(c.angle) * 1.45, 4.02 + behind * 0.085);
      const look = track.at(c.s + 9, c.x * 0.82 + Math.sin(c.angle) * 3.1, 1.06);
      cam.position.copy(eye);
      cam.lookAt(look);
      cam.rotateZ(eye.bank * 0.28);
      cam.aspect = w / h;
      cam.fov = 55 + (w / h < 1 ? 6 : 0) + Math.abs(c.v) * 0.135 + (c.boost ? 5 : 0);
      cam.updateProjectionMatrix();
      sky.position.copy(eye);
      const x = vertical ? 0 : i * w,
        y = vertical ? (count - 1 - i) * h : 0;
      renderer.setViewport(x, y, w, h);
      renderer.setScissor(x, y, w, h);
      renderer.render(scene, cam);
    });
  }
  function dispose() {
    const mats = new Set(),
      geos = new Set();
    scene.traverse((m) => {
      if (m.isMesh) {
        if (m.isInstancedMesh) m.dispose();
        geos.add(m.geometry);
        mats.add(m.material);
      }
    });
    for (const g of geos) g.dispose();
    for (const m of mats) {
      m.map?.dispose();
      m.uniforms?.clouds?.value.dispose();
      m.dispose();
    }
    renderer.renderLists.dispose();
  }
  return { render, dispose };
}

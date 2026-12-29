import { clamp, lerp, model, mul } from '../math.js';
import { race } from '../state.js';
import { CHEESE, GLOW, GLOSS, MATTE, TOWER, TURF, add, ball, beam, box, cone, dome, glow, put, tube } from './classic.js';
import { boom, chime, hiss, moo, note } from './sound.js';
import { burst, finish, hud, placeBike, pop, shake, stretchStride } from './core.js';

// Eat anything smaller than you. Everything you eat makes you bigger.
const SIZE = 460,
  TIME = 90;
let things, grid, size, volume, eaten, stuck, tier, bumpAt, pulse, moonGone;

const kinds = {
  cone: { r: 0.42, name: 'traffic cones' },
  hen: { r: 0.5, name: 'chickens' },
  tub: { r: 0.85, name: 'bathtubs' },
  cow: { r: 1.1, name: 'cows' },
  car: { r: 1.7, name: 'cars' },
  van: { r: 3, name: 'ice cream vans' },
  house: { r: 5.4, name: 'houses' },
  office: { r: 9, name: 'office blocks' },
  tower: { r: 15, name: 'skyscrapers' },
  moon: { r: 24, name: 'the moon' },
};
const paint = [0xe8323c, 0x2f7de0, 0xffc21c, 0x3bb75e, 0xf3f0e8, 0x9b4fd0, 0xff7a1c];
// How big a thing you can swallow at the present size.
const reach = () => 0.55 * size;

function seeded(seed) {
  return () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296);
}
function layOut() {
  const rnd = seeded(77);
  things = [];
  const put = (kind, x, d, turn = rnd() * 6.3) => {
    if (Math.hypot(x, d) < 7 || Math.abs(x) > SIZE - 8 || Math.abs(d) > SIZE - 8) return;
    things.push({ kind, x, d, turn, r: kinds[kind].r, col: paint[Math.floor(rnd() * paint.length)], seed: rnd() * 9 });
  };
  const clear = (x, d, r) => things.every((t) => t.r < 1.5 || Math.hypot(t.x - x, t.d - d) > t.r + r + 3);
  const scatter = (kind, count, near = 30, far = SIZE - 20) => {
    for (let i = 0, tries = 0; i < count && tries < count * 25; tries++) {
      const a = rnd() * Math.PI * 2,
        l = near + (far - near) * Math.sqrt(rnd());
      const x = Math.sin(a) * l,
        d = Math.cos(a) * l;
      if (Math.abs(x) > SIZE - 30 || Math.abs(d) > SIZE - 30 || !clear(x, d, kinds[kind].r)) continue;
      put(kind, x, d);
      i++;
    }
  };
  things.push({ kind: 'moon', x: 0, d: SIZE - 60, turn: 0, r: 24, col: 0, seed: 0 });
  scatter('tower', 9, 230, 420);
  scatter('office', 22, 150, 420);
  scatter('house', 46, 85, 420);
  scatter('van', 46, 55, 420);
  scatter('car', 95, 28, 400);
  // Trails of cones lead out from the start, then loose clumps of snacks.
  for (let i = 0; i < 8; i++)
    for (let j = 0; j < 14; j++) {
      const a = (i * Math.PI) / 4 + Math.sin(j * 0.45) * 0.2;
      const l = 12 + j * 5;
      if (i === 0 || clear(Math.sin(a) * l, Math.cos(a) * l, 0.4)) put('cone', Math.sin(a) * l, Math.cos(a) * l);
    }
  for (let i = 0; i < 46; i++) {
    const a = rnd() * 6.283,
      l = 25 + rnd() * 270,
      kind = ['hen', 'hen', 'tub', 'cow'][i % 4];
    for (let j = 0; j < 6; j++) {
      const x = Math.sin(a) * l + (rnd() - 0.5) * 13,
        d = Math.cos(a) * l + (rnd() - 0.5) * 13;
      if (clear(x, d, 1)) put(kind, x, d);
    }
  }
  // Nothing big on the first straight.
  things = things.filter((t) => t.r < 1.5 || t.kind === 'moon' || Math.abs(t.x) > 5 || t.d < 0 || t.d > 95);
}
function drawThing(t, m) {
  const at = (g, c, k, x, y, z, a, b = a, d = a, ry = 0, rz = 0, rx = 0) =>
    add(g, mul(m, model(x, y, z, a, b, d, ry, rz, rx)), c, k);
  switch (t.kind) {
    case 'cone':
      at(box, 0xff5a12, MATTE, 0, 0.05, 0, 0.8, 0.1, 0.8);
      at(cone, 0xff6a1a, GLOSS, 0, 0.1, 0, 0.32, 1, 0.32);
      at(tube, 0xffffff, MATTE, 0, 0.5, 0, 0.21, 0.16, 0.21);
      break;
    case 'hen':
      at(ball, 0xfffaf0, MATTE, 0, 0.45, 0, 0.36, 0.34, 0.46);
      at(ball, 0xfffaf0, MATTE, 0, 0.88, -0.32, 0.2);
      at(cone, 0xffb01c, GLOSS, 0, 0.86, -0.48, 0.08, 0.22, 0.08, 0, 0, -1.57);
      at(ball, 0xe8202c, GLOSS, 0, 1.1, -0.32, 0.07, 0.12, 0.13);
      break;
    case 'tub':
      at(ball, 0xf8fbff, GLOSS, 0, 0.55, 0, 0.75, 0.55, 1.25);
      at(ball, 0x58cfff, GLOW, 0, 0.72, 0, 0.62, 0.42, 1.08);
      at(ball, 0xffd21c, GLOSS, 0.1, 1.2, 0.2, 0.22);
      break;
    case 'cow':
      at(ball, 0xffffff, GLOSS, 0, 1.15, 0, 0.62, 0.62, 1.1);
      at(ball, 0x27232b, GLOSS, 0.32, 1.32, 0.2, 0.4, 0.44, 0.46);
      at(ball, 0x27232b, GLOSS, -0.32, 1.25, -0.45, 0.38, 0.42, 0.34);
      at(ball, 0xffffff, GLOSS, 0, 1.6, -1.2, 0.34, 0.38, 0.44);
      at(ball, 0xffa3b5, GLOSS, 0, 1.45, -1.52, 0.25, 0.2, 0.18);
      for (const x of [-0.36, 0.36]) for (const z of [-0.65, 0.65]) at(tube, 0xffffff, MATTE, x, 0.35, z, 0.13, 0.75, 0.13);
      break;
    case 'car':
      at(box, t.col, GLOSS, 0, 0.72, 0, 1.9, 0.68, 4.1);
      at(box, 0x1c2733, GLOSS, 0, 1.28, 0.15, 1.6, 0.6, 2);
      at(box, t.col, GLOSS, 0, 1.6, 0.15, 1.5, 0.1, 1.7);
      for (const x of [-0.9, 0.9]) for (const z of [-1.3, 1.3]) at(tube, 0x17171c, MATTE, x, 0.42, z, 0.42, 0.3, 0.42, 0, 1.5708);
      for (const x of [-0.6, 0.6]) at(box, 0xfff3b0, GLOW, x, 0.8, -2.06, 0.4, 0.2, 0.06);
      break;
    case 'van':
      at(box, 0xfff4e6, GLOSS, 0, 2.2, 0, 2.7, 3, 6);
      at(box, 0xff8fc4, GLOSS, 0, 1.4, 0, 2.76, 0.9, 6.06);
      at(box, 0x223344, GLOSS, 0, 2.7, -2.6, 2.4, 1.1, 0.9);
      at(cone, 0xe0a24d, GLOSS, 0, 6, 0.6, 0.8, 2.3, 0.8, 0, 0, Math.PI);
      at(ball, 0xff8fc4, GLOSS, 0, 6.2, 0.6, 0.98);
      at(ball, 0xe8152c, GLOSS, 0, 7.2, 0.6, 0.3);
      for (const x of [-1.25, 1.25]) for (const z of [-1.9, 1.9]) at(tube, 0x17171c, MATTE, x, 0.6, z, 0.6, 0.4, 0.6, 0, 1.5708);
      break;
    case 'house': {
      at(box, t.seed > 4.5 ? 0xf6e3c0 : 0xd9e8ee, MATTE, 0, 2.6, 0, 8, 5.2, 7.4);
      // A cone rounded to a pyramid reads as a roof from every side.
      at(cone, t.col, GLOSS, 0, 5.1, 0, 6.6, 4, 6.2);
      at(box, 0x6a3a22, GLOSS, 0, 1.25, -3.75, 1.4, 2.5, 0.15);
      for (const x of [-2.6, 2.6]) at(box, 0xffe38a, GLOW, x, 2.8, -3.74, 1.5, 1.5, 0.12);
      at(box, 0xa84a38, MATTE, 2.4, 7.4, 1, 0.9, 2.8, 0.9);
      break;
    }
    case 'office':
      at(box, [0xc96f4a, 0xcfc4b0, 0x7f93a8][Math.floor(t.seed) % 3], TOWER, 0, 11, 0, 13, 22, 13);
      at(box, 0x4b4f59, MATTE, 0, 22.5, 0, 14, 1, 14);
      at(tube, 0x9aa4ae, GLOSS, 3, 25, 2, 1.6, 4, 1.6);
      break;
    case 'tower':
      at(box, [0x8ba3bf, 0xa7a2b8, 0x8fb0a8][Math.floor(t.seed) % 3], TOWER, 0, 29, 0, 22, 58, 22);
      at(box, 0xd8dde6, TOWER, 0, 66, 0, 15, 16, 15);
      at(cone, 0xffc21c, GLOSS, 0, 74, 0, 6, 18, 6);
      break;
    case 'moon':
      at(ball, 0xffe79a, CHEESE, 0, 24, 0, 24);
      for (const s of [-1, 1]) {
        at(ball, 0x2a2330, GLOSS, s * 7, 30, -21.6, 2.6, 3.6, 1.2);
        at(ball, 0xffffff, GLOW, s * 7 + 0.9, 31.6, -22.8, 0.8);
      }
      for (let i = -4; i <= 4; i++) at(ball, 0x2a2330, GLOSS, i * 1.9, 17.6 + i * i * 0.23, -22.6 + Math.abs(i) * 0.3, 1.15);
      break;
  }
}

function eat(t, w) {
  t.eaten = true;
  eaten++;
  volume += 8 * t.r ** 3;
  if (t.kind === 'cone' || t.kind === 'hen') volume += 0.35;
  pulse = 1;
  const y = t.r;
  burst(t.x, y, -t.d, Math.min(40, 8 + t.r * 3), 6 + t.r * 3, 0.4 + t.r * 0.42, [t.col || 0xffe79a, 0xffffff, 0xffd22e]);
  stuck.push({ t, a: Math.random() * 6.28, b: Math.random() * 1.6 - 0.5, at: size, spin: Math.random() * 6 });
  if (stuck.length > 46) stuck.shift();
  chime(eaten % 15, 0.14);
  if (t.r > 1.5) {
    hiss(0.3, clamp(t.r / 14, 0.15, 0.8), 1100, 'lowpass', 90);
    shake(clamp(t.r * 0.06, 0.1, 1.2));
  }
  if (t.kind === 'cow') moo();
  if (t.r > 5) boom(clamp(t.r / 9, 0.4, 2));
  if (t.kind === 'moon') {
    moonGone = true;
    pop('You ate the moon!', '#ffe79a', 3);
    w.shake = 3;
    for (let i = 0; i < 6; i++) burst(t.x, 20, -t.d, 40, 60, 9, [0xffe79a, 0xffffff, 0xffb84a], { fall: 12 });
  }
}

export const hungry = {
  name: 'Hungry hog',
  goal: 'Eat anything smaller than you. Then eat the moon.',
  keys: 'Shift gas · A / D steer · Space brake · N nitro',
  touch: 'Hold GAS, steer with the arrows, N₂O for nitro',
  far: 2600,
  ownGround: true,
  unbreakable: true,
  course: { name: 'Hungry Hog', distance: 100000, openGround: true },
  begin() {
    layOut();
    size = 1;
    volume = 0;
    eaten = 0;
    stuck = [];
    tier = 0;
    bumpAt = -9;
    pulse = 0;
    moonGone = false;
    placeBike(0, 0, 14, 0);
  },
  respawn() {
    const p = race.p;
    placeBike(clamp(p.d, -SIZE + 40, SIZE - 100), clamp(p.x, -SIZE + 40, SIZE - 40), 12, Math.atan2(-p.x, 40 - p.d));
  },
  step(dt, w) {
    const p = race.p;
    p.health = 100;
    size += (Math.cbrt(1 + volume) - size) * (1 - Math.exp(-dt * 5));
    pulse = Math.max(0, pulse - dt * 5);
    stretchStride(size ** 0.42, dt);
    // The lawn has an edge. Turn back towards town.
    const edge = SIZE - 6;
    if (Math.abs(p.worldX) > edge || Math.abs(p.d) > edge) {
      nudgeInside(p, edge);
      if (w.time - bumpAt > 0.5) {
        bumpAt = w.time;
        note(180, 0.3, 0.3, 'sine', 420);
        p.heading = p.camera = Math.atan2(-p.worldX, -p.d);
        p.chase = null;
        p.side = 0;
      }
    }
    if (w.over) return;
    const mouth = 1.15 + 0.85 * size;
    for (const t of things) {
      if (t.eaten) continue;
      const dx = p.worldX - t.x,
        dd = p.d - t.d,
        gap = Math.hypot(dx, dd);
      if (gap > mouth + t.r) continue;
      if (t.r <= reach()) {
        if (!race.wreck && p.alt < mouth + t.r * 2) eat(t, w);
        continue;
      }
      // Too big: bounce off.
      const hard = t.r * 0.86 + Math.min(1.1, 0.4 * size);
      if (gap >= hard || race.wreck) continue;
      const nx = dx / (gap || 1),
        nd = dd / (gap || 1);
      p.worldX += nx * (hard - gap);
      p.d += nd * (hard - gap);
      p.x = p.worldX;
      const s = Math.sin(p.heading),
        c = Math.cos(p.heading);
      const into = (p.speed * s + p.side * c) * nx + (p.speed * c - p.side * s) * nd;
      if (into < 0) {
        // Leave along the reflected path, wheels in line, so nobody falls off.
        const vx = p.speed * s + p.side * c - 1.7 * into * nx,
          vd = p.speed * c - p.side * s - 1.7 * into * nd;
        p.heading = Math.atan2(vx, vd);
        p.speed = Math.max(6, Math.hypot(vx, vd) * 0.75);
        p.side = p.lean = p.leanV = p.spinRate = 0;
        p.chase = null;
        if (w.time - bumpAt > 0.4 && into < -4) {
          bumpAt = w.time;
          note(140, 0.25, 0.4, 'sine', 60);
          shake(0.4);
          pop('Too big… for now', '#ffffff', 0.7);
        }
      }
    }
    const steps = [
      ['cow', 'Now you can eat cows'],
      ['car', 'Now you can eat cars'],
      ['van', 'Now you can eat vans'],
      ['house', 'Now you can eat houses'],
      ['office', 'Now you can eat offices'],
      ['tower', 'Now you can eat skyscrapers'],
      ['moon', 'Go and eat the moon!'],
    ];
    if (tier < steps.length && reach() >= kinds[steps[tier][0]].r) {
      while (tier < steps.length && reach() >= kinds[steps[tier][0]].r) tier++;
      pop(steps[tier - 1][1], '#ffd22e', 1.6);
      [0, 2, 4].forEach((n, i) => setTimeout(() => chime(8 + n), i * 80));
    }
    if (moonGone || w.time >= TIME) {
      const metres = Math.round(size * 1.7);
      finish(
        moonGone,
        moonGone ? 'Full up' : 'Time’s up',
        'You ate ' + eaten + ' things' + (moonGone ? ', including the moon,' : '') + ' and grew to ' + metres + ' metres tall.',
        metres,
        (v) => v + ' m tall'
      );
    }
  },
  camera(shot, dt, w) {
    // Back the camera away as the bike grows, from the same spot on the ground.
    const p = race.p;
    const k = (w.zoom = lerp(w.zoom || 1, size ** 0.94, 1 - Math.exp(-dt * 3)));
    const x = race.wreck ? shot.target[0] : p.worldX,
      z = race.wreck ? shot.target[2] : -p.d;
    for (const v of [shot.eye, shot.target]) {
      v[0] = x + (v[0] - x) * k;
      v[1] *= k;
      v[2] = z + (v[2] - z) * k;
    }
    shot.eye[1] += 0.9 * k;
    shot.fov += 4;
    const s = size * (1 + pulse * 0.07);
    w.giant = race.wreck ? null : mul(model(p.worldX, 0, -p.d, s, s, s), model(-p.worldX, 0, p.d));
    return shot;
  },
  look: () => ({
    kind: 3,
    top: [0.16, 0.5, 0.95],
    horizon: [0.72, 0.9, 1],
    glow: [0.4, 0.35, 0.2],
    glowDir: [-0.58, 0.8, -0.4],
    fog: [0.72, 0.88, 0.98],
    fogEnd: 700 + size * 45,
  }),
  draw(w, eye) {
    const p = race.p,
      t = w.time;
    put(box, 0x59a83a, TURF, 0, -0.5, 0, SIZE * 2, 1, SIZE * 2);
    put(box, 0x3d8fd1, MATTE, 0, -2.5, 0, SIZE * 12, 1, SIZE * 12);
    // A candy-striped wall round the lawn.
    for (let i = -23; i <= 23; i++)
      for (const [x, z, a, b] of [
        [i * 20, SIZE, 20, 2],
        [i * 20, -SIZE, 20, 2],
        [SIZE, i * 20, 2, 20],
        [-SIZE, i * 20, 2, 20],
      ])
        put(box, i % 2 ? 0xff5f8a : 0xffffff, MATTE, x, 1.4, z, a, 2.8, b);
    const view = 260 + size * 34,
      tiny = 95 + size * 9;
    for (const q of things) {
      if (q.eaten) continue;
      const gap = Math.hypot(q.x - p.worldX, q.d - p.d);
      if (gap > (q.r < 1.5 ? tiny : view) && q.r < 9) continue;
      const food = q.r <= reach();
      const hop = food && q.r < 6 ? Math.abs(Math.sin(t * 6 + q.seed)) * q.r * 0.3 : q.kind === 'hen' ? Math.abs(Math.sin(t * 9 + q.seed)) * 0.2 : 0;
      drawThing(q, model(q.x, hop, -q.d, 1, 1, 1, q.kind === 'moon' ? 0 : q.turn));
      if (food && q.r > 0.8 && gap < view * 0.75) {
        // Arrows mark what is newly edible.
        const y = q.r * (q.kind === 'tower' ? 6.4 : q.kind === 'office' ? 3.2 : 2.4) + hop + 0.6 * size;
        put(cone, 0x7dff4a, GLOW, q.x, y + 0.9 * q.r, -q.d, 0.35 * q.r, 0.9 * q.r, 0.35 * q.r, t * 3, 0, Math.PI);
      }
    }
    // Recent meals ride along, squashed into the bodywork.
    if (!race.wreck)
      for (const s of stuck) {
        const k = Math.min(0.42 * size, s.t.r) / s.t.r,
          ring = size * (0.62 + 0.12 * Math.sin(s.spin)),
          turn = s.a + p.heading * -1;
        const small = k * 0.55;
        drawThing(
          s.t,
          model(
            p.worldX + Math.cos(turn) * ring * 0.62,
            size * (0.62 + s.b * 0.42),
            -p.d + Math.sin(turn) * ring * 1.05,
            small,
            small,
            small,
            s.a,
            s.spin,
            s.b
          )
        );
      }
    put(tube, 0x24401f, GLOW, p.worldX, 0.03, -p.d, 0.5 * size, 0.02, 1.1 * size, -p.heading);
    const left = Math.max(0, TIME - w.time);
    if (left < 10 && !w.over && Math.ceil(left) !== w.beep) {
      w.beep = Math.ceil(left);
      note(880, 0.1, 0.25, 'square');
    }
    const next = ['cow', 'car', 'van', 'house', 'office', 'tower', 'moon'][Math.min(tier, 6)],
      from = tier ? Object.values(kinds)[tier + 2].r : 0.55;
    hud({
      score: Math.round(size * 1.7) + ' m tall',
      label: Math.ceil(left) + ' seconds left',
      bar: tier > 6 ? 1 : (reach() - from) / (kinds[next].r - from),
      barLabel: tier > 6 ? 'Eat the moon!' : 'Next snack: ' + kinds[next].name,
    });
  },
};
function nudgeInside(p, edge) {
  p.worldX = p.x = clamp(p.worldX, -edge, edge);
  p.d = clamp(p.d, -edge, edge);
}
if (__TEST__)
  window.hungryFood = () => {
    const p = race.p;
    let best = null,
      score = Infinity;
    for (const t of things) {
      if (t.eaten || t.r > reach()) continue;
      const s = Math.hypot(t.x - p.worldX, t.d - p.d) / t.r ** 1.6;
      if (s < score) ((score = s), (best = [t.x, t.d]));
    }
    return best;
  };

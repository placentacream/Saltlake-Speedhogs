import { lerp } from '../math.js';
import { CHECK, GLOW, MATTE, SALT, VINE, bakery, box, hue, signwriter } from '../wild/gfx.js';
import { deckMap, solidMap } from './decks.js';
import { AXIS, router } from './route.js';
import { bakeRoad } from './skins.js';
import { hazards } from './hazards.js';
import { pen, place } from './pen.js';
import * as P from './props.js';
import { zones } from './zones.js';

export const TOP = 2000,
  STALK = 9;
const TAU = Math.PI * 2;
function dice(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Lay out and upload the whole tower. This runs once per visit.
export function buildStage() {
  const decks = deckMap(),
    solids = solidMap(),
    T = router(decks, TOP),
    bake = bakery(48),
    ink = signwriter();
  const stage = { decks, solids, T, zones, hazards: [], live: [], litter: [], nuts: [], rings: [] };
  const root = pen(bake.add);

  const local = (m, right, up, fwd) => ({
    x: m.x + Math.cos(m.a) * right + Math.sin(m.a) * fwd,
    y: m.y + up,
    d: m.d - Math.sin(m.a) * right + Math.cos(m.a) * fwd,
  });
  let zone = 0,
    random = dice(1);
  const taken = [];
  const S = {
    T,
    pen(m, right, up, fwd, turn = 0, s = 1, tilt = 0) {
      const q = local(m, right, up, fwd);
      return place(bake.add, q.x, q.y, q.d, m.a + turn).at(0, 0, 0, 0, s, tilt);
    },
    post(m, right, up, fwd, r, h) {
      const q = local(m, right, up, fwd);
      solids.post(q.x, q.d, q.y, r, h);
    },
    block(m, right, up, fwd, turn, w, l, h) {
      const q = local(m, right, up, fwd);
      solids.block(q.x, q.d, q.y, m.a + turn, w, l, h);
    },
    write(o, text, tone, paper, w, h) {
      const q = o.at(0, 0, -0.35);
      ink.write(q.at(0, 0, 0).m.map((v, i) => (i < 3 ? v * w : i > 3 && i < 7 ? v * h : v)), text, tone, paper);
      o.slab(paper && paper !== '#fff' ? parseInt(paper.slice(1).padEnd(6, paper.slice(-1)), 16) : 0xffffff, 0, 0, 0, w + 0.5, h + 0.5, 0.5);
    },
    sign(m, right, up, fwd, text, tone, paper, w, h, turn = 0) {
      const o = S.pen(m, right, up, fwd, turn);
      S.write(o, text, tone, paper, w, h);
      // Short signs stand on their own legs beside the road.
      if (right) for (const s of [-1, 1]) o.bar(0x59616b, [s * w * 0.4, -h / 2, 0.1], [s * w * 0.4, -up - 0.5, 0.1], 0.18);
      else if (up < 8.5 && w < 14) for (const s of [-1, 1]) o.bar(0x59616b, [s * (w / 2 + 0.3), h / 2, 0], [s * (w / 2 + 0.3), -up - 1, 0], 0.26);
    },
    hazard(kind, m, options = {}) {
      stage.hazards.push(hazards[kind](m, options, { T, bake, S }));
    },
    live(m, right, up, fwd, draw, reach = 420) {
      const q = local(m, right, up, fwd);
      stage.live.push({ ...q, a: m.a, draw, reach });
    },
    litter(road, kind, { n, sides, line, rack }) {
      const p = road.points;
      for (let i = 0; i < n; i++) {
        const u = (i + 1.6) / (n + 1.8),
          c = p[Math.min(p.length - 1, Math.floor(u * p.length))];
        let across = sides ? (i % 2 ? 0.8 : -0.8) : line ? 0.28 * Math.sin(i * 0.5) : random() * 1.5 - 0.75,
          ahead = 0;
        let at = c;
        if (rack) {
          // Ten in a triangle.
          const row = [0, 1, 1, 2, 2, 2, 3, 3, 3, 3][i % 10],
            k = i % 10 - (row * (row + 1)) / 2;
          at = p[Math.floor(p.length * 0.5)];
          across = ((k - row / 2) * 1.5) / at.w;
          ahead = row * 1.4;
        }
        const q = local(at, across * at.w, 0, ahead);
        stage.litter.push({ kind, i, ...q, home: { ...q }, a: at.a + (line ? 0 : random() * 0.8 - 0.4), turn: 0, v: null, zone });
      }
    },
    // Fill the empty space. Nothing may sit on the route or inside anything else.
    scatter(n, size, draw, { r0 = STALK + size + 5, r1 = 150, below = size } = {}) {
      const { from, to } = zones[zone];
      let placed = 0;
      for (let tries = 0; placed < n && tries < n * 24; tries++) {
        const a = random() * TAU,
          // Denser towards the middle, where the riding happens.
          r = lerp(r0, r1, random() ** 0.8),
          x = AXIS.x + Math.sin(a) * r,
          d = AXIS.d + Math.cos(a) * r,
          y = lerp(to + size, from + 6, random());
        if (!T.clear(x, y, d, size, size * 1.4, below)) continue;
        if (taken.some((t) => Math.abs(t.y - y) < t.r + size && Math.hypot(t.x - x, t.d - d) < (t.r + size) * 0.85)) continue;
        taken.push({ x, y, d, r: size });
        const o = place(bake.add, x, y, d, 0);
        draw(size < 4.5 ? o.small() : o, random, placed);
        placed++;
      }
    },
  };

  zones.forEach((z, i) => {
    zone = i;
    random = dice(100 + i);
    T.setZone(i);
    z.route(S, T);
  });
  // The last leap uses up whatever height is left.
  const left = T.at.y - 3;
  T.setZone(zones.length);
  const finale = T.leap({ drop: left, v: 18, r: 34, look: 'castle' });
  stage.finale = finale;
  stage.left = left;
  T.checks.pop();
  T.seal();
  T.spine.forEach((p, i) => (p.i = i));

  zones.forEach((z, i) => {
    const mine = T.checks.find((c) => c.zone === i);
    z.from = mine.y;
    z.check = mine;
  });
  zones.forEach((z, i) => (z.to = zones[i + 1]?.from ?? 40));

  // ---- Roads, decks and the stalk
  for (const road of T.roads) bakeRoad(bake, road);
  P.pads.castle = castle;
  T.pads.forEach((p, i) => {
    if (p.spin) return;
    const draw = P.pads[p.look.look];
    if (!draw) throw Error('No deck called ' + p.look.look);
    const o = place(bake.add, p.x, p.y, p.d, p.a);
    draw(o, p.r, p.look.tone ?? i);
    if (p.look.throw)
      for (let k = 0; k < 3; k++) {
        const q = o.at(0, 0, 0, p.look.throw.a - p.a);
        for (const s of [-1, 1]) q.at(s * 0.9, 0.2 + (p.look.look === 'balloon' ? 0.15 : 0), k * 1.7 - 1.4, s * -0.8).box(0xffffff, 0, 0, 0, 0.45, 0.08, 2.6, GLOW);
      }
  });
  beanstalk(bake, decks, T, dice(9));
  // Chevrons on the edge before every jump.
  T.spine.forEach((p, i) => {
    if (!p.jump || !p.road) return;
    const o = place(bake.add, p.x, p.y, p.d, p.a).small();
    for (let k = 0; k < 3; k++) for (const s of [-1, 1]) o.at(s * 1, 0.06, -1.6 - k * 1.8, s * -0.85).box(k ? 0xffffff : 0xffe14a, 0, 0, 0, 0.5, 0.1, 2.9, GLOW);
  });
  for (const l of T.leaps) l.flight.forEach((f, i) => stage.rings.push({ ...f, r: 6.5, i, zone: l.zone }));

  zones.forEach((z, i) => {
    zone = i;
    random = dice(500 + i);
    z.scenery(S);
  });
  // Never bring anyone back right under something that swings.
  T.checks.splice(0, T.checks.length, ...T.checks.filter((c) => !c.gate || !stage.hazards.some((h) => h.parts.some((p) => p.stomp) && Math.abs(h.y - c.y) < 16 && Math.hypot(h.x - c.x, h.d - c.d) < 19)));
  // A chequered gate at each checkpoint between worlds.
  for (const c of T.checks) {
    if (!c.gate) continue;
    const o = place(bake.add, c.x, c.y, c.d, c.a),
      w = c.w + 0.9;
    for (const s of [-1, 1]) {
      o.bar(0xffffff, [s * w, -1, 0], [s * w, 7, 0], 0.34).star(0xffe14a, s * w, 7.8, 0, 1, 1, 0.4, GLOW);
      o.bar(0x59616b, [s * w, -0.6, 0], [s * (c.w - 0.4), -0.6, 0], 0.3);
    }
    o.box(0x1a1a22, 0, 6, 0, w * 2, 1.7, 0.3, CHECK);
  }
  ground(root, S, finale, dice(77));
  scatterNuts(stage, T);
  decks.seal();
  // The ground is always in view. Small things and far floors are not.
  stage.set = bake.seal((b, eye, reach, fine) => {
    const drop = eye[1] - b.y;
    return fine ? Math.abs(drop) < 130 : drop > -190 && (drop < reach || b.y < 48);
  });
  stage.signs = ink.seal();
  return stage;
}

function castle(o, r) {
  // Three metres of bounce, with walls to stop anyone leaving early.
  o.tube(0x59c8ff, 0, -1.5, 0, r, 3, r).tube(0xffe14a, 0, -1.45, 0, r * 0.66, 3, r * 0.66).tube(0xff4f8b, 0, -1.4, 0, r * 0.4, 3, r * 0.4).tube(0xffffff, 0, -1.35, 0, r * 0.16, 3, r * 0.16);
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * TAU,
      x = Math.sin(a) * (r + 1.6),
      f = Math.cos(a) * (r + 1.6);
    o.ball(hue(i / 24, 0.6), x, 1.4, f, 2.6, 4.4, 2.6);
    if (i % 6 === 0) o.tube(0xff4f8b, x * 1.06, 6, f * 1.06, 4, 18, 4).cone(0xffe14a, x * 1.06, 15, f * 1.06, 5, 8, 5).bar(0xffffff, [x * 1.06, 23, f * 1.06], [x * 1.06, 28, f * 1.06], 0.2).box(0xe5202c, x * 1.06 + 1.8, 26.8, f * 1.06, 3.4, 2, 0.14);
  }
}

function beanstalk(bake, decks, T, r) {
  const sides = 9,
    rise = 7,
    n = Math.ceil((TOP + 60) / rise);
  const greens = [0x4f9e2c, 0x3f8a2a, 0x68b53a];
  const spot = (k, i) => {
    const y = i * rise - 6,
      a = y * 0.021 + (k * TAU) / 3,
      R = 4.4 + 1.2 * Math.sin(y * 0.013 + k);
    return [AXIS.x + Math.sin(a) * R, y, -AXIS.d - Math.cos(a) * R];
  };
  for (let k = 0; k < 3; k++) {
    const girth = (i) => 4 + 0.6 * Math.sin(i * 0.4 + k * 2);
    for (let i = 0; i < n; i++) {
      const a = spot(k, i),
        b = spot(k, i + 1);
      for (let j = 0; j < sides; j++) {
        const at = (c, q, jj) => {
          const v = (jj / sides) * TAU;
          return [c[0] + Math.sin(v) * q, c[1], c[2] + Math.cos(v) * q];
        };
        const v = ((j + 0.5) / sides) * TAU;
        bake.quad(at(a, girth(i), j), at(a, girth(i), j + 1), at(b, girth(i + 1), j + 1), at(b, girth(i + 1), j), [Math.sin(v), 0.1, Math.cos(v)], greens[k], VINE);
      }
    }
  }
  // Leaves big enough to land on.
  for (let i = 0; i < 150; i++) {
    const y = 40 + i * 16.2 + r() * 6,
      a = i * 2.4 + r(),
      s = 15 + r() * 9;
    const cx = AXIS.x + Math.sin(a) * (STALK - 2 + s * 0.5),
      cd = AXIS.d + Math.cos(a) * (STALK - 2 + s * 0.5);
    if (!T.clear(cx, y, cd, s * 0.36, 6)) continue;
    const o = place(bake.add, AXIS.x + Math.sin(a) * (STALK - 3), y, AXIS.d + Math.cos(a) * (STALK - 3), a);
    o.leaf(pickGreen(r), 0, -s * 0.12, 0, s, s, s, MATTE).bar(0x3f8a2a, [0, -1.2, -3], [0, 0, s * 0.3], 0.5, MATTE);
    decks.disc(cx, cd, s * 0.27, y + 0.1 + s * 0.02, { soft: true, leaf: true });
  }
  // Tendrils hold the round decks up.
  for (const p of T.pads) {
    if (p.look.look === 'castle' || p.y < 60) continue;
    const a = Math.atan2(p.x - AXIS.x, p.d - AXIS.d),
      R = Math.hypot(p.x - AXIS.x, p.d - AXIS.d),
      points = [];
    let free = true;
    for (let i = 0; i <= 9; i++) {
      const u = i / 9,
        q = lerp(STALK - 2, R, u),
        w = a + Math.sin(u * 3.1) * 0.12;
      const y = p.y - 34 + 27 * u * u - 6 * Math.sin(u * Math.PI);
      points.push([AXIS.x + Math.sin(w) * q, y, AXIS.d + Math.cos(w) * q]);
      if (i < 8 && !T.clear(...points.at(-1), 1.5, 3)) free = false;
    }
    if (!free) continue;
    const o = pen(bake.add);
    points.forEach((q, i) => i && o.bar(0x4f9e2c, points[i - 1], q, 1.5 - i * 0.1, VINE));
  }
}
const pickGreen = (r) => [0x5cb32f, 0x74c63f, 0x4f9e2c][Math.floor(r() * 3)];

// The salt flats, and everyone who came to watch.
function ground(o, S, finale, r) {
  const { x, d } = finale;
  o.on(box, 0xf4f1ea, x, -1, d, 9000, 2, 9000, SALT);
  for (let i = 0; i < 40; i++) {
    const a = (i / 40) * TAU,
      R = 2100 + r() * 700;
    o.cone(i % 3 ? 0x9a8fb0 : 0x857a9e, Math.sin(a) * R, -20, d + Math.cos(a) * R, 320 + r() * 200, 240 + r() * 280, 320, MATTE);
  }
  const at = { x, y: 0, d, a: finale.a };
  // Painted rings lead the eye to the castle.
  for (let i = 0; i < 4; i++) o.tube(i % 2 ? 0xffffff : 0xe5202c, x, 0.05 + (3 - i) * 0.5, d, 62 + i * 16, 0.6, 62 + i * 16, MATTE);
  for (let i = 0; i < 230; i++) {
    const a = r() * TAU,
      R = 48 + r() * 60,
      q = S.pen(at, Math.sin(a) * R, 0, Math.cos(a) * R, a + Math.PI, 1.25).small(),
      c = [0xe5202c, 0x2f8fe0, 0x2a9d6f, 0xffc21c, 0x8a5ad0, 0xff7a1c][i % 6];
    q.post(c, 0, 1.1, 0, 0.32, 1, 0.24).bead([0xf2b48c, 0x8d5a3a, 0xd99a6c][i % 3], 0, 1.95, 0, 0.27).bar(0x2a3350, [0.15, 0, 0], [0.13, 0.7, 0], 0.13).bar(0x2a3350, [-0.15, 0, 0], [-0.13, 0.7, 0], 0.13).bar(c, [0.32, 1.5, 0], [0.62, 2.3, 0.1], 0.09).bar(c, [-0.32, 1.5, 0], [-0.62, 2.3, 0.1], 0.09);
  }
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * TAU + 0.2;
    (i % 2 ? P.booth : P.balloons)(S.pen(at, Math.sin(a) * 118, 0, Math.cos(a) * 118, a + Math.PI, 1.8), i % 2 ? [0xe5202c, 0x2f8fe0, 0x2a9d6f][i % 3] : 9);
    P.icecream(S.pen(at, Math.sin(a + 0.2) * 132, 7, Math.cos(a + 0.2) * 132, 0, 1.6), hue(i / 16, 0.7));
  }
  for (let i = 0; i < 90; i++) {
    const a = r() * TAU,
      R = 170 + r() * 700;
    const q = S.pen(at, Math.sin(a) * R, 0, Math.cos(a) * R, r() * 6, 1);
    if (i % 3 === 0) q.rock(0xc9b8a4, 0, 1, 0, 6 + r() * 12, 4 + r() * 9, 8, MATTE);
    else q.bar(0x5f9a4a, [0, 0, 0], [0, 9, 0], 1, MATTE).pipe(0x5f9a4a, [[0, 4, 0], [2.6, 4.4, 0], [2.6, 7, 0]], 0.6, MATTE).pipe(0x5f9a4a, [[0, 3, 0], [-2.4, 3.2, 0], [-2.4, 6, 0]], 0.6, MATTE);
  }
  for (let k = 0; k < 4; k++) S.sign({ ...at, a: finale.a + (k * Math.PI) / 2 }, 0, 14, 74, k ? 'THE GROUND' : 'THE BOTTOM', '#fff', '#d8232f', 34, 9);
}

// Gold wheel nuts along the way: a trail to follow, and a little repair each.
function scatterNuts(stage, T) {
  let since = 0;
  T.spine.forEach((p, i) => {
    const q = T.spine[i - 1];
    if (!q || p.leap) return;
    since += Math.hypot(p.x - q.x, p.d - q.d);
    if (since < (p.air ? 3 : 13) || p.pad) return;
    since = 0;
    const side = p.air ? 0 : Math.sin(i * 0.19) * (p.w || 3) * 0.5;
    stage.nuts.push({ x: p.x + Math.cos(p.a) * side, d: p.d - Math.sin(p.a) * side, y: p.y + (p.air ? 1.8 : 1.1), taken: false });
  });
  for (const l of T.leaps) for (const f of l.flight) stage.nuts.push({ x: f.x, y: f.y, d: f.d, taken: false, big: true });
}

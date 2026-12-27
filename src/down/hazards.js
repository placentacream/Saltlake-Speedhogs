import { clamp, lerp } from '../math.js';
import { GLOSS, GLOW, LAVA, MATTE } from '../wild/gfx.js';
import { suitcase, saucer } from './props.js';

// Things that get in the way. Each has a place, a list of solid parts that
// move with it, and a drawing that uses the same numbers.
//   parts   { x, y, d, r, ball } or an upright post { x, y, d, r, h }
//   vx, vd  how fast each part is moving, so a hit shoves the bike the right way
const beside = (m, right, up, fwd = 0) => ({
  x: m.x + Math.cos(m.a) * right + Math.sin(m.a) * fwd,
  y: m.y + up,
  d: m.d - Math.sin(m.a) * right + Math.cos(m.a) * fwd,
});
const spot = (m) => ({ x: m.x, y: m.y, d: m.d, a: m.a });

function crossing(m, { span = 12, period = 4, up = 1.5, phase = 0 }, r, draw) {
  const part = { ball: true, r };
  return {
    ...spot(m),
    parts: [part],
    update(t) {
      const w = (t * Math.PI * 2) / period + phase,
        s = Math.sin(w) * span,
        v = (Math.cos(w) * span * Math.PI * 2) / period;
      Object.assign(part, beside(m, s, up + 0.3 * Math.sin(t * 3)), { vx: Math.cos(m.a) * v, vd: -Math.sin(m.a) * v, s });
    },
    draw: (o, t) => draw(o.at(part.s, part.y - m.y, 0, 0), t, part),
  };
}

export const hazards = {
  saucer: (m, k) => crossing(m, k, 3.2, (o, t) => saucer(o.at(0, 0, 0, 0, 0.75), t * 3)),
  drone: (m, k) =>
    crossing(m, k, 1.4, (o, t) => {
      o.slab(0x222639, 0, 0, 0, 1.8, 0.7, 1.8).bead(0xff2a12, 0, 0, 0.95, 0.32, 0.32, 0.2, GLOW).slab(0xd2a56a, 0, -0.9, 0, 1.3, 1, 1.3, MATTE);
      for (const s of [-1, 1]) for (const f of [-1, 1]) o.bar(0x222639, [0, 0, 0], [s * 1.6, 0.3, f * 1.6], 0.12).box(0x22e6ff, s * 1.6, 0.5, f * 1.6, 1.9, 0.05, 0.2, GLOW, t * 30);
    }),
  bee: (m, k) =>
    crossing(m, k, 1.7, (o, t, p) => {
      const q = o.at(0, 0, 0, p.vx * Math.cos(m.a) - p.vd * Math.sin(m.a) > 0 ? 1.57 : -1.57);
      for (let i = -2; i <= 2; i++) q.ball(i % 2 ? 0x18151c : 0xffc21c, 0, 0, i * 0.62, 1.25 - Math.abs(i) * 0.2, 1.2 - Math.abs(i) * 0.2, 0.62, MATTE);
      q.ball(0x18151c, 0, 0.1, 1.9, 0.8).cone(0x18151c, 0, 0, -1.7, 0.25, 0.9, 0.25, GLOSS, 0, 0, Math.PI / 2);
      for (const s of [-1, 1]) q.at(0, 1, 0, 0, 1, s * Math.sin(t * 40) * 0.6).ball(0xeaf6ff, s * 1.3, 0, 0, 1.2, 0.07, 0.6).bead(0xffffff, s * 0.35, -0.65, 2.55, 0.26);
    }),
  // A weight on a long arm, swinging across the road.
  pendulum(m, { len = 20, ball = 2.4, period = 3.6, phase = 0, tone = 0x3a3f48 }) {
    const part = { ball: true, r: ball };
    let a = 0;
    return {
      ...spot(m),
      parts: [part],
      update(t) {
        const w = (t * Math.PI * 2) / period + phase;
        a = 0.72 * Math.sin(w);
        const v = (0.72 * Math.cos(w) * len * Math.PI * 2) / period;
        Object.assign(part, beside(m, Math.sin(a) * len, len + ball * 0.9 - Math.cos(a) * len), { vx: Math.cos(m.a) * v, vd: -Math.sin(m.a) * v });
      },
      draw(o) {
        const top = len + ball * 0.9,
          x = Math.sin(a) * len,
          y = top - Math.cos(a) * len;
        o.bar(0x9aa3ad, [0, top, 0], [x, y, 0], 0.16).ball(tone, x, y, 0, ball).tube(0xffc21c, x, y, 0, ball * 1.02, ball * 0.3, ball * 1.02, GLOSS, 0, -a);
        o.slab(0x59616b, 0, top + 0.6, 0, 3, 1.2, 3);
        for (const s of [-1, 1]) o.bar(0xffb81c, [0, top + 0.6, 0], [s * 17, -14, 0], 0.4);
      },
    };
  },
  // A bar sweeping round a deck at wheel height.
  sweeper(m, { r = 12, speed = 1, tone = 0xe5202c, height = 0.9 }) {
    const parts = [2, 4, 6, 8, 10, 12].filter((q) => q < r).map((q) => ({ ball: true, r: 0.55, q }));
    let a = 0;
    return {
      ...spot(m),
      parts,
      update(t) {
        a = t * speed;
        for (const p of parts) Object.assign(p, { x: m.x + Math.sin(a) * p.q, d: m.d + Math.cos(a) * p.q, y: m.y + height, vx: Math.cos(a) * p.q * speed, vd: -Math.sin(a) * p.q * speed });
      },
      draw(o) {
        const q = o.at(0, 0, 0, a - m.a);
        q.bar(tone, [0, height, 0], [0, height, r], 0.35).tube(tone, 0, height * 0.6, 0, 1.1, height * 1.6, 1.1).slab(0x2b2f38, 0, height - 0.2, r, 1.5, 0.9, 2);
      },
    };
  },
  fork: (m, k) => stomper(m, { r: 1.9, ...k }, (o) => { o.slab(0xd5dbe4, 0, 9, 0, 1.1, 10, 0.5).slab(0xd5dbe4, 0, 4, 0, 3.8, 1.4, 0.5); for (let i = 0; i < 4; i++) o.cone(0xe8edf4, -1.5 + i, 3.6, 0, 0.32, -3.6, 0.32); }),
  mallet: (m, k) => stomper(m, { r: 2.4, ...k }, (o) => o.tube(0xe5202c, 0, 2.4, 0, 2.3, 3.6, 2.3).tube(0xffd22e, 0, 0.7, 0, 2.42, 0.7, 2.42).tube(0xffd22e, 0, 4, 0, 2.42, 0.7, 2.42).bar(0xffe9b0, [0, 4, 0], [0, 15, 0], 0.45)),
  // The cat bats at whatever goes past.
  paw(m, { period = 3 }) {
    const part = { ball: true, r: 2.6 };
    let u = 0;
    return {
      ...spot(m),
      parts: [part],
      update(t) {
        const w = (t % period) / period,
          was = part.s ?? 14;
        u = w < 0.5 ? 0 : w < 0.62 ? (w - 0.5) / 0.12 : w < 0.72 ? 1 : 1 - (w - 0.72) / 0.28;
        const s = lerp(15, 0.5, u);
        part.s = s;
        const v = clamp((s - was) * 120, -24, 24);
        Object.assign(part, beside(m, s, 2.2 + (1 - u) * 3), { vx: Math.cos(m.a) * v, vd: -Math.sin(m.a) * v });
      },
      draw(o) {
        const y = part.y - m.y;
        o.ball(0xf08a2c, part.s, y, 0, 3, 2.4, 2.6, MATTE).bar(0xf08a2c, [part.s + 1, y, 0], [30, y + 2, 4], 2, MATTE).ball(0xffe2bd, part.s - 1.9, y - 0.4, 0, 1.4, 1.5, 1.6, MATTE);
        for (const f of [-1.4, 0, 1.4]) o.cone(0xffffff, part.s - 2.6, y - 0.5, f, 0.24, 1.3, 0.24, GLOSS, 0, Math.PI / 2);
        for (let i = 0; i < 3; i++) o.tube(0xc9641a, 11 + i * 5 + part.s * 0.4, y + 0.6, 1.4, 2.08, 1, 2.08, MATTE, 0.1, Math.PI / 2);
      },
    };
  },
  storm(m, { up = 10, period = 2.8, phase = 0 }) {
    const part = { x: m.x, y: m.y, d: m.d, r: 1.3, h: 0, zap: true, vx: 0, vd: 0 };
    let on = 0;
    return {
      ...spot(m),
      parts: [part],
      update(t) {
        const w = ((t + phase) % period) / period;
        on = w > 0.78 ? 1 : w > 0.5 ? 0.2 : 0;
        part.h = on === 1 ? up : -99;
      },
      draw(o, t) {
        for (const [x, y, f, s] of [[0, 0, 0, 4.4], [3.4, 0.5, 1, 3.2], [-3.4, 0.4, -1, 3.2], [0.6, 1.6, -0.6, 3]]) o.ball(on ? 0x565a78 : 0x7a7f9c, x, up + y, f, s, s * 0.62, s * 0.9, MATTE);
        for (const s of [-1, 1]) o.bead(0xffffff, s * 1.2, up - 0.4, -3.6, 0.8).bead(0x111111, s * 1.1, up - 0.5, -4.2, 0.35).bar(0x2b2f48, [s * 0.5, up + 0.3, -4], [s * 2.1, up + 1.1, -3.9], 0.18);
        if (on === 1) {
          let x = 0;
          for (let i = 0; i < 6; i++) {
            const n = Math.sin(i * 7 + Math.floor(t * 24)) * 1.4;
            o.bar(0xfff6b0, [x, (up * (6 - i)) / 6, 0], [i === 5 ? 0 : n, (up * (5 - i)) / 6, 0], 0.24, GLOW);
            x = n;
          }
        } else if (on) o.hoop(0xffe14a, 0, 0.15, 0, 1.5, 1.5, 1, GLOW, 0, 0, Math.PI / 2);
      },
    };
  },
  bags: (road, k) => rollers(road, { ...k, r: 1.3, lift: 0.2 }, (o, s, i) => suitcase(o.at(0, -1.2, 0, 0, 1.6), [0xe5202c, 0x2f8fe0, 0x2a9d6f, 0xffc21c, 0x8a5ad0][i % 5])),
  boulders: (road, k) => rollers(road, k, (o, s) => o.at(0, 0, 0, 0, 1, 0, -s / 2).rock(0x5a4650, 0, 0, 0, 2.2, 2.2, 2.2, MATTE).rock(0xffffff, 0.1, 0.1, 0, 2.05, 2.05, 2.05, LAVA)),
};

function stomper(m, { r, period = 2.6, phase = 0 }, draw) {
  const part = { x: m.x, d: m.d, y: 0, r, h: 9, vx: 0, vd: 0, stomp: true };
  let y = 8;
  return {
    ...spot(m),
    parts: [part],
    update(t) {
      const w = ((t + phase) % period) / period;
      y = w < 0.52 ? 8 + Math.sin(t * 40) * 0.12 * (w > 0.38) : w < 0.6 ? 8 * (1 - (w - 0.52) / 0.08) : w < 0.74 ? 0 : 8 * ((w - 0.74) / 0.26);
      part.y = m.y + y;
      part.falling = w > 0.52 && w < 0.62;
    },
    draw(o) {
      // Its own shadow says where it will land.
      o.tube(y > 1 ? 0xff2a12 : 0xffe14a, 0, 0.05, 0, r * 1.1, 0.06, r * 1.1, GLOW).tube(0x2b2f38, 0, 0.07, 0, r * 0.92, 0.06, r * 0.92, MATTE);
      draw(o.at(0, y, 0));
    },
  };
}

// Things that trundle down a road and off the end.
function rollers(road, { n = 3, speed = 10, r = 1.5, lift = 0 }, draw) {
  const { points } = road,
    c = points[Math.floor(points.length / 2)];
  const parts = Array.from({ length: n }, () => ({ ball: true, r, vx: 0, vd: 0, x: 0, y: -999, d: 0, a: 0 }));
  return {
    ...spot(c),
    parts,
    update(t) {
      parts.forEach((p, i) => {
        const s = (t * speed + (i * road.length) / n) % road.length,
          j = clamp(points.findIndex((q) => q.s > s), 1, points.length - 1),
          a = points[j - 1],
          b = points[j],
          u = (s - a.s) / (b.s - a.s || 1),
          off = Math.sin(i * 2.6 + s * 0.05) * (b.w - r) * 0.6;
        Object.assign(p, { x: lerp(a.x, b.x, u) + Math.cos(b.a) * off, d: lerp(a.d, b.d, u) - Math.sin(b.a) * off, y: lerp(a.y, b.y, u) + r + lift, a: b.a, s, vx: Math.sin(b.a) * speed, vd: Math.cos(b.a) * speed });
      });
    },
    drawParts(at, t) {
      parts.forEach((p, i) => draw(at(p.x, p.y, p.d, p.a), p.s, i, t));
    },
  };
}

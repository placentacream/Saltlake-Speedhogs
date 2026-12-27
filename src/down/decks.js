import { clamp, lerp } from '../math.js';

// The stage is stacked hundreds of layers deep, so the ground under a wheel is
// the highest deck at or just above that wheel, never simply "the ground here".
const CELL = 12,
  STEP = 0.9;
export const NOTHING = -400;

const key = (i, j) => i * 4096 + j;
export function deckMap() {
  const cells = new Map();
  const movers = [];
  function file(s, x0, x1, d0, d1) {
    for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++)
      for (let j = Math.floor(d0 / CELL); j <= Math.floor(d1 / CELL); j++) {
        const k = key(i, j);
        if (!cells.has(k)) cells.set(k, []);
        cells.get(k).push(s);
      }
  }
  // A short piece of road between two cross-sections: { x, d, y, w, a }.
  function piece(a, b, road) {
    const s = { a, b, road, top: Math.max(a.y, b.y) };
    s.na = [Math.sin(a.a), Math.cos(a.a)];
    s.nb = [Math.sin(b.a), Math.cos(b.a)];
    const m = Math.max(a.w, b.w) + 0.5;
    file(s, Math.min(a.x, b.x) - m, Math.max(a.x, b.x) + m, Math.min(a.d, b.d) - m, Math.max(a.d, b.d) + m);
    return s;
  }
  // A round deck. dish lifts (or lowers) the rim.
  function disc(x, d, r, y, look = {}, dish = 0) {
    const s = { round: true, x, d, r, y, dish, road: look, top: y + Math.max(0, dish) };
    file(s, x - r, x + r, d - r, d + r);
    return s;
  }
  function mover(s) {
    s.dx = s.dd = s.turn = 0;
    movers.push(s);
    return s;
  }
  const hit = { s: null, across: 0, along: 0 };
  function height(s, x, d) {
    if (s.round) {
      const q = Math.hypot(x - s.x, d - s.d) / s.r;
      return q > 1 ? null : s.y + s.dish * q * q;
    }
    if (s.slab) {
      const c = Math.cos(s.a),
        n = Math.sin(s.a),
        f = (x - s.x) * n + (d - s.d) * c,
        r = (x - s.x) * c - (d - s.d) * n;
      return Math.abs(f) > s.l || Math.abs(r) > s.w ? null : s.y;
    }
    const { a, b } = s;
    const f = (x - a.x) * s.na[0] + (d - a.d) * s.na[1],
      g = (b.x - x) * s.nb[0] + (b.d - d) * s.nb[1];
    if (f < -0.02 || g < -0.02 || f + g <= 0) return null;
    const u = clamp(f / (f + g), 0, 1);
    const across = (x - lerp(a.x, b.x, u)) * lerp(s.na[1], s.nb[1], u) - (d - lerp(a.d, b.d, u)) * lerp(s.na[0], s.nb[0], u);
    const w = lerp(a.w, b.w, u);
    if (Math.abs(across) > w) return null;
    hit.a1 = across;
    hit.u1 = u;
    return lerp(a.y, b.y, u);
  }
  // Highest deck no more than a step above ref.
  function under(x, d, ref) {
    let best = NOTHING;
    hit.s = null;
    const list = cells.get(key(Math.floor(x / CELL), Math.floor(d / CELL)));
    if (list)
      for (const s of list) {
        if (s.top <= best) break;
        const h = height(s, x, d);
        if (h === null || h > ref + STEP || h <= best) continue;
        best = h;
        hit.s = s;
        hit.across = hit.a1;
        hit.along = hit.u1;
      }
    for (const s of movers) {
      if (s.y <= best || s.y > ref + STEP || Math.abs(s.x - x) > 40) continue;
      const h = height(s, x, d);
      if (h === null) continue;
      best = h;
      hit.s = s;
    }
    if (best < 0) {
      best = 0;
      hit.s = null;
    }
    return best;
  }
  return {
    piece,
    disc,
    mover,
    movers,
    under,
    hit,
    seal() {
      for (const list of cells.values()) list.sort((a, b) => b.top - a.top);
    },
  };
}

// Solid things to bump into, all upright cylinders, turned boxes or balls.
const WIDE = 24;
export function solidMap() {
  const cells = new Map();
  function file(s, x, d, r) {
    for (let i = Math.floor((x - r - 1) / WIDE); i <= Math.floor((x + r + 1) / WIDE); i++)
      for (let j = Math.floor((d - r - 1) / WIDE); j <= Math.floor((d + r + 1) / WIDE); j++) {
        const k = key(i, j);
        if (!cells.has(k)) cells.set(k, []);
        cells.get(k).push(s);
      }
    return s;
  }
  return {
    post: (x, d, y, r, h) => file({ x, d, y, r, h }, x, d, r),
    block: (x, d, y, a, w, l, h) => file({ x, d, y, a, w, l, h, box: true }, x, d, Math.hypot(w, l)),
    near: (x, d) => cells.get(key(Math.floor(x / WIDE), Math.floor(d / WIDE))) || [],
  };
}
// How far a ball of radius r at (x, y, d) is inside s, and the way out.
export function overlap(s, x, y, d, r) {
  const dx = x - s.x,
    dd = d - s.d;
  if (s.ball) {
    const dy = y - s.y,
      gap = Math.hypot(dx, dy, dd) || 1e-3,
      depth = s.r + r - gap;
    return depth > 0 ? { depth, n: [dx / gap, dy / gap, dd / gap] } : null;
  }
  if (y + r < s.y || y - r > s.y + s.h) return null;
  if (s.box) {
    const c = Math.cos(s.a),
      n = Math.sin(s.a),
      f = dx * n + dd * c,
      q = dx * c - dd * n;
    const pf = s.l + r - Math.abs(f),
      pq = s.w + r - Math.abs(q);
    if (pf <= 0 || pq <= 0) return null;
    return pf < pq
      ? { depth: pf, n: [n * Math.sign(f), 0, c * Math.sign(f)] }
      : { depth: pq, n: [c * Math.sign(q), 0, -n * Math.sign(q)] };
  }
  const gap = Math.hypot(dx, dd) || 1e-3,
    depth = s.r + r - gap;
  return depth > 0 ? { depth, n: [dx / gap, 0, dd / gap] } : null;
}

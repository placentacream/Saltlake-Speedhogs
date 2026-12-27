import { clamp, lerp } from '../math.js';

// The way down is drawn by a cursor that circles the beanstalk. Each call lays
// the next piece from where the last one stopped, so the route always joins up.
export const AXIS = { x: 0, d: 2000 };
export const G = 9.81,
  FASTEST_FALL = 40;
const smooth = (u) => u * u * (3 - 2 * u);
// Level at both ends, an even slope between.
function slide(u, k = 0.16) {
  const top = 1 / (1 - k);
  if (u < k) return (top * u * u) / (2 * k);
  if (u > 1 - k) return 1 - (top * (1 - u) ** 2) / (2 * k);
  return top * (u - k / 2);
}
// The smallest radius along a curve.
function bend(p) {
  let least = Infinity,
    a = p(0);
  for (let i = 2; i <= 24; i++) {
    const b = p((i - 1) / 24),
      c = p(i / 24);
    const angle = Math.abs(near(Math.atan2(c.x - b.x, c.d - b.d), Math.atan2(b.x - a.x, b.d - a.d)) - Math.atan2(b.x - a.x, b.d - a.d));
    least = Math.min(least, Math.hypot(c.x - b.x, c.d - b.d) / Math.max(angle, 1e-4));
    a = b;
  }
  return least;
}
export function fallTime(drop, up = 0) {
  let t = 0,
    y = 0,
    v = up;
  while (y > -drop || v > 0) {
    v = Math.max(-FASTEST_FALL, v - G * 0.01);
    y += v * 0.01;
    t += 0.01;
    if (t > 60) break;
  }
  return t;
}

export function router(decks, y) {
  const at = { x: AXIS.x, d: AXIS.d - 70, y, a: Math.PI / 2 };
  const spine = [],
    checks = [],
    leaps = [],
    roads = [],
    pads = [];
  let turn = 1,
    zone = 0,
    air = false;
  const theta = () => Math.atan2(at.x - AXIS.x, at.d - AXIS.d);
  const reach = () => Math.hypot(at.x - AXIS.x, at.d - AXIS.d);
  function node(extra) {
    spine.push({ x: at.x, y: at.y, d: at.d, a: at.a, zone, air, ...extra });
  }
  function ribbon(points, look) {
    const road = { ...look, points, zone, length: 0 };
    points.forEach((p, i) => {
      road.length += i ? Math.hypot(p.x - points[i - 1].x, p.d - points[i - 1].d) : 0;
      p.s = road.length;
    });
    for (let i = 1; i < points.length; i++) decks.piece(points[i - 1], points[i], road);
    roads.push(road);
    points.forEach((p, i) => {
      if (i) gone += p.s - points[i - 1].s;
      Object.assign(at, { x: p.x, d: p.d, y: p.y, a: p.a });
      node({ road, w: p.w });
      // Somewhere to come back to, every so often, on a stretch that is easy to start from.
      if (gone > 115 && i > 2 && i < points.length - 9 && points[i - 1].y - p.y < 0.62) check(true);
    });
    return road;
  }
  // Metres ridden since the last checkpoint.
  let gone = 0;
  function check(gate) {
    checks.push({ x: at.x, y: at.y, d: at.d, a: at.a, w: spine.at(-1).w, zone, i: spine.length - 1, gate });
    gone = 0;
  }
  const T = {
    at,
    spine,
    checks,
    leaps,
    roads,
    pads,
    setZone(z) {
      zone = z;
    },
    mark: () => ({ ...at }),
    flip() {
      turn = -turn;
    },
    // Curve round the stalk by some degrees, ending R metres out. A corner too
    // tight to ride carries on round until it opens up.
    road({ to: wanted, R: far = reach(), drop = 0, w = 4, skew = 0, wave = 0, waves = 2, ...look }) {
      const from = { ...at },
        start = theta();
      let best;
      for (let more = 0; more <= 90 && !(best?.tightest > 15); more += 5)
        for (const R of [far, far + 9]) {
          const th = start + (turn * (wanted + more) * Math.PI) / 180,
            a1 = th + turn * (Math.PI / 2 + skew);
          const end = { x: AXIS.x + Math.sin(th) * R, d: AXIS.d + Math.cos(th) * R };
          const chord = Math.hypot(end.x - from.x, end.d - from.d);
          const p = (u) => {
            const h1 = u * (1 - u) ** 2 * chord * 1.08,
              h2 = u * u * (u - 1) * chord * 1.08,
              k = smooth(u);
            return {
              x: lerp(from.x, end.x, k) + h1 * Math.sin(from.a) + h2 * Math.sin(a1),
              d: lerp(from.d, end.d, k) + h1 * Math.cos(from.a) + h2 * Math.cos(a1),
            };
          };
          const tightest = bend(p);
          if (!best || (best.tightest <= 15 && tightest > best.tightest)) best = { p, a1, chord, tightest };
        }
      const { p, a1, chord } = best,
        n = Math.max(3, Math.ceil(chord / 1.7));
      const points = [];
      let a = from.a;
      for (let i = 0; i <= n; i++) {
        const u = i / n,
          q = p(u);
        if (i === n) a = near(a1, a);
        else if (i) {
          const b = p(u + 0.004),
            c = p(u - 0.004);
          a = near(Math.atan2(b.x - c.x, b.d - c.d), a);
        }
        const width = Array.isArray(w) ? lerp(w[0], w[1], smooth(u)) : w;
        const bump = wave * Math.sin(u * Math.PI * 2 * waves) * smooth(clamp(Math.min(u, 1 - u) * 6, 0, 1));
        points.push({ ...q, y: from.y - drop * slide(u) + bump, w: width, a });
      }
      return ribbon(points, look);
    },
    // Straight on, optionally bending by a few degrees.
    lane({ len, drop = 0, w = 4, bend = 0, ...look }) {
      const from = { ...at },
        n = Math.max(2, Math.ceil(len / 1.7)),
        points = [];
      let { x, d, a } = from;
      for (let i = 0; i <= n; i++) {
        points.push({ x, d, y: from.y - drop * slide(i / n), w, a });
        const step = (turn * bend * Math.PI) / 180 / n;
        x += (Math.sin(a + step / 2) * len) / n;
        d += (Math.cos(a + step / 2) * len) / n;
        a += step;
      }
      return ribbon(points, look);
    },
    // A corkscrew. Comes out facing the way it went in. Side -1 is outwards.
    coil({ r = 22, turns = 3, drop = 60, w = 4, side: way = 1, ...look }) {
      const side = way * turn,
        from = { ...at },
        cx = from.x + Math.cos(from.a) * r * side,
        cd = from.d - Math.sin(from.a) * r * side,
        n = Math.ceil((turns * r * Math.PI * 2) / 1.7),
        points = [];
      for (let i = 0; i <= n; i++) {
        const b = from.a + (side * turns * Math.PI * 2 * i) / n;
        points.push({
          x: cx - Math.cos(b) * r * side,
          d: cd + Math.sin(b) * r * side,
          y: from.y - drop * slide(i / n, 0.05),
          w,
          a: b,
        });
      }
      const road = ribbon(points, look);
      road.middle = { x: cx, d: cd, y: from.y, drop, r };
      return road;
    },
    // Nothing at all for len metres, landing drop metres lower.
    hop(len, drop, v = (len + 7) / fallTime(Math.max(drop, 0.4))) {
      spine.at(-1).jump = v;
      air = true;
      for (let i = 1; i < 4; i++) {
        at.x += (Math.sin(at.a) * len) / 4;
        at.d += (Math.cos(at.a) * len) / 4;
        at.y -= drop * ((i * 2 - 1) / 16);
        node();
      }
      at.x += (Math.sin(at.a) * len) / 4;
      at.d += (Math.cos(at.a) * len) / 4;
      at.y -= drop * (7 / 16);
      air = false;
    },
    // A round deck, entered at the rim and left facing round the stalk.
    pad(r, { flip = false, check: safe = false, spin = 0, dish = 0, in: deep = 0.9, exit = 0, ...look } = {}) {
      at.x += Math.sin(at.a) * r * deep;
      at.d += Math.cos(at.a) * r * deep;
      if (flip) turn = -turn;
      const a = theta() + turn * (Math.PI / 2 + exit);
      const s = spin
        ? decks.mover({ round: true, x: at.x, d: at.d, r, y: at.y, dish: 0, road: look, spin, angle: 0, top: at.y })
        : decks.disc(at.x, at.d, r, at.y, look, dish);
      node({ pad: r });
      const pad = { x: at.x, y: at.y, d: at.d, r, a: near(a, at.a), look, spin, s, zone, dish };
      pads.push(pad);
      at.a = pad.a;
      if (safe) check(false);
      at.x += Math.sin(a) * r * 0.9;
      at.d += Math.cos(a) * r * 0.9;
      node();
      return pad;
    },
    // A bouncer that throws the bike exactly len metres along the way.
    spring({ up = 15, len = 30, drop = 0, r = 4.5, ...look }) {
      const air1 = fallTime(drop, up);
      const go = { up, speed: (len + 6) / air1, far: len + 6, drop, a: at.a };
      const pad = T.pad(r, { ...look, throw: go });
      // Leave in the direction of travel, not round the stalk.
      at.x = pad.x;
      at.d = pad.d;
      at.a = go.a;
      spine.at(-1).skip = true;
      air = true;
      for (let i = 1; i <= 6; i++) {
        const t = (air1 * i) / 7;
        Object.assign(at, {
          x: pad.x + Math.sin(go.a) * go.speed * t,
          d: pad.d + Math.cos(go.a) * go.speed * t,
          y: pad.y + up * t - (G * t * t) / 2,
        });
        node();
      }
      Object.assign(at, { x: pad.x + Math.sin(go.a) * len, d: pad.d + Math.cos(go.a) * len, y: pad.y - drop });
      air = false;
      return pad;
    },
    // A very long way down onto something soft.
    leap({ drop, v = 17, r = 17, ...pad }) {
      const from = { ...at },
        time = fallTime(drop),
        flight = [];
      spine.at(-1).jump = v;
      let y = from.y,
        vy = 0;
      air = true;
      for (let t = 0, i = 0; t < time; t += 0.05, i++) {
        vy = Math.max(-FASTEST_FALL, vy - G * 0.05);
        y += vy * 0.05;
        Object.assign(at, { x: from.x + Math.sin(from.a) * v * t, d: from.d + Math.cos(from.a) * v * t, y });
        if (i % 5 === 4) node({ leap: true });
        if (i % 16 === 10 && y > from.y - drop + 9) flight.push({ ...at, vy, v });
      }
      Object.assign(at, {
        x: from.x + Math.sin(from.a) * (v * time - r),
        d: from.d + Math.cos(from.a) * (v * time - r),
        y: from.y - drop,
        a: from.a,
      });
      air = false;
      const target = T.pad(r, { in: 1, soft: true, check: true, ...pad });
      leaps.push({ from, to: target, v, time, flight, zone });
      return target;
    },
  };
  // True when nothing on the route passes within r metres of here.
  const cells = new Map();
  T.seal = () => {
    spine.forEach((p, i) => {
      p.i = i;
      const k = Math.floor(p.y / 40);
      for (const j of [k - 1, k, k + 1]) {
        if (!cells.has(j)) cells.set(j, []);
        cells.get(j).push(p);
      }
    });
  };
  T.clear = (x, y, d, r, above = r, below = r) => {
    const near = cells.get(Math.floor(y / 40)) || [];
    // Tall things reach past the neighbouring slices.
    for (const p of below > 30 ? spine : near) {
      const room = r + (p.pad || p.w || 5) + 2.5;
      if (p.y > y - below - 9 && p.y < y + above + 3 && Math.hypot(p.x - x, p.d - d) < room) return false;
    }
    return true;
  };
  return T;
}
function near(a, ref) {
  return ref + Math.atan2(Math.sin(a - ref), Math.cos(a - ref));
}

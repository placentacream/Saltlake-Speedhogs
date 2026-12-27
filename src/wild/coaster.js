import { clamp, cross, dot, lerp, model, mul, norm } from '../math.js';
import { race } from '../state.js';
import { BRICK, CLOTH, GHOST, GLOSS, GLOW, GROUND, LEAF, MATTE, METAL, ROOF, WOOD } from './gfx.js';
import { add, bake, ball, beam, box, cone, glow, hoop, kit, once, put, shape, stamp, tube, wedge } from './gfx.js';
import { boom, chime, hiss, note, roar, thunder } from './sound.js';
import { burst, finish, held, hud, pop, shake, spark } from './core.js';
import { along, carry, dice, ease, follow, frame, mix, steering } from './pilot.js';
import { pine } from './props.js';

// Three rails, one bike, and a theme park that shut in 1931.
const STEP = 2,
  LANE = 3.4;
let s, lives, souls, streak, things, hurtAt, said;

// ---- The track -------------------------------------------------------------
// Driven like a turtle: each piece turns the frame a little every step.
const track = once(() => {
  const out = [],
    marks = {};
  let p = [0, 14, 0],
    f = [0, 0, -1],
    u = [0, 1, 0],
    bank = 0;
  const spin = (v, axis, a) => {
    const c = Math.cos(a),
      q = Math.sin(a),
      d = dot(axis, v),
      x = cross(axis, v);
    return v.map((n, i) => n * c + x[i] * q + axis[i] * d * (1 - c));
  };
  function lay() {
    const r = norm(cross(f, u));
    out.push({ p, f, u: norm(u.map((v, i) => v * Math.cos(bank) + r[i] * Math.sin(bank))), gap: false });
    p = along(p, f, STEP);
  }
  // Turn left or right while keeping the rails level, leaning into it.
  function bend(length, angle, slope = null, lean = 0) {
    const n = Math.round(length / STEP),
      from = Math.asin(clamp(f[1], -1, 1)),
      was = bank;
    for (let i = 0; i < n; i++) {
      const e = (i + 1) / n,
        k = e * e * (3 - 2 * e);
      const yaw = Math.atan2(f[0], -f[2]) + angle / n,
        climb = slope === null ? from * (1 - k) : lerp(from, slope, k);
      f = [Math.sin(yaw) * Math.cos(climb), Math.sin(climb), -Math.cos(yaw) * Math.cos(climb)];
      u = norm(cross(cross(f, [0, 1, 0]), f));
      bank = lerp(was, lean, k) + Math.sin(e * Math.PI) * clamp(angle * 0.55, -1, 1);
      lay();
    }
  }
  function loop(radius, drift) {
    const n = Math.round((radius * 6.283) / STEP);
    const side = norm(cross(f, u));
    for (let i = 0; i < n; i++) {
      const r = norm(cross(f, u)),
        a = 6.2832 / n;
      f = norm(spin(f, r, a));
      u = norm(cross(r, f));
      p = along(p, side, drift / n);
      lay();
    }
  }
  function roll(length, turns) {
    const n = Math.round(length / STEP);
    for (let i = 0; i < n; i++) {
      const e = (i + 1) / n;
      bank = turns * 6.2832 * e * e * (3 - 2 * e);
      lay();
    }
    bank = 0;
  }
  const mark = (name) => (marks[name] = out.length);
  const gap = (length, f2) => {
    const from = out.length;
    f2();
    for (let i = from; i < out.length; i++) out[i].gap = i - from < length / STEP;
  };
  bend(60, 0);
  mark('gate');
  bend(70, 0, 0.42);
  bend(60, 0, 0.5);
  bend(40, 0.3, 0.05);
  mark('top');
  bend(36, 0, -0.75);
  bend(58, 0, -0.95);
  bend(60, 0, 0);
  mark('graves');
  bend(110, 0.9, 0.1);
  bend(110, -1.1, -0.06);
  bend(40, 0, 0);
  mark('loop');
  loop(23, 16);
  bend(60, 0, 0.3);
  mark('skeleton');
  bend(70, 0.5, 0.1);
  bend(110, -0.6, -0.16);
  mark('pumpkins');
  bend(90, -0.9, 0);
  bend(60, 0.4, 0.32);
  mark('leap');
  gap(76, () => (bend(26, 0, 0.12), bend(40, 0, -0.34), bend(60, 0, -0.1)));
  mark('mansion');
  bend(80, 0.7, 0.18);
  bend(50, 0, 0);
  roll(92, 1);
  bend(90, 0.9, 0.42);
  mark('spider');
  bend(60, 0, 0.55);
  bend(40, 0.2, -0.2);
  bend(80, 0, -0.9);
  bend(64, 0, 0);
  mark('loops');
  loop(20, -15);
  bend(34, 0, 0);
  loop(27, -17);
  bend(60, 0, 0.12);
  mark('swamp');
  bend(120, -1.2, 0);
  bend(120, 1.3, 0.1);
  roll(80, -1);
  bend(60, 0, 0.44);
  mark('lastLeap');
  gap(64, () => (bend(20, 0, 0.1), bend(40, 0, -0.5), bend(50, 0, -0.62)));
  bend(70, 0, 0);
  mark('mouth');
  bend(130, 0, 0);
  mark('end');
  bend(90, 0, 0);
  // Keep every rail above the ground.
  const low = Math.min(...out.map((q) => q.p[1]));
  for (const q of out) q.p = [q.p[0], q.p[1] - low + 7, q.p[2]];
  return { all: out, marks };
});
function sample(d) {
  const { all } = track(),
    x = clamp(d / STEP, 0, all.length - 1.001),
    i = Math.floor(x),
    k = x - i,
    a = all[i],
    b = all[i + 1];
  return { p: mix(a.p, b.p, k), f: norm(mix(a.f, b.f, k)), u: norm(mix(a.u, b.u, k)), gap: a.gap };
}
const beside = (q, x, y = 0) => along(along(q.p, norm(cross(q.f, q.u)), x), q.u, y);

// Rails and sleepers, in pieces so only the near ones are drawn.
const rails = once(() => {
  const { all } = track(),
    out = [];
  for (let from = 0; from < all.length - 1; from += 60) {
    out.push(
      bake(() => {
        const strip = [];
        for (let i = from; i < Math.min(all.length - 1, from + 60); i++) {
          const a = all[i],
            b = all[i + 1];
          if (a.gap) {
            if (!all[i - 1]?.gap) for (let j = -4; j <= 4; j++) beam(0x6b4426, WOOD, beside(a, j * 1.2), along(beside(a, j * 1.2, 1 - (j % 2) * 0.7), a.f, 3 + (j % 3)), 0.16);
            continue;
          }
          for (const lane of [-LANE, 0, LANE])
            for (const e of [-0.42, 0.42]) {
              const r = norm(cross(a.f, a.u));
              // A square rail: four faces per step.
              const c = [[-0.09, 0], [0.09, 0], [0.09, -0.24], [-0.09, -0.24]];
              for (let k = 0; k < 4; k++) {
                const [x0, y0] = c[k],
                  [x1, y1] = c[(k + 1) % 4];
                const n = [[0, 1], [1, 0], [0, -1], [-1, 0]][k];
                const nn = r.map((v, j) => v * n[0] + a.u[j] * n[1]);
                const q = [beside(a, lane + e + x0, y0), beside(b, lane + e + x0, y0), beside(b, lane + e + x1, y1), beside(a, lane + e + x1, y1)];
                for (const j of [0, 1, 2, 0, 2, 3]) strip.push(...q[j], ...nn);
              }
            }
          if (i % 2 === 0) add(box, mul(frame(beside(a, 0, -0.36), a.f, a.u), model(0, 0, 0, LANE * 2 + 2.6, 0.24, 0.7)), i % 4 ? 0x6b4a34 : 0x5a3a2a, WOOD);
          if (i % 14 === 0) {
            // Trestles down to the ground.
            const r = norm(cross(a.f, a.u));
            if (a.u[1] > 0.55 && Math.abs(r[1]) < 0.8) {
              const h = a.p[1];
              for (const k of [-1, 1]) {
                const top = beside(a, k * 4, -0.6);
                beam(0x4a3a44, WOOD, top, [top[0] + r[0] * k * h * 0.12, -2, top[2] + r[2] * k * h * 0.12], 0.34);
              }
              for (let y = 4; y < h - 3; y += 9) {
                const w1 = 4 + (h - y) * 0.12,
                  w2 = 4 + (h - y - 9) * 0.12;
                const at = (k, w, yy) => [a.p[0] + r[0] * k * w, yy, a.p[2] + r[2] * k * w];
                beam(0x5a4650, WOOD, at(-1, w1, y), at(1, w1, y), 0.22);
                if (y + 9 < h - 1) beam(0x5a4650, WOOD, at(-1, w1, y), at(1, w2, y + 9), 0.16);
              }
            } else beam(0x4a4f58, METAL, beside(a, 0, -0.6), [beside(a, 0, -9)[0], beside(a, 0, -9)[1], beside(a, 0, -9)[2]], 0.3);
          }
        }
        if (strip.length) put(shape(strip), 0xaab4c4, METAL, 0, 0, 0, 1);
      })
    );
  }
  return out;
});

// ---- The park --------------------------------------------------------------
function tree(at, from) {
  at(tube, 0x2c2230, WOOD, 0, 3.4, 0, 0.8, 7, 0.8, 0, 0.08);
  for (let i = 0; i < 7; i++) {
    const a = i * 2.1,
      r = from(0.5, 1.1);
    at(cone, 0x2c2230, WOOD, Math.cos(a) * 0.4, 4.4 + i * 0.45, Math.sin(a) * 0.4, 0.34, 5 * r + 1.4, 0.34, -a, -r);
    at(cone, 0x2c2230, WOOD, Math.cos(a) * 2.6 * r, 6.2 + i * 0.5, Math.sin(a) * 2.6 * r, 0.16, 2.6, 0.16, -a + 0.8, -r * 0.4);
  }
}
function pumpkin(at, y = 0, lit = true) {
  for (let i = 0; i < 6; i++) at(ball, i % 2 ? 0xf07a1c : 0xe0661a, GLOSS, Math.cos(i * 1.047) * 0.42, y + 0.8, Math.sin(i * 1.047) * 0.42, 0.72, 0.8, 0.72);
  at(tube, 0x4a7a2c, WOOD, 0, y + 1.7, 0, 0.13, 0.55, 0.13, 0, 0.3);
  if (!lit) return;
  for (const k of [-1, 1]) at(wedge, 0xffe23d, GLOW, k * 0.38, y + 0.92, 1.08, 0.42, 0.36, 0.16);
  at(box, 0xffe23d, GLOW, 0, y + 0.52, 1.1, 0.95, 0.17, 0.16);
  for (const k of [-0.25, 0.2]) at(box, 0xe0661a, GLOSS, k, y + 0.56, 1.13, 0.13, 0.12, 0.16);
}
function grave(at, i) {
  const c = [0x7f8494, 0x6b7080, 0x8a8a92][i % 3];
  if (i % 4 === 3) {
    at(box, c, BRICK, 0, 1.6, 0, 0.45, 3.2, 0.45);
    at(box, c, BRICK, 0, 2.3, 0, 1.7, 0.45, 0.45);
  } else {
    at(box, c, BRICK, 0, 0.9, 0, 1.4, 1.8, 0.4);
    at(tube, c, BRICK, 0, 1.8, 0, 0.7, 0.4, 0.7, 0, 0, Math.PI / 2);
  }
  at(ball, 0x4a3a34, GROUND, 0, 0, 1.4, 0.9, 0.4, 1.5);
  if (i % 5 === 0) {
    // Somebody is getting up.
    at(tube, 0x9ab87a, GLOSS, 0.2, 0.7, 1.4, 0.13, 1.3, 0.13, 0, 0.3);
    for (let j = 0; j < 4; j++) at(tube, 0x9ab87a, GLOSS, -0.13 + j * 0.13, 1.5, 1.4, 0.04, 0.45, 0.04, 0, 0.3 - j * 0.2);
  }
}
function mansion(at) {
  const wall = 0x5a5068,
    roof = 0x2c2a44;
  at(box, wall, WOOD, 0, 13, 0, 34, 26, 22);
  at(wedge, roof, ROOF, 0, 26, 0, 40, 15, 24);
  for (const k of [-1, 1]) {
    at(box, wall, WOOD, k * 21, 17, 4, 12, 34, 14);
    at(cone, roof, ROOF, k * 21, 34, 4, 10, 22, 10, Math.PI / 4);
    at(tube, 0x1a1622, METAL, k * 21, 57, 4, 0.2, 5, 0.2);
    at(box, wall, BRICK, k * 9, 38, -4, 3, 12, 3);
    for (let y = 0; y < 3; y++) at(box, y === 1 ? 0xffc23d : 0xb6f23c, GLOW, k * 21, 8 + y * 9, 11.2, 3.4, 5, 0.4);
    for (let y = 0; y < 3; y++) at(box, 0x1a1622, WOOD, k * 21, 8 + y * 9, 11.5, 0.3, 5, 0.2);
    at(tube, 0x8a8098, WOOD, k * 9, 5, 17, 0.6, 10, 0.6);
    at(tube, 0x8a8098, WOOD, k * 3.4, 5, 17, 0.6, 10, 0.6);
  }
  at(tube, wall, WOOD, 0, 34, 8, 6, 20, 6);
  at(cone, roof, ROOF, 0, 44, 8, 8, 20, 8);
  at(tube, 0xfff0b0, GLOW, 0, 40, 14, 3, 0.4, 3, 0, 0, Math.PI / 2);
  at(box, 0x1a1622, METAL, 0, 41, 14.4, 0.3, 2.4, 0.2);
  at(box, 0x1a1622, METAL, 0.8, 40, 14.4, 1.8, 0.3, 0.2);
  at(box, roof, ROOF, 0, 10.6, 15, 24, 1.2, 9);
  at(box, 0x3a2430, WOOD, 0, 4, 11.2, 5, 8, 0.5);
  at(box, 0x6b5a5a, BRICK, 0, 0.8, 16, 26, 1.6, 11);
  for (let i = 0; i < 8; i++) at(box, (i * 7) % 5 < 2 ? 0x2a2436 : 0xffc23d, GLOW, -12 + (i % 4) * 8, 9 + Math.floor(i / 4) * 10, 11.2, 3.2, 5, 0.4);
  for (let i = 0; i < 8; i++) at(box, 0x1a1622, WOOD, -12 + (i % 4) * 8, 9 + Math.floor(i / 4) * 10, 11.5, 3.4, 0.3, 0.2, 0, i % 3 ? 0 : 0.5);
}
// A skeleton the size of a church, sitting up to see what the noise is.
function bones(at) {
  const bone = 0xf0e8d2;
  for (let i = 0; i < 9; i++) at(ball, bone, GLOSS, 0, 6 + i * 4.4, -i * 0.35, 2.4, 1.7, 2.4);
  for (let i = 0; i < 6; i++) for (const k of [-1, 1]) for (let j = 0; j < 7; j++) {
    const a = -0.35 + j * 0.42,
      w = 13 - Math.abs(i - 2) * 1.6;
    at(ball, bone, GLOSS, k * Math.cos(a - 0.6) * w, 18 + i * 4.3 - j * 0.5, Math.sin(a) * w * 0.82 + 1, 1.5, 1.05, 1.9, -k * a);
  }
  at(ball, bone, GLOSS, 0, 55, 0, 11, 10.5, 11.5);
  at(box, bone, GLOSS, 0, 44.5, 4, 11, 6, 9);
  for (const k of [-1, 1]) {
    at(ball, 0x120c18, MATTE, k * 4.3, 55, 8.6, 3.2, 3.5, 3);
    at(ball, 0xff3b1c, GLOW, k * 4.3, 55, 10.4, 1.3);
    beam2(at, bone, [k * 14, 42, 0], [k * 27, 24, 10], 1.5);
    beam2(at, bone, [k * 27, 24, 10], [k * 21, 6, 26], 1.2);
    at(ball, bone, GLOSS, k * 27, 24, 10, 2.4);
    at(ball, bone, GLOSS, k * 14, 42, 0, 3);
    for (let i = 0; i < 4; i++) beam2(at, bone, [k * 21, 6, 26], [k * (16 + i * 3.4), 1, 34], 0.7);
  }
  at(cone, 0x120c18, MATTE, 0, 49.5, 10.6, 1.4, 3, 1);
  for (let i = -3; i <= 3; i++) at(box, 0x120c18, MATTE, i * 1.4, 44.6, 8.6, 0.25, 4.4, 0.3);
}
function beam2(at, color, a, b, r) {
  const d = b.map((v, i) => v - a[i]),
    l = Math.hypot(...d);
  for (let i = 0; i <= 6; i++) at(ball, color, GLOSS, ...a.map((v, j) => v + (d[j] * i) / 6), i % 6 ? r : r * 1.6, i % 6 ? Math.max(r, l * 0.09) : r * 1.6, i % 6 ? r : r * 1.6);
}
function spider(at) {
  at(ball, 0x1c1524, GLOSS, 0, 0, 5, 6, 5.4, 7.4);
  at(ball, 0x1c1524, GLOSS, 0, -0.5, -4, 3.8, 3.4, 3.8);
  at(wedge, 0xd8232f, GLOW, 0, 4.6, 6, 3, 3, 0.4, 0, 0, Math.PI / 2);
  for (let i = 0; i < 6; i++) at(ball, 0xff2d2d, GLOW, (i % 3) * 1.4 - 1.4, 0.4 + Math.floor(i / 3) * 1.3, -7, 0.55);
  for (const k of [-1, 1]) {
    at(cone, 0xf0e8d2, GLOSS, k * 0.9, -2, -7, 0.4, 2.4, 0.4, 0, 0, Math.PI);
    for (let i = 0; i < 4; i++) {
      const z = -5 + i * 2.2,
        out = 13 + (i % 2) * 2;
      beam2(at, 0x1c1524, [k * 3, 0, z], [k * out * 0.6, 7, z * 2.1], 0.55);
      beam2(at, 0x1c1524, [k * out * 0.6, 7, z * 2.1], [k * out, -4, z * 3], 0.4);
    }
  }
}
const cells = once(() => {
  const { all, marks } = track(),
    from = dice(1313),
    grid = new Map();
  // Scenery goes into squares of ground, well clear of every rail.
  const clear = (x, z, r, high = 400) => {
    for (let i = 0; i < all.length; i += 4) if (all[i].p[1] < high + 5 && Math.hypot(all[i].p[0] - x, all[i].p[2] - z) < r) return false;
    return true;
  };
  const drop = (x, z, paint) => {
    const key = Math.floor(x / 90) + ',' + Math.floor(z / 90);
    if (!grid.has(key)) grid.set(key, []);
    grid.get(key).push(() => paint(kit(model(x, 0, z, 1, 1, 1, from(0, 6.28)))));
  };
  for (let i = 0; i < all.length; i += 3) {
    const q = all[i],
      r = norm(cross(q.f, [0, 1, 0]));
    if (Math.abs(q.f[1]) > 0.96) continue;
    const swamp = i > marks.swamp && i < marks.lastLeap,
      patch = i > marks.pumpkins - 20 && i < marks.mansion;
    for (const k of [-1, 1]) {
      const near = from(10, 26) * k,
        far = from(26, 95) * k;
      const a = [q.p[0] + r[0] * near, q.p[2] + r[2] * near],
        b = [q.p[0] + r[0] * far, q.p[2] + r[2] * far];
      if (clear(...a, 9, 6)) {
        const n = i + (k > 0 ? 1 : 0);
        if (patch) drop(...a, (at) => { const z = from(0.8, 2.6); for (let j = 0; j < 2; j++) pumpkin((g, c, kind, x, y, e, sx, sy = sx, sz = sx, ry, rz, rx) => at(g, c, kind, x * z + j * 3.4, y * z, e * z + j * 2, sx * z, sy * z, sz * z, ry, rz, rx)); });
        else if (swamp) drop(...a, (at) => { for (let j = 0; j < 7; j++) at(tube, 0x4f7a3a, LEAF, from(-3, 3), 1.6, from(-3, 3), 0.08, from(2, 4.6), 0.08, 0, from(-0.2, 0.2)); at(ball, 0x5a3a26, WOOD, 1, 3.6, 0, 0.24, 0.8, 0.24); });
        else drop(...a, (at) => { for (let j = 0; j < 3; j++) grave((g, c, kind, x, ...o) => at(g, c, kind, x + (j - 1) * 3, ...o), n + j); });
      }
      if (i % 2 && clear(...b, 14, 26)) drop(...b, (at) => (from() < 0.62 ? tree(at, from) : pine(at, from(12, 26))));
    }
    if (i % 6 === 0) for (const k of [-1, 1]) {
      const x = q.p[0] + r[0] * 8.6 * k,
        z = q.p[2] + r[2] * 8.6 * k;
      if (q.p[1] < 22 && clear(x, z, 6, 4)) drop(x, z, (at) => { at(tube, 0x1a1622, METAL, 0, 3.6, 0, 0.16, 7.2, 0.16); at(box, 0x1a1622, METAL, 0, 7.4, 0, 1.1, 0.2, 1.1); at(box, 0xffb04a, GLOW, 0, 8, 0, 0.75, 1, 0.75); at(cone, 0x1a1622, METAL, 0, 8.5, 0, 0.8, 0.8, 0.8); });
    }
  }
  const out = [...grid.values()].map((list) => bake(() => list.forEach((f) => f())));
  const set = (i, side, paint, turn = 0, y = 0) => {
    const q = all[i],
      r = norm(cross(q.f, [0, 1, 0]));
    const yaw = Math.atan2(q.f[0], -q.f[2]);
    out.push(bake(() => paint(kit(model(q.p[0] + r[0] * side, y, q.p[2] + r[2] * side, 1, 1, 1, turn - yaw)))));
  };
  set(marks.mansion + 26, 62, mansion, -1.2);
  set(marks.graves + 40, -58, mansion, 1.2);
  set(marks.skeleton + 48, 40, bones, -0.7);
  set(marks.lastLeap + 6, -52, bones, 0.9);
  // The way in, a big wheel, and a carousel nobody is on.
  set(marks.gate - 4, 0, (at) => {
    for (const k of [-1, 1]) {
      at(box, 0x5a5068, BRICK, k * 9, 14, 0, 4, 32, 4);
      at(cone, 0x2c2a44, ROOF, k * 9, 30, 0, 3.6, 7, 3.6);
      pumpkin((g, c, kind, x, y, z, a, b = a, d = a, ...o) => at(g, c, kind, k * 9 + x * 2, 30 + y * 2, z * 2 + 3, a * 2, b * 2, d * 2, ...o));
    }
    at(box, 0x2c2230, WOOD, 0, 28, 0, 20, 6, 1.6);
    for (let i = 0; i < 11; i++) {
      at(ball, i % 2 ? 0xff7a1c : 0xb6f23c, GLOW, -9 + i * 1.8, 31.4, 1, 0.4);
      at(ball, i % 2 ? 0xb6f23c : 0xff7a1c, GLOW, -9 + i * 1.8, 24.8, 1, 0.4);
    }
    // B O O
    at(box, 0xffe23d, GLOW, -5, 28, 1, 0.6, 4, 0.3);
    for (const y of [27, 29]) at(hoop, 0xffe23d, GLOW, -4.3, y, 1, 1, 0.9, 2);
    for (const x of [0.2, 4.6]) at(hoop, 0xffe23d, GLOW, x, 28, 1, 1.7, 1.9, 2.4);
  });
  set(marks.graves + 90, 84, (at) => {
    for (const z of [-3, 3]) {
      at(hoop, 0x8a4a8a, METAL, 0, 38, z, 32, 32, 9);
      for (let i = 0; i < 8; i++) at(box, 0x8a4a8a, METAL, 0, 38, z, 0.6, 64, 0.6, 0, i * 0.3927);
      for (const k of [-1, 1]) at(tube, 0x4a3a54, METAL, k * 10, 19, z * 1.6, 0.9, 43, 0.9, 0, k * 0.5);
    }
    for (let i = 0; i < 16; i++) {
      const a = i * 0.3927;
      at(ball, [0xb6f23c, 0xff7a1c, 0xd84ad8][i % 3], GLOW, Math.cos(a) * 32, 38 + Math.sin(a) * 32, 3.6, 0.8);
      at(box, [0x7a2f5a, 0x3f5fa8][i % 2], WOOD, Math.cos(a) * 32, 35 + Math.sin(a) * 32, 0, 4, 3, 5);
    }
  });
  set(marks.pumpkins + 40, 48, (at) => {
    at(tube, 0x7a2f5a, WOOD, 0, 1, 0, 17, 2, 17);
    at(cone, 0x7a2f5a, CLOTH, 0, 15, 0, 19, 11, 19);
    at(tube, 0xf0c04c, METAL, 0, 8, 0, 2, 14, 2);
    for (let i = 0; i < 10; i++) {
      const a = i * 0.628;
      at(tube, 0xf0c04c, METAL, Math.cos(a) * 12, 8, Math.sin(a) * 12, 0.2, 14, 0.2);
      at(ball, 0xf0e8d2, GLOSS, Math.cos(a) * 12, 5 + (i % 2) * 2, Math.sin(a) * 12, 0.9, 1, 2.2, -a);
      at(ball, 0xf0e8d2, GLOSS, Math.cos(a + 0.17) * 12, 7 + (i % 2) * 2, Math.sin(a + 0.17) * 12, 0.6, 1.1, 0.7, -a);
      at(ball, i % 2 ? 0xff7a1c : 0xb6f23c, GLOW, Math.cos(a) * 18.4, 15, Math.sin(a) * 18.4, 0.6);
    }
  });
  // The spider hangs in a web the track goes through.
  const q = all[marks.spider + 14];
  out.push(
    bake(() => {
      const m = frame(q.p, q.f, [0, 1, 0]),
        at = kit(m);
      for (const r of [13, 20, 27, 34]) at(hoop, 0xe8ecf4, GLOW, 0, 0, 0, r, r, 2);
      for (let i = 0; i < 12; i++) {
        const a = i * 0.5236;
        at(box, 0xe8ecf4, GLOW, Math.cos(a) * 24, Math.sin(a) * 24, 0, 24, 0.14, 0.14, 0, a);
      }
      const n = mul(m, model(19, 17, 1.5, 1, 1, 1, 0, -0.7, 1.2));
      spider((g, c, k, x, y, z, a, b = a, d = a, ry = 0, rz = 0, rx = 0) => add(g, mul(n, model(x, y, z, a, b, d, ry, rz, rx)), c, k));
    })
  );
  // The way out is through a pumpkin.
  const e = all[marks.mouth + 24];
  out.push(
    bake(() => {
      const m = frame([e.p[0], 0, e.p[2]], e.f, [0, 1, 0]),
        at = kit(m),
        y = e.p[1];
      for (let i = 0; i < 10; i++) {
        const a = i * 0.349 + 0.02;
        at(ball, i % 2 ? 0xf07a1c : 0xd8601a, GLOSS, Math.cos(a) * 26, y + 8, -14 - Math.sin(a) * 10, 11, 27, 16, a);
      }
      at(ball, 0xe0661a, GLOSS, 0, y + 31, -14, 30, 9, 20);
      at(tube, 0x4a7a2c, WOOD, 0, y + 43, -14, 3, 12, 3, 0, 0.3);
      for (const k of [-1, 1]) {
        at(wedge, 0xffe23d, GLOW, k * 13, y + 19, 5.4, 10, 9, 1, 0, k * 0.25);
        at(tube, 0x1c1524, MATTE, k * 13, y + 22, 6, 1.7, 1, 1.7, 0, 0, Math.PI / 2);
      }
      for (let i = -3; i <= 3; i++) {
        at(cone, 0xffe23d, GLOW, i * 4, y + 14 - Math.abs(i) * 0.6, 4, 2, 6, 1, 0, 0, Math.PI);
        if (Math.abs(i) > 1.5) at(cone, 0xffe23d, GLOW, i * 4, y - 3.4, 4, 2, 5, 1);
      }
      for (let i = 0; i < 9; i++) at(hoop, i % 2 ? 0xff7a1c : 0xb6f23c, GLOW, 0, y + 4, -8 - i * 9, 11, 11, 3);
    })
  );
  return out;
});
function layOut() {
  const from = dice(660),
    { marks, all } = track();
  things = [];
  let safe = 0;
  for (let i = marks.top + 34, n = 0; i < marks.mouth + 18; n++) {
    const q = all[i];
    const steep = Math.abs(q.f[1]) > 0.8;
    let lane = Math.floor(from(0, 3)) - 1;
    if (Math.abs(lane - safe) > 1) lane = 0;
    // One lane stays open, and the souls show which.
    const wait = Math.round(from(9, 13));
    if (n % 7 === 6) for (const l of [-1, 0, 1]) for (let j = 0; j < 4; j++) things.push({ kind: 'soul', lane: l, d: (i + j * 1.6) * STEP });
    else {
      for (let j = 0; j < 5; j++) things.push({ kind: 'soul', lane, d: (i - 3 + j * 1.7) * STEP });
      if (!q.gap && !steep && n > 2)
        for (const l of [-1, 0, 1]) if (l !== lane && (n > 12 ? from() < 0.82 : from() < 0.55)) things.push({ kind: ['coffin', 'pumpkin', 'ghost', 'saw'][Math.floor(from(0, 4))], lane: l, d: (i + 1) * STEP, seed: from(0, 9) });
    }
    safe = lane;
    i += wait;
  }
}

export const coaster = {
  name: 'Ghost coaster',
  goal: 'Hop between the rails. Grab the souls.',
  keys: 'A / D change rail · Shift faster · N nitro · Space brake',
  touch: 'Arrows change rail · N₂O for nitro',
  far: 1300,
  ownGround: true,
  unbreakable: true,
  course: { name: 'Ghost Coaster', distance: 100000, openGround: true },
  begin() {
    s = { d: 20, v: 34, lane: 0, x: 0, hop: 0, held: 0, spin: 0 };
    lives = 4;
    souls = streak = 0;
    hurtAt = -9;
    said = {};
    layOut();
    const q = sample(s.d);
    carry(q.p, q.f, q.u, s.v);
  },
  respawn() {},
  step(dt, w) {
    const { marks } = track(),
      t = w.time;
    const q = sample(s.d);
    // Downhill is fast. The chain only helps on the first climb.
    const pull = s.d < marks.top * STEP ? 40 : 46 + clamp((62 - q.p[1]) * 0.42, -10, 26);
    const want = pull * (held(' ') ? 0.6 : 1) * ((held('shift') ? 1.1 : 1) + (race.boosting ? 0.35 : 0));
    s.v = lerp(s.v, w.over && !w.over.won ? 0 : want, ease(1.1, dt));
    s.d += s.v * dt;
    const steer = steering(),
      way = Math.abs(steer) > 0.4 ? Math.sign(steer) : 0;
    s.held -= dt;
    if (way && (way !== s.way || s.held <= 0) && !w.over) {
      const lane = clamp(s.lane + way, -1, 1);
      if (lane !== s.lane) {
        s.lane = lane;
        s.hop = 1;
        note(330 + lane * 60, 0.14, 0.2, 'square', 620);
      }
      s.held = 0.3;
    }
    s.way = way;
    const before = s.x;
    s.x += (s.lane * LANE - s.x) * ease(13, dt);
    s.hop = Math.max(0, s.hop - dt * 4.2);
    s.spin *= Math.exp(-dt * 2.5);
    const here = sample(s.d),
      r = norm(cross(here.f, here.u)),
      lean = clamp((s.x - before) / dt / 40, -0.55, 0.55) + s.spin;
    const leap = here.gap ? 1 : 0;
    s.air = lerp(s.air || 0, leap, ease(5, dt));
    const at = beside(here, s.x, 0.02 + Math.sin(s.hop * Math.PI) * 1.1);
    carry(at, here.f, norm(here.u.map((v, k) => v * Math.cos(lean) + r[k] * Math.sin(lean))), s.v);
    if (!here.gap && s.v > 20)
      for (const e of [-0.42, 0.42]) if (Math.random() < clamp((s.v - 38) / 40, 0.05, 0.6)) spark(...beside(here, s.x + e, 0.1), -here.f[0] * 12 + (Math.random() - 0.5) * 6, 3 + Math.random() * 4, -here.f[2] * 12 + (Math.random() - 0.5) * 6, 0.45, 0.4, 0xffc23d, { fall: 14 });
    if (leap && !s.flew) {
      pop('Mind the gap!', '#ffd22e', 1.2);
      w.timeScale = 0.55;
      hiss(1, 0.35, 500, 'bandpass', 2600);
    }
    if (!leap && s.flew) {
      w.timeScale = 1;
      boom(0.8);
      shake(1);
      for (let i = 0; i < 20; i++) spark(...at, (Math.random() - 0.5) * 16, Math.random() * 10, (Math.random() - 0.5) * 16, 0.7, 0.6, 0xffc23d, { fall: 18 });
    }
    s.flew = leap;
    const signs = { top: 'Hold on!', skeleton: 'He’s awake!', spider: 'Do not look up', loops: 'Loop the loop!', swamp: 'Slime swamp', mouth: 'Down the hatch!' };
    for (const k in signs)
      if (!said[k] && s.d > marks[k] * STEP) {
        said[k] = true;
        pop(signs[k], '#b6f23c', 1.3);
        if (k === 'skeleton' || k === 'spider') roar(1);
        else if (k === 'swamp') thunder();
      }
    if (w.over) return;
    for (const o of things) {
      if (o.done || Math.abs(o.d - s.d) > 1.9 + s.v * dt || Math.abs(o.lane * LANE - s.x) > 1.6) continue;
      o.done = true;
      if (o.kind === 'soul') {
        souls++;
        streak++;
        race.p.nitro = Math.min(100, race.p.nitro + 2.4);
        chime(Math.min(streak, 17), 0.13);
        burst(...beside(here, o.lane * LANE, 1.5), 5, 7, 0.6, [0x9fffe0, 0xffffff], { fall: 0 });
        if (streak % 40 === 0) pop(streak + ' in a row!', '#9fffe0', 0.9);
      } else if (t - hurtAt > 1) {
        hurtAt = t;
        lives--;
        streak = 0;
        s.spin = 6.283;
        s.v *= 0.6;
        shake(1.4);
        boom(0.8);
        o.hit = true;
        pop({ coffin: 'Somebody’s home!', pumpkin: 'Squash!', ghost: 'Boo!', saw: 'Too close a shave!' }[o.kind], '#ff5a3d', 0.8);
        burst(...beside(here, o.lane * LANE, 1.2), 26, 14, 1.1, o.kind === 'pumpkin' ? [0xff8a1c, 0xffe23d] : [0xffffff, 0x9fffe0, 0x8a5a34], { fall: 10 });
        if (lives <= 0) finish(false, 'Scared to bits', 'You came off ' + Math.round((100 * s.d) / (marks.end * STEP)) + '% of the way round with ' + souls + ' souls.', souls, (v) => v + ' souls');
      }
    }
    if (s.d >= marks.end * STEP) {
      for (let i = 0; i < 4; i++) burst(...at, 36, 24, 1.8, [0xff7a1c, 0xb6f23c, 0x9fffe0, 0xd84ad8]);
      finish(true, 'Ghost of a chance', souls + ' of ' + things.filter((o) => o.kind === 'soul').length + ' souls, and ' + lives + (lives === 1 ? ' heart' : ' hearts') + ' still beating.', souls, (v) => v + ' souls');
    }
    
  },
  camera(shot, dt) {
    const q = sample(s.d + 9);
    const out = follow(shot, dt, { back: 8.6 + s.air * 5, high: 3.3 + s.air * 1.5, ahead: 9, look: 1.5, rate: 8.5, fov: 70 + clamp(s.v - 50, 0, 30) * 0.45 + (race.boosting ? 6 : 0), up: sample(s.d).u });
    out.target = mix(out.target, beside(q, s.x * 0.6, 1.6), 0.55);
    return out;
  },
  look: (w) => ({
    kind: 1,
    stars: 0.8,
    cloud: [0.13, 0.1, 0.24],
    top: [0.05, 0.03, 0.15],
    horizon: [0.42, 0.16, 0.42],
    glow: [0.5, 0.42, 0.3],
    glowDir: [0.45, 0.42, -1],
    fog: [0.21, 0.1, 0.27],
    fogStart: 90,
    fogEnd: 640,
    ambient: [0.46, 0.4, 0.62],
    sun: [0.45, 0.6, -0.6],
    sunCol: [0.55, 0.62, 0.78],
    tint: [1, 0.95, 1.14],
    pulse: w.time,
  }),
  draw(w, eye) {
    const t = w.time,
      { all, marks } = track();
    const [x, , z] = sample(s.d).p;
    put(box, 0x34303f, GROUND, x, -0.5, z, 1500, 1, 1500);
    const slime = all[marks.swamp + 60].p;
    put(tube, 0x7ae02c, GLOSS, slime[0], 0.12, slime[2], 105, 0.1, 105);
    for (let i = 0; i < 16; i++) {
      const u = (t * 0.5 + i * 0.37) % 1,
        a = i * 2.4;
      put(ball, 0x9cff4a, GLOSS, slime[0] + Math.cos(a) * (i * 6), 0.1, slime[2] + Math.sin(a) * (i * 6), 2.6 * u, 2 * u, 2.6 * u);
    }
    // A moon with a face like a skull, behind drifting mist.
    const m = [eye[0] + 420, 400, eye[2] - 940];
    put(ball, 0xfff3cf, GLOW, ...m, 95);
    glow(m[0], m[1], m[2] + 40, 230, 0xffe9b0, 0.32);
    for (const k of [-1, 1]) put(ball, 0xe8d29a, GLOW, m[0] + k * 32, m[1] + 16, m[2] + 84, 18, 22, 10);
    for (let i = -2; i <= 2; i++) put(ball, 0xe8d29a, GLOW, m[0] + i * 14, m[1] - 34, m[2] + 84, 6, 11, 8);
    for (const c of cells()) if (Math.hypot(c.middle[0] - x, c.middle[2] - z) < 620 + c.radius) stamp(c);
    const chunk = Math.floor(s.d / STEP / 60);
    rails().forEach((c, i) => {
      if (Math.abs(i - chunk) < 4 || Math.hypot(c.middle[0] - x, c.middle[2] - z) < 520) stamp(c);
    });
    for (let i = 0; i < 30; i++) {
      const a = i * 2.4 + t * 0.03,
        r = 30 + ((i * 41) % 190);
      glow(x + Math.cos(a) * r, 2 + (i % 4), z + Math.sin(a) * r, 26, 0x8a7ab0, 0.2, true);
    }
    for (const o of things) {
      if (o.d < s.d - 14 || o.d > s.d + 210 || (o.done && !o.hit)) continue;
      const q = sample(o.d);
      if (o.kind === 'soul') {
        const at = beside(q, o.lane * LANE, 1.3 + Math.sin(t * 5 + o.d) * 0.2);
        put(ball, 0xc8fff0, GLOW, ...at, 0.3, 0.42, 0.3);
        glow(...at, 1.5, 0x5affc8, 0.6);
        if (o.d < s.d + 70) glow(...along(at, q.u, 0.8), 0.7, 0x5affc8, 0.4);
        continue;
      }
      if (o.hit) continue;
      const g = frame(beside(q, o.lane * LANE), q.f, q.u),
        at = kit(g);
      if (o.kind === 'coffin') {
        const open = 0.25 + 0.6 * Math.max(0, Math.sin(t * 3 + o.seed));
        at(box, 0x5a3426, WOOD, 0, 1.3, 0, 2, 2.6, 0.9);
        at(wedge, 0x5a3426, WOOD, 0, 2.6, 0, 2, 0.9, 0.9);
        at(box, 0x9fffb0, GLOW, 0, 1.4, 0.46, 1.5, 2.2, 0.05);
        at(box, 0x7a4a34, WOOD, -0.9 + Math.cos(open) * 0.9, 1.4, 0.5 + Math.sin(open) * 0.95, 1.8, 2.6, 0.16, -open);
        at(ball, 0xf0e8d2, GLOSS, 0.3, 2, 0.5, 0.42, 0.48, 0.4);
        for (const k of [-1, 1]) at(ball, 0x120c18, MATTE, 0.3 + k * 0.16, 2.05, 0.84, 0.11);
      } else if (o.kind === 'pumpkin') pumpkin((n, c, k, a, b, e, i, j = i, l = i, ...r) => at(n, c, k, a * 1.25, b * 1.25 + Math.abs(Math.sin(t * 6 + o.seed)) * 0.4, e * 1.25, i * 1.25, j * 1.25, l * 1.25, ...r));
      else if (o.kind === 'ghost') {
        const y = 0.5 + Math.sin(t * 4 + o.seed) * 0.35;
        at(ball, 0xdce8ff, GHOST, 0, 2.2 + y, 0, 0.95, 1, 0.9);
        at(tube, 0xdce8ff, GHOST, 0, 1.3 + y, 0, 0.95, 1.8, 0.88);
        for (let i = 0; i < 6; i++) at(ball, 0xdce8ff, GHOST, Math.cos(i * 1.047) * 0.68, 0.35 + y + Math.sin(t * 9 + i) * 0.13, Math.sin(i * 1.047) * 0.62, 0.34, 0.5, 0.34);
        for (const k of [-1, 1]) {
          at(ball, 0x120c18, GLOW, k * 0.34, 2.4 + y, 0.76, 0.17, 0.28, 0.14);
          at(ball, 0xdce8ff, GHOST, k * 1.15, 1.8 + y + Math.sin(t * 7) * 0.3, 0.4, 0.5, 0.28, 0.3, 0, k * 0.7);
        }
        at(ball, 0x120c18, GLOW, 0, 1.75 + y, 0.86, 0.22, 0.34, 0.12);
        glow(...beside(q, o.lane * LANE, 2), 3.4, 0x9ab8ff, 0.35);
      } else {
        at(tube, 0xc9d0d6, METAL, 0, 0.9, 0, 1.55, 0.12, 1.55, 0, 0, Math.PI / 2);
        for (let i = 0; i < 12; i++) at(wedge, 0xeef2f5, METAL, Math.sin(i * 0.5236 + t * 11) * 1.5, 0.9 + Math.cos(i * 0.5236 + t * 11) * 1.5, 0, 0.6, 0.5, 0.1, 0, -(i * 0.5236 + t * 11));
        at(tube, 0xd8232f, GLOSS, 0, 0.9, 0, 0.4, 0.3, 0.4, 0, 0, Math.PI / 2);
        if (o.d < s.d + 90 && Math.random() < 0.4) spark(...beside(q, o.lane * LANE, 0.2), (Math.random() - 0.5) * 9, 7, (Math.random() - 0.5) * 9, 0.4, 0.4, 0xffc23d, { fall: 14 });
      }
    }
    // Bats, and larger ghosts minding their own business.
    for (let i = 0; i < 26; i++) {
      const q = sample(s.d + 40 + ((i * 17) % 90)).p,
        a = t * (0.6 + (i % 5) * 0.12) + i * 1.9,
        flap = Math.sin(t * 16 + i);
      const g = kit(model(q[0] + Math.cos(a) * (9 + i), q[1] + 7 + Math.sin(t * 2 + i) * 4 + (i % 6), q[2] + Math.sin(a) * (9 + i), 1, 1, 1, -a));
      g(ball, 0x1c1524, GLOSS, 0, 0, 0, 0.3, 0.3, 0.5);
      for (const k of [-1, 1]) g(wedge, 0x1c1524, MATTE, k * 0.9, 0, 0, 1, 1.8, 0.06, 0, -k * (1.57 + flap * 0.6), 0);
      for (const k of [-1, 1]) g(ball, 0xff3b1c, GLOW, k * 0.12, 0.1, -0.45, 0.07);
    }
    for (let i = 0; i < 9; i++) {
      const q = all[Math.min(all.length - 1, 80 + i * 120)],
        r = norm(cross(q.f, [0, 1, 0])),
        side = (i % 2 ? 1 : -1) * 20;
      const gx = q.p[0] + r[0] * side,
        gz = q.p[2] + r[2] * side;
      if (Math.hypot(gx - x, gz - z) > 330) continue;
      const k = 5,
        y = 8 + Math.sin(t * 0.9 + i) * 4 + q.p[1] * 0.5,
        g = kit(model(gx, y, gz, k, k, k, Math.atan2(x - gx, z - gz), 0.1 * Math.sin(t + i)));
      g(ball, 0xb8d0ff, GHOST, 0, 1, 0, 1, 1.1, 0.9);
      g(cone, 0xb8d0ff, GHOST, 0, 1, 0, 1, 3.4, 0.9, 0, 0.25 * Math.sin(t * 2 + i), Math.PI);
      for (const e of [-1, 1]) {
        g(ball, 0x120c18, GLOW, e * 0.36, 1.2, 0.8, 0.17, 0.27, 0.15);
        g(ball, 0xb8d0ff, GHOST, e * 1.3, 0.8 + Math.sin(t * 3 + e) * 0.3, 0.5, 0.6, 0.26, 0.3, 0, e * 0.6);
      }
      g(ball, 0x120c18, GLOW, 0, 0.62, 0.88, 0.22, 0.4, 0.12);
    }
    hud({
      score: '♥'.repeat(Math.max(0, lives)) || '0',
      label: souls + ' souls · ' + Math.round(s.v * 3.6) + ' km/h',
      bar: clamp(s.d / (marks.end * STEP), 0, 1),
      barLabel: streak > 9 ? streak + ' in a row' : Math.max(0, Math.round(marks.end * STEP - s.d)) + ' m to go',
    });
  },
};
if (__TEST__)
  (window.wildPilots ??= {}).coaster = () => {
    const o = things.find((q) => q.d > s.d + 5 && q.d < s.d + 45 && q.kind === 'soul' && !q.done && !things.some((v) => v.kind !== 'soul' && v.lane === q.lane && Math.abs(v.d - q.d) < 9));
    return o ? Math.sign(o.lane - s.lane) : 0;
  };

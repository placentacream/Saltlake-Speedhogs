import { clamp, cross, dot, lerp, model, mul, norm } from '../math.js';
import { race } from '../state.js';
import { BRICK, CLOTH, GLOSS, GLOW, GROUND, LEAF, MATTE, METAL, ROOF, WOOD } from './gfx.js';
import { add, bake, ball, beam, box, cone, dome, glow, hoop, hue, kit, once, put, rock, shape, stamp, tube, wedge } from './gfx.js';
import { boom, chime, hiss, moo, note } from './sound.js';
import { burst, finish, hud, pop, shake, spark } from './core.js';
import { along, bikeFrame, carry, dice, ease, facing, firing, follow, frame, pitching, steering, upFor, wrap } from './pilot.js';
import { barrel, boulder, chest, cottage, cow, flag, galleon, oak, palm, pine, skull } from './props.js';

// Open sky, floating islands, and pirates who have been there longer.
const EDGE = 980;
let s, ships, shots, balls, coins, lives, gold, sunk, reload, side, flagship, hurtAt, loot, moos;

// ---- Islands ---------------------------------------------------------------
// The top of an island is a flat metre-wide disc; underneath hangs the rock.
const wobble = (a) => 1 + 0.12 * Math.sin(a * 3 + 1) + 0.08 * Math.sin(a * 5) + 0.05 * Math.sin(a * 9 + 2);
function lump(profile) {
  const out = [],
    N = 40;
  const at = (i, j) => {
    const a = (i / N) * Math.PI * 2,
      [r, y] = profile[j],
      k = r * wobble(a + j * 0.13) * (j > 1 ? 1 + 0.12 * Math.sin(a * 11 + j * 2) : 1);
    return [Math.cos(a) * k, y + (j > 1 ? 0.03 * Math.sin(a * 7 + j) : 0), Math.sin(a) * k];
  };
  for (let i = 0; i < N; i++)
    for (let j = 0; j < profile.length - 1; j++)
      for (const t of [[at(i, j), at(i, j + 1), at(i + 1, j + 1)], [at(i, j), at(i + 1, j + 1), at(i + 1, j)]]) {
        let n = cross(t[1].map((v, k) => v - t[0][k]), t[2].map((v, k) => v - t[0][k]));
        if (Math.hypot(...n) < 1e-9) continue;
        n = norm(n);
        const c = t[0];
        if (n[0] * c[0] + n[2] * c[2] + n[1] * (j < 1 ? 9 : -0.3) < 0) n = n.map((v) => -v);
        for (const q of t) out.push(...q, ...n);
      }
  return shape(out);
}
const turf = lump([[0, 0], [0.99, 0], [1, -0.05]]),
  crag = lump([[1, -0.04], [0.97, -0.05], [0.93, -0.16], [0.74, -0.34], [0.5, -0.55], [0.3, -0.8], [0.14, -1.05], [0, -1.3]]);
function base(r, color = 0x5fae46, stone = 0xb8a896) {
  put(turf, color, GROUND, 0, 0, 0, r);
  put(crag, stone, BRICK, 0, 0, 0, r, r * 0.9, r);
  // Roots and loose stones.
  for (let i = 0; i < 14; i++) {
    const a = i * 2.4;
    put(cone, 0x6b4a2c, WOOD, Math.cos(a) * r * 0.7, -r * 0.24, Math.sin(a) * r * 0.7, 0.7, r * 0.35, 0.7, a, 0, Math.PI);
    put(rock, stone, GROUND, Math.cos(a) * r * 0.75, -r * (0.8 + (i % 4) * 0.12), Math.sin(a) * r * 0.75, r * 0.05, r * 0.04, r * 0.05, a);
  }
}
const ring = (n, r, f, from) => {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + (from ? from(-0.2, 0.2) : 0);
    f(Math.cos(a) * r, Math.sin(a) * r, a, i);
  }
};
const at = (x, z, turn = 0, size = 1, y = 0) => kit(model(x, y, z, size, size, size, turn));
const kinds = {
  village: once(() =>
    bake(() => {
      const from = dice(11);
      base(80);
      for (let i = 0; i < 9; i++) {
        const a = i * 0.7;
        cottage(at(Math.cos(a) * 42, Math.sin(a) * 42, -a - 1.57, 1.6), [0xf0e2c4, 0xf6d9c0, 0xdde8ee][i % 3], [0xb5452f, 0x3f6fa0, 0x8a4a8a][i % 3]);
      }
      // A well in a cobbled square, and paths out to the houses.
      put(tube, 0xb9aa95, BRICK, 0, 0.1, 0, 17, 0.3, 17);
      put(tube, 0x9a8f84, BRICK, 0, 1.6, 0, 3, 3, 3);
      put(tube, 0x3aa0d8, GLOSS, 0, 3, 0, 2.4, 0.2, 2.4);
      for (const k of [-1, 1]) put(box, 0x6b4426, WOOD, k * 2.7, 4.5, 0, 0.5, 5, 0.5);
      put(wedge, 0xb5452f, ROOF, 0, 6.8, 0, 8, 3, 6);
      for (let i = 0; i < 9; i++) put(box, 0xb9aa95, BRICK, Math.cos(i * 0.7) * 27, 0.07, Math.sin(i * 0.7) * 27, 22, 0.2, 3, -i * 0.7);
      ring(26, 68, (x, z, a, i) => (i % 3 ? oak(at(x, z, a, from(1, 1.9))) : pine(at(x, z, a), from(12, 19))), from);
      for (let i = 0; i < 30; i++) put(ball, hue(i * 0.17, 0.62), LEAF, from(-60, 60), 0.6, from(-60, 60), 0.6);
      // Washing lines.
      for (let i = 0; i < 3; i++) for (let j = 0; j < 5; j++) put(box, hue((i * 5 + j) * 0.13, 0.65), CLOTH, 14 + j * 2.4, 4.2, -52 + i * 50, 1.7, 2.4, 0.1);
    })
  ),
  mill: once(() =>
    bake(() => {
      const from = dice(23);
      base(66, 0x86b84a);
      // Fields in stripes.
      for (let i = -4; i <= 4; i++) put(box, i % 2 ? 0xe2b93f : 0x6da03a, GROUND, i * 7, 0.12, 24, 6, 0.25, 48);
      for (let i = 0; i < 80; i++) put(cone, 0xf0cf5a, LEAF, (i % 9) * 7 - 28 + from(-2, 2), 0.2, from(2, 46), 0.5, 2.6, 0.5);
      put(cone, 0xe9dcc3, BRICK, -18, 0, -28, 11, 52, 11);
      put(tube, 0xe9dcc3, BRICK, -18, 14, -28, 8.6, 28, 8.6);
      put(cone, 0x7a3f2a, ROOF, -18, 28, -28, 10, 10, 10);
      for (let i = 0; i < 4; i++) put(box, 0xffcf7a, GLOW, -18, 6 + i * 6, -19.2, 2, 2.6, 0.5);
      put(tube, 0xb5452f, WOOD, 26, 8, -30, 9, 16, 9);
      put(dome, 0xd5dbe0, METAL, 26, 16, -30, 9, 8, 9);
      put(box, 0xb5342f, WOOD, 2, 6, -36, 18, 12, 14);
      put(wedge, 0x5a4a44, ROOF, 2, 12, -36, 21, 8, 15.5);
      for (const k of [0.78, -0.78]) put(box, 0xffffff, MATTE, 2, 5, -28.8, 0.8, 11, 0.3, 0, k);
      for (let i = 0; i < 7; i++) cow(at(from(-40, -28) + (i % 2) * 70, from(-10, 40), from(0, 6), 1.7));
      ring(16, 57, (x, z, a) => pine(at(x, z, a), from(9, 15)), from);
      for (let i = 0; i < 6; i++) put(tube, 0xe2b93f, GROUND, from(-44, -34), 1.6, from(0, 40), 1.8, 3.4, 1.8, from(0, 3), Math.PI / 2);
    })
  ),
  temple: once(() =>
    bake(() => {
      const from = dice(37);
      base(74, 0x3f8f45, 0x77806a);
      for (let i = 0; i < 6; i++) put(box, i % 2 ? 0xb5a678 : 0xc4b689, BRICK, 0, 3 + i * 6, 0, 56 - i * 8.6, 6, 56 - i * 8.6);
      for (let i = 0; i < 18; i++) put(box, 0xd8cba0, BRICK, 0, 1 + i * 2, 33 - i * 1.55, 9, 2, 2.6);
      put(box, 0xb5a678, BRICK, 0, 41, 0, 14, 10, 14);
      put(box, 0x1a1216, MATTE, 0, 40, 7.1, 5, 7, 0.3);
      put(wedge, 0xd9b441, METAL, 0, 46, 0, 18, 7, 16);
      skull((g, c, k, m) => add(g, m, c, k), 0, 58, 0, 5, Math.PI);
      for (const k of [-1, 1]) {
        put(tube, 0xb5a678, BRICK, k * 18, 6, 36, 2.4, 12, 2.4);
        put(cone, 0xff8a1c, GLOW, k * 18, 12, 36, 2, 5, 2);
      }
      ring(34, 62, (x, z, a, i) => (i % 2 ? palm(at(x, z, a, from(1.2, 2)), 0.3) : oak(at(x, z, a, from(1.4, 2.2)), 1, 0x2f7f38)), from);
      for (let i = 0; i < 26; i++) put(ball, 0x2f8f45, LEAF, Math.cos(i * 2.4) * from(32, 58), 1.4, Math.sin(i * 2.4) * from(32, 58), from(1.5, 3.4), 1.8, from(1.5, 3.4));
    })
  ),
  castle: once(() =>
    bake(() => {
      const from = dice(53);
      base(84, 0x6fae52);
      const stone = 0xbcb6b2;
      for (let i = 0; i < 4; i++) {
        const a = i * 1.571 + 0.785,
          x = Math.cos(a) * 46,
          z = Math.sin(a) * 46;
        put(tube, stone, BRICK, x, 15, z, 7.5, 30, 7.5);
        put(tube, stone, BRICK, x, 31, z, 8.8, 4, 8.8);
        put(cone, 0x3f5fa8, ROOF, x, 33, z, 9.6, 18, 9.6);
        flag(kit(model(x, 50, z, 1.6, 1.6, 1.6)), 0, 0, 0, 0xffc22e);
        for (let j = 0; j < 3; j++) put(box, 0xffcf7a, GLOW, x * 1.17, 10 + j * 8, z * 1.17, 1.6, 3, 1.6, -a);
        const b = i * 1.571,
          wx = Math.cos(b) * 32.5,
          wz = Math.sin(b) * 32.5;
        if (i !== 1) put(box, stone, BRICK, wx, 9, wz, 4, 18, 58, -b);
        for (let j = -5; j <= 5; j++) if (i !== 1) put(box, stone, BRICK, wx - Math.sin(b) * j * 5.4, 19.4, wz + Math.cos(b) * j * 5.4, 4, 3, 2.6, -b);
      }
      for (const k of [-1, 1]) put(box, stone, BRICK, k * 18.5, 9, 32.5, 20, 18, 4);
      put(box, stone, BRICK, 0, 17, 32.5, 18, 7, 6);
      for (let i = 0; i < 6; i++) put(box, 0x33251c, METAL, -6 + i * 2.4, 10, 32.5, 0.5, 8, 0.5);
      put(box, 0x7a4a26, WOOD, 0, 0.4, 41, 14, 0.6, 16);
      put(box, stone, BRICK, 0, 20, -6, 30, 40, 26);
      put(wedge, 0x3f5fa8, ROOF, 0, 40, -6, 33, 16, 28);
      for (let i = 0; i < 9; i++) put(box, 0xffcf7a, GLOW, -9 + (i % 3) * 9, 10 + Math.floor(i / 3) * 10, 7.3, 2.4, 5, 0.6);
      put(tube, stone, BRICK, 16, 32, -16, 6, 64, 6);
      put(cone, 0xb5452f, ROOF, 16, 64, -16, 8, 20, 8);
      flag(kit(model(16, 83, -16, 2.4, 2.4, 2.4)), 0, 0, 0, 0xd8232f);
      ring(24, 72, (x, z, a) => pine(at(x, z, a), from(10, 18)), from);
    })
  ),
  beach: once(() =>
    bake(() => {
      const from = dice(61);
      base(60, 0xf0d9a0, 0xc2a57c);
      put(turf, 0x5fb35a, GROUND, 0, 0.3, 0, 38);
      put(tube, 0x37b5c9, GLOSS, 16, 0.6, 8, 14, 0.2, 14);
      ring(20, 44, (x, z, a) => palm(at(x, z, a, from(1.1, 1.9)), 0.45), from);
      for (let i = 0; i < 5; i++) {
        const a = i * 1.25;
        put(tube, 0xffffff, METAL, Math.cos(a) * 50, 3, Math.sin(a) * 50, 0.2, 6, 0.2);
        put(cone, hue(i * 0.21, 0.6), CLOTH, Math.cos(a) * 50, 5, Math.sin(a) * 50, 4.6, 2, 4.6);
        put(box, hue(i * 0.21 + 0.4, 0.6), CLOTH, Math.cos(a) * 50, 0.7, Math.sin(a) * 50 + 4, 2.2, 0.4, 5);
      }
      for (let i = 0; i < 9; i++) put(tube, i % 2 ? 0xffffff : 0xd8232f, BRICK, -22, 2.5 + i * 5, -14, 7 - i * 0.4, 5, 7 - i * 0.4);
      put(tube, 0xfff0b0, GLOW, -22, 48, -14, 3, 5, 3);
      put(cone, 0xd8232f, GLOSS, -22, 50, -14, 5, 6, 5);
      cottage(at(-6, -26, 0.4, 1.5), 0xdde8ee, 0x3f6fa0);
      put(box, 0x8a5a34, WOOD, 0, -0.4, 62, 5, 0.6, 28);
    })
  ),
  arch: once(() =>
    bake(() => {
      const from = dice(83);
      base(52, 0x74ad4a);
      // A stone hoop to fly through.
      for (let i = 0; i <= 14; i++) {
        const a = (i / 14) * Math.PI;
        boulder(kit(model(0, 0, 0)), Math.cos(a) * 30, Math.sin(a) * 44, 0, 9.5 - 2.4 * Math.sin(a), 0x9a8d80, i);
        if (i > 3 && i < 11) for (let j = 0; j < 3; j++) put(ball, 0x4d9a3a, LEAF, Math.cos(a) * 30 + from(-3, 3), Math.sin(a) * 44 - 6 - j * 3, from(-3, 3), 1.3, 3, 1.3);
      }
      ring(14, 40, (x, z, a) => Math.abs(z) > 14 && oak(at(x, z, a, from(1, 1.6)), 1, [0x4d9a3a, 0xe08a3a, 0xd8637a][Math.floor(from(0, 3))]), from);
    })
  ),
  den: once(() =>
    bake(() => {
      const from = dice(97);
      base(90, 0x7a6f68, 0x7a6c74);
      skull((g, c, k, m) => add(g, m, c, k), 0, 34, -14, 30, Math.PI);
      for (const k of [-1, 1]) {
        put(ball, 0xff5a1c, GLOW, k * 12, 38, 8, 5);
        for (let i = 0; i < 3; i++) {
          put(tube, 0x4a3426, WOOD, k * (44 + i * 9), 10, 30 - i * 18, 1.4, 20, 1.4);
          put(ball, 0xf4efe0, GLOSS, k * (44 + i * 9), 21, 30 - i * 18, 2);
          put(cone, 0xff8a1c, GLOW, k * (44 + i * 9), 22, 30 - i * 18, 1.6, 4, 1.6);
        }
        put(box, 0x5a3a26, WOOD, k * 62, 6, 20, 16, 12, 14, k * 0.3);
        put(wedge, 0x33251c, ROOF, k * 62, 12, 20, 19, 9, 16, k * 0.3);
      }
      ring(30, 80, (x, z, a) => put(cone, 0x5a3a26, WOOD, x, 0, z, 1.6, from(9, 14), 1.6), from);
      for (let i = 0; i < 14; i++) barrel(at(from(-40, 40), from(30, 60), 0, 1.7));
      for (let i = 0; i < 5; i++) chest(at(from(-14, 14), from(28, 46), from(0, 6), 1.8));
      for (let i = 0; i < 40; i++) put(ball, 0xffcf3a, METAL, from(-16, 16), 0.5, from(28, 44), from(0.6, 1.2), 0.5, 0.9);
    })
  ),
};
const islands = [
  { kind: 'village', x: 0, y: 150, z: -260, k: 1 },
  { kind: 'arch', x: -40, y: 172, z: -520, k: 1.15 },
  { kind: 'mill', x: 250, y: 190, z: -430, k: 1 },
  { kind: 'temple', x: -330, y: 170, z: -340, k: 1.1 },
  { kind: 'castle', x: 90, y: 230, z: -790, k: 1.15 },
  { kind: 'beach', x: 420, y: 130, z: -80, k: 1.1 },
  { kind: 'village', x: -520, y: 240, z: 60, k: 0.9, turn: 2 },
  { kind: 'arch', x: 330, y: 215, z: -690, k: 1, turn: 1 },
  { kind: 'mill', x: -240, y: 125, z: 210, k: 1, turn: 3 },
  { kind: 'den', x: -420, y: 280, z: -720, k: 1 },
  { kind: 'beach', x: 170, y: 160, z: 330, k: 0.95, turn: 1.4 },
  { kind: 'castle', x: 600, y: 260, z: -480, k: 0.8, turn: 4 },
  { kind: 'temple', x: 520, y: 200, z: 300, k: 0.8, turn: 2 },
  { kind: 'arch', x: -170, y: 200, z: -80, k: 0.8, turn: 1.8 },
];
for (const q of islands) q.r = { village: 80, mill: 66, temple: 74, castle: 84, beach: 60, arch: 52, den: 90 }[q.kind] * q.k;

// ---- Airships --------------------------------------------------------------
const crew = [
  galleon({ hull: 0x7a4a2a, trim: 0xd9a441, sail: 0xc8322f, flag: 0x15101c }),
  galleon({ hull: 0x3a4a52, trim: 0xb9c4c9, sail: 0x3c7f8a, flag: 0xffc22e }),
  galleon({ hull: 0x2a1d28, trim: 0xf0c04c, sail: 0x2a2230, flag: 0xd8232f }),
];
function balloon(colors, long) {
  const [a, b] = colors;
  put(ball, a, GLOSS, 0, 54, 0, 12.5, 12.5, long);
  for (let i = 0; i < 10; i++) {
    const t = (i / 10) * Math.PI * 2;
    if (i % 2) put(ball, b, GLOSS, Math.cos(t) * 2, 54 + Math.sin(t) * 2, 0, 11.2, 11.2, long * 0.985);
  }
  for (let i = -3; i <= 3; i++) {
    const r = 12.7 * Math.sqrt(Math.max(0, 1 - (i / 4) ** 2));
    put(hoop, 0x6b4426, WOOD, 0, 54, (i * long) / 4, r);
  }
  for (const x of [-4.8, 4.8]) for (let i = -2; i <= 2; i++) beam(0x3a2c20, MATTE, [x, 6.5, i * 6.5], [x * 1.7, 47, i * 7.5], 0.13);
  // Tail fins and a patch or two.
  for (let i = 0; i < 4; i++) put(wedge, b, CLOTH, Math.cos(i * 1.571) * 8, 54 + Math.sin(i * 1.571) * 8, long * 0.88, 9, 11, 0.7, 0, i * 1.571 - 1.571, 0);
  put(box, 0xf0e2c4, CLOTH, -11.6, 58, 4, 0.8, 4, 5, 0, -0.3);
  skull((g, c, k, m) => add(g, m, c, k), 12.4, 55, 0, 4.6, -Math.PI / 2);
  skull((g, c, k, m) => add(g, m, c, k), -12.4, 55, 0, 4.6, Math.PI / 2);
}
const rigs = [
  once(() => bake(() => (stamp(crew[0]()), balloon([0xe8dcc0, 0xc8322f], 27)))),
  once(() => bake(() => (stamp(crew[1]()), balloon([0x2f7f8a, 0xf0c04c], 25)))),
  once(() =>
    bake(() => {
      stamp(crew[2]());
      balloon([0x1c1622, 0x8a1c28], 34);
      for (const k of [-1, 1]) {
        put(ball, 0x8a1c28, GLOSS, k * 19, 44, 0, 7, 7, 24);
        beam(0x3a2c20, WOOD, [k * 11, 46, 0], [k * 14, 45, 0], 0.6);
        for (let i = -2; i <= 2; i++) put(hoop, 0xf0c04c, METAL, k * 19, 44, i * 7, 7 * Math.sqrt(1 - (i / 3.6) ** 2));
      }
    })
  ),
];
function launchShip(kind, x, y, z, radius, hp) {
  return { kind, home: [x, y, z], radius, a: Math.atan2(z, x) * 3, hp, full: hp, at: [x, y, z], yaw: 0, fire: 2 + Math.random() * 2, hit: 0 };
}
function hurt(text) {
  if (race.wild.time - hurtAt < 1.2 || race.wild.over) return;
  hurtAt = race.wild.time;
  lives--;
  s.spin = 6.283;
  shake(1.6);
  boom(0.9);
  pop(text, '#ff5a3d', 0.8);
  burst(...s.at, 26, 14, 1.4, [0xffb01c, 0xff5a12, 0x33251c], { fall: 4 });
  if (lives <= 0) finish(false, 'Walked the plank', 'You sank ' + sunk + ' of 7 airships and made off with ' + gold + ' gold.', sunk * 500 + gold * 20, (v) => v.toLocaleString('en-US') + ' points');
}
function sink(q) {
  q.dead = 0.001;
  sunk++;
  gold += q.kind === 2 ? 60 : 15;
  boom(2);
  shake(1.6);
  for (let i = 0; i < 4; i++) burst(q.at[0], q.at[1] + 30 + i * 8, q.at[2], 34, 34, 4.5, [0xffe0a0, 0xff7a1c, 0xff2e4d, 0x33251c], { fall: 8 });
  if (sunk === 6) {
    flagship = launchShip(2, -420, 335, -560, 170, 90);
    ships.push(flagship);
    pop('Here comes the captain!', '#ff5a3d', 2.4);
    note(70, 1.6, 0.5, 'sawtooth', 50);
    lives = Math.min(5, lives + 1);
  } else if (q === flagship) {
    finish(true, 'Scourge of the skies', 'Seven airships down, ' + gold + ' gold in the panniers, ' + lives + (lives === 1 ? ' heart' : ' hearts') + ' left.', sunk * 500 + gold * 20 + lives * 200, (v) => v.toLocaleString('en-US') + ' points');
  } else pop(['Ship down!', 'Going down!', 'Timbers shivered!', 'Another one!', 'Down with the ship!'][sunk % 5], '#ffd22e', 1.1);
}
function nearest() {
  let best = null,
    far = 1e9;
  for (const q of ships) {
    if (q.dead) continue;
    const d = Math.hypot(q.at[0] - s.at[0], q.at[1] + 25 - s.at[1], q.at[2] - s.at[2]);
    if (d < far) ((best = q), (far = d));
  }
  return best && { ship: best, far };
}

export const pirates = {
  name: 'Sky pirates',
  goal: 'Fly anywhere. Shoot down the airships.',
  keys: 'A / D turn · S climb · W dive · Hold J, K or mouse to fire · N boost',
  touch: 'Arrows turn · BRAKE ↑ climbs · NOSE ↓ dives · hold FIRE',
  far: 2600,
  ownGround: true,
  unbreakable: true,
  course: { name: 'Sky Pirates', distance: 100000, openGround: true },
  begin() {
    s = { at: [0, 205, 60], yaw: 0, pitch: 0.05, bank: 0, v: 62, spin: 0 };
    ships = [
      launchShip(0, 60, 205, -330, 95, 20),
      launchShip(1, 300, 235, -480, 120, 22),
      launchShip(0, -300, 225, -350, 130, 22),
      launchShip(1, 130, 300, -780, 130, 26),
      launchShip(0, 440, 190, -60, 120, 26),
      launchShip(1, -420, 270, 90, 150, 26),
    ];
    shots = [];
    balls = [];
    coins = [];
    // Rings of coins through the arches, and trails between the islands.
    for (const q of islands) {
      if (q.kind === 'arch') for (let i = -2; i <= 2; i++) coins.push({ x: q.x + Math.sin(q.turn || 0) * i * 13, y: q.y + 22 * q.k, z: q.z + Math.cos(q.turn || 0) * i * 13 });
      else for (let i = 0; i < 6; i++) coins.push({ x: q.x + Math.cos(i * 1.05) * q.r * 0.86, y: q.y + 5, z: q.z + Math.sin(i * 1.05) * q.r * 0.86 });
    }
    loot = [];
    lives = 5;
    gold = sunk = moos = 0;
    reload = 0;
    side = 1;
    flagship = null;
    hurtAt = -9;
    carry(s.at, facing(0), [0, 1, 0], s.v);
  },
  respawn() {},
  step(dt, w) {
    const p = race.p,
      t = w.time;
    const turn = steering(),
      lift = pitching();
    s.yaw += turn * 1.45 * dt;
    s.pitch += lift * 1.35 * dt;
    if (!lift) s.pitch *= Math.exp(-dt * 0.9);
    s.pitch = clamp(s.pitch, -1.1, 1.1);
    s.bank = lerp(s.bank, turn * 0.95, ease(9, dt));
    s.spin *= Math.exp(-dt * 2.4);
    const flying = 60 - s.pitch * 14 + (race.boosting ? 46 : 0);
    s.v = lerp(s.v, flying, ease(2, dt));
    let f = facing(s.yaw, s.pitch);
    s.at = along(s.at, f, s.v * dt);
    // The world has a rim, and the bike turns itself back from it.
    if (Math.hypot(s.at[0], s.at[2] + 200) > EDGE) {
      const home = Math.atan2(-s.at[0], s.at[2] + 200);
      s.yaw += clamp(wrap(home - s.yaw), -1, 1) * 2.4 * dt;
    }
    if (s.at[1] < 72) {
      s.at[1] = 72;
      s.pitch = Math.max(s.pitch, 0.35);
      burst(s.at[0], 70, s.at[2], 3, 8, 3, [0xffffff], { smoke: true, fall: -2, grow: 1 });
    }
    s.at[1] = Math.min(s.at[1], 520);
    s.riding = false;
    for (const q of islands) {
      const gap = Math.hypot(s.at[0] - q.x, s.at[2] - q.z),
        low = s.at[1] - q.y;
      if (gap > q.r * 1.04 || low > 1.2 || low < -q.r * 1.15 * (1 - gap / (q.r * 1.05))) continue;
      if (low > -9) {
        // Touch down and ride across the grass.
        s.at[1] = q.y + 0.1;
        s.pitch = Math.max(s.pitch, 0.02);
        s.riding = true;
        if (Math.random() < 0.6) spark(s.at[0], s.at[1] + 0.3, s.at[2], (Math.random() - 0.5) * 6, 4, (Math.random() - 0.5) * 6, 0.6, 0.6, 0x7ddc5a, { fall: 12 });
        if (!s.rode) {
          s.rode = true;
          pop('You can ride on the islands!', '#8dff5a', 1.4);
        }
        if (q.kind === 'mill' && t > moos) {
          moos = t + 3;
          moo();
        }
      } else {
        const away = Math.atan2(s.at[0] - q.x, -(s.at[2] - q.z));
        s.at[0] = q.x + Math.sin(away) * q.r * 1.06;
        s.at[2] = q.z - Math.cos(away) * q.r * 1.06;
        s.yaw += clamp(wrap(away - s.yaw), -1.3, 1.3);
        if (t - (s.bump || -9) > 0.6) {
          s.bump = t;
          shake(1);
          boom(0.5);
          pop('Bonk!', '#ffffff', 0.6);
        }
      }
    }
    f = facing(s.yaw, s.pitch);
    const up = upFor(f, s.riding ? s.bank * 0.4 : s.bank + s.spin);
    carry(s.at, f, up, s.v);

    // Guns: the shots lean towards whatever is roughly ahead.
    reload -= dt;
    s.lock = null;
    let closest = 0.955;
    for (const q of ships) {
      if (q.dead) continue;
      const mark = [q.at[0], q.at[1] + (q.kind === 2 ? 34 : 30), q.at[2]],
        d = mark.map((v, k) => v - s.at[k]),
        far = Math.hypot(...d),
        aim = dot(d, f) / far;
      if (far < 520 && aim > closest - clamp(30 / far, 0, 0.12)) {
        closest = aim;
        s.lock = { mark, far, ship: q };
      }
    }
    if (reload <= 0 && firing(w) && !w.over) {
      reload = 0.1;
      side = -side;
      const r = cross(f, up),
        from = along(along(s.at, r, side * 1.5), up, 1);
      let d = f;
      if (s.lock) {
        const lead = s.lock.far / 420,
          to = s.lock.mark.map((v, k) => v + (s.lock.ship.vel?.[k] || 0) * lead + (Math.random() - 0.5) * 9 - from[k]);
        d = norm(to);
      }
      shots.push({ at: from, d, t: 0 });
      note(880, 0.07, 0.12, 'square', 240);
      hiss(0.07, 0.16, 3200, 'bandpass', 900);
    }
    for (const q of shots) {
      q.t += dt;
      q.at = along(q.at, q.d, 420 * dt);
      for (const v of ships) {
        if (v.dead) continue;
        const d = [q.at[0] - v.at[0], q.at[1] - v.at[1], q.at[2] - v.at[2]];
        const wide = v.kind === 2 ? 27 : 15;
        if (d[1] < -6 || d[1] > 68 || Math.hypot(d[0], d[2]) > (d[1] > 40 ? wide + 6 : wide)) continue;
        q.t = 9;
        v.hp--;
        v.hit = 1;
        burst(...q.at, 7, 13, 1.5, [0xffe0a0, 0xff7a1c, 0x8a5a34], { fall: 14 });
        if (v.hp <= 0) sink(v);
        else if (Math.random() < 0.4) hiss(0.1, 0.25, 1100, 'bandpass', 400);
        break;
      }
    }
    shots = shots.filter((q) => q.t < 1.4);

    for (const q of ships) {
      q.hit = Math.max(0, q.hit - dt * 5);
      if (q.dead) {
        q.dead += dt;
        q.fall = (q.fall || 0) + dt * 13;
        q.at[1] -= q.fall * dt;
        if (Math.random() < 0.6 && q.at[1] > 30) spark(q.at[0] + (Math.random() - 0.5) * 20, q.at[1] + 20 + Math.random() * 30, q.at[2] + (Math.random() - 0.5) * 30, 0, 12, 0, 1.6, 7, Math.random() < 0.4 ? 0xff7a1c : 0x3a3038, { smoke: Math.random() < 0.6, fall: -4, grow: 1 });
        continue;
      }
      const before = q.at;
      q.a += (dt * (q.kind === 2 ? 20 : 15)) / q.radius;
      q.at = [q.home[0] + Math.cos(q.a) * q.radius, q.home[1] + Math.sin(t * 0.5 + q.radius) * 7, q.home[2] + Math.sin(q.a) * q.radius];
      q.vel = q.at.map((v, k) => (v - before[k]) / dt);
      q.yaw = Math.atan2(q.vel[0], -q.vel[2]);
      q.fire -= dt;
      const d = s.at.map((v, k) => v - q.at[k]),
        far = Math.hypot(...d);
      if (q.fire < 0 && far < 330 && !w.over && t > 4) {
        q.fire = q.kind === 2 ? 2 : 2.6 + Math.random();
        const n = q.kind === 2 ? 4 : 2,
          time = far / 95;
        for (let i = 0; i < n; i++) {
          const to = along(s.at, f, s.v * time * (0.85 + i * 0.12)).map((v) => v + (Math.random() - 0.5) * 14);
          const from = [q.at[0] + (Math.random() - 0.5) * 14, q.at[1] + 4, q.at[2] + (Math.random() - 0.5) * 14];
          const aim = norm(to.map((v, k) => v - from[k]));
          balls.push({ at: from, v: aim.map((v) => v * 95), t: 0 });
          burst(...from, 6, 9, 2, [0xffe0a0, 0xffffff], { smoke: true, fall: -1, grow: 1 });
        }
        hiss(0.5, clamp(0.5 - far / 900, 0.1, 0.5), 500, 'lowpass', 70);
      }
      if (far < 26 && t - hurtAt > 1.2) {
        hurt('Boarded!');
        s.yaw += 2.4;
      }
    }
    ships = ships.filter((q) => !q.dead || q.at[1] > -120);
    for (const q of balls) {
      q.t += dt;
      const before = q.at;
      q.at = along(q.at, q.v, dt);
      if (Math.random() < 0.35) spark(...before, 0, 0, 0, 0.7, 1.3, 0x4a4550, { smoke: true, fall: -1, grow: 0.8 });
      if (Math.hypot(...q.at.map((v, k) => v - s.at[k])) < 3) {
        q.t = 9;
        hurt('Cannonball!');
      }
    }
    balls = balls.filter((q) => q.t < 5);
    for (const c of coins) {
      if (c.got || Math.hypot(c.x - s.at[0], c.y - s.at[1], c.z - s.at[2]) > 6.5) continue;
      c.got = true;
      gold += 5;
      p.nitro = Math.min(100, p.nitro + 12);
      chime(gold / 5, 0.16);
      burst(c.x, c.y, c.z, 10, 10, 0.8, [0xffd22e, 0xfff1b8], { fall: 4 });
    }
    // Wing tips and the exhaust leave trails.
    if (!s.riding) for (const k of [-1, 1]) if (Math.random() < 0.7) spark(...along(s.at, cross(f, up), k * 3.6), 0, 0, 0, 0.8, 0.32, 0xffffff, { fall: 0 });
    if (race.boosting) spark(...along(s.at, f, -2), (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6, 0, 0.5, 1.1, 0xff7a1c, { fall: 0 });
  },
  camera(shot, dt) {
    return follow(shot, dt, { back: 11 + s.v * 0.02, high: 4.2, ahead: 14, look: 2.8, rate: 7, fov: 70 + (race.boosting ? 12 : 0), up: upFor(facing(s.yaw, s.pitch), s.bank * 0.32) });
  },
  look: () => ({
    kind: 3,
    top: [0.13, 0.42, 0.86],
    horizon: [0.99, 0.84, 0.66],
    cloud: [1, 0.97, 0.93],
    glow: [0.7, 0.45, 0.2],
    glowDir: [-0.7, 0.35, -0.7],
    fog: [0.86, 0.85, 0.86],
    fogStart: 420,
    fogEnd: 2100,
    sun: [-0.62, 0.62, -0.35],
    sunCol: [0.85, 0.72, 0.52],
    ambient: [0.62, 0.6, 0.68],
  }),
  draw(w) {
    const t = w.time,
      [x, y, z] = s.at;
    for (const q of islands) {
      stamp(kinds[q.kind](), model(q.x, q.y, q.z, q.k, q.k, q.k, q.turn || 0));
      const c = Math.cos(q.turn || 0),
        n = Math.sin(q.turn || 0),
        place = (a, b, e) => [q.x + (a * c + e * n) * q.k, q.y + b * q.k, q.z + (e * c - a * n) * q.k];
      if (q.kind === 'mill')
        for (let i = 0; i < 4; i++) {
          const a = t * 0.9 + i * 1.571,
            hub = place(-18, 27, -17);
          const m = mul(model(...hub, q.k, q.k, q.k, q.turn || 0, a), model(0, 11, 0));
          add(box, mul(m, model(0, 0, 0, 0.6, 20, 0.5)), 0x6b4426, WOOD);
          add(box, mul(m, model(1.9, 1, 0.1, 3.4, 16, 0.2)), 0xf6efdf, CLOTH);
        }
      if (q.kind === 'temple' || q.kind === 'castle' || q.kind === 'village') {
        // A stream that falls off the edge.
        const a = 0.35,
          edge = q.r * wobble(a) * 0.985,
          wx = Math.cos(a - (q.turn || 0)),
          wz = Math.sin(a - (q.turn || 0));
        put(box, 0x8fdcf2, GLOSS, q.x + wx * edge * 0.8, q.y + 0.2, q.z + wz * edge * 0.8, edge * 0.42, 0.3, 6, -a + (q.turn || 0));
        for (let i = 0; i < 16; i++) {
          const u = (t * 0.5 + i / 16) % 1,
            fall = u * u * 120;
          put(box, i % 2 ? 0xd8f4ff : 0x9fe0f6, GLOSS, q.x + wx * (edge + 1.5 + u * 5), q.y - fall, q.z + wz * (edge + 1.5 + u * 5), 1.4, 13 + u * 14, 6 - u * 2, -a + (q.turn || 0));
          if (i % 3 === 0) glow(q.x + wx * (edge + 5), q.y - 128, q.z + wz * (edge + 5), 13 + i * 0.4, 0xffffff, 0.35, true);
        }
      }
    }
    // Clouds below, and a few to fly through.
    for (let i = 0; i < 46; i++) {
      const a = i * 2.4,
        r = 60 + ((i * 137) % 1200),
        cx = Math.cos(a) * r,
        cz = Math.sin(a) * r - 200,
        cy = i % 4 ? 40 + (i % 7) * 5 : 150 + ((i * 53) % 220);
      for (let j = 0; j < 4; j++) glow(cx + j * 26 - 40, cy + Math.sin(i + j) * 7, cz + Math.cos(i * 2 + j) * 16, 36 - Math.abs(j - 1.5) * 7, 0xfffaf2, i % 4 ? 0.62 : 0.34, true);
    }
    // Hot-air balloons on a day out, and gulls.
    for (let i = 0; i < 7; i++) {
      const bx = Math.cos(i * 1.9) * (260 + i * 60),
        bz = Math.sin(i * 1.9) * (260 + i * 60) - 250,
        by = 210 + (i % 3) * 60 + Math.sin(t * 0.4 + i) * 9;
      put(ball, hue(i * 0.23, 0.55), CLOTH, bx, by, bz, 11, 12.5, 11, t * 0.1);
      put(cone, hue(i * 0.23, 0.45), CLOTH, bx, by - 6, bz, 8.6, 13, 8.6, 0, 0, Math.PI);
      for (const a of [-1, 1]) for (const b of [-1, 1]) beam(0x3a2c20, MATTE, [bx + a * 1.6, by - 21, bz + b * 1.6], [bx + a * 3, by - 13, bz + b * 3], 0.09);
      put(box, 0x9a6b3e, WOOD, bx, by - 22.5, bz, 4, 3, 4);
      if (Math.sin(t * 2 + i * 2) > 0.3) put(cone, 0xffa63a, GLOW, bx, by - 18, bz, 0.8, 3.4, 0.8);
    }
    for (let i = 0; i < 16; i++) {
      const a = t * 0.3 + i * 0.7,
        q = islands[i % 5],
        gx = q.x + Math.cos(a) * (q.r + 26 + i),
        gz = q.z + Math.sin(a) * (q.r + 26 + i),
        gy = q.y + 26 + (i % 4) * 7,
        flap = Math.sin(t * 7 + i) * 0.5;
      for (const k of [-1, 1]) put(box, 0xffffff, GLOW, gx + k * 1.1 * Math.cos(a), gy + Math.abs(flap) * 0.5, gz + k * 1.1 * Math.sin(a), 2.3, 0.12, 0.7, -a, k * flap);
    }
    for (const c of coins) {
      if (c.got || Math.hypot(c.x - x, c.z - z) > 420) continue;
      put(tube, 0xffcf3a, METAL, c.x, c.y, c.z, 2, 0.45, 2, t * 2.6 + c.x, 0, 1.57);
      if (Math.hypot(c.x - x, c.z - z) < 200) glow(c.x, c.y, c.z, 4, 0xffd23d, 0.45);
    }
    for (const q of ships) {
      const roll = Math.sin(t * 0.8 + q.radius) * 0.05 + (q.hit ? Math.sin(t * 60) * 0.02 : 0) + (q.dead ? Math.min(1.1, q.dead * 0.5) : 0);
      const m = model(...q.at, 1, 1, 1, -q.yaw, roll, q.dead ? -Math.min(0.7, q.dead * 0.3) : 0),
        g = kit(m);
      stamp(rigs[q.kind](), m);
      for (const k of [-1, 1])
        for (let i = 0; i < 3; i++) g(box, 0xb98a56, WOOD, k * 7, 8, 20.8, 0.5, 9, 1.1, 0, t * 9 + (i * Math.PI) / 3);
      if (q.hit > 0.5) glow(q.at[0], q.at[1] + 40, q.at[2], 26, 0xffb04a, 0.35);
      if (q.hp < q.full * 0.5 && Math.random() < 0.3) spark(q.at[0], q.at[1] + 44, q.at[2], 0, 9, 0, 1.5, 5, 0x3a3038, { smoke: true, fall: -3, grow: 1 });
    }
    for (const q of shots) beam(q.t * 10 % 2 < 1 ? 0xffe23d : 0xffa01c, GLOW, q.at, along(q.at, q.d, -7), 0.16);
    for (const q of balls) {
      put(ball, 0x1c1a22, METAL, ...q.at, 1.15);
      glow(...q.at, 3.4, 0xff5a1c, 0.55);
    }
    // Show the way to the next ship, and box the one in the sights.
    const next = nearest();
    if (next && !w.over) {
      const d = norm([next.ship.at[0] - x, next.ship.at[1] + 28 - y, next.ship.at[2] - z]);
      if (next.far > 130) {
        const m = frame(along([x, y + 5.4, z], d, 1.2), d, [0, 1, 0.01]);
        add(cone, mul(m, model(0, 0, 0, 0.55, 1.7, 0.55, 0, 0, -Math.PI / 2)), 0xff4a2a, GLOW);
        add(box, mul(m, model(0, 0, 0.7, 0.4, 0.4, 1.4)), 0xff4a2a, GLOW);
      }
    }
    if (s.lock) {
      const m = frame(s.lock.mark, norm(s.lock.mark.map((v, k) => v - s.at[k])), [0, 1, 0]),
        r = 21 + Math.sin(t * 12);
      for (const a of [-1, 1]) for (const b of [-1, 1]) {
        add(box, mul(m, model(a * r, b * (r - 3), 0, 0.9, 6, 0.9)), 0xff4a2a, GLOW);
        add(box, mul(m, model(a * (r - 3), b * r, 0, 6, 0.9, 0.9)), 0xff4a2a, GLOW);
      }
    }
    // Wings, a propeller and two brass guns, bolted to the bike.
    const g = kit(bikeFrame()),
      flex = 0.09 + Math.sin(t * 5) * 0.03 + Math.abs(s.pitch) * 0.06;
    for (const k of [-1, 1]) {
      for (const [h, wide] of [[0.75, 3.7], [2.15, 3.2]]) {
        g(box, 0xc8322f, CLOTH, k * (0.35 + wide / 2), h + flex * wide * 0.4, 0.1, wide, 0.07, 1.25, 0, k * flex);
        g(tube, 0x6b4426, WOOD, k * (0.35 + wide / 2), h + flex * wide * 0.4, -0.5, 0.05, wide, 0.05, 0, Math.PI / 2 + k * flex);
      }
      for (const a of [1.4, 3]) g(tube, 0x6b4426, WOOD, k * a, 1.55 + flex * a * 0.4, -0.2, 0.035, 1.35, 0.035);
      g(tube, 0xd9b441, METAL, k * 1.5, 0.95, -0.7, 0.11, 1.5, 0.11, 0, 0, Math.PI / 2);
      g(box, 0xf0c04c, CLOTH, k * 0.45, 1, 1.7, 0.9, 0.06, 0.7);
    }
    g(box, 0xc8322f, CLOTH, 0, 1.45, 1.75, 0.06, 1, 0.7);
    for (let i = 0; i < 3; i++) g(box, 0x8a5a2c, WOOD, 0, 0.9, 2.05, 0.16, 2, 0.08, 0, t * 34 + i * 1.047);
    g(ball, 0xd9b441, METAL, 0, 0.9, 2.1, 0.16);
    const aim = s.lock?.ship || next?.ship;
    hud({
      score: '♥'.repeat(Math.max(0, lives)) || '0',
      label: 7 - sunk + (sunk === 6 ? ' ship left · ' : ' ships left · ') + gold + ' gold',
      bar: aim ? aim.hp / aim.full : 0,
      barLabel: aim ? (aim.kind === 2 ? 'The captain' : 'Airship') + ' · ' + Math.round(next.far) + ' m' : '',
    });
  },
};
if (__TEST__)
  (window.wildPilots ??= {}).pirates = () => {
    const q = nearest();
    if (!q) return 0;
    const d = q.ship.at.map((v, k) => v + (k === 1 ? 28 : 0) - s.at[k]);
    const off = wrap(Math.atan2(d[0], -d[2]) - s.yaw) + (q.far < (s.away ? 230 : 75) ? 2.4 : 0);
    s.away = q.far < (s.away ? 230 : 75);
    window.wildPitch = clamp((Math.atan2(d[1], Math.hypot(d[0], d[2])) - s.pitch) * 3, -1, 1) || 0;
    return clamp(off * 2, -1, 1);
  };

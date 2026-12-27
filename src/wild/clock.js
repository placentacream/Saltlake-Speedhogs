import { clamp, lerp, model, mul } from '../math.js';
import { race } from '../state.js';
import { BRICK, CHECK, CLOTH, GLOSS, GLOW, GROUND, LEAF, MATTE, METAL, NEON, ROOF, TOWER, WOOD } from './gfx.js';
import { bake, ball, beam, box, cone, dome, gear, glow, hoop, kit, once, put, rock, shade, stamp, star, tube, wedge } from './gfx.js';
import { boom, chime, hiss, note, roar, thunder } from './sound.js';
import { burst, finish, hud, pop, shake, spark } from './core.js';
import { dice, drive, follow, mix, near } from './pilot.js';
import { barrel, boulder, cottage, flag, oak, palm, skull } from './props.js';

// The whole of history on one road, with not quite enough time for it.
const ERA = 520,
  END = ERA * 6,
  HALF = 11;
let s, left, cogs, hits, things, ramps, bits, hurtAt, lunge, puffs;

const eras = [
  { name: 'Dinosaurs!', year: -1e8, ground: 0x5f8f3c, road: 0x8a6a44, edge: 0x4a7a2f, top: [0.36, 0.3, 0.5], horizon: [1, 0.56, 0.28], fog: [0.86, 0.52, 0.36], sun: [1, 0.74, 0.5], ambient: [0.6, 0.5, 0.5], cloud: [0.9, 0.5, 0.4] },
  { name: 'Ancient Egypt!', year: -2560, ground: 0xe6c27a, road: 0xc99c58, edge: 0xf0d9a0, top: [0.16, 0.5, 0.86], horizon: [1, 0.86, 0.6], fog: [0.96, 0.82, 0.58], sun: [1, 0.92, 0.72], ambient: [0.62, 0.58, 0.54], cloud: [1, 0.97, 0.9] },
  { name: 'Knights!', year: 1250, ground: 0x6fae48, road: 0x9a8468, edge: 0x5a8f3a, top: [0.3, 0.42, 0.7], horizon: [0.86, 0.8, 0.78], fog: [0.72, 0.74, 0.78], sun: [0.9, 0.86, 0.76], ambient: [0.6, 0.6, 0.66], cloud: [0.86, 0.86, 0.92] },
  { name: 'The Wild West!', year: 1880, ground: 0xc9753f, road: 0xb98a58, edge: 0xd99a5a, top: [0.2, 0.36, 0.66], horizon: [1, 0.62, 0.32], fog: [0.95, 0.6, 0.4], sun: [1, 0.78, 0.52], ambient: [0.6, 0.5, 0.52], cloud: [1, 0.76, 0.6] },
  { name: 'The future!', year: 2350, ground: 0x1c1a3a, road: 0x2a2850, edge: 0x35f0ff, top: [0.05, 0.03, 0.2], horizon: [0.72, 0.16, 0.7], fog: [0.3, 0.1, 0.42], sun: [0.6, 0.6, 0.95], ambient: [0.55, 0.48, 0.76], cloud: [0.4, 0.2, 0.6] },
  { name: 'The end of time!', year: 1e10, ground: 0x18304a, road: 0xb98a3c, edge: 0xffe08a, top: [0.02, 0.05, 0.12], horizon: [0.12, 0.4, 0.5], fog: [0.07, 0.2, 0.28], sun: [1, 0.86, 0.6], ambient: [0.5, 0.52, 0.62], cloud: [0.2, 0.5, 0.6] },
];
const eraAt = (d) => clamp(Math.floor(d / ERA), 0, 5);

// ---- Beasts and machines ---------------------------------------------------
const limb = (at, color, kind, a, b, r0, r1, n = 6) => {
  for (let i = 0; i <= n; i++) {
    const u = i / n,
      r = lerp(r0, r1, u);
    at(ball, color, kind, ...mix(a, b, u), r, Math.max(r, Math.hypot(...a.map((v, j) => v - b[j])) / n / 1.4), r);
  }
};
// Everything faces the rider, along +z.
const parts = {
  longneck: once(() =>
    bake(() => {
      const at = kit(model(0, 0, 0)),
        c = 0x6f8fb0;
      at(ball, c, GLOSS, 0, 19, 0, 7.4, 7, 13);
      at(ball, 0xc9d6dc, GLOSS, 0, 16.4, 0, 6.3, 5.6, 11.6);
      limb(at, c, GLOSS, [0, 22, 9], [0, 34, 21], 4.2, 2.5, 7);
      limb(at, c, GLOSS, [0, 34, 21], [0, 43, 24], 2.5, 1.9, 5);
      at(ball, c, GLOSS, 0, 44, 27, 2.6, 2.3, 4);
      at(ball, 0xc9d6dc, GLOSS, 0, 43, 28, 2.2, 1.4, 3.4);
      for (const k of [-1, 1]) {
        at(ball, 0xffffff, GLOSS, k * 1.7, 45.3, 28, 0.8);
        at(ball, 0x15101a, GLOSS, k * 1.9, 45.3, 28.6, 0.42);
        at(ball, 0x15101a, GLOSS, k * 0.6, 44.6, 30.8, 0.2);
      }
      limb(at, c, GLOSS, [0, 19, -10], [0, 11, -26], 4, 1.6, 8);
      limb(at, c, GLOSS, [0, 11, -26], [5, 8, -40], 1.6, 0.3, 8);
      for (let i = 0; i < 12; i++) at(ball, 0x4a6a94, GLOSS, Math.sin(i * 2.4) * 4.5, 24.6 - Math.abs(Math.sin(i * 2.4)) * 2, -9 + i * 1.6, 1.3, 0.5, 1.5);
      for (let i = 0; i < 4; i++) at(cone, 0x5aa83a, LEAF, Math.sin(i * 2) * 1.2, 42.6, 30.6, 0.5, 2.6, 0.5, i, 1.2 + i * 0.5);
    })
  ),
  trike: once(() =>
    bake(() => {
      const at = kit(model(0, 0, 0)),
        c = 0xb0703a;
      at(ball, c, GLOSS, 0, 2.7, -1.6, 2, 1.8, 3.2);
      at(ball, 0xe0b47a, GLOSS, 0, 2.1, -1.4, 1.7, 1.4, 2.8);
      limb(at, c, GLOSS, [0, 2.8, -4], [0, 1.6, -7.4], 1.1, 0.2);
      at(ball, 0xd8502f, GLOSS, 0, 4.3, 1.3, 2.8, 2.6, 0.5, 0, 0, -0.4);
      for (let i = 0; i < 9; i++) at(cone, 0xf6ead0, GLOSS, Math.cos(i * 0.39) * 2.6, 4.3 + Math.sin(i * 0.39) * 2.3, 1, 0.3, 0.9, 0.3, 0, i * 0.39 - 1.57);
      at(ball, c, GLOSS, 0, 3, 2.4, 1.3, 1.2, 1.9);
      at(cone, 0xf6ead0, GLOSS, 0, 2.5, 4, 0.5, 0.8, 0.5, 0, 0, 2.6);
      at(cone, 0xf6ead0, GLOSS, 0, 3.8, 3.6, 0.3, 1.1, 0.3, 0, 0, 0.6);
      for (const k of [-1, 1]) {
        at(cone, 0xf6ead0, GLOSS, k * 0.8, 4, 2.4, 0.34, 3.2, 0.34, 0, -k * 0.16, 1.1);
        at(ball, 0xffffff, GLOSS, k * 1.05, 3.4, 3.1, 0.36);
        at(ball, 0x15101a, GLOSS, k * 1.14, 3.4, 3.36, 0.2);
      }
    })
  ),
  rex: once(() =>
    bake(() => {
      const at = kit(model(0, 0, 0)),
        c = 0x4f9a4a,
        b = 0xd9d69a;
      at(ball, c, GLOSS, 0, 9, -1, 3, 3.4, 5.4, 0, 0, 0.3);
      at(ball, b, GLOSS, 0, 8.2, 0, 2.5, 2.9, 4.6, 0, 0, 0.3);
      limb(at, c, GLOSS, [0, 9, -5], [0, 7.5, -17], 2.4, 0.3, 9);
      limb(at, c, GLOSS, [0, 11, 2.6], [0, 14.6, 5], 2.3, 2, 4);
      at(ball, c, GLOSS, 0, 16, 7.4, 2.3, 1.7, 3.9);
      at(box, 0x7a1a2a, MATTE, 0, 14.6, 8.4, 2.8, 1.2, 4.4);
      at(ball, c, GLOSS, 0, 13.6, 7.6, 1.9, 0.8, 3.4, 0, 0, 0.16);
      for (const k of [-1, 1]) {
        for (let i = 0; i < 6; i++) {
          at(cone, 0xffffff, GLOSS, k * 1.5, 15.3, 6.4 + i * 0.75, 0.2, 0.9, 0.2, 0, 0, Math.PI);
          at(cone, 0xffffff, GLOSS, k * 1.35, 13.9, 6.4 + i * 0.7, 0.18, 0.7, 0.18);
        }
        at(ball, 0xffe23d, GLOW, k * 1.7, 17, 6.8, 0.5);
        at(ball, 0x15101a, GLOSS, k * 1.98, 17, 7, 0.24, 0.42, 0.24);
        at(ball, 0x15101a, GLOSS, k * 0.7, 16.8, 11, 0.24);
        limb(at, c, GLOSS, [k * 2.4, 10, 3], [k * 2.7, 8.6, 5.2], 0.6, 0.35, 3);
      }
      for (let i = 0; i < 10; i++) at(wedge, 0x2f6a3a, GLOSS, 0, 12.6 - i * 0.32, -i * 1.4 + 1, 0.3, 1.3, 1.2);
    })
  ),
  mummy: once(() =>
    bake(() => {
      const at = kit(model(0, 0, 0)),
        c = 0xe9e0c4;
      for (let i = 0; i < 8; i++) at(tube, i % 2 ? c : 0xd2c6a2, CLOTH, 0, 1.2 + i * 0.3, 0, 0.62 - Math.abs(i - 5) * 0.035, 0.3, 0.5, 0, Math.sin(i * 3) * 0.12);
      for (let i = 0; i < 4; i++) at(ball, i % 2 ? c : 0xd2c6a2, CLOTH, 0, 3.7 + i * 0.22, 0, 0.55, 0.28, 0.55, 0, Math.sin(i * 5) * 0.2);
      for (const k of [-1, 1]) {
        at(tube, c, CLOTH, k * 0.3, 0.6, 0, 0.27, 1.3, 0.27);
        at(tube, c, CLOTH, k * 0.65, 3, 0.9, 0.2, 1.8, 0.2, 0, 0, Math.PI / 2);
        at(ball, 0xb6f23c, GLOW, k * 0.2, 4.05, 0.5, 0.13);
        at(box, c, CLOTH, k * 0.7, 2.3, 1.6, 0.14, 1.3, 0.04);
      }
    })
  ),
  knight: once(() =>
    bake(() => {
      const at = kit(model(0, 0, 0)),
        c = 0x4a3428;
      at(ball, 0xc8323c, CLOTH, 0, 2.7, -0.4, 1.05, 1.15, 2.3);
      for (let i = 0; i < 7; i++) at(wedge, i % 2 ? 0xc8323c : 0xffd22e, CLOTH, 0, 1.9, -2.2 + i * 0.62, 2.2, 0.9, 0.6, 0, 0, Math.PI);
      limb(at, c, GLOSS, [0, 3.2, 1.4], [0, 4.7, 2.5], 0.72, 0.5, 3);
      at(ball, c, GLOSS, 0, 4.7, 3.2, 0.44, 0.44, 0.9, 0, 0, 0.5);
      at(ball, 0xd5dbe0, METAL, 0, 4.95, 3, 0.48, 0.4, 0.8, 0, 0, 0.5);
      at(cone, 0xd5dbe0, METAL, 0, 5.2, 3.2, 0.14, 1, 0.14, 0, 0, 0.7);
      limb(at, c, GLOSS, [0, 3.2, -2.5], [0, 1.6, -3.5], 0.35, 0.1, 4);
      at(tube, 0xd5dbe0, METAL, 0, 4.5, -0.6, 0.62, 1.8, 0.52);
      at(ball, 0xd5dbe0, METAL, 0, 5.9, -0.5, 0.52, 0.62, 0.55);
      at(box, 0x15101a, MATTE, 0, 5.95, 0, 0.7, 0.14, 0.14);
      at(cone, 0xffd22e, CLOTH, 0, 6.4, -0.6, 0.24, 1.7, 0.24, 0, 0, -0.7);
      for (const k of [-1, 1]) {
        at(ball, 0xd5dbe0, METAL, k * 0.78, 5, -0.5, 0.38);
        at(tube, 0xd5dbe0, METAL, k * 0.95, 3, 0, 0.24, 1.8, 0.24);
      }
      at(tube, 0xffffff, CHECK, 0.95, 4.5, 3, 0.16, 8, 0.16, 0, 0, Math.PI / 2);
      at(cone, 0xd5dbe0, METAL, 0.95, 4.5, 0.4, 0.55, 0.9, 0.55, 0, 0, -Math.PI / 2);
      at(box, 0xffd22e, GLOSS, -1, 4.3, 0.3, 0.16, 1.7, 1.3);
      at(box, 0xc8323c, GLOSS, -1.05, 4.3, 0.3, 0.18, 1.5, 0.3);
    })
  ),
  coach: once(() =>
    bake(() => {
      const at = kit(model(0, 0, 0)),
        horse = 0x7a4a2c;
      at(box, 0xb5342f, WOOD, 0, 2.7, -3.6, 2.6, 2.6, 3.8);
      at(box, 0xf0c04c, METAL, 0, 1.5, -3.6, 2.7, 0.2, 3.9);
      at(box, 0x4a2f22, WOOD, 0, 4.1, -3.6, 2.9, 0.25, 4.1);
      for (const [x, z] of [[-0.6, -4.4], [0.6, -3.4], [-0.3, -2.7]]) at(box, 0x8a5a34, WOOD, x, 4.6, z, 1.1, 0.8, 0.8, x);
      for (const k of [-1, 1]) {
        at(box, 0xffe2a0, GLOW, k * 1.32, 3.1, -3.6, 0.06, 0.9, 1.1);
        for (const [z, r] of [[-5, 1.3], [-2, 1]]) {
          at(hoop, 0xf0c04c, WOOD, k * 1.55, r, z, r, r, 1.6, Math.PI / 2);
          for (let i = 0; i < 4; i++) at(box, 0xf0c04c, WOOD, k * 1.55, r, z, 0.1, r * 2, 0.12, 0, 0, i * 0.785);
        }
        // Two horses.
        at(ball, horse, GLOSS, k * 0.95, 2.3, 2.6, 0.66, 0.75, 1.6);
        limb(at, horse, GLOSS, [k * 0.95, 2.7, 3.8], [k * 0.95, 3.8, 4.5], 0.46, 0.34, 3);
        at(ball, horse, GLOSS, k * 0.95, 3.8, 5, 0.32, 0.34, 0.7, 0, 0, 0.5);
        for (let i = 0; i < 4; i++) at(ball, 0x2a1a14, WOOD, k * 0.95, 4.1 - i * 0.35, 4.3 - i * 0.22, 0.14, 0.32, 0.3);
      }
      at(box, 0x4a2f22, WOOD, 0, 1.6, 1.4, 0.16, 0.16, 5);
      at(ball, 0x3f5fa8, CLOTH, 0, 4, -1.4, 0.6, 0.85, 0.5);
      at(ball, 0xe0a47e, GLOSS, 0, 5.1, -1.4, 0.38);
      at(tube, 0x4a2f22, CLOTH, 0, 5.4, -1.4, 0.8, 0.08, 0.8);
      at(tube, 0x4a2f22, CLOTH, 0, 5.6, -1.4, 0.4, 0.5, 0.4);
    })
  ),
  hover: once(() =>
    bake(() => {
      const at = kit(model(0, 0, 0));
      at(ball, 0xff3f9a, GLOSS, 0, 1.6, 0, 1.7, 0.62, 3.3);
      at(ball, 0x9ff0ff, GLOSS, 0, 2, -0.4, 1.1, 0.7, 1.6);
      at(box, 0xffffff, GLOW, 0, 1.5, 3, 2, 0.14, 0.3);
      for (const k of [-1, 1]) {
        at(wedge, 0xff3f9a, GLOSS, k * 1.5, 1.7, -2.3, 0.3, 1.5, 1.6);
        at(tube, 0x35f0ff, GLOW, k * 1.2, 1, 1.4, 0.6, 0.2, 0.6);
        at(tube, 0x35f0ff, GLOW, k * 1.2, 1, -1.6, 0.6, 0.2, 0.6);
      }
    })
  ),
  dragon: once(() =>
    bake(() => {
      const at = kit(model(0, 0, 0)),
        c = 0xb8283a;
      at(ball, c, GLOSS, 0, 0, 0, 3.4, 3.2, 7);
      at(ball, 0xffc46a, GLOSS, 0, -0.9, 0.4, 2.7, 2.6, 6);
      limb(at, c, GLOSS, [0, 1, 6], [0, 6, 11], 2.2, 1.4, 6);
      at(ball, c, GLOSS, 0, 6.4, 13, 1.8, 1.5, 3);
      at(ball, 0x7a1a2a, MATTE, 0, 5.4, 14.6, 1.3, 0.7, 1.8);
      at(ball, c, GLOSS, 0, 4.7, 13.6, 1.4, 0.5, 2.5, 0, 0, 0.3);
      limb(at, c, GLOSS, [0, 0, -6], [0, 1, -20], 2, 0.4, 9);
      at(wedge, 0xffc46a, GLOSS, 0, 1, -20, 3, 3, 0.4, 0, 0, -1.6);
      for (const k of [-1, 1]) {
        at(cone, 0xf6ead0, GLOSS, k * 1, 7.4, 12, 0.4, 3, 0.4, 0, -k * 0.3, -0.9);
        at(ball, 0xffe23d, GLOW, k * 1.3, 7.1, 14, 0.5);
        for (const z of [-3, 3]) limb(at, c, GLOSS, [k * 2.5, -1.6, z], [k * 3, -4.6, z + 1.4], 0.9, 0.5, 3);
      }
      for (let i = 0; i < 12; i++) at(wedge, 0xffc46a, GLOSS, 0, 2.7 - Math.max(0, i - 6) * 0.3, 5 - i * 1.7, 0.3, 1.5, 1.4);
    })
  ),
  engine: once(() =>
    bake(() => {
      // Runs along x, nose first towards +x.
      const at = kit(model(0, 0, 0, 1, 1, 1, -Math.PI / 2));
      at(tube, 0x26304a, GLOSS, 0, 3, -2, 1.5, 8, 1.5, 0, 0, Math.PI / 2);
      at(tube, 0xf0c04c, METAL, 0, 3, -6.1, 1.3, 0.3, 1.3, 0, 0, Math.PI / 2);
      at(ball, 0xfff0b0, GLOW, 0, 5, -5.6, 0.6);
      at(tube, 0x15101a, METAL, 0, 5.4, -4.4, 0.45, 2.4, 0.45);
      at(cone, 0x15101a, METAL, 0, 7.8, -4.4, 0.95, 1.6, 0.95, 0, 0, Math.PI);
      at(ball, 0xf0c04c, METAL, 0, 4.6, -1.4, 0.7, 0.8, 0.7);
      at(box, 0xb5342f, WOOD, 0, 3.9, 3.6, 3.4, 4.6, 3.6);
      at(box, 0x15101a, ROOF, 0, 6.4, 3.6, 4, 0.3, 4.4);
      at(wedge, 0xb5342f, METAL, 0, 0.4, -6.8, 3, 1.8, 2.2);
      for (const k of [-1, 1]) {
        for (const [z, r] of [[-4.6, 0.8], [-2.4, 0.8], [0.6, 1.4], [3.6, 1.4]]) {
          at(tube, 0xb5342f, GLOSS, k * 1.6, r, z, r, 0.3, r, 0, Math.PI / 2);
          at(tube, 0xf0c04c, METAL, k * 1.6, r, z, r * 0.3, 0.4, r * 0.3, 0, Math.PI / 2);
        }
        at(box, 0xd5dbe0, METAL, k * 1.85, 1.3, 1, 0.2, 0.3, 5.4);
      }
    })
  ),
  car: once(() =>
    bake(() => {
      put(box, 0x2f7a5a, WOOD, 0, 3.4, 0, 12, 3.6, 3.2);
      put(box, 0xf0c04c, METAL, 0, 1.7, 0, 12.2, 0.3, 3.3);
      put(box, 0x15101a, ROOF, 0, 5.4, 0, 12.6, 0.4, 3.8);
      for (let i = 0; i < 5; i++) for (const k of [-1, 1]) put(box, 0xffe2a0, GLOW, -4.6 + i * 2.3, 3.8, k * 1.62, 1.3, 1.4, 0.06);
      for (const x of [-4, 4]) for (const k of [-1, 1]) put(tube, 0x26304a, METAL, x, 0.8, k * 1.4, 0.8, 0.3, 0.8, 0, 0, Math.PI / 2);
    })
  ),
};

// ---- Things in the way -----------------------------------------------------
// r is how close counts as a hit; high is how far up it reaches.
const kinds = {
  longneck: { text: 'Mind the feet!' },
  trike: { r: 2.7, high: 5, toward: 13, text: 'Three horns!' },
  meteor: { r: 2.3, high: 3, text: 'Hot rock!' },
  stone: { r: 3.7, high: 6, toward: 15, text: 'Rolling stone!' },
  mummy: { r: 1.6, high: 4, text: 'Mummy!' },
  knight: { r: 2.2, high: 5, toward: 24, text: 'Good sir!' },
  fire: { text: 'Toasted!' },
  coach: { r: 3.1, high: 5, toward: 13, text: 'Whoa there!' },
  weed: { r: 1.9, high: 3, text: 'Tumbleweed!' },
  barrel: { r: 1.8, high: 2.4, text: 'Kaboom!' },
  train: { text: 'Choo choo!' },
  hover: { r: 2.4, high: 3, toward: 27, text: 'Wrong way!' },
  laser: { text: 'Bzzzt!' },
  pendulum: { r: 3.4, high: 7, text: 'Tick tock!' },
};
const menu = [
  ['longneck', 'trike', 'meteor', 'trike', 'meteor', 'longneck'],
  ['stone', 'mummy', 'mummy', 'stone', 'mummy', 'stone'],
  ['knight', 'fire', 'knight', 'meteor', 'fire', 'knight'],
  ['coach', 'weed', 'barrel', 'coach', 'barrel', 'weed'],
  ['hover', 'laser', 'hover', 'hover', 'laser', 'hover'],
  ['pendulum', 'laser', 'pendulum', 'meteor', 'pendulum', 'pendulum'],
];
function layOut() {
  const from = dice(1955);
  things = [];
  ramps = [];
  bits = [];
  for (let e = 0; e < 6; e++) {
    const base = e * ERA;
    let i = 0;
    for (let d = base + (e ? 78 : 105); d < base + ERA - 42; d += from(30, 39), i++) {
      const at = Math.round((d - base) / 10);
      if (e === 3 && at >= 24 && at <= 38) {
        // The train. There is only one way across.
        if (!things.some((o) => o.kind === 'train')) {
          ramps.push({ d: base + 268, x: 0, half: HALF + 1, len: 16, h: 5.2 });
          things.push({ kind: 'train', d: base + 296, x: 0, seed: 0 });
          for (let j = 0; j < 9; j++) bits.push({ d: base + 270 + j * 8, x: 0, y: 7 + Math.sin((j / 8) * Math.PI) * 6 });
        }
        continue;
      }
      if (i % 5 === 3) {
        const x = from(-6, 6);
        ramps.push({ d, x, half: 3.6, len: 13, h: 3.4 });
        for (let j = 0; j < 7; j++) bits.push({ d: d + 14 + j * 7, x, y: 4.6 + Math.sin((j / 6) * Math.PI) * 4.2 });
        d += 34;
        continue;
      }
      const kind = menu[e][Math.floor(from(0, menu[e].length))];
      const x = kind === 'longneck' ? from(-3, 3) : kind === 'fire' ? (from() < 0.5 ? -5.4 : 5.4) : from(-8, 8);
      things.push({ kind, d, x, home: x, seed: from(0, 6.28) });
      // Later eras come two at a time.
      if (e > 0 && kinds[kind].r && kind !== 'pendulum' && from() < 0.45) things.push({ kind, d: d + 5, x: x > 0 ? x - 10 : x + 10, home: x > 0 ? x - 10 : x + 10, seed: from(0, 6.28) });
      const lane = clamp(-x + from(-3, 3), -8, 8);
      for (let j = 0; j < 4; j++) bits.push({ d: d + 13 + j * 4, x: lane, y: 1.2 });
    }
  }
}
const lift = (x, d) => {
  for (const r of ramps) if (d > r.d && d < r.d + r.len && Math.abs(x - r.x) < r.half) return ((d - r.d) / r.len) * r.h;
  return 0;
};

// ---- Scenery ---------------------------------------------------------------
function face(at, x, y, z, r, back = 0xfff3cf, hour = 1) {
  at(tube, 0xb98a3c, METAL, x, y, z, r * 1.12, r * 0.24, r * 1.12, 0, 0, Math.PI / 2);
  at(tube, back, GLOW, x, y, z + r * 0.07, r, r * 0.14, r, 0, 0, Math.PI / 2);
  for (let i = 0; i < 12; i++) {
    const a = i * 0.5236;
    at(box, 0x2a2030, MATTE, x + Math.sin(a) * r * 0.84, y + Math.cos(a) * r * 0.84, z + r * 0.15, r * (i % 3 ? 0.05 : 0.1), r * 0.2, r * 0.04, 0, -a);
  }
  for (const [a, l, w] of [[hour * 0.5236, 0.5, 0.09], [hour * 2.1, 0.76, 0.06]]) at(box, 0x2a2030, MATTE, x + Math.sin(a) * r * l * 0.5, y + Math.cos(a) * r * l * 0.5, z + r * 0.17, r * w, r * l, r * 0.04, 0, -a);
}
const paint = [
  // Dinosaurs: tree ferns, nests, bones and a volcano or two.
  (put, from, k, i) => {
    const at = put(k * from(15, 24), from(0, 40));
    if (i % 5 === 0) {
      at(tube, 0x7a5a3a, WOOD, 0, 0.5, 0, 3.4, 1, 3.4);
      for (let j = 0; j < 5; j++) at(ball, j % 2 ? 0xf4ead0 : 0xc8e0d0, GLOSS, Math.cos(j * 1.26) * 1.6, 1.6, Math.sin(j * 1.26) * 1.6, 0.9, 1.3, 0.9);
    } else if (i % 5 === 2) {
      for (let j = 0; j < 7; j++) for (const e of [-1, 1]) limb(at, 0xf0e8d2, GLOSS, [e * 0.4, 0, j * 2], [e * 3.2, 4, j * 2], 0.34, 0.2, 5);
      skull(at, 0, 1.6, 15, 1.9);
    } else fern(at, from(6, 12), from);
    for (let j = 0; j < 3; j++) fern(put(k * from(26, 80), from(0, 40)), from(9, 26), from);
    for (let j = 0; j < 4; j++) {
      const b = put(k * from(13, 40), from(0, 40));
      for (let q = 0; q < 6; q++) b(cone, q % 2 ? 0x4aa03a : 0x6ac04a, LEAF, 0, 0, 0, 0.45, 2.6, 0.3, 0, Math.cos(q) * 0.9, Math.sin(q) * 0.9);
    }
  },
  // Egypt: columns, statues, obelisks, palms.
  (put, from, k, i) => {
    const at = put(k * 16.5, 6);
    if (i % 3 === 0) {
      at(box, 0xd9b06a, BRICK, 0, 0.6, 0, 4, 1.2, 4);
      at(tube, 0xe6c88a, BRICK, 0, 6, 0, 1.4, 10, 1.4);
      for (const y of [2, 5, 8]) at(tube, [0x2f8fa8, 0xc8402f, 0xf0c04c][y % 3], GLOSS, 0, y, 0, 1.5, 0.5, 1.5);
      at(cone, 0x3f9a5a, GLOSS, 0, 13, 0, 2.6, 3, 2.6, 0, 0, Math.PI);
      at(box, 0xd9b06a, BRICK, 0, 13.4, 0, 4.4, 1, 4.4);
    } else if (i % 3 === 1) {
      at(box, 0xd9b06a, BRICK, 0, 1, 0, 4.4, 2, 5);
      // A cat sitting up, as they do.
      at(ball, 0x2a2438, GLOSS, 0, 4, 0.4, 1.5, 2.6, 1.7);
      at(ball, 0x2a2438, GLOSS, 0, 7.2, 1, 1.2, 1.1, 1.2);
      at(tube, 0xf0c04c, METAL, 0, 6.1, 0.8, 1.05, 0.5, 1.05);
      for (const e of [-1, 1]) {
        at(cone, 0x2a2438, GLOSS, e * 0.7, 7.8, 0.9, 0.4, 1.5, 0.3);
        at(ball, 0xf0c04c, GLOW, e * 0.45, 7.3, 2.05, 0.2, 0.3, 0.12);
        at(tube, 0x2a2438, GLOSS, e * 0.6, 3.4, 1.8, 0.35, 3, 0.35);
      }
    } else {
      at(box, 0xe6c88a, BRICK, 0, 9, 0, 2.4, 18, 2.4);
      at(cone, 0xf0c04c, METAL, 0, 18, 0, 1.7, 2.6, 1.7, Math.PI / 4);
      for (let y = 0; y < 6; y++) at(box, [0x2f8fa8, 0xc8402f][y % 2], GLOSS, 0, 3 + y * 2.4, 0, 2.46, 0.4, 1.2);
    }
    for (let j = 0; j < 2; j++) palm(put(k * from(22, 50), from(0, 40)), from(-0.3, 0.3));
    const b = put(k * from(24, 70), from(0, 40));
    b(ball, 0xe6c27a, GROUND, 0, -1, 0, from(8, 18), from(2, 5), from(8, 18));
    if (i % 4 === 2) {
      const t = put(k * 30, 20);
      for (const [x, c] of [[-4, 0xc8402f], [4, 0x2f8fa8]]) {
        t(cone, c, CLOTH, x, 0, 0, 4, 5, 4, Math.PI / 4);
        t(tube, 0x6b4426, WOOD, x, 5, 0, 0.1, 1.4, 0.1);
      }
      for (let j = 0; j < 5; j++) t(ball, 0xb5713f, GLOSS, -4 + j * 2, 0.7, 4, 0.7, 0.9, 0.7);
    }
  },
  // Knights: cottages, tents, windmills, trees and flags.
  (put, from, k, i) => {
    const at = put(k * from(19, 23), 10);
    if (i % 4 === 0) cottage(kitTurn(at, -k * 1.57), 0xf0e2c4, 0xa8542f, 1.3);
    else if (i % 4 === 1) {
      for (let j = 0; j < 8; j++) at(wedge, j % 2 ? 0xffffff : 0x3a6fc0, CLOTH, Math.cos(j * 0.785) * 1.8, 0, Math.sin(j * 0.785) * 1.8, 2.8, 6, 0.4, 1.57 - j * 0.785);
      at(cone, 0x3a6fc0, CLOTH, 0, 4, 0, 4.4, 5, 4.4);
      flag(at, 0, 8.6, 0, 0xffd22e);
    } else if (i % 4 === 2) {
      at(cone, 0xd9cdb8, BRICK, 0, 0, 0, 4.4, 26, 4.4);
      at(tube, 0xd9cdb8, BRICK, 0, 6, 0, 3.4, 12, 3.4);
      at(cone, 0xa8542f, ROOF, 0, 12, 0, 4.4, 5, 4.4);
      for (let j = 0; j < 4; j++) {
        const a = j * 1.571 + 0.5;
        at(box, 0x6b4426, WOOD, Math.cos(a) * 4.4, 12 + Math.sin(a) * 4.4, 4.4, 9, 0.3, 0.3, 0, a);
        at(box, 0xf6efdc, CLOTH, Math.cos(a + 0.16) * 5.2, 12 + Math.sin(a + 0.16) * 5.2, 4.4, 7, 1.7, 0.1, 0, a);
      }
    } else {
      // A catapult, loaded.
      at(box, 0x6b4426, WOOD, 0, 1.4, 0, 4, 0.6, 6);
      for (const e of [-1, 1]) {
        at(tube, 0x4a2f22, WOOD, e * 2.2, 1, 2, 1, 0.4, 1, 0, Math.PI / 2);
        at(tube, 0x4a2f22, WOOD, e * 2.2, 1, -2, 1, 0.4, 1, 0, Math.PI / 2);
        at(box, 0x6b4426, WOOD, e * 1.6, 3, 0.6, 0.4, 4, 0.4);
      }
      at(tube, 0x8a5a34, WOOD, 0, 4, -1.4, 0.24, 8, 0.24, 0, 0, -0.9);
      at(rock, 0x8a8580, GROUND, 0, 7, -4.6, 1.1);
    }
    const p = put(k * 13.4, 0);
    p(tube, 0x6b4426, WOOD, 0, 3, 0, 0.12, 6, 0.12);
    p(box, [0xc8323c, 0x3a6fc0, 0xffd22e][i % 3], CLOTH, -k * 0.9, 4.6, 0, 1.7, 2.2, 0.08);
    p(wedge, [0xc8323c, 0x3a6fc0, 0xffd22e][i % 3], CLOTH, -k * 0.9, 3.5, 0, 1.7, 1, 0.08, 0, 0, Math.PI);
    for (let j = 0; j < 4; j++) oak(put(k * from(30, 90), from(0, 40)), from(0.8, 1.7), [0x4d9a3a, 0x6aa83a, 0x3f8a4a][j % 3]);
  },
  // The Wild West: a street of shop fronts, then cactus and red rock.
  (put, from, k, i) => {
    if (i < 5 || i > 8) {
      const at = put(k * 21, 20),
        c = [0xc98a5a, 0x7a9ab0, 0xb5614a, 0xd9b04a, 0x8aa86a][Math.floor(from(0, 5))],
        h = from(9, 13);
      at(box, c, WOOD, k * 3, h / 2 - 1, 0, 12, h - 2, 16);
      at(box, c, WOOD, -k * 3.2, h / 2 + 0.8, 0, 0.5, h + 1.6, 16.6);
      at(box, 0xf6ead0, MATTE, -k * 3.5, h + 1.5, 0, 0.5, 0.5, 17);
      at(box, 0x3a2430, WOOD, -k * 3.6, h - 0.8, 0, 0.3, 2, 11);
      for (let j = 0; j < 6; j++) at(box, 0xffe23d, GLOW, -k * 3.8, h - 0.8, -3.6 + j * 1.45, 0.1, 1.1 - (j % 2) * 0.4, 0.8);
      at(box, 0x8a5a34, WOOD, -k * 5.4, 4.6, 0, 4.6, 0.3, 16.4);
      at(box, 0x8a5a34, WOOD, -k * 5.4, 0.3, 0, 4.6, 0.6, 16.4);
      for (const z of [-7.6, -2.6, 2.6, 7.6]) at(box, 0xf6ead0, WOOD, -k * 7.4, 2.4, z, 0.3, 4.6, 0.3);
      for (const z of [-5, 5]) at(box, 0xffe2a0, GLOW, -k * 3.5, 2.6, z, 0.2, 2, 2.4);
      for (const z of [-0.65, 0.65]) at(box, 0x8a5a34, WOOD, -k * 3.6, 1.8, z, 0.2, 1.8, 1.2);
      barrel(put(k * 14.4, 12));
    } else for (let j = 0; j < 3; j++) {
      const at = put(k * from(15, 40), from(0, 40)),
        g = 0x4f8f4a,
        h = from(4, 8);
      at(tube, g, LEAF, 0, h / 2, 0, 0.7, h, 0.7);
      at(ball, g, LEAF, 0, h, 0, 0.7);
      for (const e of [-1, 1]) {
        const y = h * from(0.35, 0.6);
        at(tube, g, LEAF, e * 1.1, y, 0, 0.4, 1.8, 0.4, 0, Math.PI / 2);
        at(tube, g, LEAF, e * 1.9, y + 1, 0, 0.42, 2.2, 0.42);
        at(ball, g, LEAF, e * 1.9, y + 2.1, 0, 0.42);
      }
      at(ball, 0xff5a8a, GLOSS, 0, h + 0.7, 0, 0.34);
    }
    if (i % 2) {
      const at = put(k * from(80, 170), 20),
        h = from(30, 64),
        r = from(13, 25);
      for (let j = 0; j < 6; j++) at(tube, [0xb5522f, 0xd97a44, 0xa8432a][j % 3], GROUND, 0, (h / 6) * (j + 0.5), 0, r * (1.25 - j * 0.07), h / 6, r * (1.1 - j * 0.05), j);
    }
  },
  // The future: towers, rings, holograms.
  (put, from, k, i) => {
    for (const x of [from(26, 32), from(52, 70), from(88, 120)]) {
      const at = put(k * x, from(8, 32)),
        h = from(40, 120),
        r = from(6, 10);
      if (from() < 0.4) at(tube, 0x3a3f7a, TOWER, 0, h / 2, 0, r, h, r);
      else at(box, 0x2f3468, TOWER, 0, h / 2, 0, r * 1.8, h, r * 1.8);
      at(tube, 0xff3f9a, GLOW, 0, h, 0, r * 0.7, 0.8, r * 0.7);
      at(tube, 0x35f0ff, METAL, 0, h + 8, 0, 0.3, 16, 0.3);
      for (const y of [0.4, 0.7]) at(hoop, [0x35f0ff, 0xff3f9a, 0xb6f23c][i % 3], GLOW, 0, h * y, 0, r * 1.6, r * 1.6, 5, 0, 0, Math.PI / 2);
    }
    const at = put(k * 14.5, 4);
    at(tube, 0x4a4f8a, METAL, 0, 5, 0, 0.3, 10, 0.3);
    at(box, 0x35f0ff, GLOW, -k * 1.4, 10, 0, 3, 0.3, 0.5);
    const b = put(k * 17.5, 24),
      c = [0x35f0ff, 0xff3f9a, 0xffe23d, 0xb6f23c][i % 4];
    b(box, 0x1a1838, METAL, 0, 6, 0, 1, 12, 1);
    b(box, 0x1a1838, METAL, 0, 13, 0, 1, 8, 11, 0.4 * k);
    b(box, c, NEON, -k * 0.7, 13, 0, 0.4, 7, 10, 0.4 * k);
    if (i % 4 === 0) robot(put(k * 38, 30), k);
  },
  // The end of time: gears, broken clocks, hourglasses, floating numbers.
  (put, from, k, i) => {
    const at = put(k * from(17, 21), 10);
    if (i % 3 === 0) {
      for (const y of [0.5, 11.5]) at(tube, 0xb98a3c, METAL, 0, y, 0, 3.6, 1, 3.6);
      at(cone, 0x9ff0ff, GLOSS, 0, 1, 0, 2.8, 5.2, 2.8);
      at(cone, 0x9ff0ff, GLOSS, 0, 11, 0, 2.8, 5.2, 2.8, 0, 0, Math.PI);
      at(cone, 0xffd22e, GLOW, 0, 1, 0, 2, 2.4, 2);
      for (let j = 0; j < 3; j++) at(tube, 0xb98a3c, METAL, Math.cos(j * 2.1) * 3.1, 6, Math.sin(j * 2.1) * 3.1, 0.24, 10, 0.24);
    } else if (i % 3 === 1) {
      at(box, 0x6b4426, WOOD, 0, 7, 0, 5, 14, 3.6);
      at(wedge, 0x4a2f22, WOOD, 0, 14, 0, 6.4, 3, 4.4);
      at(box, 0x15101a, MATTE, 0, 4.6, 1.7, 3, 7, 0.4);
      at(tube, 0xf0c04c, METAL, 0.4, 5.4, 2, 0.12, 5, 0.12, 0, 0.16);
      at(tube, 0xf0c04c, METAL, 0.8, 3, 2.1, 0.8, 0.3, 0.8, 0, 0, Math.PI / 2);
      face(at, 0, 11, 1.8, 1.8, 0xfff3cf, i);
    } else face(kitTurn(at, k * -0.5), 0, from(1, 5), 0, from(4, 7), 0x9ff0ff, i);
    for (let j = 0; j < 2; j++) {
      const b = put(k * from(30, 110), from(0, 40)),
        r = from(7, 20);
      b(gear, [0xb98a3c, 0x8a97a8, 0xd9b04a][j % 3], METAL, 0, from(2, 40), 0, r, r, 2.4, from(-0.7, 0.7), from(0, 6), from(-0.3, 0.3));
    }
    const c = put(k * from(34, 90), from(0, 40)),
      y = from(20, 60);
    c(rock, 0x3a5a7a, GROUND, 0, y, 0, 9, 6, 9);
    face(c, 0, y + 8, 0, 4, 0xffd98a, i + 3);
  },
];
const kitTurn = (at, a) => {
  const c = Math.cos(a),
    n = Math.sin(a);
  return (g, color, kind, x, y, z, sx, sy = sx, sz = sx, ry = 0, rz = 0, rx = 0) => at(g, color, kind, x * c + z * n, y, z * c - x * n, sx, sy, sz, ry + a, rz, rx);
};
function fern(at, h, from) {
  const lean = from(-0.1, 0.1);
  for (let i = 0; i < 6; i++) at(tube, i % 2 ? 0x7a5a3a : 0x64482e, WOOD, lean * i * 1.4, (h * (i + 0.5)) / 6, 0, 0.09 * h * (0.75 - i * 0.05), h / 6 + 0.1, 0.09 * h * (0.75 - i * 0.05));
  for (let i = 0; i < 9; i++) {
    const a = i * 0.698;
    for (let j = 0; j < 3; j++) at(ball, j % 2 ? 0x4aa03a : 0x3a8a34, LEAF, lean * 7 + Math.cos(a) * h * (0.14 + j * 0.15), h * (1.03 - j * j * 0.05), Math.sin(a) * h * (0.14 + j * 0.15), h * 0.11, h * 0.022, h * 0.055, -a, -j * 0.35);
  }
}
function robot(at, k) {
  const c = 0xb8c4d8;
  at(box, c, METAL, 0, 26, 0, 14, 16, 9);
  at(box, c, METAL, 0, 40, 0, 10, 8, 8);
  at(box, 0x15101a, MATTE, 0, 40, 4.1, 8, 3, 0.4);
  for (const e of [-1, 1]) {
    at(ball, 0xff3f9a, GLOW, e * 2, 40, 4.4, 1.1);
    at(box, c, METAL, e * 4, 9, 0, 4, 18, 5);
    at(box, 0x4a4f8a, METAL, e * 4, 1, 1, 5.4, 2, 8);
    at(ball, 0x4a4f8a, METAL, e * 9, 32, 0, 3);
  }
  at(box, c, METAL, k * 9.6, 24, 0, 3.4, 14, 3.4);
  at(box, c, METAL, -k * 12, 39, 0, 3.4, 15, 3.4, 0, k * 0.4);
  at(ball, 0x4a4f8a, METAL, -k * 15, 47, 0, 2.6);
  at(tube, 0x35f0ff, GLOW, 0, 27, 4.7, 3, 0.5, 3, 0, 0, Math.PI / 2);
  at(tube, c, METAL, 0, 46, 0, 0.3, 5, 0.3);
  at(ball, 0xff3f9a, GLOW, 0, 49, 0, 1);
}
const chunks = once(() => {
  const from = dice(88),
    out = [];
  for (let e = 0; e < 6; e++)
    for (let i = 0; i < 13; i++) {
      const base = e * ERA + i * 40;
      const batch = bake(() => {
        for (const k of [-1, 1]) paint[e]((x, d) => kit(model(x, 0, -(base + clamp(d, 0, 39)))), from, k, i);
        // A road made of whatever they had.
        for (let j = 0; j < 8; j++) {
          const d = base + j * 5 + 2.5,
            c = eras[e];
          for (const k of [-1, 1]) {
            if (e === 1 || e === 2) put(box, c.edge, BRICK, k * (HALF + 0.9), 0.25, -d, 1.5, 0.7, 4.6);
            else if (e === 4) put(box, j % 2 ? 0xff3f9a : 0x35f0ff, GLOW, k * (HALF + 0.9), 0.3, -d, 0.4, 0.4, 4.4);
            else if (e === 5) put(gear, c.edge, METAL, k * (HALF + 1), 0.05, -d, 2.7, 2.7, 0.5, 0, j % 2 ? 0.2 : 0, Math.PI / 2);
            else put(rock, e ? 0xa8583a : 0x7a6a54, GROUND, k * (HALF + from(0.7, 1.7)), 0, -d, from(0.5, 1.1));
          }
          if (e === 4) put(box, 0x35f0ff, GLOW, 0, 0.03, -d, 0.2, 0.02, 2.2);
          else if (e === 5) put(box, j % 2 ? 0xd9b04a : 0x8a6a34, METAL, 0, 0.02, -d, HALF * 2, 0.03, 4.5);
          else if (e === 1 && j % 2) put(box, 0xb98a4a, BRICK, 0, 0.01, -d, HALF * 2, 0.03, 4.4);
          else if (e === 0 && j % 4 === 1) for (const q of [-0.5, 0, 0.5]) put(ball, 0x6a4e30, GROUND, (j > 3 ? 4 : -4) + q * 2, 0.01, -d - (q ? 0 : 1), 0.5, 0.05, 1.3, -q);
          else if (e === 3 || e === 2) for (const x of [-3, 3]) put(box, 0x7d6448, GROUND, x, 0.01, -d, 0.7, 0.03, 5);
        }
      });
      batch.at = base + 20;
      out.push(batch);
    }
  // One landmark to a side, too big to miss.
  const big = (e, d, paint) => {
    const batch = bake(() => paint((x, dd = 0) => kit(model(x, 0, -(e * ERA + d + dd)))));
    batch.at = e * ERA + d + (e === 5 ? 330 : 0);
    batch.big = true;
    out.push(batch);
  };
  big(0, 330, (put) => {
    for (const [x, d, r] of [[-250, 60, 130], [230, 120, 95]]) {
      const at = put(x, d);
      for (let i = 0; i < 9; i++) at(tube, i % 2 ? 0x5a4a48 : 0x6b5650, GROUND, 0, i * r * 0.1, 0, r * (1 - i * 0.092), r * 0.102, r * (1 - i * 0.092), i);
      at(tube, 0xff7a1c, GLOW, 0, r * 0.86, 0, r * 0.2, 2, r * 0.2);
      for (let i = 0; i < 7; i++) limb(at, 0xff6a14, GLOW, [Math.cos(i) * r * 0.2, r * 0.86, Math.sin(i) * r * 0.2], [Math.cos(i) * r * 0.95, 6, Math.sin(i) * r * 0.95], 3, 5, 16);
    }
  });
  big(1, 260, (put) => {
    for (const [x, d, r] of [[-150, 30, 90], [165, 110, 120], [-290, 190, 130]]) {
      const at = put(x, d);
      for (let i = 0; i < 15; i++) at(box, i % 2 ? 0xe6c88a : 0xd9b670, BRICK, 0, (i + 0.5) * r * 0.062, 0, r * 1.5 * (1 - i / 15.5), r * 0.064, r * 1.5 * (1 - i / 15.5));
      at(cone, 0xffd22e, METAL, 0, r * 0.93, 0, r * 0.08, r * 0.08, r * 0.08, Math.PI / 4);
    }
    // The Sphinx, nose and all.
    const at = put(68, -40),
      c = 0xd9b670;
    at(box, c, BRICK, 0, 9, -18, 18, 14, 40);
    for (const k of [-1, 1]) at(box, c, BRICK, k * 7, 3, 14, 5, 6, 28);
    at(ball, c, BRICK, 0, 26, 6, 8, 10, 8);
    for (const k of [-1, 1]) {
      at(box, 0x2f8fa8, BRICK, k * 9, 24, 4, 5, 20, 8, 0, -k * 0.2);
      at(ball, 0xffffff, GLOSS, k * 3, 28, 12.6, 1.8, 1.1, 1);
      at(ball, 0x15101a, GLOSS, k * 3, 28, 13.4, 0.8, 1, 0.6);
    }
    at(dome, 0xf0c04c, BRICK, 0, 31, 4, 10, 7, 10);
    at(cone, c, BRICK, 0, 23, 13.4, 1.4, 4, 1.6);
    at(box, 0x9a5a3a, MATTE, 0, 21, 12.6, 5, 0.7, 1);
  });
  big(2, 250, (put) => {
    // You go in through the front gate and out of the back.
    const at = put(0),
      c = 0xa8a4a0;
    for (const z of [30, -30]) {
      for (const k of [-1, 1]) {
        at(box, c, BRICK, k * 40, 9, z, 52, 18, 5);
        for (let i = 0; i < 9; i++) at(box, c, BRICK, k * (17 + i * 6), 19, z, 3, 3, 5);
        at(tube, c, BRICK, k * 16.5, 15, z, 4.6, 30, 4.6);
        for (let i = 0; i < 8; i++) at(box, c, BRICK, k * 16.5 + Math.cos(i * 0.785) * 4.4, 31, z + Math.sin(i * 0.785) * 4.4, 1.6, 2.4, 1.6);
        at(cone, 0x3a4f8a, ROOF, k * 16.5, 30, z, 4.4, 12, 4.4);
        flag(at, k * 16.5, 41, z, 0xc8323c);
        at(box, 0xffc23d, GLOW, k * 16.5, 20, z + 4.6, 1, 3, 0.3);
      }
      at(box, c, BRICK, 0, 19, z, 30, 7, 4);
      for (let i = -3; i <= 3; i++) at(cone, 0x3a3440, METAL, i * 3.6, 15.6, z, 0.4, 3, 0.4, 0, 0, Math.PI);
    }
    for (const k of [-1, 1]) {
      at(box, c, BRICK, k * 66, 11, 0, 5, 22, 64);
      at(box, c, BRICK, k * 44, 24, 0, 24, 48, 26);
      at(cone, 0x3a4f8a, ROOF, k * 44, 48, 0, 18, 24, 18, Math.PI / 4);
      for (let i = 0; i < 6; i++) at(box, 0xffc23d, GLOW, k * 44 - 8 + (i % 3) * 8, 18 + Math.floor(i / 3) * 14, 13.2, 2, 5, 0.3);
      at(box, 0xc8323c, CLOTH, k * 31.7, 28, 0, 0.3, 18, 6);
      at(star, 0xffd22e, GLOSS, k * 31.4, 30, 0, 2.2, 2.2, 0.5, Math.PI / 2);
    }
  });
  big(5, 430, (put) => {
    // The last alarm clock.
    const at = put(0, 330),
      r = 34;
    at(tube, 0xd8323c, GLOSS, 0, 42, 0, r * 1.12, 16, r * 1.12, 0, 0, Math.PI / 2);
    face(at, 0, 42, 6, r, 0xfff3cf, 11.8);
    for (const k of [-1, 1]) {
      at(dome, 0xf0c04c, METAL, k * 23, 72, 0, 13, 11, 13, 0, -k * 0.6);
      limb(at, 0x8a97a8, METAL, [k * 20, 14, 0], [k * 29, 0, 0], 2.6, 3.4, 5);
    }
    at(tube, 0x8a97a8, METAL, 0, 84, 0, 1.6, 14, 1.6);
    at(ball, 0x8a97a8, METAL, 0, 92, 0, 5, 3, 3);
  });
  return out;
});

function feet(o, t) {
  return [0, 1, 2, 3].map((i) => {
    const k = i % 2 ? 1 : -1,
      z = i < 2 ? 7 : -7;
    return { x: o.x + k * 5.3, d: o.d - z, y: Math.max(0, Math.sin(t * 1.6 + o.seed + (i === 0 || i === 3 ? 0 : Math.PI))) * 5 };
  });
}
const gapAt = (o, t) => Math.sin(t * 0.9 + o.seed) * 5.5;

export const clock = {
  name: 'Time crash',
  goal: 'Outrun the clock. Cogs buy more time.',
  keys: 'A / D steer · Shift faster · N nitro · Space brake',
  touch: 'Arrows steer · N₂O for nitro',
  far: 900,
  ownGround: true,
  unbreakable: true,
  course: { name: 'Time Crash', distance: 100000, openGround: true },
  begin() {
    s = { x: 0, y: 0, d: 0, v: 34, yaw: 0, vy: 0 };
    left = 25;
    cogs = hits = 0;
    hurtAt = -9;
    lunge = 5;
    puffs = 0;
    layOut();
    drive(s, 0.001, { cruise: 54, half: HALF, ground: lift });
  },
  respawn() {},
  step(dt, w) {
    const t = w.time,
      was = eraAt(s.d);
    drive(s, dt, { cruise: w.over ? (w.over.won ? 16 : 6) : 54 + was, half: HALF, ground: lift });
    if (s.landed) {
      shake(0.5);
      boom(0.35);
    }
    w.flash = Math.max(0, (w.flash || 0) - dt * 1.8);
    const now = eraAt(s.d);
    if (now !== was && !w.over) {
      left += 5;
      w.flash = 1;
      pop(eras[now].name, '#ffe23d', 1.6);
      chime(14, 0.24);
      hiss(1.2, 0.4, 300, 'bandpass', 3200);
      race.p.nitro = 100;
      shake(0.8);
      if (now === 2) roar(0.8);
      if (now === 5) thunder();
    }
    for (const o of things) {
      const k = kinds[o.kind],
        ahead = o.d - s.d;
      if (ahead < -30 || ahead > 230) continue;
      if (k.toward && ahead < 170) o.d -= k.toward * dt;
      if (o.kind === 'trike' || o.kind === 'stone') o.x = clamp(o.home + Math.sin(t * 0.8 + o.seed) * 2.4, -9, 9);
      if (o.kind === 'mummy') o.x = Math.sin(t * 0.7 + o.seed) * 8;
      if (o.kind === 'weed') o.x = ((o.home + 40 + t * 7) % 36) - 18;
      if (o.kind === 'pendulum') o.x = Math.sin(t * 1.35 + o.seed) * 10;
      if (o.kind === 'longneck') o.d -= 3 * dt;
      if (o.kind === 'meteor' && ahead < s.v * 1.35 + 4 && !o.fell) {
        o.t = (o.t || 0) + dt;
        if (o.t > 1.25) {
          o.fell = true;
          boom(0.9);
          shake(0.9);
          burst(o.x, 1, -o.d, 26, 16, 1.2, [0xff7a1c, 0xffe23d, 0x5a4a48], { fall: 16 });
        }
      }
      if (w.over || o.hit) continue;
      let hit = false;
      if (o.kind === 'longneck') hit = feet(o, t).some((f) => f.y < 1.6 && near(s, f, 2.6, 9));
      else if (o.kind === 'fire') hit = Math.abs(s.x - o.x) < 4.7 && Math.abs(ahead) < 11 && s.y < 3;
      else if (o.kind === 'train') hit = Math.abs(ahead) < 2.6 && s.y < 4.6;
      else if (o.kind === 'laser') hit = Math.abs(ahead) < 1.2 && s.y < 3.4 && Math.abs(s.x - gapAt(o, t)) > 3.9;
      else hit = (o.kind !== 'meteor' || o.fell) && near(s, o, k.r, k.high);
      if (hit && t - hurtAt > 1) {
        o.hit = true;
        hurtAt = t;
        hits++;
        left -= 2;
        s.v *= 0.5;
        s.spin = 6.283;
        s.push = Math.sign(s.x - o.x || 1) * 13;
        s.vy = Math.max(s.vy, 7);
        s.y += 0.1;
        shake(1.5);
        boom(0.9);
        pop(k.text + ' −2', '#ff5a3d', 0.9);
        burst(s.x, s.y + 1.5, -s.d, 26, 15, 1, [0xffffff, 0xffc23d, 0x8a5a34], { fall: 14 });
      }
    }
    if (w.over) return;
    for (const b of bits) {
      if (b.got || Math.abs(b.d - s.d) > 2.6 || Math.abs(b.x - s.x) > 2.2 || Math.abs(b.y - s.y - 1) > 2.9) continue;
      b.got = true;
      cogs++;
      left += 0.2;
      race.p.nitro = Math.min(100, race.p.nitro + 3);
      chime(cogs % 15, 0.14);
      burst(b.x, b.y, -b.d, 5, 7, 0.5, [0xffe23d, 0xffffff], { fall: 3 });
    }
    const tick = Math.ceil(left);
    left -= dt;
    if (Math.ceil(left) < tick) note(left < 10 ? 1200 : 760, 0.05, left < 10 ? 0.22 : 0.07, 'square', left < 10 ? 900 : 700);
    if (s.d < ERA && t > lunge) {
      lunge = t + 4.4;
      roar(1);
      shake(0.5);
    }
    if (left <= 0) finish(false, 'Out of time', 'You got as far as ' + ['the dinosaurs', 'ancient Egypt', 'the knights', 'the Wild West', 'the future', 'the end of time, nearly'][now] + '.', 0, (v) => v + ' s');
    else if (s.d >= END) {
      w.flash = 1;
      for (let i = 0; i < 5; i++) burst(s.x, 6, -s.d - 20, 40, 28, 2, [0xffe23d, 0x35f0ff, 0xff3f9a, 0xffffff]);
      finish(true, 'Just in time', 'All of history with ' + left.toFixed(1) + ' seconds to spare, ' + cogs + ' cogs and ' + hits + (hits === 1 ? ' bump.' : ' bumps.'), Math.round(left * 10) / 10, (v) => v + ' s');
    }
  },
  camera(shot, dt) {
    const f = race.wild.flash || 0;
    const out = follow(shot, dt, { back: 9.4, high: 4.1 + Math.min(3, s.y * 0.16), ahead: 11, look: 2, rate: 6, fov: 70 + (race.boosting ? 9 : 0) + f * 26, up: [0, 1, 0] });
    out.eye[1] = Math.max(1.6, out.eye[1]);
    return out;
  },
  look(w) {
    const e = eraAt(s.d + 40),
      u = clamp((s.d + 40 - e * ERA) / 80, 0, 1);
    const a = eras[Math.max(0, e - 1)],
      b = eras[e];
    const go = (k) => mix(a[k], b[k], u),
      z = (w.flash || 0) * 0.6;
    return {
      kind: 3,
      stars: e > 3 ? (e === 4 ? u : 1) : 0,
      cloud: go('cloud'),
      top: go('top'),
      horizon: go('horizon'),
      glow: go('sun').map((v) => v * 0.6),
      glowDir: [0.4, 0.22, -1],
      fog: go('fog').map((v) => Math.min(1, v + z)),
      fogStart: 120,
      fogEnd: 620,
      sun: [0.5, 0.8, 0.35],
      sunCol: go('sun').map((v) => v * 0.85 + z * 0.5),
      ambient: go('ambient').map((v) => v + z * 0.5),
    };
  },
  draw(w) {
    const t = w.time,
      now = eraAt(s.d);
    for (let e = Math.max(0, now - 1); e < Math.min(6, now + 2); e++) {
      const first = e ? e * ERA : -200,
        last = e === 5 ? END + 700 : (e + 1) * ERA,
        mid = -(first + last) / 2;
      put(box, eras[e].ground, e === 4 ? CHECK : GROUND, 0, -0.62, mid, 1300, 1, last - first);
      put(box, eras[e].road, e === 4 ? GLOSS : GROUND, 0, -0.5, mid, HALF * 2 + 2, 1, last - first);
    }
    for (const c of chunks()) if (c.at > s.d - 60 && c.at < s.d + (c.big ? 640 : 430)) stamp(c);
    for (const r of ramps) {
      if (r.d < s.d - 30 || r.d > s.d + 260) continue;
      const a = Math.atan2(r.h, r.len),
        l = Math.hypot(r.h, r.len),
        c = [0x8a5a34, 0xe6c88a, 0x9a6b3e, 0x8a5a34, 0x35f0ff, 0xd9b04a][eraAt(r.d)];
      put(box, c, eraAt(r.d) === 4 ? GLOSS : WOOD, r.x, r.h / 2 - 0.12, -(r.d + r.len / 2), r.half * 2, 0.3, l, 0, 0, a);
      for (let i = 0; i < 3; i++) for (const k of [-1, 1]) put(box, 0xffe23d, GLOW, r.x + k * 0.75, ((i + 0.6) / 3) * r.h + 0.12, -(r.d + ((i + 0.6) / 3) * r.len), 2.2, 0.1, 0.5, k * 0.6, 0, a);
      for (const k of [-1, 1]) for (const u of [0.45, 0.95]) put(box, 0x6b4426, WOOD, r.x + k * (r.half - 0.3), (u * r.h) / 2, -(r.d + u * r.len), 0.4, u * r.h, 0.4);
    }
    // The ways through.
    for (let e = Math.max(1, now); e < Math.min(6, now + 2); e++) {
      const z = -e * ERA;
      if (-z < s.d - 20) continue;
      for (const [r, c] of [[15, 0xb98a3c], [13.6, 0xffe23d]]) put(hoop, c, r > 14 ? METAL : GLOW, 0, 8, z, r, r, r > 14 ? 12 : 4);
      for (let i = 0; i < 12; i++) put(box, 0xfff3cf, GLOW, Math.sin(i * 0.5236) * 16.6, 8 + Math.cos(i * 0.5236) * 16.6, z, i % 3 ? 0.6 : 1.1, 2.6, 0.8, 0, -i * 0.5236);
      for (let i = 0; i < 40; i++) {
        const u = (i / 40 + t * 0.35) % 1,
          a = i * 2.4 + u * 7;
        glow(Math.cos(a) * 13 * (1 - u), 8 + Math.sin(a) * 13 * (1 - u), z - u * 4, 3.6 * (1 - u) + 1, i % 2 ? 0x9ff0ff : 0xff9af0, 0.42);
      }
      for (const [a, l] of [[t * 7, 12], [t * 1.3, 8]]) put(box, 0xffe23d, GLOW, (Math.sin(a) * l) / 2, 8 + (Math.cos(a) * l) / 2, z, 0.5, l, 0.3, 0, -a);
      for (const k of [-1, 1]) put(gear, 0xb98a3c, METAL, k * 17, 1, z, 5, 5, 2, 0, k * t);
    }
    for (const b of bits) {
      if (b.got || b.d < s.d - 6 || b.d > s.d + 170) continue;
      put(gear, 0xffd22e, METAL, b.x, b.y, -b.d, 0.95, 0.95, 0.4, t * 3 + b.d);
      glow(b.x, b.y, -b.d, 2.2, 0xffd23d, 0.4);
    }
    for (const o of things) {
      const ahead = o.d - s.d;
      if (ahead < -30 || ahead > 330) continue;
      const z = -o.d,
        k = kinds[o.kind];
      const bob = Math.abs(Math.sin(t * 8 + o.seed));
      if (o.kind === 'longneck') {
        const sway = Math.sin(t * 1.6 + o.seed);
        stamp(parts.longneck(), model(o.x, sway * 0.4, z, 1, 1, 1, sway * 0.03));
        for (const f of feet(o, t)) {
          const at = kit(model(f.x, f.y, -f.d));
          at(tube, 0x6f8fb0, GLOSS, 0, 7.4 - f.y * 0.3, 0, 1.9, 14 - f.y * 0.6, 1.9);
          at(tube, 0x5f7f9f, GLOSS, 0, 0.9, 0, 2.3, 1.8, 2.3);
          for (let i = -1; i <= 1; i++) at(ball, 0xf6ead0, GLOSS, i * 1.1, 0.5, 2, 0.5, 0.6, 0.5);
          shade(f.x, 0.06, -f.d, 4.2, 0.5);
        }
      } else if (o.kind === 'trike') {
        stamp(parts.trike(), model(o.x, bob * 0.35, z, 1.15, 1.15, 1.15, 0, 0, bob * 0.08));
        for (let i = 0; i < 4; i++) put(tube, 0xa0622f, GLOSS, o.x + (i % 2 ? 1.4 : -1.4), 0.9, z + (i < 2 ? 0.6 : -4) + Math.sin(t * 9 + i * 1.6) * 0.8, 0.6, 2, 0.6, 0, 0, Math.sin(t * 9 + i * 1.6) * 0.5);
        shade(o.x, 0.06, z, 5);
      } else if (o.kind === 'meteor') {
        const u = clamp((o.t || 0) / 1.25, 0, 1);
        const e = eraAt(o.d);
        if (!o.fell) {
          if (!o.t) continue;
          put(hoop, 0xff3b1c, GLOW, o.x, 0.15, z, 4.6, 4.6, 2, 0, 0, Math.PI / 2);
          put(hoop, 0xffe23d, GLOW, o.x, 0.17, z, 4.6 * (1 - u), 4.6 * (1 - u), 2, 0, 0, Math.PI / 2);
          const h = (1 - u) * 90,
            bx = o.x + (1 - u) * 34;
          put(rock, e === 5 ? 0xd9b04a : 0x4a3a3a, GROUND, bx, h + 1.5, z - h * 0.3, 2.5, 2.5, 2.5, t * 6, t * 4);
          for (let i = 0; i < 6; i++) glow(bx + i * 1.6, h + 2 + i * 3.4, z - h * 0.3 - i, 7 - i * 0.8, i < 2 ? 0xffe23d : 0xff5a1c, 0.75 - i * 0.1);
        } else {
          boulder(kit(model(0, 0, 0)), o.x, 1, z, 2.3, e === 5 ? 0xd9b04a : 0x4a3a3a, o.seed);
          for (let i = 0; i < 4; i++) glow(o.x + Math.sin(t * 9 + i * 2), 1.4 + i * 0.8, z, 3 - i * 0.4, i % 2 ? 0xffe23d : 0xff5a1c, 0.6);
        }
      } else if (o.kind === 'stone') {
        const m = kit(mul(model(o.x, 3.6, z), model(0, 0, 0, 1, 1, 1, 0, 0, t * 4)));
        m(rock, 0xb98a4a, BRICK, 0, 0, 0, 3.6);
        for (let i = 0; i < 3; i++) m(hoop, 0x8a6434, BRICK, 0, 0, 0, 3.55, 3.55, 2.4, i * 1.047);
        shade(o.x, 0.06, z, 6, 0.6);
        glow(o.x, 0.6, z + 3, 6, 0xe6c88a, 0.3, true);
      } else if (o.kind === 'mummy') {
        stamp(parts.mummy(), model(o.x, 0, z, 1.25, 1.25, 1.25, Math.cos(t * 0.7 + o.seed) > 0 ? 0.6 : -0.6, Math.sin(t * 4 + o.seed) * 0.13));
        shade(o.x, 0.06, z, 2.4);
      } else if (o.kind === 'knight') {
        stamp(parts.knight(), model(o.x, bob * 0.5, z, 1.2, 1.2, 1.2, 0, 0, bob * 0.09));
        for (let i = 0; i < 4; i++) put(tube, 0x4a3428, GLOSS, o.x + (i % 2 ? 0.75 : -0.75), 1.1, z + (i < 2 ? 1.6 : -2.2) + Math.sin(t * 12 + i * 1.6) * 0.8, 0.24, 2.4, 0.24, 0, 0, Math.sin(t * 12 + i * 1.6) * 0.7);
        shade(o.x, 0.06, z, 4);
      } else if (o.kind === 'fire') {
        put(box, 0x2a1a16, GROUND, o.x, 0.03, z, 9.4, 0.05, 23);
        for (let i = 0; i < 26; i++) {
          const u = (t * 1.7 + i * 0.37) % 1,
            a = i * 2.4;
          glow(o.x + Math.sin(a) * 4.2, 0.6 + u * 4.6, z + ((i % 13) - 6) * 1.8, 3.6 * (1 - u * 0.6), u < 0.35 ? 0xffe23d : 0xff4a14, 0.8 * (1 - u));
        }
      } else if (o.kind === 'coach') {
        stamp(parts.coach(), model(o.x, bob * 0.16, z, 1.15, 1.15, 1.15, 0, Math.sin(t * 7) * 0.02));
        for (let i = 0; i < 8; i++) put(tube, 0x5a3420, GLOSS, o.x + (i % 2 ? 1.1 : -1.1) + (i % 4 < 2 ? 0.3 : -0.3), 0.95, z + (i < 4 ? 4.2 : 1.8) + Math.sin(t * 13 + i * 1.3) * 0.7, 0.2, 2, 0.2, 0, 0, Math.sin(t * 13 + i * 1.3) * 0.7);
        shade(o.x, 0.06, z, 6);
      } else if (o.kind === 'weed') {
        const at = kit(model(o.x, 1.7 + Math.abs(Math.sin(t * 4 + o.seed)) * 1.4, z, 1.7, 1.7, 1.7, 0, -t * 5, t));
        for (let i = 0; i < 7; i++) at(hoop, i % 2 ? 0xa8854a : 0x8a6a3a, WOOD, 0, 0, 0, 1 - (i % 3) * 0.13, 1 - (i % 3) * 0.13, 0.9, i * 0.9, i);
        shade(o.x, 0.06, z, 2.4);
      } else if (o.kind === 'barrel') {
        if (o.hit) continue;
        for (const [x, y] of [[-1, 0], [1, 0], [0, 1.9]]) {
          put(tube, 0xc8323c, WOOD, o.x + x, y + 1, z, 0.9, 1.9, 0.9);
          for (const e of [0.4, 1.6]) put(tube, 0x3a3440, METAL, o.x + x, y + e, z, 0.95, 0.16, 0.95);
        }
        put(tube, 0xf6ead0, CLOTH, o.x, 4.2, z, 0.07, 0.9, 0.07, 0, 0.3);
        glow(o.x - 0.2, 4.7, z, 1.2 + Math.random(), 0xffe23d, 0.9);
      } else if (o.kind === 'train') {
        put(box, 0x6b4426, WOOD, 0, 0.05, z, 700, 0.1, 5);
        for (const e of [-1.3, 1.3]) put(box, 0xaab4c4, METAL, 0, 0.2, z + e, 700, 0.25, 0.25);
        const go = ((t * 20 + 60) % 340) - 60;
        stamp(parts.engine(), model(go, 0, z));
        for (let i = 0; i < 20; i++) stamp(parts.car(), model(go - 11.8 - i * 12.8, 0, z));
        for (let i = 0; i < 9; i++) glow(go + 4.4 - i * 4.5, 9 + i * 1.7, z, 5 + i * 1.6, 0xf4f0ea, 0.6 - i * 0.06, true);
      } else if (o.kind === 'hover') {
        stamp(parts.hover(), model(o.x, Math.sin(t * 5 + o.seed) * 0.2, z, 1.2, 1.2, 1.2, 0, Math.sin(t * 2 + o.seed) * 0.12));
        glow(o.x, 0.5, z, 5, 0x35f0ff, 0.5);
        for (const e of [-1, 1]) glow(o.x + e, 1.9, z + 3.8, 2.4, 0xffffff, 0.7);
      } else if (o.kind === 'laser') {
        const g = gapAt(o, t);
        for (const e of [-1, 1]) {
          put(box, 0x8a97a8, METAL, e * (HALF + 0.6), 2.2, z, 1, 4.4, 1);
          const from = e * HALF,
            to = g + e * 4.3;
          put(ball, 0x3a3f7a, METAL, to, 1.8, z, 0.4, 1.5, 0.4);
          for (const y of [0.7, 1.8, 2.9]) {
            put(box, 0xff2d5a, GLOW, (from + to) / 2, y, z, Math.abs(from - to), 0.18, 0.18);
            glow(to, y, z, 1.6, 0xff2d5a, 0.8);
          }
        }
      } else if (o.kind === 'pendulum') {
        beam(0xf0c04c, METAL, [0, 46, z], [o.x, 4.4, z], 0.3);
        put(tube, 0xf0c04c, METAL, o.x, 3.9, z, 3.4, 1, 3.4, 0, 0, Math.PI / 2);
        put(tube, 0xd8323c, GLOSS, o.x, 3.9, z, 2.2, 1.2, 2.2, 0, 0, Math.PI / 2);
        put(gear, 0xb98a3c, METAL, 0, 46, z, 6, 6, 2, 0, t);
        for (const e of [-1, 1]) beam(0x6b4426, WOOD, [0, 46, z], [e * 15, 0, z], 0.7);
        shade(o.x, 0.06, z, 5, 0.6);
      }
      if (k.toward && ahead > 60 && ahead < 150) glow(o.x, 0.4, z - 4, 5, eras[eraAt(o.d)].ground, 0.25, true);
    }
    this.weather(t, now);
    const year = this.year();
    hud({ score: Math.max(0, left).toFixed(1), label: year, bar: clamp(s.d / END, 0, 1), barLabel: cogs + ' cogs · ' + Math.max(0, Math.round(END - s.d)) + ' m to go' });
  },
  weather(t, now) {
    const inEra = s.d - now * ERA;
    if (now === 0) {
      // Something large has noticed the bike.
      const bite = clamp(1 - Math.abs(lunge - t - 3.7) / 0.7, 0, 1),
        x = 19 - bite * 5,
        d = s.d + 27 + Math.sin(t * 0.7) * 6,
        run = t * 9;
      if (inEra < ERA - 60) {
        stamp(parts.rex(), model(x, Math.abs(Math.sin(run)) * 0.8, -d, 1, 1, 1, Math.PI + 0.35 + bite * 0.6, 0, bite * 0.16));
        for (const k of [-1, 1]) {
          const q = Math.sin(run) * k,
            at = kit(model(x + k * 2, 0, -d));
          limb(at, 0x4f9a4a, GLOSS, [0, 8.4, 0], [0, 4.4, -2.4 * q + 1], 1.8, 0.9, 4);
          limb(at, 0x4f9a4a, GLOSS, [0, 4.4, -2.4 * q + 1], [0, 0.7 + Math.max(0, -q) * 2, -4 * q], 0.8, 0.6, 4);
          at(ball, 0x4f9a4a, GLOSS, 0, 0.5 + Math.max(0, -q) * 2, -4 * q - 1, 1, 0.5, 1.8);
        }
        shade(x, 0.06, -d, 9);
      }
      for (let i = 0; i < 5; i++) {
        // Pterodactyls.
        const a = t * 0.35 + i * 1.3,
          px = Math.cos(a) * (30 + i * 9),
          pz = -s.d - 90 + Math.sin(a) * 40,
          g = kit(model(px, 32 + i * 5 + Math.sin(t + i) * 3, pz, 1.7, 1.7, 1.7, -a)),
          flap = Math.sin(t * 4 + i) * 0.4;
        g(ball, 0x8a5a7a, GLOSS, 0, 0, 0, 0.7, 0.6, 2);
        g(cone, 0xf0b46a, GLOSS, 0, 0.4, -2, 0.35, 2.6, 0.35, 0, 0, -1.7);
        g(cone, 0xd8502f, GLOSS, 0, 0.6, -2, 0.3, 1.8, 0.3, 0, 0, 1);
        for (const k of [-1, 1]) g(wedge, 0xb07a9a, MATTE, 0, 0, 0, 2.8, 6, 0.12, 0, -k * (1.57 + flap), 0);
      }
      for (let i = 0; i < 26; i++) glow(s.x + ((i * 37) % 70) - 35, (i * 3.7 + t * 2) % 26, -s.d - ((i * 23 + t * 8) % 110), 0.55, 0xff8a2c, 0.9);
    } else if (now === 2) {
      // The dragon stays just ahead and sets things alight.
      const x = Math.sin(t * 0.5) * 16,
        y = 25 + Math.sin(t * 1.2) * 3,
        z = -s.d - 64,
        flap = Math.sin(t * 5) * 0.55;
      const m = model(x, y, z, 1.25, 1.25, 1.25, Math.sin(t * 0.5) * -0.3, Math.cos(t * 0.5) * -0.2),
        g = kit(m);
      stamp(parts.dragon(), m);
      for (const k of [-1, 1]) for (let i = 0; i < 4; i++) g(wedge, i % 2 ? 0xe8584a : 0xc83a44, CLOTH, k * 2, 1, 2 - i * 1.7, 4.4, 17 - i * 2.2, 0.2, 0, -k * (1.35 + flap - i * 0.05), k * 0.16 * i);
      const target = things.find((o) => o.kind === 'fire' && o.d > s.d + 30 && o.d < s.d + 130);
      if (target)
        for (let i = 0; i < 18; i++) {
          const u = (i / 18 + t * 2) % 1,
            q = mix([x, y + 5, z + 19], [target.x, 1, -target.d], u);
          glow(...q, 2 + u * 6, u < 0.4 ? 0xffe23d : 0xff4a14, 0.7);
        }
    } else if (now === 4) {
      for (let i = 0; i < 16; i++) {
        const lane = (i % 4) * 12 - 18,
          dir = i % 2 ? 1 : -1,
          z = -s.d - 200 + ((((i * 53 + dir * t * 40) % 260) + 260) % 260);
        stamp(parts.hover(), model(lane + 0, 20 + (i % 4) * 7, z, 1.5, 1.5, 1.5, dir > 0 ? 0 : Math.PI));
        glow(lane, 20 + (i % 4) * 7, z - dir * 5, 5, dir > 0 ? 0xff3f9a : 0x35f0ff, 0.6);
      }
      for (let i = 0; i < 60; i++) {
        const y = 24 - ((i * 7.3 + t * 34) % 25);
        put(box, 0x9ab8ff, GLOW, s.x + ((i * 31) % 60) - 30, y, -s.d - ((i * 17) % 60), 0.04, 1.5, 0.04);
      }
    } else if (now === 5) {
      for (let i = 0; i < 26; i++) {
        const x = (i % 2 ? 1 : -1) * (15 + ((i * 29) % 60)),
          z = -s.d - ((((i * 61 - s.d) % 300) + 300) % 300),
          y = 12 + ((i * 17) % 50) + Math.sin(t + i) * 3;
        put(gear, i % 3 ? 0xd9b04a : 0x9ff0ff, i % 3 ? METAL : GLOW, x, y, z, 2 + (i % 5), 2 + (i % 5), 1, t * 0.4 + i, t * (i % 2 ? 1 : -1));
      }
      if (inEra > 200) glow(0, 44, -END - 90, 120, 0xffd98a, 0.35);
    } else for (let i = 0; i < 14; i++) glow(s.x + ((i * 37) % 80) - 40, 1.5 + (i % 4), -s.d - ((i * 23 - t * 14 + 9000) % 120), 11, eras[now].edge, 0.15, true);
    if (!s.air && Math.random() < 0.7) spark(s.x + Math.random() - 0.5, s.y + 0.3, -s.d + 1.6, (Math.random() - 0.5) * 4, 2, 9, 0.6, 0.8, now === 4 ? 0x35f0ff : eras[now].edge, { smoke: now !== 4, fall: 2, grow: 1 });
  },
  year() {
    const e = eraAt(s.d);
    const u = clamp((s.d - e * ERA) / ERA, 0, 1);
    if (e === 5) return 'the end of time';
    const y = e === 0 ? -(10 ** lerp(8, 6.8, u)) : lerp(eras[e].year, eras[e].year + [0, 900, 240, 40, 300][e], u);
    return Math.abs(Math.round(y)).toLocaleString('en').replace(/^(\d),(\d{3})$/, '$1$2') + (y < 0 ? ' BC' : '');
  },
};
if (__TEST__)
  (window.wildPilots ??= {}).clock = () => {
    const t = race.wild.time;
    let want = 0,
      worst = 1e9;
    for (let x = -10; x <= 10; x += 1) {
      let cost = Math.abs(x - s.x) * 0.12;
      for (const o of things) {
        const k = kinds[o.kind],
          a = o.d - s.d,
          at = a / (s.v + (k.toward || 0));
        if (a < -3 || at > 1.5 || o.hit) continue;
        const near = 3 / (0.4 + at);
        if (o.kind === 'laser') cost += Math.max(0, Math.abs(x - gapAt(o, t + at)) - 2.4) * near;
        else if (o.kind === 'fire') cost += Math.abs(x - o.x) < 5.8 ? 4 * near : 0;
        else if (o.kind === 'longneck') cost += Math.min(...feet(o, t).map((f) => Math.abs(f.x - x))) < 3.4 ? 3 * near : 0;
        else if (k.r) cost += Math.abs((o.kind === 'pendulum' ? Math.sin((t + at) * 1.35 + o.seed) * 10 : o.x) - x) < k.r + 1.2 ? 4 * near : 0;
      }
      for (const b of bits) if (!b.got && b.d > s.d && b.d < s.d + 45 && Math.abs(b.x - x) < 1.2) cost -= 0.35;
      if (cost < worst) ((worst = cost), (want = x));
    }
    return clamp((want - s.x) * 0.4 - s.yaw * 0.8, -1, 1);
  };

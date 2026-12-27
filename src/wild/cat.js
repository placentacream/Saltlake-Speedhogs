import { clamp, lerp, model, mul, perspective, view } from '../math.js';
import { race } from '../state.js';
import { canvas } from '../render/context.js';
import { BRICK, CHECK, CLOTH, FUR, GLOSS, GLOW, GROUND, LEAF, MATTE, METAL, RUG, WOOD } from './gfx.js';
import { add, bake, ball, beam, box, cone, drawSky, flush, glow, hoop, hue, inset, kit, once, pin, put, setUp, shade, stamp, star, tube, wedge } from './gfx.js';
import { boom, chime, hiss, meow, note, roar } from './sound.js';
import { burst, finish, hud, pop, shake, spark } from './core.js';
import { dice, drive, follow, near } from './pilot.js';

// The bike is a few centimetres tall, and the cat has noticed. One metre here
// is about two centimetres of kitchen floor.
const HOLE = 1960,
  HALF = 17,
  ROOMS = [0, 520, 1010, 1480];
const ginger = 0xe88a34;
let s, gap, paw, nextPaw, lives, yarn, things, train, vacuum, dominoes, startled, crumbs, said, hurtAt, swipes, tumble;

// ---- The cat ---------------------------------------------------------------
// One unit is about the height of its knee. It faces -z, up the hall.
function drawCat(m, t, { run = 1, lunge = 0, dazed = 0 }) {
  const at = kit(m),
    beat = t * 9 * run,
    bob = Math.sin(beat * 2) * 0.07 * run;
  at(ball, ginger, FUR, 0, 1.75 + bob, 0.95, 0.68, 0.7, 0.9);
  at(ball, ginger, FUR, 0, 1.8 + bob, 0.1, 0.62, 0.66, 1.15);
  at(ball, ginger, FUR, 0, 1.85 - bob, -0.75, 0.66, 0.74, 0.72);
  at(ball, 0xfff3e2, FUR, 0, 1.55 - bob, -0.95, 0.46, 0.52, 0.52);
  // Legs swing in diagonal pairs.
  for (const [x, z, phase] of [[-0.4, -0.85, 0], [0.4, -0.85, 0.7], [-0.44, 1.2, 3.3], [0.44, 1.2, 4]]) {
    const a = Math.sin(beat + phase) * 0.85 * run,
      lift = Math.max(0, Math.cos(beat + phase)) * 0.4 * run,
      fz = z - Math.sin(a) * 1.05,
      fy = 0.16 + lift;
    const w = (px, py, pz) => [0, 1, 2].map((k) => m[k] * px + m[4 + k] * py + m[8 + k] * pz + m[12 + k]);
    const size = Math.hypot(m[0], m[1], m[2]),
      knee = [x * 1.08, 0.95 + lift * 0.5, z + (z > 0 ? 0.32 : -0.12) - Math.sin(a) * 0.4];
    beam(ginger, FUR, w(x, 1.6, z), w(...knee), 0.27 * size);
    at(ball, ginger, FUR, ...knee, 0.26);
    beam(ginger, FUR, w(...knee), w(x, fy, fz), 0.17 * size);
    at(ball, 0xfff3e2, FUR, x, fy, fz - 0.12, 0.24, 0.17, 0.33);
    for (const j of [-1, 0, 1]) at(ball, 0xfff3e2, FUR, x + j * 0.13, fy - 0.02, fz - 0.4, 0.09, 0.1, 0.12);
  }
  // Tail, held high and lashing.
  for (let i = 0; i < 13; i++) {
    const u = i / 12;
    at(ball, i > 10 ? 0xfff3e2 : ginger, FUR, Math.sin(t * 5 + u * 3.4) * u * 0.7, 2 + Math.sin(u * 2.1) * 1.7, 1.65 + u * 1.25, 0.2 - u * 0.05, 0.2, 0.2);
  }
  // Head, reaching forward as it closes in.
  const h = mul(m, model(Math.sin(t * 2.3) * 0.1, 2.5 + bob + lunge * 0.05, -1.55 - lunge * 0.5, 1, 1, 1, dazed ? Math.sin(t * 9) * 0.5 : Math.sin(t * 1.7) * 0.09, dazed ? Math.sin(t * 7) * 0.3 : 0, -0.1)),
    f = kit(h);
  f(ball, ginger, FUR, 0, 0, 0, 0.78, 0.68, 0.66);
  for (const k of [-1, 1]) {
    f(ball, ginger, FUR, k * 0.42, -0.14, -0.2, 0.4, 0.36, 0.4);
    f(cone, ginger, FUR, k * 0.45, 0.42, 0.05, 0.27, 0.66, 0.16, 0, -k * 0.24);
    f(cone, 0xff9fae, MATTE, k * 0.45, 0.45, -0.05, 0.16, 0.46, 0.09, 0, -k * 0.24);
    // Eyes: whites, a green iris and a slit that widens before a pounce.
    f(ball, 0x1a1420, GLOSS, k * 0.3, 0.13, -0.5, 0.225, 0.235, 0.17);
    f(ball, dazed ? 0xfff6c8 : 0xb6f23c, GLOW, k * 0.3, 0.13, -0.545, 0.195, 0.205, 0.15);
    f(ball, 0x0a0710, GLOSS, k * 0.295, 0.13, -0.66, 0.045 + lunge * 0.08, 0.17, 0.05);
    f(ball, 0xffffff, GLOW, k * 0.295 + 0.06, 0.21, -0.7, 0.03);
    f(ball, 0xfff3e2, FUR, k * 0.15, -0.2, -0.6, 0.2, 0.15, 0.17);
    for (const j of [-1, 0, 1]) f(box, 0xffffff, GLOW, k * 0.72, -0.18 + j * 0.09, -0.55, 0.85, 0.012, 0.012, k * 0.25, k * j * 0.16);
    f(cone, 0xffffff, GLOSS, k * 0.13, -0.34, -0.62, 0.045, 0.2 + lunge * 0.05, 0.045, 0, 0, Math.PI);
    f(box, 0x7d3f16, FUR, k * 0.2, 0.5, -0.4, 0.07, 0.22, 0.06, 0, k * 0.3, 0.7);
  }
  f(ball, 0x5a1420, GLOSS, 0, -0.36, -0.5, 0.17, 0.05 + lunge * 0.16, 0.14);
  f(ball, 0xff7d92, GLOSS, 0, -0.05, -0.76, 0.095, 0.065, 0.07);
  // A collar with a bell and a name tag.
  at(hoop, 0xd8203c, CLOTH, 0, 2.1 + bob, -1.12, 0.6, 0.6, 1.6, 0, 0, 0.7);
  at(ball, 0xffcf3a, METAL, 0, 1.55 + bob, -1.62, 0.17);
}
function drawPaw(x, y, z, open) {
  const at = kit(model(x, y, z, 1, 1, 1));
  at(tube, ginger, FUR, 0, 13.5, 6, 2.5, 25, 2.5, 0, 0, 0.42);
  at(ball, 0xfff3e2, FUR, 0, 1.9, 0, 3.7, 2.1, 4.2);
  for (const i of [-1.5, -0.5, 0.5, 1.5]) {
    at(ball, 0xfff3e2, FUR, i * 1.75, 1.35, -3.6 + Math.abs(i) * 0.5, 1.05, 1.3, 1.5);
    at(cone, 0xf2efe6, GLOSS, i * 1.75, 0.9, -4.7 + Math.abs(i) * 0.5, 0.22, 1.9 * open, 0.22, 0, 0, -1.9);
    at(ball, 0xff9fae, MATTE, i * 1.6, 0.35, -3.4 + Math.abs(i) * 0.5, 0.6, 0.35, 0.7);
  }
}

// ---- The house -------------------------------------------------------------
const props = {
  apple: once(() =>
    bake(() => {
      put(ball, 0xd8232f, GLOSS, 0, 2.3, 0, 2.5, 2.3, 2.5);
      put(ball, 0xe85a34, GLOSS, 0.5, 2.9, 0.7, 1.9, 1.75, 1.8);
      put(tube, 0x5b3a1c, WOOD, 0, 4.8, 0, 0.13, 1.3, 0.13, 0, 0.2);
      put(ball, 0x4c9b2f, LEAF, 0.8, 5, 0, 0.9, 0.12, 0.45, 0.4, 0.3);
    })
  ),
  can: once(() =>
    bake(() => {
      put(tube, 0xd4232b, GLOSS, 0, 3.4, 0, 2.2, 6, 2.2);
      put(tube, 0xf7f0dc, GLOSS, 0, 3.5, 0, 2.23, 2.2, 2.23);
      put(star, 0xffc22e, GLOW, 0, 3.5, 2.24, 0.8, 0.8, 0.05);
      for (const y of [0.4, 6.4]) put(tube, 0xd5dbe0, METAL, 0, y, 0, 2.3, 0.35, 2.3);
      put(tube, 0xa9b2ba, METAL, 0, 6.5, 0, 1.95, 0.2, 1.95);
      put(hoop, 0xd5dbe0, METAL, 0, 6.75, 0.5, 0.6, 0.6, 0.6, 0, 0, 1.4);
    })
  ),
  duck: once(() =>
    bake(() => {
      put(ball, 0xffd21f, GLOSS, 0, 2, 0.3, 2.3, 1.9, 2.9);
      put(ball, 0xffd21f, GLOSS, 0, 4.4, -1.5, 1.55);
      put(cone, 0xffd21f, GLOSS, 0, 2.4, 2.5, 1, 2, 0.8, 0, 0, 0.9);
      put(ball, 0xff7a1c, GLOSS, 0, 4.1, -3, 0.8, 0.28, 0.75);
      for (const k of [-1, 1]) {
        put(ball, 0x15101c, GLOSS, k * 0.75, 4.9, -2.65, 0.26);
        put(ball, 0xffc400, GLOSS, k * 2, 2.3, 0.6, 0.5, 1, 1.5);
      }
    })
  ),
  mug: once(() =>
    bake(() => {
      put(tube, 0x2f8f9d, GLOSS, 0, 3, 0, 2.7, 6, 2.7);
      put(tube, 0x3b1d10, GLOSS, 0, 6.02, 0, 2.35, 0.05, 2.35);
      put(hoop, 0x2f8f9d, GLOSS, 0, 6, 0, 2.6, 2.6, 2.6, 0, 0, 1.57);
      put(hoop, 0x2f8f9d, GLOSS, 3, 3.1, 0, 1.6, 1.8, 4);
      put(tube, 0xf6efdf, GLOSS, 0, 3, 0, 2.73, 0.5, 2.73);
      put(tube, 0xf6efdf, GLOSS, 0, 4, 0, 2.73, 0.2, 2.73);
    })
  ),
  block: once(() =>
    bake(() => {
      put(box, 0xf0d3a0, WOOD, 0, 2.5, 0, 5, 5, 5);
      for (const [x, z, a] of [[0, 2.5, 0], [0, -2.5, Math.PI], [2.5, 0, Math.PI / 2], [-2.5, 0, -Math.PI / 2]]) {
        for (const [bx, by, bw, bh] of [[0, 2.05, 4.6, 0.35], [0, -2.05, 4.6, 0.35], [2.1, 0, 0.35, 4.4], [-2.1, 0, 0.35, 4.4]])
          add(box, mul(model(x, 2.5, z, 1, 1, 1, a), model(bx, by, 0.05, bw, bh, 0.12)), 0xe5323e, GLOSS);
        const l = mul(model(x, 2.5, z, 1, 1, 1, a), model(0, 0, 0.08));
        add(box, mul(l, model(-0.65, 0, 0, 0.5, 2.9, 0.15, 0, -0.38)), 0x2c62c9, GLOSS);
        add(box, mul(l, model(0.65, 0, 0, 0.5, 2.9, 0.15, 0, 0.38)), 0x2c62c9, GLOSS);
        add(box, mul(l, model(0, -0.4, 0, 1.3, 0.42, 0.15)), 0x2c62c9, GLOSS);
      }
    })
  ),
  shoe: once(() =>
    bake(() => {
      put(box, 0xf4f1ea, GLOSS, 0, 0.7, 0, 5.6, 1.4, 14);
      put(ball, 0xf4f1ea, GLOSS, 0, 0.75, -7, 2.8, 0.75, 2.3);
      put(ball, 0x25408f, CLOTH, 0, 2.4, -5.4, 2.7, 2.1, 3.8);
      put(box, 0x25408f, CLOTH, 0, 3.6, 2.6, 5, 4.6, 8.4);
      put(tube, 0x171222, MATTE, 0, 5.95, 3, 2.1, 0.1, 3.5);
      put(ball, 0xf4f1ea, GLOSS, 0, 1.7, -8.2, 2.2, 1.2, 1.3);
      for (let i = 0; i < 5; i++) put(box, 0xffffff, MATTE, 0, 4.3 + i * 0.36, -3.4 + i * 1.05, 3, 0.25, 0.42, 0, i % 2 ? 0.14 : -0.14);
      for (const k of [-1, 1]) put(star, 0xffffff, GLOSS, k * 2.55, 3.8, 3, 1, 1, 0.2, 1.57);
    })
  ),
  book: once(() =>
    bake(() => {
      put(box, 0xffffff, MATTE, 0, 0.5, 0, 11.4, 0.75, 15.4);
      put(box, 0x8c2336, GLOSS, 0, 0.06, 0, 12, 0.13, 16);
      put(box, 0x8c2336, GLOSS, 0, 0.94, 0, 12, 0.13, 16);
      put(box, 0xffcf63, METAL, 0, 1.02, 3.5, 7, 0.04, 0.6);
      put(star, 0xffcf63, METAL, 0, 1.02, -2, 2, 2, 0.05, 0, 0, 1.57);
    })
  ),
  slipper: once(() =>
    bake(() => {
      put(box, 0xb18a5d, CLOTH, 0, 0.4, 0, 6, 0.8, 15);
      put(ball, 0xff8fb8, FUR, 0, 1.6, -4.2, 3.3, 2.7, 4.6);
      for (const k of [-1, 1]) {
        put(ball, 0xff8fb8, FUR, k * 1.3, 5, -4.8, 0.6, 2.3, 0.5, 0, -k * 0.2);
        put(ball, 0x18121e, GLOSS, k * 1.1, 2.7, -8, 0.32);
      }
      put(ball, 0xffffff, FUR, 0, 1.9, -8.6, 0.8, 0.6, 0.6);
    })
  ),
};
const solid = { apple: 2.6, can: 2.5, duck: 2.8, mug: 3, block: 3.4, shoe: 3.6, slipper: 3.6 };

function chair(x, z, turn, color) {
  const at = kit(model(x, 0, z, 1, 1, 1, turn));
  for (const a of [-9, 9]) for (const b of [-9, 9]) {
    at(tube, color, WOOD, a, 11, b, 1.1, 22, 1.1);
    at(tube, 0x33251c, MATTE, a, 0.4, b, 1.35, 0.8, 1.35);
  }
  for (const b of [-9, 9]) at(tube, color, WOOD, 0, 7, b, 0.55, 18, 0.55, 0, Math.PI / 2);
  at(box, color, WOOD, 0, 22.5, 0, 22, 1.6, 22);
  at(box, 0xc8434b, CLOTH, 0, 24, 0, 20, 1.6, 20);
  for (const a of [-9, 9]) at(tube, color, WOOD, a, 37, 9.5, 1, 28, 1);
  for (const y of [32, 40, 49]) at(box, color, WOOD, 0, y, 9.5, 18, 3.5, 0.9);
}
function kitchen(from) {
  put(box, 0x8fbfae, CHECK, 0, -0.5, -260, 330, 1, 540);
  // Cupboards down the left, with the oven and the fridge among them.
  for (let i = 0; i < 9; i++) {
    const z = -30 - i * 60;
    if (i === 3) {
      put(box, 0xe9ecef, GLOSS, -86, 42, z, 72, 84, 58);
      put(box, 0x1a1a22, GLOSS, -49.5, 34, z, 1.4, 34, 46);
      put(box, 0xffa63a, GLOW, -49, 33, z, 1.2, 26, 38);
      put(tube, 0xc9d0d6, METAL, -47, 55, z, 0.9, 46, 0.9, 0, 0, Math.PI / 2);
      for (let k = 0; k < 5; k++) put(tube, 0x2c2c34, GLOSS, -49, 70, z - 18 + k * 9, 2.4, 1.6, 2.4, 0, Math.PI / 2);
    } else if (i === 6) {
      put(box, 0xd8e6ea, GLOSS, -90, 90, z, 80, 180, 58);
      put(box, 0x9fb2ba, GLOSS, -49.5, 70, z, 0.8, 1.2, 58);
      for (const y of [48, 100]) put(tube, 0xc9d0d6, METAL, -47.5, y, z + 22, 1, 30, 1);
      for (let k = 0; k < 5; k++) put(box, [0xff5a5a, 0xffd23d, 0x4db6ff, 0x7ddc6a, 0xff9ac8][k], GLOSS, -49.4, 92 + (k * 7) % 25, z - 16 + k * 8, 0.8, 7, 5.5, 0, 0, 0.2 * (k % 3) - 0.2);
    } else {
      put(box, 0x4f7f8c, WOOD, -86, 44, z, 70, 74, 59);
      put(box, 0x2b2320, MATTE, -84, 3.5, z, 66, 7, 60);
      for (const k of [-1, 1]) {
        put(box, 0x5f95a3, WOOD, -50.6, 38, z + k * 14.5, 1.4, 56, 27);
        put(box, 0x4f7f8c, WOOD, -49.8, 38, z + k * 14.5, 0.5, 44, 17);
        put(ball, 0xf0c04c, METAL, -48.6, 46, z + k * 4, 1.3);
      }
      put(box, 0x5f95a3, WOOD, -50.6, 74, z, 1.4, 11, 56);
      put(tube, 0xf0c04c, METAL, -48.4, 74, z, 0.6, 14, 0.6, 0, 0, Math.PI / 2);
    }
    put(box, 0xe4d9c8, GLOSS, -84, 82.5, z, 78, 3, 61);
  }
  // The table and its chairs.
  for (const z of [-150, -330]) for (const x of [32, 100]) {
    put(tube, 0xb27a45, WOOD, x, 32, z, 3, 64, 3);
    put(ball, 0xb27a45, WOOD, x, 10, z, 4.2, 3.4, 4.2);
    put(ball, 0xb27a45, WOOD, x, 54, z, 4.6, 3, 4.6);
  }
  put(box, 0xc08a52, WOOD, 66, 66, -240, 96, 4, 210);
  put(box, 0xf3efe6, CLOTH, 66, 60, -240, 99, 15, 122);
  chair(46, -92, 0.2, 0xb27a45);
  chair(48, -400, 3.3, 0xb27a45);
  chair(26, -245, -1.45, 0xb27a45);
  // Skirting and wall opposite.
  put(box, 0xf2e2bd, MATTE, 162, 90, -260, 4, 180, 560);
  put(box, 0xffffff, GLOSS, 159, 7, -260, 3, 14, 560);
  // The cat's own corner.
  put(tube, 0x3f7fd0, GLOSS, 30, 2, -44, 8.4, 4, 8.4);
  put(tube, 0x7a4a26, GLOSS, 30, 4, -44, 7.4, 0.3, 7.4);
  for (let i = 0; i < 24; i++) put(ball, 0x9b6234, MATTE, 30 + Math.cos(i * 2.4) * (i % 6), 4.4, -44 + Math.sin(i * 2.4) * (i % 6), 0.8, 0.6, 0.8);
  for (let i = 0; i < 3; i++) put(ball, 0xffffff, GLOW, 30 + (i - 1) * 3, 2, -35.6, 0.8);
  // Spilled breakfast.
  for (let i = 0; i < 90; i++) {
    const a = from(-HALF, HALF),
      z = -from(150, 330);
    put(hoop, hue(from(), 0.6, 0.9), MATTE, a, 0.4, z, 0.8, 0.8, 3, 0, 0, 1.4 + from(0, 0.3));
  }
  put(box, 0xf0b429, GLOSS, -30, 3.6, -250, 18, 7, 30, 0.6);
  put(box, 0xd8232f, GLOSS, -30, 3.7, -250, 12, 7.1, 14, 0.6);
  put(tube, 0xfbfdff, GLOSS, 9, 0.05, -300, 12, 0.08, 9);
  put(tube, 0xfbfdff, GLOSS, 0, 0.05, -312, 7, 0.08, 6);
}
function lounge(from) {
  put(box, 0xb9824f, WOOD, 0, -0.55, -250, 420, 1, 500);
  put(box, 0xb5364a, RUG, 0, -0.45, -250, 108, 1, 440);
  for (let i = 0; i < 90; i++) for (const e of [-30, -470]) put(box, 0xf4e6c6, MATTE, (i - 45) * 1.2, 0.1, e, 0.35, 0.3, 7);
  // A sofa with cushions, and dust under it.
  put(box, 0x3d6b57, GROUND, -96, 26, -230, 66, 24, 230);
  put(box, 0x3d6b57, GROUND, -124, 58, -230, 18, 60, 230);
  for (const z of [-118, -342]) put(tube, 0x3d6b57, GROUND, -92, 44, z, 13, 72, 13, 0, Math.PI / 2);
  for (let i = 0; i < 3; i++) put(box, 0x4b826a, GROUND, -92, 42, -158 - i * 72, 60, 11, 69);
  for (let i = 0; i < 3; i++) put(box, [0xf0b429, 0xe85a6a, 0x5aa7d8][i], GROUND, -100, 62, -150 - i * 76, 9, 28, 30, 0.2, 0.35);
  for (const z of [-128, -332]) put(tube, 0x4a2e1a, WOOD, -68, 7, z, 2.4, 14, 2.4);
  // A coffee table, a lamp, a plant and the television.
  for (const z of [-150, -300]) for (const x of [60, 112]) put(tube, 0x6b4226, WOOD, x, 19, z, 2, 38, 2);
  put(box, 0x7d4f2e, WOOD, 86, 39, -225, 68, 3, 178);
  put(tube, 0xd8c08c, METAL, 58, 48, -420, 0.9, 96, 0.9);
  put(tube, 0xd8c08c, METAL, 58, 1, -420, 9, 2, 9);
  put(cone, 0xffe2a0, GLOW, 58, 84, -420, 20, 30, 20);
  put(tube, 0xb5562f, BRICK, 84, 12, -40, 14, 24, 14);
  for (let i = 0; i < 16; i++) put(ball, 0x3f8f45, LEAF, 84 + Math.cos(i * 2.4) * 16, 36 + i * 2.6, -40 + Math.sin(i * 2.4) * 16, 5, 1.2, 14, i * 2.4, 0.4);
  put(box, 0x15131c, GLOSS, 150, 70, -225, 6, 84, 150);
  put(box, 0x3aa0e8, GLOW, 146.6, 70, -225, 1, 76, 140);
  put(box, 0xe9dcc3, MATTE, -170, 100, -250, 4, 200, 500);
  for (let i = 0; i < 3; i++) {
    put(box, 0xd9a441, METAL, -167, 118, -110 - i * 130, 2, 50, 66);
    put(box, [0x5fa6c9, 0xe9a27a, 0x7a9f63][i], LEAF, -165.6, 118, -110 - i * 130, 1, 42, 58);
  }
  // Toy railway across the rug.
  for (let i = -22; i <= 22; i++) put(box, 0xc08a52, WOOD, i * 3.2, 0.2, -262, 0.9, 0.4, 7);
  for (const e of [-2, 2]) put(box, 0x8e99a3, METAL, 0, 0.55, -262 + e, 146, 0.4, 0.5);
  for (const x of [-HALF - 5, HALF + 5]) {
    put(tube, 0xffffff, GLOSS, x, 4, -250, 0.35, 8, 0.35);
    for (const r of [0.8, -0.8]) put(box, 0xe5323e, GLOSS, x, 8, -249.7, 6, 1, 0.3, 0, r);
  }
  // Building blocks piled into a town.
  for (let i = 0; i < 34; i++) {
    const side = i % 2 ? 1 : -1,
      x = side * from(HALF + 6, 42),
      z = -from(50, 440),
      a = from(4, 8),
      c = [0xe5323e, 0x2c78d9, 0xffc22e, 0x43b05c][i % 4],
      up = from(5, 13);
    put(box, c, GLOSS, x, up / 2, z, a, up, a, from(0, 3));
    if (i % 3 === 0) put(wedge, 0xe5323e, GLOSS, x, up, z, a * 1.3, a * 0.8, a * 1.2, from(0, 3));
    else if (i % 3 === 1) put(cone, 0x43b05c, GLOSS, x, up, z, a * 0.6, a, a * 0.6);
  }
}
function study(from) {
  put(box, 0x8d5a34, WOOD, 0, -0.5, -240, 420, 1, 490);
  // Bookcases tower on both sides.
  for (const side of [-1, 1]) {
    put(box, 0x5a3520, WOOD, side * 66, 110, -240, 4, 220, 480);
    for (let y = 0; y < 5; y++) {
      put(box, 0x6b4226, WOOD, side * 52, 4 + y * 40, -240, 30, 2.6, 480);
      let z = -8;
      while (z > -470) {
        const thick = from(4, 10),
          tall = from(22, 34),
          c = hue(from(), from(0.22, 0.42), 0.55);
        if (from() < 0.08) {
          put(ball, hue(from(), 0.45, 0.6), GLOSS, side * 49, 12 + y * 40, z - 8, 7);
          z -= 20;
          continue;
        }
        put(box, c, GLOSS, side * 51, 5.3 + y * 40 + tall / 2, z - thick / 2, 22, tall, thick * 0.94, 0, 0, from() < 0.12 ? 0.12 : 0);
        put(box, 0xffcf63, METAL, side * 39.9, 5.3 + y * 40 + tall * 0.78, z - thick / 2, 0.3, 1.2, thick * 0.7);
        put(box, 0xffcf63, METAL, side * 39.9, 5.3 + y * 40 + tall * 0.2, z - thick / 2, 0.3, 0.6, thick * 0.7);
        z -= thick;
      }
    }
    for (let z = 0; z >= -480; z -= 80) put(box, 0x5a3520, WOOD, side * 52, 110, z, 31, 220, 3);
  }
  // Chess pieces, pencils and marbles left on the floor.
  for (let i = 0; i < 12; i++) {
    const x = (i % 2 ? 1 : -1) * from(HALF + 5, 32),
      z = -30 - i * 38,
      c = i % 3 ? 0xf0e2c4 : 0x2c2026;
    put(pin, c, GLOSS, x, 0, z, 24, 17, 24);
    put(tube, c, GLOSS, x, 1, z, 4.6, 2, 4.6);
    if (i % 4 === 0) put(cone, c, GLOSS, x, 15, z, 2.4, 4, 2.4);
  }
  for (let i = 0; i < 9; i++) {
    const z = -40 - i * 50,
      a = from(-0.6, 0.6),
      x = (i % 2 ? -1 : 1) * 27,
      c = hue(i / 9, 0.5);
    put(tube, c, GLOSS, x, 0.8, z, 0.8, 22, 0.8, a, 0, Math.PI / 2);
  }
}
function hall(from) {
  put(box, 0x6f4a35, WOOD, 0, -0.5, -290, 200, 1, 600);
  put(box, 0x2f7f86, RUG, 0, -0.45, -230, 40, 1, 400);
  for (const side of [-1, 1]) {
    put(box, 0x8fa58e, CLOTH, side * 74, 100, -290, 4, 200, 600);
    put(box, 0xf6f0e2, GLOSS, side * 71, 9, -290, 3, 18, 600);
    put(box, 0xf6f0e2, GLOSS, side * 71, 62, -290, 2, 3, 600);
    for (let i = 0; i < 4; i++) {
      put(box, 0x5a3520, WOOD, side * 70, 74, -90 - i * 120, 5, 148, 62);
      for (const y of [38, 104]) for (const k of [-1, 1]) put(box, 0x6f4630, WOOD, side * 67.4, y, -90 - i * 120 + k * 14, 1.4, 48, 21);
      put(ball, 0xf0c04c, METAL, side * 64, 66, -114 - i * 120, 3.4);
    }
  }
  // Coats, umbrellas and a skateboard.
  for (let i = 0; i < 5; i++) {
    put(tube, 0x33251c, WOOD, -52 + (i % 2) * 5, 30, -330 - i * 7, 1, 60, 1, 0, 0.12);
    put(cone, [0xd8232f, 0x2c62c9, 0xffc22e, 0x43b05c, 0x7a3fb0][i], CLOTH, -52 + (i % 2) * 5, 16, -330 - i * 7, 5.5, 44, 5.5, 0, 0.12);
  }
  put(tube, 0x9a6b3e, BRICK, -50, 9, -344, 15, 18, 26);
  // The skirting board at the end, with a small and welcoming hole in it.
  const z = -(HOLE - ROOMS[3]);
  for (const k of [-1, 1]) put(box, 0xf6f0e2, GLOSS, k * 54, 20, z - 3, 88, 40, 6);
  put(box, 0xf6f0e2, GLOSS, 0, 32, z - 3, 24, 16, 6);
  put(box, 0x8fa58e, CLOTH, 0, 120, z - 6, 200, 160, 6);
  put(box, 0xffdf94, GLOW, 0, 12, z - 8, 22, 26, 1);
  for (let i = 0; i <= 12; i++) {
    const a = (i / 12) * Math.PI;
    put(box, 0x9a5b32, BRICK, Math.cos(a) * 11.5, 12 + Math.sin(a) * 11.5, z + 0.6, 4, 3.2, 2.4, 0, a);
  }
  for (const k of [-1, 1]) {
    put(box, 0x9a5b32, BRICK, k * 11.8, 6, z + 0.6, 3.2, 13, 2.4);
    put(tube, 0x3b2a20, METAL, k * 16, 9, z + 2, 0.4, 18, 0.4);
    put(ball, 0xffe9a8, GLOW, k * 16, 19, z + 2, 1.8);
    put(tube, 0xb5562f, BRICK, k * 20, 2.5, z + 4, 3, 5, 3);
    for (let i = 0; i < 6; i++) put(ball, 0xff7ab0, LEAF, k * 20 + Math.cos(i * 1.05) * 2.2, 6.5 + (i % 2), z + 4 + Math.sin(i * 1.05) * 2.2, 1.3);
  }
  put(box, 0x8a5a34, CLOTH, 0, 0.15, z + 14, 19, 0.3, 12);
  for (let i = 0; i < 40; i++) put(ball, 0xb9b2ad, FUR, (from() < 0.5 ? -1 : 1) * from(24, 64), 1, -from(20, 460), from(0.8, 2.6));
}
const rooms = [kitchen, lounge, study, hall].map((paint, i) => once(() => bake(() => paint(dice(71 + i * 13)))));

function height(x, d) {
  let y = 0;
  for (const q of things)
    if (q.kind === 'book') {
      // An open ramp: a book propped against another.
      const u = d - q.d + 8;
      if (u > 0 && u < 17 && Math.abs(x - q.x) < 6.4) y = Math.max(y, u * 0.29);
    }
  return y;
}
function layOut() {
  const from = dice(4321);
  things = [];
  const kinds = [['apple', 'can', 'mug'], ['duck', 'block', 'block', 'duck'], ['block', 'mug', 'can'], ['shoe', 'slipper', 'can']];
  for (let r = 0; r < 4; r++) {
    const start = ROOMS[r] + (r ? 40 : 110),
      end = r < 3 ? ROOMS[r + 1] - 20 : HOLE - 90;
    let last = 0;
    for (let d = start, i = 0; d < end; d += from(30, 42), i++) {
      if (r === 1 && Math.abs(d - ROOMS[1] - 262) < 26) continue;
      const x = clamp(from(-HALF + 2, HALF - 2) + (Math.abs(last) < 4 ? 6 : 0), -HALF + 2, HALF - 2);
      last = x;
      const kind = i % 6 === 4 ? 'book' : kinds[r][Math.floor(from(0, kinds[r].length))];
      things.push({ kind, x, d, turn: kind === 'book' ? 0 : from(0, 6), roll: kind === 'apple' || (kind === 'can' && from() < 0.6) ? from(-5, 5) : 0 });
      if (r === 3 && kind !== 'book') things[things.length - 1].turn = from(-0.5, 0.5);
    }
  }
  yarn = [];
  for (const d of [230, 455, 700, 940, 1190, 1400, 1640, 1830]) yarn.push({ x: from(-10, 10), d, c: hue(from(), 0.55) });
  crumbs = [];
  for (let d = 70, i = 0; d < HOLE - 50; d += 11, i++) {
    const x = 11 * Math.sin(d / 63) * Math.sin(d / 211);
    if (i % 12 < 8) crumbs.push({ x, d });
  }
  dominoes = Array.from({ length: 22 }, (_, i) => ({ d: ROOMS[2] + 120 + i * 6.4, a: 0 }));
}
function startle(text) {
  if (race.wild.time - hurtAt < 1.1) return false;
  hurtAt = race.wild.time;
  s.v *= 0.42;
  gap -= 13;
  s.spin = 6.283;
  shake(0.9);
  pop(text, '#ffffff', 0.7);
  note(190, 0.3, 0.35, 'square', 80);
  hiss(0.2, 0.3, 1500, 'bandpass', 500);
  return true;
}

export const cat = {
  name: 'Cat attack',
  goal: 'You are tiny. The cat is not. Reach the mouse hole.',
  keys: 'A / D steer · Shift faster · N nitro · Space brake',
  touch: 'Arrows steer · hold GAS to go faster · N₂O for nitro',
  far: 1200,
  ownGround: true,
  unbreakable: true,
  course: { name: 'Cat Attack', distance: 100000, openGround: true },
  begin() {
    s = { x: 0, y: 0, d: 20, v: 34, yaw: 0, vy: 0 };
    gap = 74;
    paw = null;
    nextPaw = 6;
    lives = 3;
    tumble = 0;
    swipes = 0;
    startled = 0;
    said = 0;
    hurtAt = -9;
    train = -70;
    vacuum = { x: 0, d: ROOMS[1] + 390, a: 0 };
    layOut();
    drive(s, 1 / 120, { cruise: 40, half: HALF });
  },
  respawn() {},
  step(dt, w) {
    const before = s.d;
    const room = ROOMS.filter((d) => s.d >= d).length - 1;
    drive(s, dt, { cruise: 47 + room * 3, half: HALF, ground: height });
    if (s.landed) {
      boom(0.2);
      shade(s.x, 0, -s.d, 2);
    }
    if (w.over) {
      if (w.over.won) s.v = Math.max(20, s.v);
      else s.v *= Math.exp(-dt * 6);
      return;
    }
    // The cat tires when you are quick and sprints when you are not.
    tumble = Math.max(0, tumble - dt);
    const pace = tumble > 0 ? 18 : 49 + room * 3.4 + clamp((gap - 48) * 0.35, -4, 26);
    gap += s.d - before - pace * dt;
    gap = Math.min(gap, 130);
    if (said < room) {
      said = room;
      pop(['', 'The living room!', 'The library!', 'The hall! Nearly there!'][room], '#ffd22e', 1.4);
      [0, 2, 4].forEach((n) => chime(5 + n, 0.12));
    }
    train += dt * 26;
    if (train > 92) train = -92;
    vacuum.a += dt;
    vacuum.x = 13 * Math.sin(vacuum.a * 1.1);
    for (const q of things) {
      if (q.roll && Math.abs(q.d - s.d) < 160) {
        q.x += q.roll * dt;
        if (Math.abs(q.x) > HALF) q.roll *= -1;
        q.turn += Math.abs(q.roll) * dt * 0.4;
      }
      if (q.kind === 'book' || q.gone) {
        if (q.gone) {
          q.gone.vy -= 30 * dt;
          q.x += q.gone.vx * dt;
          q.y = (q.y || 0) + q.gone.vy * dt;
          q.d += q.gone.vd * dt;
          q.turn += dt * 8;
        }
        continue;
      }
      if (near(s, q, solid[q.kind] + 0.7, 4.5) && startle({ apple: 'Apple!', can: 'Beans!', duck: 'Quack!', mug: 'Coffee!', block: 'Blocked!', shoe: 'Shoe!', slipper: 'Bunny!' }[q.kind])) {
        const side = Math.sign(s.x - q.x) || 1;
        s.push = side * 26;
        if (q.kind === 'shoe' || q.kind === 'slipper') s.v = 24;
        else q.gone = { vx: -side * 18, vy: 16, vd: 44 };
        burst(q.x, 2, -q.d, 16, 12, 0.8, [0xffffff, 0xffd22e, 0xff7a1c]);
      }
    }
    things = things.filter((q) => (q.y || 0) > -40);
    if (Math.abs(s.d - ROOMS[1] - 262) < 4.4 && s.y < 5 && Math.abs(s.x - train) < 27) {
      if (startle('Choo choo!')) {
        s.push = 60;
        lose(w);
      }
    }
    if (near(s, vacuum, 9.6, 4) && startle('Sucked in!')) s.push = (Math.sign(s.x - vacuum.x) || 1) * 46;
    for (let i = 0; i < dominoes.length; i++) {
      const q = dominoes[i];
      // They topple towards the bike's path, one after another.
      if (s.d > dominoes[0].d - 70 && w.fall === undefined) w.fall = w.time;
      if (w.fall !== undefined && w.time > w.fall + 0.5 + i * 0.13 && q.a < 1.35) {
        if (!q.a) note(300 + i * 22, 0.08, 0.16, 'triangle', 200);
        q.a = Math.min(1.35, q.a + dt * (1.4 + q.a * 6));
      }
      if (Math.abs(s.d - q.d) < 1.8 && s.x < -HALF + 2 + Math.sin(q.a) * 11 && s.y < 3 && !w.clipped && startle('Domino!')) ((s.push = 34), (w.clipped = true));
    }
    for (const c of crumbs)
      if (!c.taken && Math.abs(c.d - s.d) < 2.4 && Math.abs(c.x - s.x) < 2.4 && s.y < 4) {
        c.taken = true;
        startled++;
        race.p.nitro = Math.min(100, race.p.nitro + 5);
        chime(startled % 14, 0.13);
        burst(c.x, 1.5, -c.d, 5, 7, 0.4, [0xffd22e, 0xfff1b8]);
      }
    for (const y of yarn)
      if (!y.taken && near(s, y, 3.4, 5)) {
        y.taken = true;
        tumble = 2.3;
        gap = Math.max(gap, 34);
        paw = null;
        nextPaw = w.time + 4;
        w.ball = { x: s.x, d: s.d - 4, c: y.c, spin: 0 };
        pop('Yarn! It can’t resist', '#8dff5a', 1.3);
        meow();
      }
    if (w.ball) {
      w.ball.d = Math.max(w.ball.d - dt * 30, s.d - gap - 12);
      w.ball.spin += dt * 9;
      if (tumble <= 0) w.ball = null;
    }
    // A shadow falls where a paw is about to.
    if (!paw && !tumble && w.time > nextPaw && s.d < HOLE - 130) {
      const lead = 0.95;
      paw = { x: clamp(s.x + Math.sin(s.yaw) * s.v * lead * 0.6, -HALF, HALF), d: s.d + s.v * lead + 3, t: 0, lead };
      swipes++;
      if (swipes % 3 === 1) meow();
      else note(120, 0.7, 0.3, 'sawtooth', 200);
    }
    if (paw) {
      const was = paw.t;
      paw.t += dt;
      if (was < paw.lead && paw.t >= paw.lead) {
        boom(1);
        shake(1.5);
        burst(paw.x, 0.6, -paw.d, 26, 17, 2, [0xd8c8b0, 0xffffff], { smoke: true, fall: 2, grow: 1 });
        if (Math.hypot(paw.x - s.x, (paw.d - s.d) * 0.8) < 5.6 && s.y < 7) {
          s.v = 70;
          s.vy = 13;
          s.y += 0.2;
          s.push = (s.x > paw.x ? 1 : -1) * 34;
          s.spin = 12.566;
          pop('Batted!', '#ff5a3d', 0.9);
          lose(w);
        } else if (Math.hypot(paw.x - s.x, paw.d - s.d) < 11) {
          pop('Whiskers away!', '#8dff5a', 0.7);
          race.p.nitro = Math.min(100, race.p.nitro + 25);
        }
      }
      if (paw.t > paw.lead + 0.75) {
        paw = null;
        nextPaw = w.time + 3.4 - room * 0.45;
      }
    }
    if (w.over) return;
    if (gap < 9) {
      w.caught = w.time;
      shake(2.4);
      meow();
      roar(0.6);
      finish(false, 'Cat got your hog', 'It caught you ' + Math.round(HOLE - s.d).toLocaleString('en-US') + ' m from the mouse hole.', Math.round(s.d), (v) => v.toLocaleString('en-US') + ' m');
    } else if (s.d >= HOLE) {
      pop('Safe!', '#8dff5a', 2);
      for (let i = 0; i < 4; i++) burst(s.x, 6, -HOLE - 4, 40, 24, 1.6, [0xffd22e, 0xff7ab0, 0x4de1ff, 0xffffff]);
      finish(true, 'Home sweet hole', 'You made it in ' + w.time.toFixed(1) + ' seconds with ' + startled + ' cheese crumbs.', HOLE + startled, (v) => v - HOLE + ' crumbs');
    }
  },
  camera(shot, dt, w) {
    if (w.time < 1.9 || w.caught) {
      // Look round and see what is coming.
      const out = follow(shot, dt, { back: 9 });
      const u = w.caught ? 0 : clamp(w.time / 1.9, 0, 1);
      return { ...out, reverseView: true, eye: [s.x + 3 + u * 3, 3.2 + u * 2, -s.d - 12], target: [s.x, 9 - u * 3, -s.d + 20], up: undefined, fov: 74 };
    }
    return follow(shot, dt, { back: 9.5, high: 3.9, ahead: 11, look: 2.2, fov: 70 + (race.boosting ? 9 : 0), up: [0, 1, 0] });
  },
  look: () => ({
    kind: 0,
    top: [0.86, 0.78, 0.66],
    horizon: [0.95, 0.86, 0.72],
    glow: [0.35, 0.28, 0.12],
    glowDir: [0.5, 0.6, -0.6],
    fog: [0.86, 0.75, 0.6],
    fogStart: 210,
    fogEnd: 900,
    sun: [0.55, 0.75, 0.35],
    sunCol: [0.72, 0.62, 0.46],
    ambient: [0.6, 0.56, 0.58],
    tint: [1.05, 1, 0.94],
  }),
  draw(w) {
    const t = w.time;
    rooms.forEach((room, i) => {
      const end = ROOMS[i + 1] ?? HOLE + 60;
      if (s.d > ROOMS[i] - 560 && s.d < end + 150) stamp(room(), model(0, 0, -ROOMS[i]));
      // A doorway between rooms.
      if (i && Math.abs(ROOMS[i] - s.d) < 600) {
        const z = -ROOMS[i];
        for (const k of [-1, 1]) {
          put(box, 0xf6f0e2, GLOSS, k * 44, 75, z, 8, 150, 9);
          put(box, 0xe9dcc3, MATTE, k * 130, 90, z, 164, 180, 6);
        }
        put(box, 0xf6f0e2, GLOSS, 0, 152, z, 100, 9, 9);
        put(box, 0xf0c04c, METAL, 0, 0.08, z, 80, 0.2, 5);
      }
    });
    for (const q of things) {
      if (q.d < s.d - 90 || q.d > s.d + 430) continue;
      const y = q.y || 0;
      if (q.kind === 'book') {
        stamp(props.book(), model(q.x, 2.3, -q.d - 0.4, 1, 1, 1, 0, 0, 0.285));
        put(box, 0x2c5f8c, GLOSS, q.x, 1.6, -q.d - 6.4, 12.4, 3.2, 3.4);
        put(box, 0xffffff, MATTE, q.x, 1.6, -q.d - 6.2, 12.6, 2.6, 3.2);
        shade(q.x, 0.06, -q.d, 11, 0.4);
        for (let i = 0; i < 3; i++) put(wedge, (Math.floor(t * 6) + i) % 3 ? 0xffb02e : 0xffffff, GLOW, q.x, 1.4 + i * 1.15, -q.d + 5 - i * 4.2, 3, 1.8, 0.1, 0, 0, 0.285 - 1.57);
        continue;
      }
      const lying = q.kind === 'can' && q.roll;
      stamp(props[q.kind](), lying ? mul(model(q.x, y + 2.3, -q.d, 1, 1, 1, 0, q.turn, 0), model(0, 0, 3.4, 1, 1, 1, 0, 0, -Math.PI / 2)) : model(q.x, y + (q.kind === 'apple' && q.roll ? 0.1 : 0), -q.d, 1, 1, 1, q.turn, q.gone ? q.turn : 0));
      if (y < 3) shade(q.x, 0.06, -q.d, solid[q.kind] * 1.9, 0.5);
    }
    for (const c of crumbs) {
      if (c.taken || c.d < s.d - 20 || c.d > s.d + 230) continue;
      const y = 1.6 + 0.3 * Math.sin(t * 5 + c.d);
      put(wedge, 0xffcf3a, GLOSS, c.x, y - 0.5, -c.d, 1.5, 1.2, 0.9, t * 2.5 + c.d);
      if (c.d < s.d + 120) glow(c.x, y, -c.d, 2, 0xffd23d, 0.35);
    }
    for (const y of yarn) {
      if (y.taken || y.d < s.d - 20 || y.d > s.d + 380) continue;
      drawYarn(y.x, 2.8 + 0.4 * Math.sin(t * 3), -y.d, 2.3, y.c, t);
      glow(y.x, 2.8, -y.d, 6.5, y.c, 0.55);
      put(cone, 0x8dff5a, GLOW, y.x, 9 + Math.sin(t * 6), -y.d, 0.9, 1.8, 0.9, 0, 0, Math.PI);
    }
    // Toy train.
    if (Math.abs(s.d - ROOMS[1] - 262) < 420)
      for (let i = 0; i < 4; i++) {
        const x = train + 20 - i * 13,
          z = -ROOMS[1] - 262,
          c = [0xd8232f, 0x2c78d9, 0xffc22e, 0x43b05c][i];
        put(box, 0x22242c, METAL, x, 1.6, z, 11, 1, 4);
        for (const a of [-3.4, 0, 3.4]) for (const b of [-2.1, 2.1]) put(tube, 0xf0c04c, METAL, x + a, 1.3, z + b, 1.3, 0.5, 1.3, 0, 0, 1.57);
        if (!i) {
          put(tube, c, GLOSS, x + 1.5, 4, z, 2.1, 8, 2.1, 0, 1.57);
          put(box, c, GLOSS, x - 3.6, 5, z, 4, 6.4, 4.4);
          put(box, 0x1b2440, GLOSS, x - 3.6, 8.7, z, 5, 0.7, 5.2);
          put(tube, 0x22242c, GLOSS, x + 4, 7, z, 0.75, 3, 0.75);
          put(ball, 0xffe9a8, GLOW, x + 5.7, 4.5, z, 0.8);
          if (Math.random() < 0.3) spark(x + 4, 9, z, -4, 6, 0, 1.2, 1.3, 0xf4f4f8, { smoke: true, fall: -3, grow: 1.5 });
        } else {
          put(box, c, WOOD, x, 4, z, 10, 4, 4.4);
          for (let k = 0; k < 4; k++) put(ball, hue(k * 0.21 + i * 0.3, 0.6), GLOSS, x - 3 + k * 2, 6.3, z, 1.2);
        }
        shade(x, 0.7, z, 7, 0.45);
      }
    // Robot vacuum.
    if (Math.abs(s.d - vacuum.d) < 420) {
      const { x, d } = vacuum;
      put(tube, 0x24262e, GLOSS, x, 1.7, -d, 8.4, 2.4, 8.4);
      put(tube, 0xd8dde2, METAL, x, 3, -d, 7.6, 0.4, 7.6);
      put(tube, 0x24262e, GLOSS, x, 3.5, -d, 2.6, 0.8, 2.6);
      put(ball, Math.sin(t * 9) > 0 ? 0xff2d2d : 0x5a1010, GLOW, x, 4, -d, 0.7);
      for (const k of [-1, 1]) {
        put(ball, 0xffffff, GLOW, x + k * 2.6, 2.2, -d + 7.6, 1.1, 0.8, 0.6);
        for (let i = 0; i < 6; i++) put(box, 0xffa63a, MATTE, x + k * 7, 0.4, -d + 5, 5.4, 0.12, 0.3, t * 14 * k + i * 1.05);
      }
      shade(x, 0.06, -d, 13, 0.5);
    }
    for (const q of dominoes) {
      if (Math.abs(q.d - s.d) > 380) continue;
      const m = model(-HALF - 0.5, 0.1, -q.d, 1, 1, 1, 0, -q.a),
        at = kit(m);
      at(box, 0x1c1822, GLOSS, 0, 8, 0, 1.6, 16, 8 * 0.5);
      at(box, 0xffffff, GLOSS, 0.82, 8, 0, 0.1, 0.35, 3.4);
      for (const [a, b] of [[4, 1], [4, -1], [12, 1], [12, -1], [12, 0]]) at(ball, 0xffffff, GLOSS, 0.8, a, b * 1.1, 0.14, 0.5, 0.5);
    }
    // The cat, mostly for the mirror.
    const cz = -s.d + gap;
    const size = 9;
    if (tumble > 0 || !w.over?.won) {
      const m = model(Math.sin(t * 1.3) * 3 + s.x * 0.5, 0, cz + 12, size, size, size, tumble ? Math.sin(t * 6) * 0.7 : Math.sin(t * 1.3) * -0.06, tumble > 0 ? Math.sin(t * 8) * 0.25 : 0);
      drawCat(m, t, { run: tumble > 0 ? 0.6 : 1, lunge: clamp(1 - (gap - 10) / 40, 0, 1), dazed: tumble > 0 });
      shade(m[12], 0.07, cz + 12, 16, 0.6);
    }
    if (w.ball) drawYarn(w.ball.x, 3, -w.ball.d, 3, w.ball.c, w.ball.spin);
    if (paw) {
      const u = clamp(paw.t / paw.lead, 0, 1),
        after = Math.max(0, paw.t - paw.lead - 0.3);
      shade(paw.x, 0.09, -paw.d, 4 + 5 * u, 0.3 + 0.5 * u);
      const blink = Math.floor(paw.t * 11) % 2;
      put(hoop, blink ? 0xff3b1c : 0xffd23d, GLOW, paw.x, 0.15, -paw.d, 5.4, 5.4, 1.4, 0, 0, 1.57);
      const y = u < 0.72 ? 48 - u * 8 : lerp(42, 0, ((u - 0.72) / 0.28) ** 2);
      drawPaw(paw.x, Math.max(0, y) + after * 60, -paw.d, u);
    }
    shade(s.x, height(s.x, s.d) + 0.07, -s.d, 1.7, 0.6);
    hud({
      score: '♥'.repeat(Math.max(0, lives)) || '0',
      label: Math.max(0, Math.round(HOLE - s.d)).toLocaleString('en-US') + ' m to the mouse hole · ' + startled + ' crumbs',
      bar: 1 - (gap - 9) / 100,
      barLabel: tumble > 0 ? 'Distracted!' : 'Cat ' + Math.max(0, Math.round(gap - 9)) + ' m behind you',
    });
  },
  // The rear-view mirror.
  after(w, look) {
    if (w.over || w.time < 1.9) return;
    const eye = [s.x, s.y + 5, -s.d - 1],
      target = [s.x * 0.75, 11, -s.d + 40];
    const tall = canvas.height > canvas.width,
      width = tall ? 0.62 : 0.34,
      high = tall ? 0.1 : 0.19;
    setUp();
    inset((1 - width) / 2, 1 - high - 0.025, width, high, (aspect) => {
      drawSky({ ...look, glow: [0, 0, 0] }, eye, target, 34, aspect, -1);
      const projection = perspective((34 * Math.PI) / 180, aspect, 0.5, 900);
      projection[0] *= -1;
      flush(look, mul(projection, view(eye, target)), eye, target);
    });
  },
};
function lose(w) {
  lives--;
  if (lives > 0) return;
  w.caught = w.time;
  finish(false, 'Cat got your hog', 'It played with you ' + Math.round(HOLE - s.d).toLocaleString('en-US') + ' m from the mouse hole.', Math.round(s.d), (v) => v.toLocaleString('en-US') + ' m');
}
function drawYarn(x, y, z, r, c, t) {
  put(ball, c, GLOSS, x, y, z, r * 0.95);
  for (let i = 0; i < 7; i++) put(hoop, c, MATTE, x, y, z, r, r, r * 0.9, i * 1.1 + t, i * 0.7 + t * 0.6, i * 0.9);
}
if (__TEST__) (window.wildPilots ??= {}).cat = () => catBot();
function catBot() {
  let want = 0,
    worst = 1e9;
  for (let x = -HALF + 2; x < HALF - 1; x += 1.5) {
    let cost = Math.abs(x - s.x) * 0.25;
    for (const q of [...things, { ...vacuum, kind: 'vac' }]) {
      if (q.gone || q.kind === 'book' || q.d < s.d || q.d > s.d + 55) continue;
      const g = Math.abs(q.x - x) - (solid[q.kind] || 10) - 1.8;
      if (g < 0) cost += (60 - q.d + s.d) * 0.6;
    }
    if (paw) cost += Math.max(0, 9 - Math.abs(paw.x - x)) * 8;
    for (const y of yarn) if (!y.taken && y.d > s.d && y.d < s.d + 60) cost += Math.abs(y.x - x) * 0.8;
    if (cost < worst) ((worst = cost), (want = x));
  }
  return clamp((want - s.x) * 0.5, -1, 1);
}

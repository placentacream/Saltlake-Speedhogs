import { model, mul } from '../math.js';
import { BRICK, CLOTH, GLOSS, GLOW, GROUND, LEAF, MATTE, METAL, ROOF, WOOD } from './gfx.js';
import { add, bake, ball, beam, box, cone, dome, hoop, kit, once, put, rock, shape, star, tube, wedge } from './gfx.js';

// Things more than one event uses.

// A ship's hull one metre long each way from the middle, bow towards -z.
const hull = (() => {
  const out = [],
    N = 16,
    M = 6;
  const at = (i, j) => {
    const u = i / N,
      v = j / M,
      w = Math.min(1, Math.sin(Math.min(1, u * 1.75 + 0.02) * Math.PI * 0.5) ** 0.7) * (1 - 0.22 * Math.max(0, u - 0.7) * 3.3),
      sheer = 0.12 * (2 * u - 1.05) ** 2 + 0.05 * u;
    const a = v * Math.PI * 0.5;
    return [w * 0.5 * Math.sin(a) ** 0.62, sheer - (0.52 - 0.1 * (1 - w)) * Math.cos(a) ** 0.8, u * 2 - 1];
  };
  for (let i = 0; i < N; i++)
    for (let j = 0; j < M; j++)
      for (const s of [-1, 1]) {
        const q = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)].map(([x, y, z]) => [x * s, y, z]);
        const u = q[2].map((v, k) => v - q[0][k]),
          w = q[3].map((v, k) => v - q[1][k]);
        let n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
        const l = Math.hypot(...n) || 1;
        if (n[0] * s < 0) n = n.map((v) => -v);
        n = n.map((v) => v / l);
        for (const k of [0, 1, 2, 0, 2, 3]) out.push(...q[k], ...n);
      }
  // The transom closes the stern.
  for (let j = 0; j < M; j++) {
    const a = at(N, j),
      b = at(N, j + 1);
    for (const q of [[-a[0], a[1]], [a[0], a[1]], [b[0], b[1]], [-a[0], a[1]], [b[0], b[1]], [-b[0], b[1]]]) out.push(q[0], q[1], 1, 0, 0, 1);
  }
  return shape(out);
})();
// Cloth full of wind, bulging towards -z.
export const sail = (() => {
  const out = [],
    N = 8;
  const at = (i, j) => {
    const x = i / N - 0.5,
      y = j / N - 0.5,
      b = Math.cos(x * 2.6) * Math.cos(y * 2.4);
    return [x * (1 - 0.13 * (y + 0.5)), y, -b, x * 1.6, y * 1.6, -1];
  };
  for (let i = 0; i < N; i++)
    for (let j = 0; j < N; j++) for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) out.push(...at(i + a, j + b));
  return shape(out);
})();

export function skull(at, x, y, z, r, ry = 0) {
  const m = model(x, y, z, r, r, r, ry),
    put2 = (g, c, k, ...rest) => at(g, c, k, mul(m, model(...rest)));
  put2(ball, 0xf4efe0, GLOSS, 0, 0.15, 0, 1, 0.92, 0.95);
  put2(box, 0xf4efe0, GLOSS, 0, -0.75, -0.35, 1, 0.6, 0.8);
  for (const k of [-1, 1]) {
    put2(ball, 0x140d18, MATTE, k * 0.4, 0.12, -0.78, 0.29, 0.31, 0.25);
    put2(tube, 0xe6dfcb, GLOSS, 0, -1.1, 0.05, 0.14, 3.1, 0.14, 0, k * 1.05);
  }
  put2(cone, 0x140d18, MATTE, 0, -0.32, -0.9, 0.13, 0.26, 0.1);
  for (let i = -2; i <= 2; i++) put2(box, 0x140d18, MATTE, i * 0.19, -0.8, -0.76, 0.035, 0.42, 0.03);
}

// 44 metres from stem to stern, waterline at zero.
export const galleon = (paint) =>
  once(() =>
    bake(() => {
      put(hull, paint.hull, WOOD, 0, 5.2, 0, 11.5, 12, 22);
      put(box, 0xb98a56, WOOD, 0, 5.1, 1, 9, 0.4, 36);
      // Gilded bands, gun ports and guns.
      for (const s of [-1, 1]) {
        for (let i = 0; i < 6; i++) {
          const z = -9 + i * 4.4;
          put(box, 0x1a1216, MATTE, s * 5.35, 3.4, z, 0.5, 1.4, 1.5);
          put(box, paint.trim, GLOSS, s * 5.55, 4.4, z, 0.25, 0.24, 1.9);
          put(tube, 0x2c2f36, METAL, s * 6.1, 3.4, z, 0.38, 2.4, 0.38, 0, Math.PI / 2);
          put(hoop, 0x50555e, METAL, s * 7.2, 3.4, z, 0.4, 0.4, 1, Math.PI / 2);
        }
        for (let i = 0; i < 26; i++) put(tube, paint.trim, WOOD, s * 4.9, 6.1, -14 + i * 1.12, 0.09, 1.4, 0.09);
        put(box, paint.trim, WOOD, s * 4.9, 6.9, 0, 0.35, 0.25, 30);
        put(box, paint.trim, METAL, s * 5.5, 5.6, 2, 0.3, 0.4, 30);
      }
      // Raised decks fore and aft.
      put(box, paint.hull, WOOD, 0, 7.6, 16.4, 9.4, 5.4, 10);
      put(box, 0xb98a56, WOOD, 0, 10.4, 16.4, 9.8, 0.4, 10.4);
      put(box, paint.hull, WOOD, 0, 11.7, 19.2, 8.6, 2.8, 4.6);
      put(box, 0xb98a56, WOOD, 0, 13.2, 19.2, 9, 0.35, 5);
      put(box, paint.hull, WOOD, 0, 6.9, -14.5, 7, 2.8, 7);
      put(box, 0xb98a56, WOOD, 0, 8.4, -14.5, 7.4, 0.3, 7.4);
      for (let i = 0; i < 5; i++) {
        put(box, 0xffc766, GLOW, -3.4 + i * 1.7, 8.2, 21.6, 1.15, 1.9, 0.4);
        put(box, paint.trim, METAL, -3.4 + i * 1.7, 9.4, 21.7, 1.5, 0.3, 0.5);
      }
      for (const s of [-1, 1]) {
        put(tube, paint.trim, METAL, s * 4, 14.6, 21.4, 0.14, 2.8, 0.14);
        put(ball, 0xffdc8a, GLOW, s * 4, 16.3, 21.4, 0.7);
        put(cone, paint.trim, METAL, s * 4, 16.8, 21.4, 0.7, 0.8, 0.7);
        put(wedge, paint.trim, METAL, s * 3, 14.3, 19.4, 2, 1.1, 0.4);
      }
      put(hoop, 0x8a5a2c, WOOD, 0, 12.2, 12.6, 1.2);
      for (let i = 0; i < 4; i++) put(tube, 0x8a5a2c, WOOD, 0, 12.2, 12.6, 0.1, 2.9, 0.1, 0, i * 0.785);
      // Bowsprit and figurehead.
      put(tube, 0x6b4426, WOOD, 0, 9.6, -25, 0.42, 12, 0.42, 0, 0, -1.2);
      put(ball, 0xf0c04c, METAL, 0, 7.4, -21.6, 0.9, 1.3, 1.1);
      put(cone, 0xf0c04c, METAL, 0, 5.4, -20.6, 0.9, 2, 0.9);
      // Masts, yards, sails and rigging.
      for (const [z, high, wide] of [[-9.5, 27, 14], [1.5, 33, 17], [11.5, 25, 12.5]]) {
        put(tube, 0x6b4426, WOOD, 0, high / 2 + 4, z, 0.5, high, 0.5);
        for (const [y, k, tall] of [[0.42, 1, 0.33], [0.77, 0.72, 0.24]]) {
          put(tube, 0x6b4426, WOOD, 0, 4 + high * (y + tall / 2), z, 0.24, wide * k * 1.08, 0.24, 0, Math.PI / 2);
          put(sail, paint.sail, CLOTH, 0, 4 + high * y, z - 0.5, wide * k, high * tall, 2.6);
        }
        put(tube, 0x8a5a2c, WOOD, 0, 4 + high * 0.96, z, 1.3, 1.1, 1.3);
        put(box, paint.flag, GLOSS, 0, 5.6 + high, z + 2, 0.12, 1.9, 4);
        for (const s of [-1, 1]) for (let i = 0; i < 3; i++) beam(0x2a201a, MATTE, [s * 4.8, 6.5, z - 1.5 + i * 1.5], [0, 4 + high * 0.9, z], 0.05);
      }
      beam(0x2a201a, MATTE, [0, 11.6, -30.4], [0, 29, -9.5], 0.05);
      beam(0x2a201a, MATTE, [0, 29, -9.5], [0, 35, 1.5], 0.05);
      skull((g, c, k, m) => add(g, m, c, k), 0, 18.2, -1.9, 2.5);
      // The crew.
      for (let i = 0; i < 9; i++) {
        const x = Math.sin(i * 2.4) * 3,
          z = -11 + i * 2.8,
          at = kit(model(x, i > 7 ? 10.6 : 5.3, z, 1, 1, 1, i * 2));
        at(tube, [0xd8232f, 0x2c62c9, 0xf4f1ea][i % 3], CLOTH, 0, 1.2, 0, 0.34, 1, 0.34);
        for (const s of [-1, 1]) at(tube, 0x33251c, MATTE, s * 0.17, 0.35, 0, 0.13, 0.7, 0.13);
        at(ball, 0xe0a47e, GLOSS, 0, 2, 0, 0.32);
        at(dome, [0xd8232f, 0x15101c][i % 2], GLOSS, 0, 2.12, 0, 0.36, 0.3, 0.36);
        for (const s of [-1, 1]) at(tube, 0xe0a47e, GLOSS, s * 0.5, 1.9, 0, 0.1, 0.9, 0.1, 0, -s * 0.6);
      }
      for (let i = 0; i < 6; i++) barrel(kit(model(i % 2 ? 3 : -3, 5.3, -6 + i * 1.7)));
    })
  );
export function barrel(at) {
  at(tube, 0x9a6b3e, WOOD, 0, 0.8, 0, 0.56, 1.6, 0.56);
  at(tube, 0x9a6b3e, WOOD, 0, 0.8, 0, 0.66, 0.9, 0.66);
  for (const y of [0.3, 0.8, 1.3]) at(tube, 0x4a4f58, METAL, 0, y, 0, y === 0.8 ? 0.68 : 0.62, 0.1, y === 0.8 ? 0.68 : 0.62);
}
export function chest(at, t = 0) {
  at(box, 0x8a5228, WOOD, 0, 0.6, 0, 2.2, 1.2, 1.4);
  at(tube, 0x8a5228, WOOD, 0, 1.2, 0, 0.7, 2.2, 0.7, 0, Math.PI / 2);
  for (const x of [-0.8, 0, 0.8]) {
    at(box, 0xf0c04c, METAL, x, 0.6, 0, 0.2, 1.24, 1.46);
    at(tube, 0xf0c04c, METAL, x, 1.2, 0, 0.73, 0.2, 0.73, 0, Math.PI / 2);
  }
  at(box, 0xf0c04c, METAL, 0, 1.15, 0.75, 0.5, 0.6, 0.15);
  at(ball, 0xfff0b0, GLOW, 0, 2.3 + Math.sin(t * 5) * 0.2, 0, 0.18);
}
export function palm(at, lean = 0.2) {
  for (let i = 0; i < 6; i++) at(tube, i % 2 ? 0x8d6a42 : 0x7a5a36, WOOD, Math.sin(lean) * i * i * 0.22, 0.8 + i * 1.5, 0, 0.4 - i * 0.035, 1.7, 0.4 - i * 0.035, 0, -lean * i * 0.28);
  const x = Math.sin(lean) * 6.2,
    y = 9.6;
  for (let i = 0; i < 8; i++) {
    const a = i * 0.785;
    at(ball, 0x3d9440, LEAF, x + Math.cos(a) * 1.7, y + 0.15, Math.sin(a) * 1.7, 2, 0.16, 0.55, -a, 0.25);
    at(ball, 0x2f7f38, LEAF, x + Math.cos(a) * 3.9, y - 0.75, Math.sin(a) * 3.9, 1.5, 0.13, 0.4, -a, -0.65);
  }
  for (let i = 0; i < 3; i++) at(ball, 0x6b4426, GLOSS, x + Math.cos(i * 2) * 0.45, y - 0.4, Math.sin(i * 2) * 0.45, 0.35);
}
export function pine(at, tall = 10) {
  at(tube, 0x6b4a2c, WOOD, 0, tall * 0.15, 0, tall * 0.035, tall * 0.3, tall * 0.035);
  for (let i = 0; i < 4; i++) at(cone, i % 2 ? 0x2f7040 : 0x37804a, LEAF, 0, tall * (0.16 + i * 0.2), 0, tall * (0.27 - i * 0.055), tall * 0.34, tall * (0.27 - i * 0.055), i);
}
export function oak(at, size = 1, leaf = 0x4d9a3a) {
  at(tube, 0x6b4a2c, WOOD, 0, 1.9 * size, 0, 0.42 * size, 3.8 * size, 0.42 * size);
  for (const [x, y, z, r] of [[0, 5.2, 0, 2.3], [1.5, 4.4, 0.6, 1.6], [-1.4, 4.6, -0.5, 1.7], [0.2, 4.5, 1.5, 1.5], [0, 6.4, -0.4, 1.5]])
    at(ball, leaf, LEAF, x * size, y * size, z * size, r * size, r * size * 0.86, r * size);
}
export function cottage(at, wall = 0xf0e2c4, roof = 0xb5452f, size = 1) {
  const z = (v) => v * size;
  at(box, wall, BRICK, 0, z(2), 0, z(7), z(4), z(5.4));
  at(wedge, roof, ROOF, 0, z(4), 0, z(8.6), z(3.8), z(6.4));
  at(box, 0x6b4426, WOOD, 0, z(1.3), z(2.75), z(1.4), z(2.6), z(0.2));
  at(ball, 0xf0c04c, METAL, z(0.45), z(1.3), z(2.9), z(0.1));
  for (const s of [-1, 1]) {
    at(box, 0xffcf7a, GLOW, z(s * 2.2), z(2.3), z(2.72), z(1.3), z(1.3), z(0.12));
    at(box, 0xffffff, MATTE, z(s * 2.2), z(2.3), z(2.8), z(0.12), z(1.4), z(0.12));
    at(box, 0xffffff, MATTE, z(s * 2.2), z(1.55), z(2.85), z(1.6), z(0.2), z(0.4));
    for (let i = 0; i < 3; i++) at(ball, [0xff7ab0, 0xffd22e, 0xffffff][i], LEAF, z(s * 2.2 - 0.5 + i * 0.5), z(1.8), z(2.95), z(0.22));
  }
  at(box, 0x9a5b45, BRICK, z(2.2), z(6.6), z(-1), z(1), z(3.6), z(1));
}
export function boulder(at, x, y, z, r, color = 0x8a8580, turn = 0) {
  at(rock, color, GROUND, x, y, z, r, r * 0.8, r * 0.95, turn, turn * 0.7);
}
export function cow(at) {
  at(ball, 0xffffff, GLOSS, 0, 1.35, 0, 0.62, 0.62, 1.1);
  at(ball, 0x27232b, GLOSS, 0.3, 1.5, 0.2, 0.42, 0.46, 0.46);
  at(ball, 0x27232b, GLOSS, -0.3, 1.45, -0.45, 0.4, 0.44, 0.34);
  at(ball, 0xffffff, GLOSS, 0, 1.9, -1.2, 0.34, 0.38, 0.44);
  at(ball, 0xffa3b5, GLOSS, 0, 1.75, -1.55, 0.26, 0.21, 0.18);
  at(ball, 0xffa3b5, GLOSS, 0, 0.8, 0.5, 0.26, 0.2, 0.26);
  for (const s of [-1, 1]) {
    at(ball, 0x17121f, GLOSS, s * 0.2, 2.02, -1.5, 0.07);
    at(cone, 0xf1e6c8, GLOSS, s * 0.22, 2.2, -1.1, 0.07, 0.3, 0.07, 0, -s * 0.5);
    at(ball, 0x27232b, GLOSS, s * 0.44, 2, -1.1, 0.2, 0.09, 0.12, 0, s * 0.3);
    for (const z of [-0.65, 0.65]) {
      at(tube, 0xffffff, MATTE, s * 0.36, 0.45, z, 0.13, 0.9, 0.13);
      at(tube, 0x27232b, GLOSS, s * 0.36, 0.08, z, 0.15, 0.16, 0.15);
    }
  }
  at(tube, 0xffffff, MATTE, 0, 1.3, 1.2, 0.05, 1, 0.05, 0, 0, 0.5);
}
export function flag(at, x, y, z, color) {
  at(tube, 0x4a3a2c, WOOD, x, y + 2, z, 0.1, 4, 0.1);
  at(wedge, color, CLOTH, x + 1.1, y + 3.4, z, 1.3, 2.1, 0.08, 0, -Math.PI / 2);
}
export { star };

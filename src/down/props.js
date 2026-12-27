import { CHECK, CLOUD, GLOSS, GLOW, HAZARD, LAVA, MATTE, MIRROR, SOLAR, TOWER, VINE, WOOD, BRICK, hue } from '../wild/gfx.js';

// Every prop is drawn by a pen (see pen.js): x right, y up, f forward, in
// metres. Most stand on their own origin.
const TAU = Math.PI * 2;
const ring = (n, fn, from = 0) => {
  for (let i = 0; i < n; i++) fn(from + (i / n) * TAU, i);
};
const skinTone = 0xf2b48c;

// ---- Decks to land on: the top sits at y = 0 --------------------------------
export const pads = {
  station(o, r) {
    o.tube(0xe6eaf2, 0, -1, 0, r, 2, r).tube(0x5b6577, 0, -2.6, 0, r * 0.8, 1.6, r * 0.8).tube(0xffc21c, 0, -0.35, 0, r + 0.15, 0.5, r + 0.15, HAZARD);
    o.tube(0x2a3350, 0, -0.45, 0, r * 0.66, 1, r * 0.66).tube(0xe6eaf2, 0, -0.44, 0, r * 0.5, 1, r * 0.5);
    ring(12, (a, i) => o.ball(i % 2 ? 0xff4b3a : 0x59ffd0, Math.sin(a) * (r - 0.5), 0.05, Math.cos(a) * (r - 0.5), 0.3, 0.3, 0.3, GLOW));
    o.cone(0x9aa6ba, 0, -3.4, 0, r * 0.5, -7, r * 0.5).ball(0xff7a1c, 0, -10.6, 0, 1.1, 1.1, 1.1, GLOW);
    ring(4, (a) => o.at(0, 0, 0, a).box(0xcfd6e2, 0, -2.4, r + 5, 1, 0.8, 10).box(0x1c3f9e, 0, -2.2, r + 14, 7, 0.25, 13, SOLAR));
  },
  dish(o, r) {
    o.ball(0xe8ecf4, 0, r * 0.05 + 0.1, 0, r, r * 0.26, r).tube(0x8c96a8, 0, -r * 0.28, 0, r * 0.3, r * 0.3, r * 0.3).box(0x8c96a8, 0, -r * 0.6, 0, 1.4, r * 0.8, 1.4);
  },
  asteroid(o, r) {
    o.rock(0x7f7590, 0, -r * 0.62, 0, r * 1.02, r * 0.66, r * 1.02, MATTE).tube(0x8d83a0, 0, -0.5, 0, r * 0.98, 1, r * 0.98, MATTE);
    ring(5, (a, i) => o.tube(0x655c76, Math.sin(a) * r * 0.55, -0.44, Math.cos(a) * r * 0.55, r * (0.1 + 0.03 * (i % 3)), 0.93, r * (0.1 + 0.03 * (i % 3)), MATTE));
  },
  cloud(o, r) {
    o.ball(0xffffff, 0, -r * 0.24, 0, r, r * 0.27, r, CLOUD);
    ring(9, (a, i) => o.ball(0xffffff, Math.sin(a) * r * 0.8, -r * 0.24 - (i % 3), Math.cos(a) * r * 0.8, r * (0.3 + 0.05 * (i % 3)), r * 0.22, r * 0.34, CLOUD));
  },
  balloon(o, r, i = 0) {
    const c = [0xff4d5e, 0xffc21c, 0x32b7ff, 0xa259ff][i % 4];
    o.ball(c, 0, -r * 0.98, 0, r * 1.03, r, r * 1.03);
    ring(8, (a) => o.ball(0xffffff, Math.sin(a) * r * 0.2, -r * 0.98, Math.cos(a) * r * 0.2, r * 0.86, r * 1.004, r * 0.86));
    o.cone(c, 0, -r * 1.3, 0, r * 0.82, -r * 1.05, r * 0.82).tube(0x8a4a1e, 0, -r * 2.75, 0, r * 0.26, r * 0.34, r * 0.26, WOOD);
    ring(4, (a) => o.bar(0x5b3a1c, [Math.sin(a) * r * 0.24, -r * 2.6, Math.cos(a) * r * 0.24], [Math.sin(a) * r * 0.3, -r * 2, Math.cos(a) * r * 0.3], 0.07));
  },
  carousel(o, r) {
    o.tube(0xc7ced8, 0, -0.8, 0, r + 0.2, 1.55, r + 0.2).tube(0x2b2f38, 0, -0.5, 0, r, 1, r, MATTE).cone(0xc7ced8, 0, 0, 0, r * 0.32, 2.2, r * 0.32);
    ring(18, (a) => o.at(0, 0, 0, a).box(0x4a505c, 0, 0.015, r * 0.66, 0.18, 0.05, r * 0.66));
  },
  pancakes(o, r) {
    for (let i = 0; i < 5; i++) {
      const y = -0.9 - i * 1.7,
        q = r * (1 + 0.03 * ((i * 7) % 3)) - (i === 0 ? 0 : -0.2);
      o.tube(0xe0a04c, 0, y, 0, q, 1.05, q, MATTE).tube(0xb56a26, 0, y + 0.5, 0, q * 0.96, 0.75, q * 0.96, MATTE).tube(0xf4d08a, 0, y - 0.7, 0, q * 0.97, 0.5, q * 0.97, MATTE);
    }
    o.tube(0x8d3d0c, 0, -0.45, 0, r * 0.7, 0.95, r * 0.7);
    ring(9, (a, i) => o.ball(0x8d3d0c, Math.sin(a) * r * 0.95, -0.3, Math.cos(a) * r * 0.95, 1.3, 0.35, 1.6).ball(0x8d3d0c, Math.sin(a) * (r + 0.15), -1.5 - (i % 3) * 1.2, Math.cos(a) * (r + 0.15), 0.8, 2.2 + (i % 3), 0.5));
  },
  plate(o, r) {
    o.tube(0xffffff, 0, -0.3, 0, r, 0.6, r).tube(0x3f7fd0, 0, -0.27, 0, r * 0.92, 0.6, r * 0.92).tube(0xffffff, 0, -0.26, 0, r * 0.86, 0.6, r * 0.86).cone(0xf0f2f6, 0, -0.5, 0, r * 0.8, -2, r * 0.8);
  },
  egg(o, r) {
    ring(7, (a, i) => o.ball(0xffffff, Math.sin(a) * r * 0.55, -0.42, Math.cos(a) * r * 0.55, r * (0.5 + 0.08 * (i % 3)), 0.5, r * 0.55, GLOSS));
    o.tube(0xffffff, 0, -0.35, 0, r * 0.8, 0.7, r * 0.8).ball(0xffb300, 0, -0.5, 0, r * 0.5, 0.95, r * 0.5);
  },
  donut(o, r) {
    o.donut(0xd9963f, 0, -r * 0.24, 0, r * 0.7, r * 0.7, r * 0.56, MATTE, 0, 0, Math.PI / 2).tube(0xd9963f, 0, -0.9, 0, r * 0.7, 1, r * 0.7, MATTE);
    o.tube(0xff7fb6, 0, -0.35, 0, r * 0.96, 0.7, r * 0.96).tube(0xffa9cf, 0, -0.33, 0, r * 0.36, 0.7, r * 0.36);
    for (let i = 0; i < 34; i++) {
      const a = i * 2.4,
        q = r * (0.42 + 0.5 * ((i * 0.37) % 1));
      o.box(hue((i * 0.17) % 1), Math.sin(a) * q, 0.03, Math.cos(a) * q, 0.24, 0.09, 1, GLOSS, i);
    }
  },
  record(o, r) {
    o.tube(0x17151c, 0, -0.2, 0, r, 0.4, r);
    for (let i = 0; i < 6; i++) o.hoop(0x3a3642, 0, -0.02, 0, r * (0.45 + i * 0.09), r * (0.45 + i * 0.09), 0.4, GLOSS, 0, 0, Math.PI / 2);
    o.tube(0xe5202c, 0, -0.18, 0, r * 0.36, 0.4, r * 0.36).tube(0xffffff, 0, -0.17, 0, r * 0.06, 0.42, r * 0.06).box(0xffd22e, 0, 0.03, r * 0.2, r * 0.3, 0.03, 0.5);
  },
  cushion(o, r) {
    o.ball(0xb5305c, 0, -r * 0.26, 0, r * 1.05, r * 0.27, r * 1.05, MATTE).hoop(0xffd22e, 0, -r * 0.26, 0, r * 1.02, r * 1.02, r * 0.6, GLOSS, 0, 0, Math.PI / 2);
    ring(4, (a) => o.ball(0xffd22e, Math.sin(a) * r * 1.05, -r * 0.26, Math.cos(a) * r * 1.05, 0.8));
  },
  drum(o, r) {
    o.tube(0xfff4dc, 0, -0.2, 0, r, 0.4, r, MATTE).tube(0xd42a3a, 0, -r * 0.4, 0, r * 0.98, r * 0.8, r * 0.98).hoop(0xffd22e, 0, -0.35, 0, r, r, 3, GLOSS, 0, 0, Math.PI / 2).hoop(0xffd22e, 0, -r * 0.78, 0, r, r, 3, GLOSS, 0, 0, Math.PI / 2);
    ring(10, (a) => o.bar(0xffffff, [Math.sin(a) * r, -0.4, Math.cos(a) * r], [Math.sin(a + 0.31) * r, -r * 0.78, Math.cos(a + 0.31) * r], 0.13));
  },
  bigtop(o, r) {
    o.tube(0xffd22e, 0, -0.4, 0, r, 0.8, r).cone(0xe5202c, 0, -r * 0.62, 0, r * 1.28, r * 0.6, r * 1.28);
    ring(12, (a) => o.at(0, 0, 0, a).box(0xffffff, 0, -r * 0.34, r * 0.86, r * 0.2, 0.3, r * 0.92, MATTE, 0, 0, -0.62));
    o.tube(0xffffff, 0, -r * 0.95, 0, r * 1.2, r * 0.66, r * 1.2, MATTE);
    ring(14, (a, i) => i % 2 && o.at(0, 0, 0, a).box(0xe5202c, 0, -r * 0.95, r * 1.16, r * 0.5, r * 0.64, 0.8, MATTE));
    for (let i = 0; i < 3; i++) o.hoop(0xe5202c, 0, 0.01, 0, r * (0.3 + i * 0.25), r * (0.3 + i * 0.25), 1, MATTE, 0, 0, Math.PI / 2);
  },
  merry(o, r) {
    o.tube(0xffe9b0, 0, -0.5, 0, r, 1, r).hoop(0xe5202c, 0, -0.4, 0, r, r, 5, GLOSS, 0, 0, Math.PI / 2);
    ring(12, (a, i) => o.at(0, 0, 0, a).wedge(i % 2 ? 0xff7fb6 : 0x59d5ff, 0, 0.03, r * 0.72, 2.2, 0.04, r * 0.5));
    o.tube(0xffffff, 0, 6, 0, 1.4, 12, 1.4).cone(0xe5202c, 0, 11, 0, r * 0.7, 4.6, r * 0.7).star(0xffd22e, 0, 17, 0, 1.3, 1.3, 0.5, GLOW);
    ring(10, (a) => o.ball(0xffe14a, Math.sin(a) * r * 0.68, 11, Math.cos(a) * r * 0.68, 0.34, 0.34, 0.34, GLOW));
  },
  gear(o, r) {
    o.tube(0x9aa3ad, 0, -0.6, 0, r * 0.94, 1.2, r * 0.94).tube(0x737c87, 0, -0.55, 0, r * 0.3, 1.2, r * 0.3);
    ring(12, (a) => o.at(0, 0, 0, a).slab(0x9aa3ad, 0, -0.62, r * 0.93, r * 0.24, 1.18, r * 0.2));
    ring(6, (a) => o.tube(0x59616b, Math.sin(a) * r * 0.62, -0.56, Math.cos(a) * r * 0.62, r * 0.12, 1.2, r * 0.12));
  },
  helipad(o, r) {
    o.tube(0x343a52, 0, -0.6, 0, r, 1.2, r, MATTE).hoop(0xffffff, 0, -0.02, 0, r * 0.8, r * 0.8, 1.2, GLOW, 0, 0, Math.PI / 2);
    o.box(0xffffff, -r * 0.24, 0.02, 0, 1, 0.06, r * 0.8, GLOW).box(0xffffff, r * 0.24, 0.02, 0, 1, 0.06, r * 0.8, GLOW).box(0xffffff, 0, 0.02, 0, r * 0.46, 0.06, 1, GLOW);
    o.box(0x4a5378, 0, -r * 1.6 - 1.2, 0, r * 1.45, r * 3.2, r * 1.45, TOWER);
    ring(8, (a) => o.ball(0x22e6ff, Math.sin(a) * r * 0.96, 0.1, Math.cos(a) * r * 0.96, 0.3, 0.3, 0.3, GLOW));
  },
  tower(o, r) {
    o.box(0x343a52, 0, -0.6, 0, r * 1.7, 1.2, r * 1.7, MATTE).box(0x4c4470, 0, -20.6, 0, r * 1.6, 39, r * 1.6, TOWER).tube(0x343a52, 0, -0.5, 0, r, 1, r, MATTE);
    o.hoop(0xff2ea6, 0, 0, 0, r * 0.97, r * 0.97, 1.6, GLOW, 0, 0, Math.PI / 2);
  },
  skull(o, r) {
    o.ball(0xf3e8c8, 0, -r * 0.7, 0, r * 1.08, r * 0.72, r * 1.16).slab(0xe9dcb8, 0, -r * 0.95, r * 0.95, r * 1.3, r * 0.7, r * 1.3).tube(0xf7eed4, 0, -0.35, 0, r * 0.9, 0.7, r * 0.9);
    for (const s of [-1, 1]) o.ball(0x2c2530, s * r * 0.72, -r * 0.6, r * 0.56, r * 0.36, r * 0.32, r * 0.36, MATTE).ball(0xff5a12, s * r * 0.8, -r * 0.6, r * 0.7, r * 0.13, r * 0.13, r * 0.13, GLOW).ball(0x2c2530, s * r * 0.24, -r * 0.7, r * 1.55, r * 0.13, r * 0.17, r * 0.13, MATTE);
    for (let i = 0; i < 9; i++) o.cone(0xffffff, (i - 4) * r * 0.14, -r * 1.28, r * 1.5, r * 0.08, -r * 0.34, r * 0.08);
  },
  altar(o, r) {
    o.tube(0x9c8a6a, 0, -0.8, 0, r, 1.6, r, BRICK).tube(0x7a6a52, 0, -2.6, 0, r * 1.15, 2, r * 1.15, BRICK).tube(0x9c8a6a, 0, -5, 0, r * 1.3, 2.8, r * 1.3, BRICK).cone(0x5d4636, 0, -6.4, 0, r * 1.3, -r * 1.2, r * 1.3, MATTE);
    ring(8, (a) => o.at(Math.sin(a) * r * 0.93, 0, Math.cos(a) * r * 0.93, a).slab(0xc9b48a, 0, 0.35, 0, 1.4, 0.9, 1.1).ball(0xffb01c, 0, 1.1, 0, 0.35, 0.5, 0.35, GLOW));
  },
  mushroom(o, r) {
    o.dome(0xe5202c, 0, -r * 0.34, 0, r * 1.06, r * 0.36, r * 1.06).tube(0xffe9d0, 0, -r * 0.42, 0, r * 1.03, r * 0.16, r * 1.03, MATTE).tube(0xfff4e2, 0, -r * 1.5, 0, r * 0.34, r * 2.2, r * 0.34, MATTE).cone(0xfff4e2, 0, -r * 2.6, 0, r * 0.55, r * 0.9, r * 0.55, MATTE);
    ring(6, (a) => o.ball(0xffffff, Math.sin(a) * r * 0.68, -r * 0.13, Math.cos(a) * r * 0.68, r * 0.17, r * 0.09, r * 0.17));
    o.ball(0xffffff, 0, -0.1, 0, r * 0.2, 0.3, r * 0.2);
  },
  pot(o, r) {
    o.tube(0x5a3820, 0, -0.5, 0, r * 0.95, 1, r * 0.95, MATTE).hoop(0xe08055, 0, -0.5, 0, r, r, 9, GLOSS, 0, 0, Math.PI / 2).tube(0xd4714a, 0, -r * 0.14, 0, r * 1.04, r * 0.26, r * 1.04).cone(0xc8623c, 0, -r * 0.2, 0, r * 0.98, -r * 3.2, r * 0.98).tube(0xc8623c, 0, -r * 1.1, 0, r * 0.62, r * 0.4, r * 0.62);
  },
  flower(o, r) {
    ring(12, (a, i) => o.at(0, 0, 0, a).ball(i % 2 ? 0xffd22e : 0xffb01c, 0, -0.35, r * 0.82, r * 0.3, 0.35, r * 0.62, MATTE));
    o.tube(0x6a3a1c, 0, -0.4, 0, r * 0.64, 0.8, r * 0.64, MATTE);
    for (let i = 0; i < 26; i++) o.bead(0x3d2010, Math.sin(i * 2.4) * r * 0.12 * Math.sqrt(i), 0, Math.cos(i * 2.4) * r * 0.12 * Math.sqrt(i), 0.35, 0.16, 0.35, MATTE);
    o.pipe(0x4f9e2c, [[0, -0.6, 0], [1, -r, -1], [0.4, -r * 2.4, -2], [2, -r * 4, -1]], r * 0.11, MATTE);
    o.leaf(0x5cb32f, 0.5, -r * 1.9, -1.8, r, r, r * 1.2, MATTE, 1.2).leaf(0x5cb32f, 0.5, -r * 2.4, -1.8, r, r, r * 1.2, MATTE, 4.2);
  },
  trampoline(o, r) {
    o.tube(0x1f2a44, 0, -0.12, 0, r * 0.86, 0.24, r * 0.86, MATTE).hoop(0x2fc7ff, 0, -0.15, 0, r * 0.95, r * 0.95, r * 1.3, GLOSS, 0, 0, Math.PI / 2).star(0xffd22e, 0, 0.02, 0, r * 0.45, r * 0.45, 0.04, GLOW, 0, 0, Math.PI / 2);
    ring(6, (a) => o.bar(0xc7ced8, [Math.sin(a) * r * 0.95, -0.2, Math.cos(a) * r * 0.95], [Math.sin(a) * r, -2.6, Math.cos(a) * r], 0.16));
  },
  jelly(o, r) {
    o.dome(0xff3f6e, 0, -r * 0.8, 0, r * 1.15, r * 0.82, r * 1.15).tube(0xff3f6e, 0, -r * 0.86, 0, r * 1.2, r * 0.24, r * 1.2);
    ring(12, (a) => o.ball(0xff6b8e, Math.sin(a) * r * 1.05, -r * 0.62, Math.cos(a) * r * 1.05, r * 0.26, r * 0.32, r * 0.26));
    o.tube(0xffffff, 0, -r * 1.02, 0, r * 1.6, 0.4, r * 1.6);
  },
  cannon(o, r) {
    o.tube(0x2b2f38, 0, -0.3, 0, r, 0.6, r).hoop(0xffd22e, 0, 0, 0, r * 0.95, r * 0.95, 4, GLOSS, 0, 0, Math.PI / 2).tube(0xe5202c, 0, -3, 0, r * 1.05, 5, r * 1.05).star(0xffd22e, 0, -2.5, -r * 1.08, 1.8, 1.8, 0.3);
    for (const s of [-1, 1]) o.tube(0x8a4a1e, s * r * 1.2, -4.5, 0, 3.2, 1, 3.2, WOOD, 0, Math.PI / 2).ball(0xffd22e, s * (r * 1.2 + 0.6), -4.5, 0, 0.7);
  },
};

// ---- Scenery ---------------------------------------------------------------
export function astronaut(o, c = 0xffffff) {
  o.slab(c, 0, 1.5, 0, 1.3, 1.5, 0.9).ball(0xf4f7fb, 0, 2.9, 0, 0.8).ball(0xffb01c, 0, 2.95, 0.32, 0.62, 0.55, 0.55, MIRROR).slab(0xcfd6e2, 0, 1.7, -0.75, 1.1, 1.4, 0.6);
  o.bar(c, [0.65, 2, 0], [1.6, 2.9, 0.3], 0.28).bar(c, [-0.65, 2, 0], [-1.5, 1.2, 0.5], 0.28).bar(c, [0.35, 0.8, 0], [0.55, -0.6, 0.3], 0.32).bar(c, [-0.35, 0.8, 0], [-0.6, -0.5, -0.4], 0.32);
  o.ball(0xff7a1c, 1.65, 3, 0.3, 0.32).ball(0xff7a1c, -1.55, 1.1, 0.5, 0.32).box(0xe5202c, 0.3, 1.8, 0.47, 0.35, 0.25, 0.05).box(0x2f6fe0, -0.25, 1.8, 0.47, 0.35, 0.25, 0.05);
}
export function satellite(o) {
  o.slab(0xe0b040, 0, 0, 0, 3, 3, 4.5).box(0xcfd6e2, 0, 0, 0, 22, 0.4, 0.5).cup(0xf4f7fb, 0, 1.6, 0, 1.8, 1, 1.8).bar(0xcfd6e2, [0, 1.6, 0], [0, 3.6, 0], 0.08);
  for (const s of [-1, 1]) o.box(0x1c3f9e, s * 7, 0, 0, 8.4, 0.2, 4, SOLAR);
}
export function rocket(o, c = 0xe5202c) {
  o.tube(0xffffff, 0, 9, 0, 2.6, 12, 2.6).cone(c, 0, 15, 0, 2.6, 5.5, 2.6).tube(c, 0, 6, 0, 2.66, 1.2, 2.66).ball(0x59d5ff, 0, 11.5, 2.2, 1.1, 1.1, 0.6).hoop(0xcfd6e2, 0, 11.5, 2.45, 1.15).tube(0x5b6577, 0, 2.4, 0, 1.5, 1.6, 1.5);
  ring(4, (a) => o.at(0, 0, 0, a).wedge(c, 0, 3, 2.4, 0.5, 5, 4, GLOSS, Math.PI / 2));
}
export function planet(o, c, stripe) {
  o.ball(c, 0, 0, 0, 1);
  for (let i = -2; i <= 2; i++) o.tube(stripe, 0, i * 0.3, 0, Math.sqrt(1 - (i * 0.3) ** 2) * 1.004, 0.1, Math.sqrt(1 - (i * 0.3) ** 2) * 1.004);
}
export function saucer(o, t = 0) {
  o.ball(0xaab7c4, 0, 0, 0, 5, 1.1, 5).dome(0x7dffb0, 0, 0.6, 0, 2.2, 2, 2.2).bead(0x4ac26b, 0, 1.6, 0, 0.8, 1, 0.8).bead(0x111111, -0.3, 1.8, 0.7, 0.2, 0.3, 0.15).bead(0x111111, 0.3, 1.8, 0.7, 0.2, 0.3, 0.15);
  ring(8, (a, i) => o.bead(hue((i / 8 + t) % 1), Math.sin(a + t) * 4.2, -0.3, Math.cos(a + t) * 4.2, 0.4, 0.4, 0.4, GLOW));
}
export function cloud(o, c = 0xffffff) {
  o.ball(c, 0, 0, 0, 5, 2.6, 4, CLOUD).ball(c, 4, -0.4, 1, 3.6, 2, 3, CLOUD).ball(c, -4.4, -0.5, -0.6, 3.4, 1.9, 3, CLOUD).ball(c, 1.6, 1.6, -0.5, 3, 2.2, 2.8, CLOUD).ball(c, -2, 1, 1.4, 2.8, 2, 2.6, CLOUD);
}
export function harp(o) {
  o.pipe(0xffc93c, [[0, 0, 0], [0, 9, 0], [1.5, 11, 0], [4, 10, 0], [7, 8.6, 0], [0.6, 0.5, 0]], 0.5).ball(0xffd96b, 0, 11.4, 0, 1).slab(0xe0a52a, 0.8, -0.3, 0, 4, 0.8, 2.4);
  for (let i = 1; i < 9; i++) o.bar(0xffffff, [i * 0.75, 0.4 + i, 0], [i * 0.78, 10.5 - i * 0.22, 0], 0.05);
}
export function gates(o) {
  for (const s of [-1, 1]) {
    o.tube(0xffffff, s * 8, 6, 0, 1.2, 12, 1.2).slab(0xffe9b0, s * 8, 12.4, 0, 3.4, 1, 3.4).ball(0xffd22e, s * 8, 13.8, 0, 1.1);
    for (let i = 0; i < 5; i++) o.bar(0xffd22e, [s * (1.6 + i * 1.25), 7.8, 0], [s * (1.6 + i * 1.25), 13 - Math.abs(i - 2) * 0.6, 0], 0.13).cone(0xffd22e, s * (1.6 + i * 1.25), 13 - Math.abs(i - 2) * 0.6, 0, 0.3, 0.9, 0.3);
    o.bar(0xffd22e, [s * 1.2, 8.6, 0], [s * 7, 8.6, 0], 0.16).heart(0xffd22e, s * 4, 10.4, 0, 0.9, 0.9, 0.3);
  }
}
export function plane(o, c = 0xe23a3a) {
  o.tube(0xf7f9fc, 0, 0, 0, 3, 34, 3, GLOSS, 0, 0, Math.PI / 2).ball(0xf7f9fc, 0, 0, 17, 3, 3, 5).ball(0xf7f9fc, 0, 0.5, -17, 3, 2.5, 7).ball(0x2a3350, 0, 1.1, 19.6, 2, 1, 1.9);
  o.slab(0xdfe6ee, 0, -0.8, 0, 40, 0.6, 6).slab(0xdfe6ee, 0, 1.4, -20, 14, 0.4, 3.4).slab(c, 0, 5.5, -20, 0.6, 9, 5).box(c, 0, -0.1, 0, 6.05, 0.5, 33);
  for (const s of [-1, 1]) {
    o.tube(0x8c96a8, s * 9, -2.2, 1.5, 1.4, 5, 1.4, GLOSS, 0, 0, Math.PI / 2).ball(c, s * 9, -2.2, 4, 1.3, 1.3, 1);
    for (let i = 0; i < 11; i++) o.box(0x59b4ff, s * 2.95, 0.9, i * 2.6 - 13, 0.2, 0.9, 0.8);
  }
}
export function suitcase(o, c) {
  o.slab(c, 0, 0.75, 0, 1.9, 1.5, 0.75).box(0xffffff, 0.45, 0.75, 0, 0.16, 1.52, 0.78).box(0xffffff, -0.45, 0.75, 0, 0.16, 1.52, 0.78).hoop(0x2b2f38, 0, 1.55, 0, 0.35, 0.28, 0.8);
}
export function controlTower(o) {
  o.tube(0xe9edf2, 0, 14, 0, 2.4, 28, 2.4).cup(0x59d5ff, 0, 27, 0, 6, 4, 6).tube(0xffffff, 0, 31.6, 0, 6.5, 1.2, 6.5).tube(0xe23a3a, 0, 26.6, 0, 4.7, 0.8, 4.7).bar(0xcfd6e2, [0, 32, 0], [0, 38, 0], 0.15).bead(0xff2a12, 0, 38, 0, 0.5, 0.5, 0.5, GLOW);
}
export function stairs(o) {
  o.slab(0xffc21c, 0, 1, 0, 3, 1.2, 8);
  for (let i = 0; i < 9; i++) o.box(0xe9edf2, 0, 1.6 + i * 0.55, 3.4 - i * 0.8, 2.6, 0.5, 0.9);
  for (const s of [-1, 1]) for (const f of [-3, 3]) o.tube(0x22242c, s * 1.4, 0.5, f, 0.6, 0.5, 0.6, MATTE, 0, Math.PI / 2);
}
export function windsock(o) {
  o.bar(0xffffff, [0, 0, 0], [0, 7, 0], 0.14);
  for (let i = 0; i < 5; i++) o.tube(i % 2 ? 0xffffff : 0xff5a1c, 0.8 + i * 0.9, 6.6 - i * 0.12, 0, 0.6 - i * 0.07, 0.9, 0.6 - i * 0.07, MATTE, 0, Math.PI / 2);
}
export function croissant(o) {
  for (let i = -4; i <= 4; i++) {
    const a = i * 0.36;
    o.ball(i % 2 ? 0xc87a2c : 0xe09a44, Math.sin(a) * 2.6, 0.7, Math.cos(a) * 2.6 - 1.6, 0.85, 0.95 - Math.abs(i) * 0.13, 0.95 - Math.abs(i) * 0.13, MATTE, a);
  }
}
export function cupOfTea(o, c = 0xff6b8e) {
  o.cup(c, 0, 0.4, 0, 3.4, 4.6, 3.4).tube(0x7a4420, 0, 4.2, 0, 3.1, 0.3, 3.1).donut(c, 3.9, 2.9, 0, 1.2, 1.4, 0.8).tube(0xffffff, 0, 0.2, 0, 5.6, 0.4, 5.6).heart(0xffffff, 0, 2.7, 2.85, 0.9, 0.9, 0.3, GLOSS, 0, 0, -0.2);
}
export function cutlery(o, kind = 'fork') {
  o.slab(0xd5dbe4, 0, 0, -7, 1.1, 0.4, 13);
  if (kind === 'fork') {
    o.slab(0xd5dbe4, 0, 0, 1.4, 3.6, 0.4, 4);
    for (let i = 0; i < 4; i++) o.slab(0xd5dbe4, -1.35 + i * 0.9, 0, 5.4, 0.45, 0.35, 5.4);
  } else if (kind === 'knife') o.slab(0xe8edf4, 0, 0, 4.4, 1.9, 0.3, 11).slab(0x2b2f38, 0, 0, -9, 1.5, 0.9, 9);
  else o.ball(0xd5dbe4, 0, 0, 2.4, 2.3, 0.6, 3.6);
}
export function juice(o) {
  o.cup(0xffa51c, 0, 0, 0, 2.6, 9, 2.6).tube(0xffc04a, 0, 8.4, 0, 2.4, 0.3, 2.4).bar(0xff3f7f, [0, 1, 0], [1.6, 13, 0], 0.3).tube(0xffa51c, 2.4, 9.4, 0, 1.7, 0.4, 1.7, GLOSS, 0, 0, Math.PI / 2).tube(0xfff0c0, 2.4, 9.4, 0, 1.3, 0.44, 1.3, GLOSS, 0, 0, Math.PI / 2);
}
export function cerealBox(o) {
  o.slab(0xffc21c, 0, 7, 0, 9, 14, 3).ball(0xe5202c, 0, 8.6, 1.4, 3.3, 3.3, 0.5).donut(0xffffff, 0, 8.6, 1.9, 1.5).box(0xe5202c, 0, 2.6, 1.52, 7.6, 2, 0.1);
}
export function toaster(o) {
  o.slab(0xd8dee8, 0, 3.2, 0, 9, 6, 5).slab(0x2b2f38, 0, 0.3, 0, 9.4, 0.8, 5.4).box(0x22242c, 0, 6.25, 0.9, 7, 0.1, 0.9).box(0x22242c, 0, 6.25, -0.9, 7, 0.1, 0.9).slab(0xe0a04c, 0, 6.8, 0.9, 6, 4, 0.7, MATTE).slab(0xe0a04c, 0, 7.4, -0.9, 6, 4, 0.7, MATTE).slab(0xe5202c, 4.8, 4, 0, 1, 0.8, 1.2);
}
export function lamp(o) {
  o.tube(0x8a4a1e, 0, 0.3, 0, 2.2, 0.6, 2.2, WOOD).bar(0xc9973b, [0, 0, 0], [0, 11, 0], 0.32).cone(0xffe3a0, 0, 9.5, 0, 4.4, 8, 4.4, GLOW).tube(0xffcf6b, 0, 9.4, 0, 4.5, 0.4, 4.5, GLOW);
}
export function clock(o) {
  o.slab(0x6b3a1c, 0, 11, 0, 6, 22, 3.4, WOOD).slab(0x4c2816, 0, 0.8, 0, 7, 1.8, 4.4, WOOD).slab(0x4c2816, 0, 21.6, 0, 7.2, 1.2, 4.6, WOOD).wedge(0x6b3a1c, 0, 22, 0, 6, 2, 3, WOOD).tube(0xfff8e2, 0, 17.6, 1.7, 2.3, 0.3, 2.3, GLOSS, 0, 0, Math.PI / 2).hoop(0xffd22e, 0, 17.6, 1.85, 2.4);
  o.bar(0x18151c, [0, 17.6, 1.95], [0, 19.3, 1.95], 0.1).bar(0x18151c, [0, 17.6, 1.95], [1.1, 17, 1.95], 0.12).box(0x18110c, 0, 8, 1.72, 3.6, 10, 0.1);
}
export function books(o, r, n = 5) {
  let y = 0;
  for (let i = 0; i < n; i++) {
    const h = 1 + r() * 0.8,
      w = 7 + r() * 2.4;
    const c = [0xb5305c, 0x2f6fe0, 0x2a9d6f, 0xe07a1c, 0x6b3fa0, 0xd8b13a][Math.floor(r() * 6)];
    o.at(r() - 0.5, y, r() - 0.5, r() * 0.7 - 0.35).slab(c, 0, h / 2, 0, w, h, w * 0.72).box(0xf3ead2, 0.2, h / 2, 0.1, w * 0.98, h * 0.7, w * 0.73);
    y += h;
  }
}
export function sofa(o, c = 0x2a9d8f) {
  o.slab(c, 0, 2, 0, 18, 3, 8, MATTE).slab(c, 0, 5, -3.4, 18, 7, 2.6, MATTE);
  for (const s of [-1, 1]) o.slab(c, s * 9.4, 3, 0.2, 2.6, 5.4, 8.6, MATTE).slab(0x36b8a8, s * 4.1, 3.8, 0.8, 7.8, 1.6, 6.4, MATTE).tube(0x4c2816, s * 8, 0.2, 3, 0.5, 1.6, 0.5, WOOD);
  o.at(-5, 5.6, -0.6, 0.2, 1, 0, 0.3).slab(0xffc93c, 0, 0, 0, 3.6, 3.6, 1, MATTE);
}
export function chess(o, king = true, c = 0xf7efdc) {
  o.tube(c, 0, 0.5, 0, 2, 1, 2).cone(c, 0, 1, 0, 1.6, 7, 1.6).tube(c, 0, 5.4, 0, 1.3, 0.5, 1.3);
  if (king) o.cup(c, 0, 5.6, 0, 1.4, 2.2, 1.4).slab(c, 0, 8.8, 0, 0.4, 1.8, 0.4).slab(c, 0, 9, 0, 1.3, 0.4, 0.4);
  else o.ball(c, 0, 6.6, 0, 1.2);
}
export function yarn(o, c) {
  o.ball(c, 0, 0, 0, 2.4, 2.4, 2.4, MATTE);
  for (let i = 0; i < 7; i++) o.hoop(c, 0, 0, 0, 2.38, 2.38, 2.6, GLOSS, i * 0.45, i * 0.8, i * 1.3);
}
export function cat(o, t = 0) {
  const c = 0xf08a2c,
    pale = 0xffe2bd;
  o.ball(c, 0, 12, -10, 16, 13, 20, MATTE).ball(c, 0, 22, 10, 10, 8.6, 8.4, MATTE).ball(pale, 0, 19.4, 16.4, 5, 3.4, 3.2, MATTE).ball(0xff7fa0, 0, 21.2, 19.2, 1.1, 0.8, 0.7);
  for (const s of [-1, 1]) {
    o.cone(c, s * 6, 27, 9, 3, 7, 2.4, MATTE).cone(0xff9fb0, s * 6, 27.2, 10, 1.9, 5, 1.8, MATTE);
    o.ball(0xb8f24a, s * 4, 23.6, 16.6, 2.2, 1.9, 1.4).ball(0x111111, s * 4 + Math.sin(t * 0.8) * 0.8, 23.6, 17.6, 0.6, 1.6, 0.6);
    for (let i = 0; i < 3; i++) o.bar(0xffffff, [s * 3, 19.6 + i * 0.6, 18.6], [s * 13, 18 + i * 2, 20], 0.09);
  }
  for (let i = 0; i < 6; i++) o.at(0, 0, 0).ball(0xc9641a, 0, 14, -23 + i * 5.4, 15.4 - Math.abs(i - 3) * 1.2, 12.2 - Math.abs(i - 3) * 0.6, 1, MATTE);
  for (let i = 0; i < 3; i++) o.ball(0xc9641a, (i - 1) * 2.6, 29, 11.4, 0.8, 2, 2.8, MATTE);
}
export function wheel(o, r, t) {
  for (const s of [-1, 1]) {
    o.hoop(0xff3f7f, 0, 0, s * 1.8, r, r, r * 0.6).hoop(0xffd22e, 0, 0, s * 1.8, r * 0.7, r * 0.7, r * 0.4);
    ring(12, (a) => o.bar(0xffffff, [0, 0, s * 1.8], [Math.cos(a + t) * r, Math.sin(a + t) * r, s * 1.8], 0.16));
  }
  o.tube(0xffd22e, 0, 0, 0, 1.6, 5, 1.6, GLOSS, 0, 0, Math.PI / 2);
  ring(12, (a, i) => {
    const x = Math.cos(a + t) * r,
      y = Math.sin(a + t) * r;
    o.at(x, y, 0).cup(hue(i / 12), 0, -3, 0, 1.6, 1.7, 1.6).cone(hue(i / 12), 0, -0.4, 0, 1.9, 1.3, 1.9).bar(0xffffff, [0, -1.5, 0], [0, 0, 0], 0.1).bead(0xffe14a, 0, 0.9, 0, 0.35, 0.35, 0.35, GLOW);
  });
}
export function booth(o, c = 0xe5202c) {
  o.slab(0xffe9b0, 0, 1.4, 0, 6, 2.8, 4, WOOD);
  for (let i = 0; i < 6; i++) o.box(i % 2 ? c : 0xffffff, -2.9 + i * 1.16, 5.6, 0.5, 1.16, 0.3, 5.6, MATTE, 0, 0, -0.25);
  for (const s of [-1, 1]) for (const f of [-1.8, 1.8]) o.bar(0xffffff, [s * 2.8, 0, f], [s * 2.8, 5.8, f], 0.14);
  o.bead(0xffe14a, -2.4, 3.2, 1.6, 0.5).bead(0x59d5ff, 0, 3.2, 1.6, 0.5).bead(0xff7fb6, 2.4, 3.2, 1.6, 0.5);
}
export function icecream(o, c = 0xff8fc4) {
  o.cone(0xe0a24d, 0, 6, 0, 2.3, -7, 2.3, MATTE).ball(c, 0, 7, 0, 2.7).ball(0xfff6e4, 0, 9.8, 0, 2.1).ball(0x8d5a34, 0, 12, 0, 1.5).bead(0xe8152c, 0, 13.7, 0, 0.6).bar(0x8a4a1e, [1, 9, 0], [3.4, 13, 0], 0.3);
}
export function balloons(o, n = 7, seed = 0) {
  ring(n, (a, i) => {
    const x = Math.sin(a) * 1.6,
      f = Math.cos(a) * 1.6,
      y = 6 + ((i * 1.7) % 3);
    o.ball(hue((i * 0.31 + seed) % 1), x, y, f, 1.1, 1.35, 1.1).bar(0xffffff, [0, 0, 0], [x, y - 1.3, f], 0.03);
  });
}
export function crane(o, c = 0xffb81c) {
  for (const [x, f] of [[-1.4, -1.4], [1.4, -1.4], [1.4, 1.4], [-1.4, 1.4]]) o.bar(c, [x, 0, f], [x, 44, f], 0.24);
  for (let i = 0; i < 11; i++) {
    const s = i % 2 ? 1 : -1;
    o.bar(c, [-1.4 * s, i * 4, -1.4], [1.4 * s, i * 4 + 4, -1.4], 0.12).bar(c, [-1.4 * s, i * 4, 1.4], [1.4 * s, i * 4 + 4, 1.4], 0.12).bar(c, [-1.4, i * 4, -1.4 * s], [-1.4, i * 4 + 4, 1.4 * s], 0.12).bar(c, [1.4, i * 4, -1.4 * s], [1.4, i * 4 + 4, 1.4 * s], 0.12);
  }
  o.slab(0xffffff, 2.4, 43, 1, 2.6, 3.2, 2.6).box(0x59d5ff, 2.4, 43.6, 2.35, 2.2, 1.4, 0.1).bar(c, [0, 44, 0], [0, 51, 0], 0.4);
  for (const y of [45.2, 47.4]) o.bar(c, [0, y, -12], [0, y - (y > 46 ? 1.4 : 0), 36], 0.24);
  for (let i = 0; i < 12; i++) o.bar(c, [0, 45.2, -10 + i * 3.8], [0, 47.2 - i * 0.1, -8 + i * 3.8], 0.13);
  o.bar(0x59616b, [0, 51, 0], [0, 46.4, 32], 0.08).bar(0x59616b, [0, 51, 0], [0, 47.4, -11], 0.08).slab(0x8a8f96, 0, 44, -11, 3, 3.6, 4).bar(0x59616b, [0, 45, 30], [0, 30, 30], 0.07).hoop(0xffb81c, 0, 29.4, 30, 0.8);
}
export function mixer(o) {
  o.slab(0xff7a1c, 0, 2, 3.4, 3.4, 3, 2.6).box(0x59d5ff, 0, 2.7, 4.75, 2.8, 1.1, 0.1).slab(0x59616b, 0, 1, -1.4, 3, 0.7, 8).at(0, 3.6, -1.4, 0, 1, 0, -0.35).ball(0xf4f7fb, 0, 0, 0, 2.1, 2.1, 3.4).tube(0xff7a1c, 0, 0, 0, 2.14, 0.6, 2.14, GLOSS, 0, 0, Math.PI / 2);
  for (const s of [-1, 1]) for (const f of [3.2, -1, -4]) o.tube(0x22242c, s * 1.6, 0.8, f, 0.9, 0.7, 0.9, MATTE, 0, Math.PI / 2);
}
export function digger(o) {
  o.slab(0xffc21c, 0, 3.2, 0, 4.4, 2.8, 5).slab(0x59d5ff, 1, 5.4, 0.6, 2.2, 2.2, 2.6).pipe(0xffc21c, [[-1, 3.6, 2.4], [-1, 8, 5.6], [-1, 6.6, 9.8], [-1, 2.6, 10.6]], 0.42).slab(0x59616b, -1, 1.8, 10.2, 2.4, 2, 1.8);
  for (const s of [-1, 1]) o.slab(0x22242c, s * 1.9, 0.9, 0, 1.4, 1.8, 6.4, MATTE);
}
export function loo(o, c = 0x2f8fe0) {
  o.slab(c, 0, 2.2, 0, 2.4, 4.4, 2.4).dome(0xffffff, 0, 4.3, 0, 1.3, 0.7, 1.3).box(0xffffff, 0, 2.1, 1.22, 1.7, 3.6, 0.06).heart(c, 0, 3.2, 1.28, 0.3, 0.3, 0.06);
}
export function pipes(o) {
  for (const [x, y] of [[-2.4, 1.2], [0, 1.2], [2.4, 1.2], [-1.2, 3.3], [1.2, 3.3], [0, 5.4]]) o.tube(0xb4b9bf, x, y, 0, 1.2, 9, 1.2, MATTE, 0, 0, Math.PI / 2).tube(0x3a3f48, x, y, 0, 0.9, 9.06, 0.9, MATTE, 0, 0, Math.PI / 2);
}
export function ribs(o, r, n = 9, gap = 6) {
  for (let i = 0; i < n; i++) {
    const q = r * (0.72 + 0.28 * Math.sin(((i + 0.5) / n) * Math.PI));
    for (const s of [-1, 1]) o.pipe(0xf3e8c8, [[0, 0, i * gap], [s * q * 0.8, q * 0.42, i * gap], [s * q, q * 1.02, i * gap - 1], [s * q * 0.72, q * 1.62, i * gap - 1.8], [s * q * 0.3, q * 1.85, i * gap - 2.4]], 0.62);
  }
}
export function ammonite(o, c = 0xc9a06a) {
  for (let i = 0; i < 26; i++) {
    const a = i * 0.52,
      r = 5.4 * Math.exp(-i * 0.085);
    o.ball(i % 2 ? c : 0xe6c896, Math.cos(a) * r, Math.sin(a) * r, 0, r * 0.34, r * 0.34, r * 0.4);
  }
}
export function idol(o) {
  o.slab(0x8b7a5e, 0, 7, 0, 9, 14, 7, BRICK).slab(0x9c8a6a, 0, 14.6, 0.4, 10, 1.6, 8, BRICK).slab(0x5d4636, 0, 10, 3.6, 7.4, 1.2, 1, MATTE).slab(0x9c8a6a, 0, 8, 4, 1.6, 4, 2, MATTE).box(0x1c1218, 0, 3.6, 3.52, 5.4, 2.4, 0.2, MATTE);
  for (const s of [-1, 1]) o.ball(0xff5a12, s * 2.2, 8.8, 3.5, 0.9, 0.7, 0.5, GLOW).ball(0x8b7a5e, s * 5, 8, 0, 1, 2.2, 1.4, MATTE);
  for (let i = 0; i < 5; i++) o.box(0xf3e8c8, -2 + i, 4.4, 3.7, 0.6, 0.9, 0.3);
}
export function torch(o) {
  o.bar(0x5d4636, [0, 0, 0], [0, 4, 0], 0.3).cup(0x7a5d48, 0, 4, 0, 0.9, 1, 0.9).cone(0xff7a1c, 0, 4.7, 0, 0.7, 2, 0.7, GLOW).cone(0xffe14a, 0, 4.7, 0, 0.4, 1.3, 0.4, GLOW);
}
export function skyscraper(o, h, c, w = 12) {
  o.box(c, 0, -h / 2, 0, w, h, w, TOWER).box(0x262b40, 0, 0.3, 0, w + 0.6, 0.8, w + 0.6, MATTE).box(0x4a5378, w * 0.2, 1.6, 0, w * 0.3, 2.4, w * 0.3, MATTE).bar(0xcfd6e2, [-w * 0.3, 0, 0], [-w * 0.3, 8, 0], 0.12).bead(0xff2a12, -w * 0.3, 8, 0, 0.45, 0.45, 0.45, GLOW);
}
export function waterTower(o) {
  o.tube(0xa8693a, 0, 7, 0, 3, 5, 3, WOOD).cone(0x59616b, 0, 9.5, 0, 3.4, 2.4, 3.4);
  ring(4, (a) => o.bar(0x59616b, [Math.sin(a) * 2.6, 0, Math.cos(a) * 2.6], [Math.sin(a) * 2.2, 4.6, Math.cos(a) * 2.2], 0.2));
}
export function neonArrow(o, c = 0xff2ea6) {
  for (const s of [-1, 1]) o.bar(c, [0, 0, 0], [s * 3, 3, 0], 0.32, GLOW);
  o.bar(c, [0, 0, 0], [0, 8, 0], 0.32, GLOW);
}
export function noodles(o) {
  o.cup(0xe5202c, 0, 0, 0, 4.4, 4, 4.4).tube(0xf2c46a, 0, 3.5, 0, 4, 0.4, 4, MATTE);
  for (let i = 0; i < 9; i++) o.hoop(0xffe0a0, Math.sin(i * 2.4) * 2, 3.8, Math.cos(i * 2.4) * 2, 1.2, 1.2, 2, MATTE, 0, 0, 1.3 + i);
  o.bar(0x8a4a1e, [1, 3.6, 0], [4.5, 11, 1], 0.22).bar(0x8a4a1e, [0.2, 3.6, 0], [2.6, 11.4, 1], 0.22).ball(0xffffff, -1.6, 4, 1, 1.1, 0.5, 1.4).ball(0xffb300, -1.6, 4.3, 1, 0.6, 0.4, 0.6);
}
export function gnome(o, hat = 0xe5202c, coat = 0x2f6fe0) {
  o.ball(coat, 0, 3.6, 0, 3, 3.4, 2.7).tube(0x4c2816, 0, 2.9, 0, 3.05, 0.6, 2.75).slab(0xffd22e, 0, 2.9, 2.7, 1.1, 0.9, 0.3).ball(skinTone, 0, 7.6, 0, 1.9, 1.8, 1.8).ball(0xffffff, 0, 6, 1.1, 1.9, 2.3, 1.2, MATTE).cone(0xffffff, 0, 5.6, 1.4, 1.5, -3.2, 0.8, MATTE);
  o.ball(0xe8896a, 0, 7.6, 1.9, 0.62).cone(hat, 0, 8.4, -0.1, 2.3, 6.4, 2.3).tube(hat, 0, 8.5, -0.1, 2.45, 0.6, 2.45);
  for (const s of [-1, 1]) o.bead(0x111111, s * 0.72, 8, 1.62, 0.24, 0.32, 0.2).bead(0xff9f8a, s * 1.15, 7.3, 1.4, 0.45).bead(0xffffff, s * 0.72, 8.5, 1.6, 0.5, 0.2, 0.3).ball(0x3a2418, s * 1.4, 0.7, 0.8, 1.2, 0.8, 1.8).bar(coat, [s * 2.6, 4.8, 0], [s * 3.6, 3, 1.6], 0.75).bead(skinTone, s * 3.7, 2.8, 1.9, 0.75);
}
export function sunflower(o, h = 18, r = 3.4) {
  o.pipe(0x4f9e2c, [[0, 0, 0], [0.6, h * 0.5, 0.3], [0, h, 0]], 0.42, MATTE).leaf(0x5cb32f, 0.4, h * 0.35, 0, 5, 5, 6, MATTE, 1).leaf(0x5cb32f, 0.4, h * 0.5, 0, 5, 5, 6, MATTE, 4);
  const q = o.at(0, h, 0.4, 0, 1, 0, -1.15);
  ring(14, (a, i) => q.at(0, 0, 0, a).ball(i % 2 ? 0xffd22e : 0xffb01c, 0, 0, r * 0.95, r * 0.24, 0.2, r * 0.55, MATTE));
  q.ball(0x6a3a1c, 0, 0.1, 0, r * 0.62, 0.5, r * 0.62, MATTE);
}
export function daisy(o, h = 9, c = 0xffffff) {
  o.bar(0x4f9e2c, [0, 0, 0], [0.4, h, 0], 0.2, MATTE);
  ring(9, (a) => o.at(0.4, h, 0, a).ball(c, 0, 0, 1.4, 0.55, 0.16, 1.1, MATTE));
  o.bead(0xffc21c, 0.4, h + 0.1, 0, 0.8, 0.4, 0.8, MATTE);
}
export function wateringCan(o, c = 0x2fc7c9) {
  o.tube(c, 0, 3, 0, 3, 6, 3).bar(c, [0, 1.6, 2.6], [0, 6.6, 7.6], 0.6).tube(c, 0, 7, 8, 1.6, 0.7, 1.6, GLOSS, 0, 0, -0.8).pipe(c, [[0, 5.6, -2.8], [0, 6.4, -5.2], [0, 2, -5], [0, 1.2, -2.8]], 0.36).pipe(c, [[0, 6, 1.8], [0, 8.6, 1], [0, 8.6, -1], [0, 6, -1.8]], 0.32);
}
export function snail(o, c = 0xe07a5a) {
  o.ball(0xf0cf9a, 0, 0.7, 0.4, 1.3, 0.8, 4.2).ball(0xf0cf9a, 0, 1.6, 4, 0.9, 1.5, 0.9);
  for (let i = 0; i < 14; i++) o.ball(i % 2 ? c : 0xffd9a0, 0, 3 + Math.sin(i * 0.6) * 2 * Math.exp(-i * 0.13), -0.8 + Math.cos(i * 0.6) * 2 * Math.exp(-i * 0.13), 1.3 * Math.exp(-i * 0.05), 1.5 * Math.exp(-i * 0.1), 1.5 * Math.exp(-i * 0.1));
  for (const s of [-1, 1]) o.bar(0xf0cf9a, [s * 0.4, 2.6, 4.2], [s * 0.8, 4.6, 4.8], 0.13).bead(0x111111, s * 0.8, 4.7, 4.8, 0.32);
}
export function ladybird(o) {
  o.dome(0xe5202c, 0, 0.5, 0, 2.2, 1.9, 2.8).ball(0x18151c, 0, 1, 2.5, 1.2, 1, 1).box(0x18151c, 0, 1.4, -0.2, 0.14, 2, 5);
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) o.bead(0x18151c, s * 1.1, 1.9 - Math.abs(i - 1) * 0.35, 1.4 - i * 1.4, 0.45, 0.3, 0.45).bar(0x18151c, [s * 1.6, 0.6, 1.4 - i * 1.4], [s * 2.8, -0.1, 1.6 - i * 1.6], 0.11);
  for (const s of [-1, 1]) o.bead(0xffffff, s * 0.6, 1.4, 3.1, 0.3);
}
export function toadstool(o, c = 0xe5202c, h = 5) {
  o.tube(0xfff4e2, 0, h / 2, 0, h * 0.13, h, h * 0.13, MATTE).dome(c, 0, h * 0.86, 0, h * 0.5, h * 0.42, h * 0.5);
  ring(5, (a) => o.bead(0xffffff, Math.sin(a) * h * 0.33, h * 1.14, Math.cos(a) * h * 0.33, h * 0.08, h * 0.05, h * 0.08));
}
export function flamingo(o) {
  o.ball(0xff6fa8, 0, 6, 0, 1.7, 1.5, 2.6).pipe(0xff6fa8, [[0, 6.6, 2], [0, 9, 3.4], [0, 11.4, 2.4], [0, 12.2, 3.4]], 0.4).ball(0xff6fa8, 0, 12.2, 3.6, 0.7).cone(0x18151c, 0, 12, 4.2, 0.35, 1.3, 0.35, GLOSS, 0, 0, -2);
  o.bar(0xffc21c, [0.5, 0, 0], [0.5, 5, 0], 0.14).bar(0xffc21c, [-0.5, 2.6, 0.9], [-0.5, 5, 0], 0.14);
}

// ---- Things to hurl about: small, drawn every frame -------------------------
export const litter = {
  duck: (o) => o.bead(0xffd22e, 0, 0.55, 0, 0.62, 0.52, 0.8).bead(0xffd22e, 0, 1.2, 0.4, 0.42).bead(0xff7a1c, 0, 1.12, 0.85, 0.22, 0.1, 0.24).bead(0x111111, 0.2, 1.32, 0.72, 0.08).bead(0x111111, -0.2, 1.32, 0.72, 0.08),
  cone: (o) => o.box(0xff5a1c, 0, 0.06, 0, 1.1, 0.12, 1.1).cone(0xff5a1c, 0, 0.1, 0, 0.42, 1.5, 0.42).post(0xffffff, 0, 0.75, 0, 0.27, 0.26, 0.27),
  star: (o) => o.star(0xffe14a, 0, 0.9, 0, 0.9, 0.9, 0.35, GLOW),
  puff: (o) => o.bead(0xffffff, 0, 0.8, 0, 0.9, 0.7, 0.8, CLOUD).bead(0xffffff, 0.6, 0.6, 0.2, 0.5, 0.5, 0.5, CLOUD),
  suitcase: (o, i) => suitcase(o, [0xe5202c, 0x2f8fe0, 0x2a9d6f, 0x8a5ad0, 0xffa51c][i % 5]),
  cube: (o) => o.slab(0xffffff, 0, 0.6, 0, 1.2, 1.2, 1.2),
  berry: (o) => o.bead(0xe8203a, 0, 0.7, 0, 0.66, 0.8, 0.66).cone(0x4f9e2c, 0, 1.2, 0, 0.5, 0.35, 0.5),
  loop: (o, i) => o.donut(hue((i * 0.2) % 1, 0.6), 0, 0.5, 0, 0.55, 0.55, 0.5, MATTE, 0, 0, 1.2),
  domino: (o) => o.slab(0x18151c, 0, 1.7, 0, 1.8, 3.4, 0.5).bead(0xffffff, 0, 2.5, 0.26, 0.24, 0.24, 0.08).bead(0xffffff, -0.45, 0.9, 0.26, 0.24, 0.24, 0.08).bead(0xffffff, 0.45, 0.9, 0.26, 0.24, 0.24, 0.08).bead(0xffffff, -0.45, 0.9, -0.26, 0.24, 0.24, 0.08),
  block: (o, i) => o.slab(hue((i * 0.23) % 1), 0, 0.8, 0, 1.6, 1.6, 1.6),
  pin: (o) => o.pin(0xffffff, 0, 0, 0, 2.2).post(0xe5202c, 0, 1.42, 0, 0.2, 0.12, 0.2),
  popcorn: (o) => o.bead(0xfff4d0, 0, 0.5, 0, 0.5).bead(0xffe9a8, 0.35, 0.7, 0, 0.4).bead(0xfff4d0, -0.3, 0.75, 0.2, 0.4),
  barrel: (o) => o.post(0xe07a1c, 0, 0.9, 0, 0.62, 1.8, 0.62).post(0xffffff, 0, 0.9, 0, 0.64, 0.4, 0.64),
  crate: (o) => o.slab(0xc98f4a, 0, 0.8, 0, 1.6, 1.6, 1.6, WOOD),
  skull: (o) => o.bead(0xf7eed4, 0, 0.75, 0, 0.6, 0.6, 0.66).slab(0xf7eed4, 0, 0.25, 0.25, 0.6, 0.4, 0.5).bead(0x18151c, 0.22, 0.75, 0.52, 0.17).bead(0x18151c, -0.22, 0.75, 0.52, 0.17),
  urn: (o) => o.cup(0xb9582f, 0, 0, 0, 0.6, 1.2, 0.6).post(0xe08055, 0, 1.25, 0, 0.7, 0.16, 0.7),
  can: (o, i) => o.post(hue((i * 0.37) % 1), 0, 0.7, 0, 0.42, 1.4, 0.42).post(0xdfe6ee, 0, 1.42, 0, 0.36, 0.08, 0.36),
  box: (o) => o.slab(0xd2a56a, 0, 0.7, 0, 1.5, 1.3, 1.3, MATTE).box(0xf2e2b8, 0, 0.7, 0, 0.3, 1.32, 1.32, MATTE),
  gnomelet: (o) => gnome(o.at(0, 0, 0, Math.PI, 0.17)),
  apple: (o) => o.bead(0xd8202c, 0, 0.6, 0, 0.62).bar(0x5b3a1c, [0, 1.1, 0], [0.1, 1.5, 0], 0.05).bead(0x6cc23c, 0.25, 1.35, 0, 0.26, 0.07, 0.14),
};
export { ring, LAVA, VINE, CHECK };

import { lerp } from '../math.js';
import { CHECK, CLOUD, GLOSS, GLOW, HAZARD, LAVA, MATTE, SOLAR, WOOD, BRICK, rgb, hue } from '../wild/gfx.js';

const mix = (a, b, t) => rgb(a).map((v, i) => lerp(v, rgb(b)[i], t));
const wobble = (n) => {
  const v = Math.sin(n * 127.1) * 43758.5;
  return v - Math.floor(v);
};
// How each kind of road looks. top(i, u, s) colours one tile: i is the metre
// along, u runs from -1 to 1 across.
export const skins = {
  solar: { thick: 0.35, strips: 4, top: () => [0x1c3f9e, SOLAR], side: 0xcfd6e2, curb: 0xe9edf5 },
  hull: { thick: 1.6, strips: 3, top: (i, u) => [Math.abs(u) < 0.2 ? 0xff7a1c : i % 8 < 4 ? 0xe6eaf2 : 0xd3d9e4, GLOSS], side: 0x8c96a8, curb: 0xff7a1c },
  rainbow: { thick: 0.5, strips: 7, top: (i, u) => [hue(0.8 * (1 - (u + 1) / 2), 0.6, 0.95), MATTE], side: 0xffffff, curb: 0xffffff, sideKind: CLOUD },
  cloud: { thick: 1.6, strips: 3, top: () => [0xffffff, CLOUD], side: 0xffffff, sideKind: CLOUD, curb: 0x9fc0ff },
  jet: { thick: 5, strips: 5, top: (i, u) => [i % 5 === 0 ? 0xb4c0d0 : Math.abs(u) > 0.75 ? 0xdfe6ee : 0xffffff, GLOSS], side: 0xf4f7fb, curb: 0xe23a3a },
  belt: { thick: 0.9, strips: 3, top: (i) => [i % 3 ? 0x2b2f38 : 0x3d434f, MATTE], side: 0xffc21c, sideKind: HAZARD, curb: 0xc7ced8 },
  tarmac: { thick: 1.2, strips: 5, top: (i, u) => [Math.abs(u) < 0.12 && i % 6 < 3 ? 0xffffff : 0x4a5160, MATTE], side: 0x767f90, curb: 0xffc21c },
  bacon: { thick: 0.7, strips: 6, top: (i, u) => { const v = Math.sin(u * 5.5 + Math.sin(i * 0.35) * 0.9); return [v > 0.45 ? 0xffd9bd : v > -0.1 ? 0xe2705a : 0xa8301f, GLOSS]; }, side: 0xc04a35, curb: 0xffd9bd },
  toast: { thick: 2, strips: 3, top: (i, u) => [Math.abs(u) > 0.7 ? 0xa3602a : mix(0xf1c27a, 0xd99a4e, wobble(i * 3 + Math.round(u * 5))), MATTE], side: 0x9a5524, curb: 0x8a4a1e },
  waffle: { thick: 1.4, strips: 7, top: (i, u) => [i % 3 === 0 || Math.abs((u * 3.5) % 1) < 0.18 ? 0xe9a94c : 0xb8742a, GLOSS], side: 0xd18f38, curb: 0xe9a94c },
  chocolate: { thick: 1.6, strips: 4, top: (i) => [i % 4 === 0 ? 0x3d1f12 : 0x6a3a22, GLOSS], side: 0x4c2816, curb: 0x7a4528 },
  book: { thick: 1.7, strips: 3, top: (i, u, road) => [Math.abs(u) > 0.72 ? 0xe8c25a : road.tone, GLOSS], side: 0xf3ead2, curb: 0xe8c25a },
  piano: { thick: 1.5, strips: 5, top: (i, u) => { const k = i % 7; return [u > -0.2 && [1, 2, 4, 5, 6].includes(k) && i % 1 === 0 ? 0x18151c : 0xfdfbf4, GLOSS]; }, side: 0x1b1720, curb: 0x8b1a2b, tile: 1.7 },
  rug: { thick: 0.35, strips: 7, top: (i, u) => [Math.abs(u) > 0.82 ? 0xe9c46a : (i + Math.round(u * 3)) % 6 < 2 ? 0x264653 : (i - Math.round(u * 3)) % 6 < 2 ? 0xe76f51 : 0xa4262c, MATTE], side: 0xe9c46a, curb: 0xe9c46a },
  shelf: { thick: 0.9, strips: 2, top: () => [0xa8693a, WOOD], side: 0x7c4722, sideKind: WOOD, curb: 0x7c4722 },
  coaster: { thick: 0.5, strips: 5, top: (i, u) => [Math.abs(Math.abs(u) - 0.8) < 0.15 ? 0xffe14a : i % 2 ? 0xff3f7f : 0xffffff, GLOSS], side: 0x2fc7c9, curb: 0xffe14a },
  helter: { thick: 0.8, strips: 4, top: (i, u) => [Math.floor(i / 6) % 2 ? 0xffd22e : 0xff8f1c, GLOSS], side: 0xe5202c, curb: 0xe5202c },
  tent: { thick: 0.6, strips: 3, top: (i) => [Math.floor(i / 3) % 2 ? 0xffffff : 0xe5202c, MATTE], side: 0xffd22e, curb: 0xffd22e },
  girder: { thick: 0.9, strips: 5, top: (i, u) => [Math.abs(u) > 0.7 || i % 5 === 0 ? 0xc43a1d : 0xe0552b, GLOSS], side: 0xa52d14, curb: 0xffc21c },
  plank: { thick: 0.35, strips: 4, top: (i, u) => [mix(0xd9a866, 0xb88344, wobble(Math.round(u * 4) + Math.floor(i / 7) * 3)), WOOD], side: 0x9a6a34, curb: 0xffc21c },
  crate: { thick: 5.2, strips: 3, top: (i, u, road) => [i % 3 ? road.tone : mix(road.tone, 0x000000, 0.25), GLOSS], side: (i, road) => [i % 2 ? road.tone : mix(road.tone, 0x000000, 0.28), GLOSS], curb: 0xffffff },
  concrete: { thick: 1.4, strips: 3, top: (i) => [i % 9 === 0 ? 0x8a8f96 : 0xb4b9bf, MATTE], side: 0x8a8f96, curb: 0xffc21c, curbKind: HAZARD },
  bone: { thick: 1.6, strips: 5, top: (i, u) => [i % 5 === 0 ? 0xd3c39c : Math.abs(u) < 0.2 ? 0xfff8e2 : 0xefe3c4, GLOSS], side: 0xcbb98e, curb: 0xfff8e2 },
  temple: { thick: 2.6, strips: 4, top: (i, u) => [mix(0x9c8a6a, 0x7a6a52, wobble(Math.floor(i / 3) * 7 + Math.round(u * 2))), BRICK], side: 0x7a5d48, sideKind: BRICK, curb: 0x5d4636 },
  basalt: { thick: 1.8, strips: 4, top: (i, u) => [wobble(i * 5 + Math.round(u * 4)) > 0.86 ? 0xffffff : 0x3d3540, wobble(i * 5 + Math.round(u * 4)) > 0.86 ? LAVA : MATTE], side: 0x2c2530, curb: 0x54454f },
  roof: { thick: 1, strips: 4, top: (i, u) => [Math.abs(u) > 0.8 ? 0x565d78 : 0x343a52, MATTE], side: 0x262b40, curb: 0x22e6ff, curbKind: GLOW },
  neon: { thick: 0.5, strips: 6, top: (i, u) => [Math.abs(u) > 0.75 ? 0xff2ea6 : i % 6 < 1 ? 0x22e6ff : 0x1c1838, Math.abs(u) > 0.75 || i % 6 < 1 ? GLOW : GLOSS], side: 0xff2ea6, sideKind: GLOW, curb: 0x22e6ff, curbKind: GLOW },
  billboard: { thick: 0.6, strips: 3, top: () => [0xffd22e, CHECK], side: 0x222639, curb: 0xffffff },
  hose: { thick: 1.4, strips: 5, top: (i, u) => [Math.abs(u) < 0.2 ? 0xffe14a : 0x2fae4a, GLOSS], side: 0x1f7d35, curb: 0x2fae4a },
  grass: { thick: 1.8, strips: 4, top: (i, u) => [mix(0x6cc23c, 0x4f9e2c, wobble(i * 3 + Math.round(u * 6))), MATTE], side: 0x7a4b2a, curb: 0xf3efe2 },
  fence: { thick: 0.5, strips: 3, top: (i) => [i % 2 ? 0xffffff : 0xe8ecef, WOOD], side: 0xd2d8dc, curb: 0xffffff },
  terracotta: { thick: 1.2, strips: 3, top: (i) => [i % 4 ? 0xd4714a : 0xb9582f, MATTE], side: 0xa44a27, curb: 0xe58a62 },
};

// Turn a road's cross-sections into triangles.
export function bakeRoad(bake, road) {
  const skin = skins[road.skin];
  if (!skin) throw Error('No skin called ' + road.skin);
  const { points } = road,
    n = skin.strips;
  const edge = (p, u, y = 0) => {
    const c = Math.cos(p.a),
      s = Math.sin(p.a);
    return [p.x + c * p.w * u, p.y + y, -(p.d - s * p.w * u)];
  };
  const tile = skin.tile || 1;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i],
      mid = Math.floor((a.s + b.s) / 2 / tile / 1.2);
    const l = Math.hypot(b.x - a.x, b.d - a.d) || 1,
      fall = (b.y - a.y) / l,
      dirx = (b.x - a.x) / l,
      dirz = -(b.d - a.d) / l,
      q = Math.hypot(1, fall);
    const up = [(-fall * dirx) / q, 1 / q, (-fall * dirz) / q],
      right = [-dirz, 0, dirx];
    for (let j = 0; j < n; j++) {
      const u0 = (j / n) * 2 - 1,
        u1 = ((j + 1) / n) * 2 - 1;
      const [c, k] = skin.top(mid, (u0 + u1) / 2, road);
      bake.quad(edge(a, u0), edge(a, u1), edge(b, u1), edge(b, u0), up, c, k);
    }
    const [sc, sk] = typeof skin.side === 'function' ? skin.side(mid, road) : [skin.side, skin.sideKind ?? MATTE];
    const t = road.thick ?? skin.thick;
    for (const u of [-1, 1])
      bake.quad(edge(a, u), edge(b, u), edge(b, u, -t), edge(a, u, -t), right.map((v) => v * u), sc, sk);
    bake.quad(edge(a, -1, -t), edge(a, 1, -t), edge(b, 1, -t), edge(b, -1, -t), [0, -1, 0], sc, sk === GLOW ? MATTE : sk);
    // A painted edge where there is no rail to lean on.
    if (!road.rail && skin.curb)
      for (const s of [-1, 1]) bake.quad(edge(a, s * 0.93, 0.03), edge(a, s, 0.03), edge(b, s, 0.03), edge(b, s * 0.93, 0.03), up, skin.curb, MATTE);
    if (road.rail) {
      const h = 0.85,
        c = skin.curb,
        k = skin.curbKind ?? GLOSS;
      for (const s of [-1, 1]) {
        const inner = 1 - 0.3 / a.w,
          i2 = 1 - 0.3 / b.w;
        bake.quad(edge(a, s * inner), edge(b, s * i2), edge(b, s * i2, h), edge(a, s * inner, h), right.map((v) => -v * s), c, k);
        bake.quad(edge(a, s), edge(b, s), edge(b, s, h), edge(a, s, h), right.map((v) => v * s), c, k);
        bake.quad(edge(a, s * inner, h), edge(b, s * i2, h), edge(b, s, h), edge(a, s, h), up, c, k);
      }
    }
  }
  for (const [p, s] of [[points[0], -1], [points.at(-1), 1]]) {
    const t = road.thick ?? skin.thick;
    const [sc, sk] = typeof skin.side === 'function' ? skin.side(0, road) : [skin.side, skin.sideKind ?? MATTE];
    bake.quad(edge(p, -1), edge(p, 1), edge(p, 1, -t), edge(p, -1, -t), [Math.sin(p.a) * s, 0, -Math.cos(p.a) * s], sc, sk);
  }
}

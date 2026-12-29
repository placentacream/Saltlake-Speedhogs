import { clamp, lerp, model, mul, norm } from '../math.js';
import { race } from '../state.js';
import { CLOTH, GLOSS, GLOW, GROUND, LEAF, MATTE, METAL, ROOF, WIND, WOOD } from './gfx.js';
import { add, bake, ball, beam, box, cone, dome, glow, hoop, kit, lathe, once, put, stamp, tube, wedge } from './gfx.js';
import { boom, chime, hiss, moo, thunder } from './sound.js';
import { burst, finish, held, hud, pop, shake, spark } from './core.js';
import { along, bikeFrame, carry, dice, ease, frame, mix, settle, steering } from './pilot.js';
import { cottage, cow, oak, pine } from './props.js';

// Round and round the inside of a tornado, up to the hole at the top. Most of
// a farm is up here too.
const TOP = 640,
  START = 16;
const wide = (h) => 25 + 8 * Math.sin(h / 90) + h * 0.105 + 26 * clamp((h - 520) / 160, 0, 1) ** 2;
const funnel = lathe(
  Array.from({ length: 70 }, (_, i) => [wide(i * 10), i * 10]),
  56
);
let s, junk, herd, lives, saved, next, bolts, nextBolt, hurtAt, out, count, pace, best;

const parts = {
  cow: once(() => bake(() => cow(kit(model(0, -2.4, 0, 1.9, 1.9, 1.9))))),
  barn: once(() =>
    bake(() => {
      put(box, 0xb5342f, WOOD, 0, 0, 0, 11, 7, 13);
      put(wedge, 0x5a4a44, ROOF, 0, 3.5, 0, 13, 5, 14.5);
      for (const z of [6.6, -6.6]) {
        put(box, 0xffffff, MATTE, 0, -0.6, z, 5.4, 5.8, 0.2);
        put(box, 0x8a2420, WOOD, 0, -0.6, z * 1.01, 4.8, 5.3, 0.2);
        for (const k of [0.8, -0.8]) put(box, 0xffffff, MATTE, 0, -0.6, z * 1.03, 0.4, 6.4, 0.2, 0, k);
        put(ball, 0x1a1216, MATTE, 0, 5, z, 0.9, 0.9, 0.3);
      }
    })
  ),
  tractor: once(() =>
    bake(() => {
      put(box, 0x2f8f3f, GLOSS, 0, 0.6, -1.2, 2, 1.7, 4.2);
      put(box, 0x2f8f3f, GLOSS, 0, 1, 1.9, 2.8, 1.1, 2);
      for (const x of [-1.2, 1.2]) for (const z of [0.8, 2.6]) put(tube, 0x1d1f26, METAL, x, 2.7, z, 0.09, 2.6, 0.09);
      put(box, 0x2f8f3f, GLOSS, 0, 4, 1.7, 3, 0.2, 2.6);
      put(tube, 0x1d1f26, METAL, 0.6, 2.4, -2, 0.16, 2.4, 0.16);
      for (const k of [-1, 1]) {
        put(tube, 0x17151c, MATTE, k * 1.8, 0, 1.9, 1.8, 0.9, 1.8, 0, Math.PI / 2);
        put(tube, 0xffc22e, GLOSS, k * 1.8, 0, 1.9, 0.95, 0.96, 0.95, 0, Math.PI / 2);
        put(tube, 0x17151c, MATTE, k * 1.3, -0.7, -2.4, 1, 0.6, 1, 0, Math.PI / 2);
        put(tube, 0xffc22e, GLOSS, k * 1.3, -0.7, -2.4, 0.5, 0.66, 0.5, 0, Math.PI / 2);
        put(ball, 0xfff0b0, GLOW, k * 0.6, 0.9, -3.4, 0.28);
      }
    })
  ),
  truck: once(() =>
    bake(() => {
      put(box, 0x3a78c2, GLOSS, 0, 0.4, -2.2, 3, 2, 3);
      put(box, 0x3a78c2, GLOSS, 0, 2, -1.6, 2.8, 1.5, 1.9);
      put(box, 0x9fd4e8, GLOSS, 0, 2.05, -2.6, 2.4, 1.1, 0.12);
      put(box, 0x9a6b3e, WOOD, 0, 0, 1.6, 3.1, 0.4, 4.8);
      for (const k of [-1, 1]) {
        put(box, 0x9a6b3e, WOOD, k * 1.5, 0.8, 1.6, 0.15, 1.4, 4.8);
        for (const z of [-2.3, 2.6]) {
          put(tube, 0x17151c, MATTE, k * 1.5, -0.7, z, 0.9, 0.6, 0.9, 0, Math.PI / 2);
          put(tube, 0xd5dbe0, METAL, k * 1.5, -0.7, z, 0.45, 0.66, 0.45, 0, Math.PI / 2);
        }
        put(ball, 0xfff0b0, GLOW, k * 1, 0.6, -3.75, 0.3);
      }
      put(box, 0xd5dbe0, METAL, 0, 0.5, -3.75, 1.4, 0.8, 0.1);
      for (let i = 0; i < 5; i++) put(ball, 0xff8a1c, GLOSS, (i % 3) - 1, 0.9, 0.3 + i * 0.7, 0.75, 0.6, 0.75);
    })
  ),
  tree: once(() =>
    bake(() => {
      oak(kit(model(0, -5, 0, 1.4, 1.4, 1.4)));
      for (let i = 0; i < 7; i++) put(cone, 0x5a3a26, WOOD, Math.cos(i * 0.9) * 0.9, -5.2, Math.sin(i * 0.9) * 0.9, 0.3, 2.4, 0.3, 0, Math.cos(i) * 1.2 + Math.PI, Math.sin(i));
    })
  ),
  house: once(() => bake(() => cottage(kit(model(0, -5, 0, 1.6, 1.6, 1.6)), 0xf6d9c0, 0x3f6fa0))),
  bath: once(() =>
    bake(() => {
      put(ball, 0xffffff, GLOSS, 0, 0, 0, 1.7, 1.3, 2.9);
      put(ball, 0x66c8f0, GLOSS, 0, 0.55, 0, 1.4, 0.8, 2.5);
      put(hoop, 0xffffff, GLOSS, 0, 0.6, 0, 1.7, 2.9, 2, 0, 0, Math.PI / 2);
      for (const k of [-1, 1]) for (const z of [-1.5, 1.5]) put(ball, 0xf0c04c, METAL, k * 1, -1.4, z, 0.3, 0.45, 0.3);
      put(tube, 0xf0c04c, METAL, 0, 1.4, -2.7, 0.13, 1.7, 0.13);
      put(ball, 0xe0a47e, GLOSS, 0, 1.8, 1.1, 0.75);
      put(dome, 0xff8fc4, GLOSS, 0, 2, 1.1, 0.85, 0.75, 0.85);
      put(tube, 0x9a6b3e, WOOD, 0.9, 1.7, 0.2, 0.1, 2.6, 0.1, 0, -0.6);
      for (const k of [-1, 1]) put(ball, 0x17121f, GLOSS, k * 0.25, 1.9, 0.42, 0.1);
      for (let i = 0; i < 9; i++) put(ball, 0xffffff, GLOSS, Math.sin(i * 2.4) * 1.1, 1.1, Math.cos(i * 2.4) * 1.9, 0.4);
    })
  ),
  piano: once(() =>
    bake(() => {
      put(box, 0x15101a, GLOSS, 0, 0.6, 0, 5, 1, 4.4);
      put(ball, 0x15101a, GLOSS, 1.1, 0.6, -2, 1.5, 0.5, 1.9);
      put(box, 0x15101a, GLOSS, 1.6, 2.1, -0.4, 0.25, 4, 4.4, 0, -0.9);
      put(box, 0xffffff, GLOSS, 0, 0.75, 2.6, 4.6, 0.25, 1);
      for (let i = 0; i < 16; i++) if (i % 7 !== 2 && i % 7 !== 6) put(box, 0x15101a, GLOSS, -2.1 + i * 0.28, 0.95, 2.4, 0.14, 0.2, 0.6);
      for (const [x, z] of [[-2, 1.8], [2, 1.8], [0.8, -2.8]]) put(tube, 0x15101a, GLOSS, x, -1, z, 0.18, 2.4, 0.18);
    })
  ),
  caravan: once(() =>
    bake(() => {
      put(box, 0xf4f1ea, GLOSS, 0, 0.6, 0, 4, 3.6, 7.4);
      put(box, 0x37b5a9, GLOSS, 0, 0, 0, 4.06, 0.9, 7.46);
      put(tube, 0xf4f1ea, GLOSS, 0, 2.3, 0, 2, 7.4, 2, 0, 0, Math.PI / 2);
      for (const k of [-1, 1]) {
        for (const z of [-2, 0.6]) put(box, 0xffd98a, GLOW, k * 2.03, 1.3, z, 0.1, 1.2, 1.7);
        put(tube, 0x17151c, MATTE, k * 1.8, -1.4, 0.6, 0.9, 0.5, 0.9, 0, Math.PI / 2);
      }
      put(box, 0xd8232f, CLOTH, 3.3, 2.4, -1, 2.6, 0.15, 4.4, 0, -0.25);
    })
  ),
  hay: once(() =>
    bake(() => {
      put(tube, 0xe0b84a, GROUND, 0, 0, 0, 2.2, 2.9, 2.2, 0, Math.PI / 2);
      for (const x of [-0.8, 0, 0.8]) put(hoop, 0xa8802c, MATTE, x, 0, 0, 2.15, 2.15, 0.7, Math.PI / 2);
    })
  ),
  shark: once(() =>
    bake(() => {
      // Nobody can explain the shark.
      put(ball, 0x6b8494, GLOSS, 0, 0, 0, 1.7, 1.6, 4.8);
      put(ball, 0xf0f4f4, GLOSS, 0, -0.5, -0.4, 1.45, 1.25, 4.2);
      put(wedge, 0x6b8494, GLOSS, 0, 1.2, 0.4, 2.6, 2.4, 0.3, Math.PI / 2, 0, 0.3);
      put(wedge, 0x6b8494, GLOSS, 0, 0.6, 5, 1.8, 3, 0.3, Math.PI / 2);
      put(wedge, 0x6b8494, GLOSS, 0, -0.4, 5, 1.6, 2, 0.3, Math.PI / 2, 0, Math.PI);
      for (const k of [-1, 1]) {
        put(wedge, 0x6b8494, GLOSS, k * 1.4, -0.5, -0.6, 1.6, 2.6, 0.25, 0, -k * 2);
        put(ball, 0x0e0a12, GLOSS, k * 1.15, 0.5, -3, 0.24);
      }
      put(ball, 0x7a1a2a, GLOSS, 0, -0.85, -3.5, 1.05, 0.5, 0.9);
      for (let i = -4; i <= 4; i++) put(cone, 0xffffff, GLOSS, i * 0.2, -0.5, -4.3 + Math.abs(i) * 0.09, 0.11, 0.42, 0.11, 0, 0, Math.PI);
    })
  ),
};
const big = { cow: 3.6, barn: 7.4, tractor: 4, truck: 4.4, tree: 5.4, house: 7.4, bath: 3.6, piano: 3.8, caravan: 4.8, hay: 3, shark: 4 };
const names = { barn: 'Barn!', tractor: 'Tractor!', truck: 'Truck!', tree: 'Tree!', house: 'House!', bath: 'Bath time!', piano: 'Piano!', caravan: 'Caravan!', hay: 'Hay!', shark: 'Why is there a shark?' };

const farm = once(() =>
  bake(() => {
    const from = dice(31);
    for (let i = -9; i <= 9; i++)
      for (let j = -9; j <= 9; j++) put(box, [0x7fae46, 0xd9b649, 0x9a7a4a, 0x5f9a3f, 0xb9c25a][Math.floor(from(0, 5))], GROUND, i * 92, -0.5 + from(-0.1, 0.1), j * 92, 88, 1, 88);
    put(box, 0x8f7f63, GROUND, 0, -1.2, 0, 1800, 1, 1800);
    for (let i = 0; i < 70; i++) {
      const a = i * 2.4,
        r = from(75, 620);
      if (i % 3) pine(kit(model(Math.cos(a) * r, 0, Math.sin(a) * r)), from(10, 22));
      else cottage(kit(model(Math.cos(a) * r, 0, Math.sin(a) * r, 1.6, 1.6, 1.6, a)), 0xf0e2c4, 0xb5452f);
    }
  })
);
const spot = (a, h, lift = 0) => {
  const r = wide(h) - lift;
  return [Math.cos(a) * r, h, Math.sin(a) * r];
};
const inward = (a) => [-Math.cos(a), 0, -Math.sin(a)];
const round = (a) => [-Math.sin(a), 0, Math.cos(a)];

export const twister = {
  name: 'Tornado rodeo',
  goal: 'Ride up the inside. Round up the cows.',
  keys: 'A climb · D drop · Shift faster · N nitro',
  touch: 'Left arrow climbs · right arrow drops · N₂O for nitro',
  far: 1900,
  ownGround: true,
  unbreakable: true,
  course: { name: 'Tornado Rodeo', distance: 100000, openGround: true },
  begin() {
    s = { a: 0, h: START, v: 40, tip: 0, spin: 0, slip: 0 };
    junk = [];
    herd = [];
    bolts = [];
    lives = 5;
    saved = 0;
    next = 0.1;
    nextBolt = 14;
    hurtAt = -9;
    out = null;
    count = 0;
    pace = 0;
    best = 0;
    this.place();
  },
  respawn() {},
  place() {
    const f = norm(mix(round(s.a), [0, 1, 0], clamp(s.tip * 0.62, -0.6, 0.6)));
    const up = norm(mix(inward(s.a), [0, 1, 0], 0.12));
    const m = Math.sin(s.spin) * 0.9;
    carry(spot(s.a, s.h, 0.3 + Math.abs(m) * 2), f, norm(up.map((v, k) => v * Math.cos(s.spin) + [0, -1, 0][k] * Math.sin(s.spin))), s.v);
  },
  step(dt, w) {
    const p = race.p,
      t = w.time;
    if (out) {
      // Out of the top, over the clouds, and down the other side.
      out.t += dt;
      const f = norm(mix(out.f, [out.f[0], -0.25, out.f[2]], clamp(out.t / 3.4, 0, 1)));
      out.at = along(out.at, f, 62 * dt);
      const r = norm([-f[2], 0, f[0]]);
      const flip = clamp(out.t / 1.7, 0, 1) * 6.283;
      const up = norm([r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]]);
      carry(out.at, f, norm(up.map((v, k) => v * Math.cos(flip) + r[k] * Math.sin(flip))), 62);
      return;
    }
    const steer = steering();
    s.tip = lerp(s.tip, -steer, ease(11, dt));
    const quick = (held('shift') ? 1.16 : 1) + (race.boosting ? 0.42 : 0);
    s.v = lerp(s.v, 48 * quick, ease(1.4, dt));
    s.a += (s.v * dt) / wide(s.h);
    s.spin *= Math.exp(-dt * 2.3);
    s.slip *= Math.exp(-dt * 1.5);
    const climb = s.tip * (s.tip > 0 ? 15 : 19) + 5.6 * quick - s.slip;
    s.h = clamp(s.h + climb * dt, 8, TOP + 9);
    best = Math.max(best, s.h);
    if (w.over) {
      s.h = Math.max(8, s.h - dt * 40);
      this.place();
      return;
    }
    // New wreckage swings in from the far side.
    pace = clamp(s.h / TOP, 0, 1);
    if (t > next) {
      next = t + lerp(0.7, 0.5, pace);
      count++;
      const hard = Object.keys(names);
      const kind = count % 4 === 1 ? 'cow' : hard[Math.floor(Math.random() * hard.length)];
      const reach = 110 / wide(s.h);
      const h = s.h + 10 + (Math.random() - 0.45) * 46;
      if (h > 6 && h < TOP - 14 && !junk.some((q) => Math.abs(q.h - h) < 7 && Math.abs(q.a - s.a - reach) * wide(h) < 14))
        junk.push({ kind, a: s.a + Math.max(reach, 1.7), h, w: kind === 'cow' ? 27 : 8 + Math.random() * 15, rise: 3 + Math.random() * 5, seed: Math.random() * 9 });
    }
    for (const q of junk) {
      q.a += (q.w * dt) / wide(q.h);
      q.h += q.rise * dt;
      if (q.hit) {
        q.lift = (q.lift || 0) + 24 * dt;
        continue;
      }
      const da = (q.a - s.a) * wide(s.h),
        dh = q.h - s.h;
      if (Math.abs(da) > big[q.kind] + 1.4 || Math.hypot(da * 0.8, dh) > big[q.kind] + (q.kind === 'cow' ? 2.6 : 0)) continue;
      q.hit = true;
      if (q.kind === 'cow') {
        herd.push({ seed: q.seed });
        saved++;
        p.nitro = Math.min(100, p.nitro + 20);
        q.gone = true;
        moo();
        chime(saved % 14);
        pop(['Yee-haw!', 'Moo!', 'Gotcha!', 'Round ’em up!', 'Holy cow!'][saved % 5], '#ffd22e', 0.8);
        burst(...spot(s.a, s.h, 2), 14, 9, 0.6, [0xffffff, 0xffd22e], { fall: 4 });
      } else if (t - hurtAt > 1.1) this.hurt(names[q.kind], 30);
    }
    junk = junk.filter((q) => !q.gone && (q.a - s.a) * wide(q.h) > -26 && (q.lift || 0) < 30);
    if (t > nextBolt) {
      nextBolt = t + lerp(4.6, 2.5, pace);
      const lead = 1.35;
      bolts.push({ a: s.a + (s.v * lead) / wide(s.h), t: 0, lead, h: s.h + 8 * lead });
    }
    for (const b of bolts) {
      const was = b.t;
      b.t += dt;
      if (was < b.lead && b.t >= b.lead) {
        thunder();
        shake(1.1);
        w.flash = 1;
        const at = spot(b.a, b.h, 1);
        burst(...at, 26, 18, 1.3, [0xffffff, 0x9fd8ff, 0xffe23d], { fall: 6 });
        if (Math.hypot((b.a - s.a) * wide(s.h), b.h - s.h) < 7.5) this.hurt('Zapped!', 26);
        else if (Math.hypot((b.a - s.a) * wide(s.h), b.h - s.h) < 20) pop('Close one!', '#8dff5a', 0.6);
      }
    }
    bolts = bolts.filter((b) => b.t < b.lead + 0.35);
    w.flash = Math.max(0, (w.flash || 0) - dt * 4);
    if (t > (w.gust || 0)) {
      w.gust = t + 0.7;
      hiss(1, 0.13 + pace * 0.1, 420 + 260 * Math.sin(t), 'bandpass', 700);
    }
    const mark = Math.floor(s.h / 160);
    if (mark > (w.mark || 0)) {
      w.mark = mark;
      pop(['', 'Higher!', 'Halfway up!', 'Nearly at the top!'][mark] || 'Out you go!', '#9ff0ff', 1.1);
    }
    this.place();
    if (w.over) return;
    if (s.h >= TOP) {
      out = { t: 0, at: spot(s.a, s.h, 2), f: norm([Math.cos(s.a + 1.2) * 0.75, 1.15, Math.sin(s.a + 1.2) * 0.75]) };
      out.start = out.at;
      shake(2);
      boom(1.4);
      for (let i = 0; i < 4; i++) burst(...out.at, 34, 30, 3, [0xffffff, 0xffd22e, 0x9ff0ff], { fall: 5 });
      pop('Yee-haw!', '#ffd22e', 2.4);
      finish(true, 'Eye of the storm', 'Out of the top with ' + saved + (saved === 1 ? ' cow' : ' cows') + ' in ' + t.toFixed(0) + ' seconds. They want to go again.', saved, (v) => v + ' cows');
    }
  },
  hurt(text, slip) {
    const w = race.wild;
    if (w.time - hurtAt < 1.1 || w.over) return;
    hurtAt = w.time;
    lives--;
    s.slip = slip * 1.6;
    s.spin = 6.283;
    s.v *= 0.7;
    shake(1.5);
    boom(0.8);
    pop(text, '#ff5a3d', 0.8);
    burst(...spot(s.a, s.h, 2), 22, 14, 1, [0xc9a26a, 0xffffff, 0x8a5228], { fall: 8 });
    for (let i = 0; i < 2 && herd.length; i++) {
      herd.pop();
      saved--;
      junk.push({ kind: 'cow', a: s.a + 0.15 + i * 0.2, h: s.h + 9 + i * 6, w: 62, rise: 12, seed: i, hit: true });
    }
    if (lives <= 0) finish(false, 'Blown away', 'You got ' + Math.round(best) + ' of ' + TOP + ' metres up, and the cows got further.', 0, (v) => v + ' cows');
  },
  camera(shot, dt, w) {
    if (out) {
      settle();
      const a = 2.4 + out.t * 0.5 - Math.atan2(out.f[0], -out.f[2]);
      return { ...shot, x: out.at[0], d: -out.at[2], eye: along(out.at, [Math.cos(a) * 21, 7 + 26 * Math.max(0, 1 - out.t / 1.2), Math.sin(a) * 21], 1), target: along(out.at, out.f, -5), fov: 66 };
    }
    settle();
    const r = wide(s.h);
    w.lift = lerp(w.lift ?? s.h, s.h, ease(8, dt));
    w.tilt = lerp(w.tilt ?? 0, s.tip, ease(4, dt));
    const eye = spot(s.a - 10.5 / r, w.lift - 1.6 - w.tilt * 2, 5.4),
      target = spot(s.a + 13 / r, w.lift + 3 + w.tilt * 3, 2.8);
    const up = norm(mix(inward(s.a), [0, 1, 0], 0.5));
    return { ...shot, x: s.a, d: 0, baseY: s.h, eye, target: mix(target, spot(s.a, s.h, 2.4), 0.45), up, fov: 76 + (race.boosting ? 10 : 0) };
  },
  look(w) {
    const u = out ? 1 : pace,
      z = (w.flash || 0) * 0.5;
    return {
      kind: 3,
      cloud: [1, 1, 1],
      top: mix([0.36, 0.52, 0.62], [0.22, 0.56, 0.98], u),
      horizon: mix([0.62, 0.62, 0.52], [0.8, 0.92, 1], u),
      glow: [0.6, 0.5, 0.3],
      glowDir: [0.3, 0.8, -0.3],
      fog: mix([0.55, 0.5, 0.42], [0.86, 0.9, 0.96], u).map((v) => Math.min(1, v + z)),
      fogStart: out ? 300 : 70,
      fogEnd: out ? 1800 : 470 + u * 300,
      sun: [0.35, 0.9, 0.2],
      sunCol: [0.72 + z, 0.68 + z, 0.56 + z],
      ambient: mix([0.52, 0.5, 0.52], [0.66, 0.68, 0.74], u).map((v) => v + z),
    };
  },
  draw(w) {
    const t = w.time,
      p = race.p;
    if (s.h < 420 || out) stamp(farm());
    put(funnel, out ? 0xe4e8ee : [lerp(0.86, 0.74, pace), lerp(0.62, 0.78, pace), lerp(0.42, 1.05, pace)], WIND, 0, 0, 0, 1);
    // A collar of cloud round the rim.
    if (s.h > 300)
      for (let i = 0; i < 90; i++) {
        const a = i * 0.3 + t * 0.22,
          r = 118 + ((i * 47) % 210);
        glow(Math.cos(a) * r, TOP + 44 + Math.sin(i * 1.7) * 13, Math.sin(a) * r, 40 + (i % 5) * 8, 0xffffff, 0.66, true);
      }
    // Straw, planks and leaves, by the hundred.
    for (let i = 0; i < 150; i++) {
      const spin = 0.7 + ((i * 7) % 10) * 0.06,
        a = i * 2.4 + t * spin,
        h = s.h - 60 + ((((i * 13.7 + t * (5 + (i % 7))) % 170) + 170) % 170),
        at = spot(a, Math.max(1, h), 1.5 + (i % 9) * 1.6);
      if (i % 3 === 0) put(box, 0x9a6b3e, WOOD, ...at, 0.35, 2.6, 0.12, i + t * 3, t * 4 + i);
      else put(box, i % 3 === 1 ? 0xe2bf55 : 0x6d9a3f, i % 3 === 1 ? MATTE : LEAF, ...at, 0.12, 1.1, 0.4, t * 5 + i, t * 3 + i);
    }
    for (let i = 0; i < 40; i++) {
      const a = i * 2.4 + t * 1.5,
        h = s.h - 40 + ((i * 29) % 110);
      glow(...spot(a, Math.max(1, h), 4), 9, 0xcfc0a4, 0.13, true);
    }
    for (const q of junk) {
      const at = spot(q.a, q.h, 2.6 + (q.lift || 0) + (q.kind === 'cow' ? 0.4 : big[q.kind] * 0.35));
      const m = mul(frame(at, round(q.a), inward(q.a)), model(0, 0, 0, 1, 1, 1, Math.sin(t * 0.9 + q.seed) * 0.8, Math.sin(t * 1.3 + q.seed) * 0.5, Math.cos(t * 1.1 + q.seed) * 0.45 + (q.hit ? t * 5 : 0)));
      stamp(parts[q.kind](), m);
      if (q.kind === 'cow') {
        // A lasso loop marks the ones to catch.
        const g = mul(frame(spot(q.a, q.h, 3), round(q.a), inward(q.a)), model(0, 0, 0, 1, 1, 1, t * 2));
        add(hoop, mul(g, model(0, 0, 0, 4.6, 4.6, 3, 0, 0, Math.PI / 2)), 0xffd22e, GLOW);
        glow(...at, 8, 0xffd23d, 0.35);
      }
    }
    // The herd follows on a rope.
    const from = bikeFrame();
    let last = [from[12] + from[4] * 1.1, from[13] + from[5] * 1.1, from[14] + from[6] * 1.1];
    herd.slice(-12).forEach((q, i) => {
      let at;
      if (out) at = along(along(out.at, norm(out.f), -7 - i * 6), [0, 1, 0], Math.sin(t * 4 + i) - Math.max(0, out.t - 1.6) * 0.1 * i);
      else at = spot(s.a + (3 - i * 1.3) / wide(s.h), s.h - 4.6 - i * 3 - Math.sin(t * 2 + i) * 0.8, 2.6 + Math.sin(t * 3 + i * 1.4));
      const f = norm(last.map((v, k) => v - at[k]));
      stamp(parts.cow(), mul(frame(at, f, out ? [0, 1, 0] : inward(s.a)), model(0, 0, 0, 0.55, 0.55, 0.55, 0, Math.sin(t * 5 + i) * 0.4)));
      beam(0xd9b06a, WOOD, last, along(at, f, 0.9), 0.05);
      last = along(at, f, -1.6);
    });
    for (const b of bolts) {
      const live = b.t >= b.lead,
        blink = Math.floor(b.t * 11) % 2;
      const at = spot(b.a, b.h, 0.8);
      const m = frame(at, round(b.a), inward(b.a));
      if (!live) {
        add(hoop, mul(m, model(0, 0, 0, 7, 7, 2, 0, 0, Math.PI / 2)), blink ? 0xffffff : 0x5ac8ff, GLOW);
        add(hoop, mul(m, model(0, 0, 0, 7 * (1 - b.t / b.lead), 7 * (1 - b.t / b.lead), 2, 0, 0, Math.PI / 2)), 0xffe23d, GLOW);
      } else {
        let a = [0, b.h + 130, 0];
        for (let i = 1; i <= 7; i++) {
          const q = mix([0, b.h + 130, 0], at, i / 7).map((v, k) => v + (i < 7 ? Math.sin(i * 7 + k * 3 + Math.floor(t * 30)) * 6 : 0));
          beam(0xffffff, GLOW, a, q, 0.8);
          a = q;
        }
        glow(...at, 26, 0x9fd8ff, 0.9);
      }
    }
    if (out && out.t < 3) for (let i = 0; i < 3; i++) spark(...along(out.at, out.f, -3), (Math.random() - 0.5) * 16, (Math.random() - 0.5) * 16, (Math.random() - 0.5) * 16, 1.2, 1.4, [0xffd22e, 0xff7ab0, 0x4de1ff][i], { fall: 5 });
    hud({
      score: '♥'.repeat(Math.max(0, lives)) || '0',
      label: saved + (saved === 1 ? ' cow · ' : ' cows · ') + Math.round(p.speed * 3.6) + ' km/h',
      bar: clamp(s.h / TOP, 0, 1),
      barLabel: Math.max(0, Math.round(TOP - s.h)) + ' m to the top',
    });
  },
};
if (__TEST__)
  (window.wildPilots ??= {}).twister = () => {
    let want = s.h + 20,
      worst = 1e9;
    for (let h = s.h - 24; h < s.h + 34; h += 2.5) {
      let cost = (s.h + 34 - h) * 0.1;
      for (const q of junk) {
        const da = (q.a - s.a) * wide(s.h),
          at = Math.max(0, da) / 34;
        if (da < -6 || da > 70 || q.hit) continue;
        const g = Math.abs(q.h + q.rise * at - s.h - clamp(h - s.h, -16 * at, 18 * at)) - big[q.kind];
        if (q.kind === 'cow') cost -= g < 1 ? 5 : 0;
        else if (g < 3) cost += (80 - da) * 0.3;
      }
      for (const b of bolts) if (Math.abs(b.h - s.h - clamp(h - s.h, -16 * (b.lead - b.t), 18 * (b.lead - b.t))) < 9) cost += 20;
      if (cost < worst) ((worst = cost), (want = h));
    }
    return clamp((s.h + 6 - want) * 0.18, -1, 1);
  };

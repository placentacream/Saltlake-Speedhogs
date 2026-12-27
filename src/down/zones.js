import { GLOSS, GLOW, LAVA, MATTE, WOOD, hue } from '../wild/gfx.js';
import * as P from './props.js';

const skin = 0xf2b48c;
const pick = (list, r) => list[Math.floor(r() * list.length)];
const bright = [0xe5202c, 0x2f8fe0, 0x2a9d6f, 0xffc21c, 0x8a5ad0, 0xff7a1c];

// Ten worlds, top to bottom. route() lays the way down (see route.js), and
// scenery() fills the space around it once every road is known.
export const zones = [
  {
    name: 'Space junk',
    line: '2,000 metres up. There is only one way to go.',
    look: { stars: 1, kind: 0, top: [0.01, 0.01, 0.06], horizon: [0.07, 0.08, 0.27], deep: [0.24, 0.42, 0.78], glow: [0.4, 0.35, 0.6], fogEnd: 2300, ambient: [0.44, 0.46, 0.62], sunCol: [0.92, 0.88, 0.82] },
    splats: ['Houston, you are a problem', 'Lost in space', 'One giant leap. Too giant.'],
    route(S, T) {
      const m = (this.m = {});
      m.start = T.pad(17, { look: 'station', check: true, in: 0 });
      T.lane({ len: 26, w: 5, skin: 'hull', drop: 1 });
      m.first = T.mark();
      m.solar = T.road({ to: 44, R: 76, drop: 13, w: 5, skin: 'solar', rail: true });
      T.hop(8, 5);
      m.rock = T.pad(11, { look: 'asteroid' });
      m.arm = T.road({ to: 34, R: 66, drop: 9, w: 4.5, skin: 'hull' });
      T.hop(9, 6);
      T.lane({ len: 24, w: 5, skin: 'solar', drop: 2 });
      m.gear = T.pad(12, { look: 'gear', spin: 0.5 });
      T.lane({ len: 14, w: 4, skin: 'hull', drop: 2 });
      m.coil = T.coil({ r: 24, turns: 1.5, drop: 28, w: 4.5, skin: 'solar', rail: true, side: -1 });
      T.hop(8, 5);
      m.dish = T.pad(12, { look: 'dish', dish: 2.2 });
      m.last = T.road({ to: 36, R: 74, drop: 12, w: 5, skin: 'hull', skew: 0.62, boost: true });
      m.edge = T.mark();
      S.litter(m.solar, 'star', { n: 6 });
      S.litter(m.last, 'cone', { n: 8 });
    },
    scenery(S) {
      const { m } = this;
      S.sign(m.start, 0, 9, 17, 'ONLY DOWN', '#fff', '#d8232f', 17, 4.2);
      S.sign(m.start, 0, 5.6, 17, '2,000 M TO GO', '#101426', '#ffd22e', 12, 2.6);
      const gate = S.pen(m.start, 0, 0, 17);
      for (const s of [-1, 1]) gate.bar(0xe6eaf2, [s * 7.6, 0, 0], [s * 7.6, 12, 0], 0.5).ball(0xff7a1c, s * 7.6, 12.4, 0, 1, 1, 1, GLOW);
      P.rocket(S.pen(m.start, -11, 0, -7, 0.3, 0.8));
      S.post(m.start, -11, 0, -7, 2.6, 16);
      P.astronaut(S.pen(m.start, 9, 0.6, 9, 2.6, 1.1));
      P.astronaut(S.pen(m.start, 11.5, 0.6, 4, 2.2, 1.1), 0xffc21c);
      S.sign(m.edge, 0, 7, 2, 'JUMP!\nAIM FOR THE CLOUD', '#fff', '#2f6fe0', 12, 3);
      S.scatter(42, 7, (o, r) => o.at(0, 0, 0, r() * 6, 0.5 + r() * 0.9, r() * 3).rock(pick([0x7f7590, 0x6a6080, 0x94809a], r), 0, 0, 0, 6, 4.6, 5, MATTE).tube(0x59506c, 0, 3.9, 0, 1.6, 0.6, 1.6, MATTE), { r1: 200 });
      S.scatter(10, 13, (o, r) => P.satellite(o.at(0, 0, 0, r() * 6, 1, r(), r())), { r1: 180 });
      S.scatter(12, 4, (o, r) => P.astronaut(o.at(0, 0, 0, r() * 6, 1.6, r() * 2 - 1, r() * 2 - 1), pick([0xffffff, 0xffc21c, 0x59d5ff], r)), { r1: 130 });
      S.scatter(5, 16, (o, r) => P.rocket(o.at(0, 0, 0, r() * 6, 1.2, r() * 0.8, r() * 0.8), pick(bright, r)), { r1: 170 });
      P.planet(S.pen(m.start, -420, 120, 700, 0, 150, 0.4), 0xe8a25c, 0xc97a44);
      S.pen(m.start, -420, 120, 700, 0, 1, 0.5).hoop(0xf2dcae, 0, 0, 0, 260, 260, 26, GLOSS, 0, 0, 1.3).hoop(0xd9b98a, 0, 0, 0, 220, 220, 22, GLOSS, 0, 0, 1.3);
      P.planet(S.pen(m.start, 620, 60, 260, 0, 90, -0.3), 0x5ab0e8, 0x8fd2f7);
      P.planet(S.pen(m.start, 160, 330, 620, 0, 48, 0.3), 0xe05a4a, 0xb93f38);
      S.hazard('saucer', m.arm.points[Math.floor(m.arm.points.length / 2)], { span: 15, period: 5, up: 1.6 });
      S.hazard('saucer', m.last.points[Math.floor(m.last.points.length * 0.55)], { span: 16, period: 4.4, up: 1.6 });
      S.live(m.start, 120, 60, 260, (o, t) => P.saucer(o.at(Math.sin(t * 0.5) * 60, Math.sin(t) * 10, Math.cos(t * 0.5) * 60, 0, 3), t));
    },
  },
  {
    name: 'Cloud nine',
    line: 'Heaven, but with worse handrails.',
    look: { stars: 0.25, kind: 3, top: [0.16, 0.34, 0.85], horizon: [1, 0.72, 0.8], deep: [0.99, 0.86, 0.9], glow: [0.6, 0.35, 0.2], fogEnd: 1500, ambient: [0.62, 0.56, 0.68], sunCol: [0.6, 0.52, 0.42] },
    splats: ['You fell from grace', 'Not very angelic', 'Harp-breaking'],
    route(S, T) {
      const m = (this.m = {});
      m.land = T.leap({ drop: 96, v: 17, r: 20, look: 'cloud' });
      m.bow = T.road({ to: 70, R: 70, drop: 24, w: 5, skin: 'rainbow', rail: true, boost: true });
      T.hop(10, 6);
      m.c1 = T.pad(10, { look: 'cloud', soft: true });
      T.hop(7, 6);
      m.c2 = T.pad(9, { look: 'cloud', soft: true });
      T.lane({ len: 18, w: 4, skin: 'cloud', soft: true, drop: 2 });
      m.b1 = T.spring({ up: 14, len: 30, drop: 5, r: 6.5, look: 'balloon', tone: 0 });
      T.lane({ len: 20, w: 5.5, skin: 'cloud', soft: true });
      m.b2 = T.spring({ up: 15, len: 32, drop: 9, r: 6.5, look: 'balloon', tone: 2 });
      m.arrive = T.lane({ len: 26, w: 5.5, skin: 'cloud', soft: true, drop: 3 });
      m.gate = T.mark();
      m.bow2 = T.road({ to: 62, R: 62, drop: 20, w: 4.5, skin: 'rainbow', wave: 2, waves: 3, rail: true });
      T.hop(9, 6);
      m.last = T.road({ to: 28, R: 72, drop: 5, w: 5, skin: 'cloud', soft: true, skew: 0.62 });
      m.edge = T.mark();
      S.litter(m.arrive, 'puff', { n: 9 });
      S.litter(m.last, 'puff', { n: 6 });
    },
    scenery(S) {
      const { m } = this;
      P.gates(S.pen(m.gate, 0, 0, 0));
      S.sign(m.gate, 0, 16.6, 0, 'HEAVEN\nNO PARKING', '#7a4b00', '#fff3c4', 11, 3.2);
      P.harp(S.pen(m.land, -13, 0, 6, -0.5));
      P.harp(S.pen(m.arrive.points[5], 11, -1, 0, 0.6, 1.4));
      S.scatter(95, 9, (o, r) => P.cloud(o.at(0, 0, 0, r() * 6, 0.8 + r() * 1.5)), { r1: 230 });
      S.scatter(9, 14, (o, r) => { const q = o.at(0, 12, 0, r() * 6, 1); P.pads.balloon(q, 7, Math.floor(r() * 4)); }, { r0: 60, r1: 200 });
      S.scatter(9, 5, (o, r) => P.harp(o.at(0, 0, 0, r() * 6, 0.7)), { r1: 120 });
      S.scatter(16, 3, (o, r) => o.heart(pick([0xff5f8f, 0xffa3c0, 0xe5202c], r), 0, 0, 0, 2.4, 2.4, 0.9, GLOSS, r() * 6), { r1: 110 });
      S.scatter(14, 3, (o, r) => o.star(0xffe14a, 0, 0, 0, 2, 2, 0.7, GLOW, r() * 6), { r1: 140 });
      S.hazard('storm', m.bow2.points[Math.floor(m.bow2.points.length * 0.36)], { up: 11 });
      S.hazard('storm', m.bow2.points[Math.floor(m.bow2.points.length * 0.72)], { up: 11, phase: 1.4 });
      S.sign(m.edge, 0, 7, 2, 'DEPARTURES', '#ffd22e', '#18181c', 12, 3);
      for (const s of [-1, 1]) S.live(m.bow.points[20], s * 20, 10, 0, (o, t) => o.at(0, Math.sin(t + s) * 3, 0, Math.sin(t * 0.3 * s) * 2).ball(0xffffff, 0, 0, 0, 1.1, 1, 1.6).ball(skin, 0, 1.6, 0.9, 0.8).hoop(0xffe14a, 0, 2.9, 0.9, 0.7, 0.7, 0.7, GLOW, 0, 0, 1.4).ball(0xffffff, 1.7, 0.8 + Math.sin(t * 9) * 0.5, -0.3, 1.5, 0.3, 0.8).ball(0xffffff, -1.7, 0.8 + Math.sin(t * 9) * 0.5, -0.3, 1.5, 0.3, 0.8));
    },
  },
  {
    name: 'Lost luggage',
    line: 'Your bag is here. So is everyone else’s.',
    look: { kind: 3, top: [0.1, 0.42, 0.9], horizon: [0.72, 0.88, 1], deep: [0.6, 0.8, 0.96], glow: [0.35, 0.3, 0.2], fogEnd: 1300, ambient: [0.5, 0.55, 0.66], sunCol: [0.78, 0.74, 0.66] },
    splats: ['Delayed indefinitely', 'Please fasten your seatbelt', 'Baggage mishandled'],
    route(S, T) {
      const m = (this.m = {});
      m.land = T.leap({ drop: 78, v: 17, r: 18, look: 'carousel', flip: true });
      m.belt = T.road({ to: 58, R: 74, drop: 15, w: 4.6, skin: 'belt', flow: 5, rail: true });
      T.hop(9, 6);
      m.jet = T.lane({ len: 46, w: 3.4, skin: 'jet', drop: 0.4 });
      T.hop(8, 5);
      m.spin = T.pad(13, { look: 'carousel', spin: -0.55 });
      m.run = T.road({ to: 48, R: 66, drop: 9, w: 6, skin: 'tarmac', boost: true });
      T.hop(16, 8);
      m.run2 = T.road({ to: 26, R: 70, drop: 4, w: 6, skin: 'tarmac' });
      T.hop(8, 5);
      m.jet2 = T.lane({ len: 40, w: 3.4, skin: 'jet', bend: -14 });
      T.hop(8, 6);
      m.belt2 = T.road({ to: 54, R: 60, drop: 17, w: 4.6, skin: 'belt', flow: -3, rail: true });
      m.belt3 = T.road({ to: 26, R: 68, drop: 6, w: 5, skin: 'belt', flow: 8, skew: 0.62 });
      m.edge = T.mark();
      S.litter(m.belt, 'suitcase', { n: 14 });
      S.litter(m.belt2, 'suitcase', { n: 12 });
      S.litter(m.run, 'cone', { n: 8, sides: true });
      S.litter(m.belt3, 'suitcase', { n: 8 });
    },
    scenery(S) {
      const { m } = this;
      for (const j of [m.jet, m.jet2]) {
        const c = j.points[Math.floor(j.points.length / 2)];
        const o = S.pen(c, 0, -2.6, 0);
        o.slab(0xdfe6ee, 0, -0.6, 1, 46, 0.7, 8).slab(0xdfe6ee, 14, 1, -20, 0.1, 0.1, 0.1).ball(0xf7f9fc, 0, 0, 24, 3.3, 2.5, 5.5).ball(0x2a3350, 0, 1, 26.4, 2.2, 0.9, 2.4);
        for (const s of [-1, 1]) {
          o.tube(0x8c96a8, s * 11, -2.4, 3, 1.6, 6, 1.6, GLOSS, 0, 0, Math.PI / 2).ball(0xe23a3a, s * 11, -2.4, 6, 1.5, 1.5, 1);
          for (let i = 0; i < 13; i++) o.box(0x59b4ff, s * 3.42, 0.9, i * 2.8 - 17, 0.16, 0.9, 0.9);
          o.slab(0xe23a3a, s * 6, 1.4, -20, 8, 0.4, 3.4);
        }
      }
      S.sign(m.land, 0, 8, 18, 'BAGGAGE RECLAIM\nIF YOU CAN', '#18181c', '#ffd22e', 13, 3.6);
      const post = S.pen(m.land, 0, 0, 18);
      for (const s of [-1, 1]) post.bar(0xc7ced8, [s * 6, 0, 0], [s * 6, 9.6, 0], 0.3);
      P.controlTower(S.pen(m.run.points[12], 26, -24, 0));
      P.controlTower(S.pen(m.belt2.points[6], -26, -22, 0));
      P.stairs(S.pen(m.spin, 0, 0, -8, 1.2));
      S.block(m.spin, 0, 0, -8, 1.2, 1.4, 3.6, 5);
      S.sign(m.run.points[4], -9, 5, 0, 'GATE 9,999', '#ffd22e', '#18181c', 8, 2.2, 0.3);
      S.sign(m.run2.points[4], 9, 5, 0, 'ALL FLIGHTS\nDOWN', '#ffd22e', '#18181c', 8, 3, -0.3);
      S.sign(m.edge, 0, 7, 2, 'BREAKFAST IS SERVED', '#fff', '#e07a1c', 13, 2.8);
      S.scatter(12, 24, (o, r) => P.plane(o.at(0, 0, 0, r() * 6, 0.7 + r() * 0.6, r() * 0.3 - 0.15, r() * 0.3 - 0.15), pick(bright, r)), { r1: 240 });
      S.scatter(90, 3.4, (o, r) => P.suitcase(o.at(0, 0, 0, r() * 6, 1.4 + r() * 1.6, r() * 3, r() * 3), pick(bright, r)), { r1: 130 });
      S.scatter(6, 8, (o) => P.windsock(o.slab(0x4a5160, 0, -1, 0, 6, 2, 6, MATTE)), { r1: 110 });
      S.scatter(26, 10, (o, r) => P.cloud(o.at(0, 0, 0, r() * 6, 1 + r())), { r0: 70, r1: 230 });
      S.hazard('bags', m.belt, { n: 5, speed: 9 });
      S.live(m.run.points[20], 50, 30, 0, (o, t) => { const a = t * 0.35; P.plane(o.at(Math.sin(a) * 70, Math.sin(a * 2) * 8, Math.cos(a) * 70, a + 1.57, 0.8, -0.35)); });
    },
  },
  {
    name: 'Giant breakfast',
    line: 'Mind the fork.',
    look: { kind: 3, top: [0.98, 0.62, 0.3], horizon: [1, 0.9, 0.62], deep: [1, 0.8, 0.5], glow: [0.5, 0.35, 0.1], fogEnd: 1200, ambient: [0.6, 0.53, 0.46], sunCol: [0.72, 0.62, 0.46] },
    splats: ['Scrambled', 'You’re toast', 'Best served flat'],
    route(S, T) {
      const m = (this.m = {});
      m.land = T.leap({ drop: 84, v: 17, r: 18, look: 'pancakes', flip: true });
      m.bacon = T.road({ to: 64, R: 72, drop: 18, w: 4.6, skin: 'bacon', wave: 1.7, waves: 4 });
      T.hop(8, 5);
      m.egg = T.pad(10, { look: 'egg', soft: true });
      m.toasts = [];
      for (let i = 0; i < 4; i++) {
        T.hop(7, 5);
        m.toasts.push(T.lane({ len: 17, w: 5, skin: 'toast', bend: i % 2 ? 14 : -4 }));
      }
      T.hop(7, 5);
      m.jam = T.spring({ up: 15, len: 32, drop: 6, r: 5.5, look: 'jelly' });
      m.waffle = T.road({ to: 48, R: 64, drop: 15, w: 5.4, skin: 'waffle' });
      T.hop(8, 5);
      m.donut = T.pad(11, { look: 'donut' });
      m.choc = T.road({ to: 44, R: 62, drop: 16, w: 4, skin: 'chocolate', rail: true, boost: true });
      T.hop(9, 6);
      m.last = T.road({ to: 30, R: 72, drop: 5, w: 5.2, skin: 'waffle', skew: 0.62 });
      m.edge = T.mark();
      S.litter(m.waffle, 'berry', { n: 14 });
      S.litter(m.choc, 'loop', { n: 10 });
      S.litter(m.toasts[2], 'cube', { n: 5 });
      S.litter(m.last, 'berry', { n: 8 });
    },
    scenery(S) {
      const { m } = this;
      S.pen(m.land, 6, 0, -5, 0.6).slab(0xffe36b, 0, 0.7, 0, 5, 1.4, 5);
      S.block(m.land, 6, 0, -5, 0.6, 2.4, 2.4, 1.4);
      P.cerealBox(S.pen(m.bacon.points[14], 15, -6, 0, 2.6, 1.4));
      P.cerealBox(S.pen(m.waffle.points[14], -16, -6, 0, 0.5, 1.5));
      P.toaster(S.pen(m.toasts[0].points[4], 17, -4, 0, 1.4, 1.6));
      P.juice(S.pen(m.egg, 17, -8, 2, 0, 1.5));
      P.cupOfTea(S.pen(m.donut, 18, -4, 0, 0, 1.6));
      P.cupOfTea(S.pen(m.donut, -17, -6, 4, 2, 1.4), 0x59b4ff);
      S.scatter(30, 6, (o, r) => P.croissant(o.at(0, 0, 0, r() * 6, 1 + r() * 0.9, r() - 0.5, r() - 0.5)), { r1: 150 });
      S.scatter(20, 10, (o, r) => P.cutlery(o.at(0, 0, 0, r() * 6, 1.3, r() * 2 - 1, r() * 2 - 1), pick(['fork', 'knife', 'spoon'], r)), { r1: 170 });
      S.scatter(12, 9, (o, r) => P.cupOfTea(o.at(0, 0, 0, r() * 6, 1.1 + r() * 0.7, r() * 0.6 - 0.3), pick([0xff6b8e, 0x59b4ff, 0x6ed08a, 0xffc21c], r)), { r1: 170 });
      S.scatter(8, 15, (o, r) => { P.pads.plate(o.at(0, 0, 0), 11); P.pads.egg(o.at(r() * 3, 0.6, 0), 6); for (let i = 0; i < 3; i++) o.tube(0xb5552c, -5, 1, -4 + i * 2.6, 1, 8, 1, GLOSS, 1, Math.PI / 2); }, { r1: 180 });
      S.scatter(14, 7, (o, r) => P.pads.donut(o.at(0, 0, 0, 0, 1, r() * 2, r() * 2), 5 + r() * 3), { r1: 160 });
      S.scatter(40, 2.6, (o, r) => o.slab(0xffffff, 0, 0, 0, 3, 3, 3, GLOSS, r() * 6, r() * 6, r() * 6), { r1: 120 });
      S.scatter(9, 10, (o) => P.juice(o.at(0, -4, 0, 0, 1.2)), { r1: 170 });
      S.scatter(26, 3, (o, r) => P.litter.berry(o.at(0, 0, 0, r() * 6, 3.4, r(), r())), { r1: 120 });
      S.hazard('fork', m.waffle.points[Math.floor(m.waffle.points.length * 0.35)], { period: 2.6 });
      S.hazard('fork', m.waffle.points[Math.floor(m.waffle.points.length * 0.7)], { period: 2.6, phase: 1.3 });
      S.hazard('fork', m.last.points[Math.floor(m.last.points.length * 0.5)], { period: 2.2 });
      S.sign(m.edge, 0, 7, 2, 'SHOES OFF PLEASE', '#fff', '#7a4b9e', 12, 2.8);
      S.sign(m.bacon.points[3], 9, 5, 0, 'CAUTION\nSLIPPERY WHEN GREASY', '#18181c', '#ffd22e', 9, 3, -0.3);
    },
  },
  {
    name: 'Grandma’s lounge',
    line: 'Do not wake the cat.',
    look: { kind: 0, top: [0.34, 0.1, 0.24], horizon: [0.82, 0.42, 0.4], deep: [0.46, 0.2, 0.34], glow: [0.5, 0.25, 0.1], fogEnd: 1000, ambient: [0.55, 0.46, 0.46], sunCol: [0.74, 0.6, 0.46] },
    splats: ['Straight through the good china', 'The cat is unimpressed', 'Grandma saw that'],
    route(S, T) {
      const m = (this.m = {});
      m.land = T.leap({ drop: 76, v: 17, r: 17, look: 'cushion', flip: true });
      m.rug = T.road({ to: 44, R: 74, drop: 13, w: 5.4, skin: 'rug', wave: 1.1, waves: 3 });
      m.steps = [];
      for (let i = 0; i < 4; i++) {
        T.hop(7, 5);
        m.steps.push(T.lane({ len: 17, w: 4.8, skin: 'book', tone: [0xb5305c, 0x2f6fe0, 0x2a9d6f, 0xe07a1c][i], bend: 10 }));
      }
      T.hop(8, 5);
      m.piano = T.road({ to: 56, R: 70, drop: 13, w: 5, skin: 'piano', notes: 1.7, thick: 3 });
      T.hop(8, 5);
      m.record = T.pad(14, { look: 'record', spin: 0.9 });
      m.shelf = T.road({ to: 42, R: 62, drop: 9, w: 4.4, skin: 'shelf' });
      T.hop(7, 5);
      m.drum = T.spring({ up: 16, len: 36, drop: 8, r: 6, look: 'drum' });
      m.shelf2 = T.lane({ len: 34, w: 5, skin: 'shelf', drop: 2 });
      m.rug2 = T.road({ to: 34, R: 72, drop: 12, w: 5, skin: 'rug', skew: 0.62 });
      m.edge = T.mark();
      S.litter(m.shelf, 'domino', { n: 18, line: true });
      S.litter(m.shelf2, 'domino', { n: 12, line: true });
      S.litter(m.rug2, 'block', { n: 9 });
    },
    scenery(S) {
      const { m } = this;
      P.sofa(S.pen(m.land, -26, -4, 4, 1.9, 1.5));
      P.lamp(S.pen(m.land, 13, 0, 5, 0, 1.1));
      S.post(m.land, 13, 0, 5, 0.8, 12);
      P.clock(S.pen(m.piano.points[18], 16, -7, 0, -1.4, 1.5));
      P.clock(S.pen(m.rug.points[10], -18, -8, 0, 1.4, 1.5));
      S.live(m.shelf2.points[12], 34, -14, 6, (o, t) => P.cat(o.at(0, 0, 0, -1.9, 0.9), t));
      S.hazard('paw', m.shelf2.points[11], { period: 3.2 });
      S.hazard('pendulum', m.rug2.points[Math.floor(m.rug2.points.length * 0.45)], { len: 17, ball: 2.2, tone: 0xffc93c, period: 3.4 });
      S.hazard('sweeper', m.record, { r: 13, speed: -1.1, tone: 0xcfd6e2, height: 0.9 });
      S.sign(m.shelf2.points[1], -8, 5, 0, 'BEWARE OF THE CAT', '#fff', '#d8232f', 9, 2.4, 0.3);
      S.sign(m.piano.points[1], 8.5, 5.5, 0, 'PLAY ME', '#fff', '#8b1a2b', 7, 2.4, -0.3);
      S.sign(m.edge, 0, 7, 2, 'TO THE FAIR', '#e5202c', '#fff3c4', 11, 2.8);
      S.scatter(34, 7, (o, r) => P.books(o, r, 3 + Math.floor(r() * 4)), { r1: 150 });
      S.scatter(9, 16, (o, r) => P.sofa(o.at(0, 0, 0, r() * 6, 1.1, r() * 0.4 - 0.2), pick([0x2a9d8f, 0xb5305c, 0x6b5bb5], r)), { r1: 180 });
      S.scatter(12, 9, (o, r) => P.lamp(o.at(0, 0, 0, 0, 1.2, r() * 0.5 - 0.25)), { r1: 150 });
      S.scatter(8, 14, (o, r) => P.clock(o.at(0, -10, 0, r() * 6, 1.1, r() * 0.4 - 0.2)), { r1: 170 });
      S.scatter(26, 5, (o, r) => P.chess(o.at(0, 0, 0, r() * 6, 1.4, r() * 0.8 - 0.4), r() < 0.4, r() < 0.5 ? 0xf7efdc : 0x2b2430), { r1: 130 });
      S.scatter(22, 5, (o, r) => P.yarn(o.at(0, 0, 0, 0, 1 + r()), pick(bright, r)), { r1: 130 });
      S.scatter(8, 11, (o, r) => P.pads.record(o.at(0, 0, 0, 0, 1, r() * 2, r() * 2), 8), { r1: 150 });
      S.scatter(12, 8, (o, r) => P.cupOfTea(o.at(0, 0, 0, r() * 6, 1.1), 0xf7d9e4), { r1: 140 });
    },
  },
  {
    name: 'Fairground',
    line: 'You must be this reckless to ride.',
    look: { stars: 0.4, kind: 2, top: [0.1, 0.05, 0.3], horizon: [0.95, 0.42, 0.55], deep: [0.42, 0.16, 0.5], glow: [0.6, 0.3, 0.2], fogEnd: 1100, ambient: [0.58, 0.5, 0.62], sunCol: [0.72, 0.58, 0.5] },
    splats: ['No refunds', 'Please keep your arms inside', 'Clown car material'],
    route(S, T) {
      const m = (this.m = {});
      m.land = T.leap({ drop: 88, v: 17, r: 19, look: 'bigtop', flip: true });
      T.lane({ len: 14, w: 4.4, skin: 'tent', drop: 1.5 });
      m.helter = T.coil({ r: 21, turns: 3, drop: 58, w: 4.2, skin: 'helter', rail: true, side: -1 });
      m.after = T.lane({ len: 16, w: 4.6, skin: 'tent' });
      T.hop(9, 6);
      m.merry = T.pad(14, { look: 'merry', spin: -0.7 });
      m.dips = T.road({ to: 82, R: 74, drop: 25, w: 4.4, skin: 'coaster', wave: 3.4, waves: 4, rail: true, boost: true });
      T.hop(10, 6);
      m.cannon = T.spring({ up: 21, len: 62, drop: 14, r: 5.5, look: 'cannon', loud: true });
      m.catch = T.lane({ len: 34, w: 6.5, skin: 'tent', drop: 2 });
      m.last = T.road({ to: 26, R: 74, drop: 5, w: 5, skin: 'coaster', skew: 0.62 });
      m.edge = T.mark();
      S.litter(m.after, 'popcorn', { n: 6 });
      S.litter(m.catch, 'pin', { n: 10, rack: true });
      S.litter(m.last, 'duck', { n: 9 });
    },
    scenery(S) {
      const { m } = this;
      const c = m.helter.middle;
      const o = S.pen({ x: c.x, y: c.y, d: c.d, a: 0 }, 0, 0, 0);
      o.cone(0xffffff, 0, 3, 0, 17, 17, 17, MATTE).cone(0xe5202c, 0, 10, 0, 9.6, 14, 9.6);
      for (let i = 0; i < 9; i++) o.tube(i % 2 ? 0xe5202c : 0xffffff, 0, -3.6 - i * 7.2, 0, 13.5, 7.2, 13.5, MATTE);
      S.post({ x: c.x, y: c.y - 66, d: c.d, a: 0 }, 0, 0, 0, 13.5, 72);
      S.sign(m.land, 0, 8, 19, 'HELTER SKELTER', '#fff', '#e5202c', 13, 3.2);
      S.live(m.dips.points[24], 44, 6, 0, (q, t) => P.wheel(q.at(0, 0, 0, 1.2), 30, t * 0.25));
      S.live(m.last.points[4], -52, 0, 0, (q, t) => P.wheel(q.at(0, 0, 0, -1.2), 24, -t * 0.3));
      P.booth(S.pen(m.after.points[4], 10, -1, 0, -1.4));
      P.booth(S.pen(m.catch.points[8], -12, -1, 0, 1.4), 0x2f8fe0);
      P.booth(S.pen(m.catch.points[14], 12, -1, 0, -1.4), 0x2a9d6f);
      P.icecream(S.pen(m.merry, 20, -6, 6, 0, 1.6));
      P.icecream(S.pen(m.catch.points[3], 14, -8, 0, 0, 1.8), 0x9ff0c8);
      S.sign(m.cannon, 0, 8, 7, 'HUMAN CANNONBALL\nWANTED', '#e5202c', '#ffd22e', 10, 3.4);
      S.sign(m.edge, 0, 7, 2, 'HARD HATS ON', '#18181c', '#ffc21c', 11, 2.8);
      S.scatter(9, 16, (q, r) => P.pads.bigtop(q.at(0, 6, 0, r() * 6), 9), { r1: 180 });
      S.scatter(36, 6, (q, r) => P.balloons(q.at(0, 0, 0, 0, 1.3), 7, r()), { r1: 160 });
      S.scatter(18, 7, (q, r) => P.booth(q.at(0, 0, 0, r() * 6, 1.3), pick(bright, r)), { r1: 140 });
      S.scatter(18, 8, (q, r) => P.icecream(q.at(0, 0, 0, 0, 1.2 + r() * 0.5, r() * 0.6 - 0.3), pick([0xff8fc4, 0x9ff0c8, 0xffe08a, 0xb98cff], r)), { r1: 150 });
      S.scatter(5, 18, (q, r) => P.pads.merry(q.at(0, 0, 0, r() * 6), 10), { r1: 170 });
      S.scatter(24, 3, (q, r) => q.star(hue(r(), 0.6), 0, 0, 0, 2.4, 2.4, 0.8, GLOW, r() * 6), { r1: 150 });
      S.hazard('mallet', m.catch.points[Math.floor(m.catch.points.length * 0.8)], { period: 2.8 });
      S.hazard('mallet', m.last.points[Math.floor(m.last.points.length * 0.55)], { period: 2.4, phase: 1 });
    },
  },
  {
    name: 'Building site',
    line: '0 days since the last accident.',
    look: { kind: 3, top: [0.22, 0.5, 0.78], horizon: [0.96, 0.82, 0.6], deep: [0.78, 0.66, 0.52], glow: [0.4, 0.3, 0.12], fogEnd: 1000, ambient: [0.52, 0.5, 0.5], sunCol: [0.78, 0.7, 0.58] },
    splats: ['Fill in form 27B', 'That’s coming out of your pay', 'Flat-packed'],
    route(S, T) {
      const m = (this.m = {});
      m.land = T.leap({ drop: 74, v: 17, r: 16, look: 'trampoline', flip: true });
      m.g1 = T.road({ to: 36, R: 72, drop: 9, w: 3.4, skin: 'girder' });
      T.hop(7, 5);
      m.boxes = [];
      for (let i = 0; i < 4; i++) {
        m.boxes.push(T.lane({ len: 19, w: 4.6, skin: 'crate', tone: bright[i], bend: 6 }));
        T.hop(7, 5.4);
      }
      m.slab = T.road({ to: 42, R: 66, drop: 8, w: 6, skin: 'concrete' });
      m.scaff = T.coil({ r: 17, turns: 1.5, drop: 24, w: 3.8, skin: 'plank', rail: true, side: -1 });
      T.hop(8, 5);
      m.gear = T.pad(12, { look: 'gear', spin: 0.7 });
      m.g2 = T.road({ to: 54, R: 70, drop: 14, w: 3.6, skin: 'girder' });
      T.hop(9, 6);
      m.last = T.road({ to: 30, R: 74, drop: 6, w: 5.4, skin: 'concrete', skew: 0.62 });
      m.edge = T.mark();
      S.litter(m.slab, 'cone', { n: 12 });
      S.litter(m.g2, 'cone', { n: 7 });
      S.litter(m.last, 'barrel', { n: 9 });
      S.litter(m.boxes[2], 'crate', { n: 4 });
    },
    scenery(S) {
      const { m } = this;
      P.crane(S.pen(m.slab.points[6], 24, -26, 0, -1.6));
      P.crane(S.pen(m.g2.points[8], -25, -30, 0, 1.2), 0xe5402c);
      P.crane(S.pen(m.land, -30, -30, 10, 1.6));
      P.loo(S.pen(m.slab.points[10], 9.4, -0.8, 0, -1.5, 1.4));
      P.loo(S.pen(m.slab.points[13], 9.4, -0.8, 0, -1.5, 1.4), 0x2a9d6f);
      P.digger(S.pen(m.last.points[6], -13, -2, 0, 1.2, 1.3));
      P.mixer(S.pen(m.slab.points[4], -13, -1, 0, 1, 1.3));
      S.sign(m.land, 0, 7, 16, 'SAFETY FIRST\nTHEN DOWN', '#18181c', '#ffc21c', 11, 3.4);
      S.sign(m.slab.points[2], -9, 5.4, 0, 'NO JUMPING', '#fff', '#d8232f', 8, 2.4, 0.3);
      S.sign(m.edge, 0, 7, 2, 'DO NOT DIG HERE\nWE FOUND SOMETHING', '#fff', '#7a4030', 13, 3.4);
      S.scatter(9, 14, (o, r) => P.crane(o.at(0, -20, 0, r() * 6, 0.9), pick([0xffb81c, 0xe5402c, 0x59b4ff], r)), { r0: 60, r1: 190 });
      S.scatter(30, 9, (o, r) => { const c = pick(bright, r); o.at(0, 0, 0, r() * 6).slab(c, 0, 0, 0, 5, 5, 13).slab(pick(bright, r), 0.6, 5, 0.4, 5, 5, 13); }, { r1: 150 });
      S.scatter(18, 7, (o, r) => P.pipes(o.at(0, 0, 0, r() * 6)), { r1: 140 });
      S.scatter(14, 7, (o, r) => P.digger(o.slab(0xb4b9bf, 0, -1, 0, 9, 2, 12, MATTE).at(0, 0, 0, r() * 6)), { r1: 150 });
      S.scatter(12, 7, (o, r) => P.mixer(o.slab(0xb4b9bf, 0, -1, 0, 9, 2, 12, MATTE).at(0, 0, 0, r() * 6)), { r1: 150 });
      S.scatter(26, 7, (o, r) => { const q = o.at(0, 0, 0, r() * 6, 1, r() - 0.5); q.slab(0xe0552b, 0, 0.9, 0, 2, 0.4, 18).slab(0xe0552b, 0, -0.9, 0, 2, 0.4, 18).box(0xc43a1d, 0, 0, 0, 0.4, 1.6, 18); }, { r1: 150 });
      S.scatter(14, 3, (o, r) => P.loo(o.at(0, 0, 0, r() * 6, 1.4, r() * 0.5 - 0.2), pick(bright, r)), { r1: 100 });
      S.hazard('pendulum', m.slab.points[Math.floor(m.slab.points.length * 0.5)], { len: 22, ball: 2.6, tone: 0x3a3f48, period: 3.8 });
      S.hazard('pendulum', m.g2.points[Math.floor(m.g2.points.length * 0.42)], { len: 22, ball: 2.4, tone: 0x3a3f48, period: 3.6, phase: 1 });
      S.hazard('pendulum', m.last.points[Math.floor(m.last.points.length * 0.5)], { len: 20, ball: 2.6, tone: 0x3a3f48, period: 3.4, phase: 2 });
    },
  },
  {
    name: 'The boneyard',
    line: 'Something woke up. Do not stop.',
    chase: true,
    look: { kind: 1, top: [0.13, 0.04, 0.07], horizon: [0.92, 0.36, 0.12], deep: [0.62, 0.16, 0.06], glow: [0.9, 0.4, 0.1], fogEnd: 850, ambient: [0.54, 0.38, 0.36], sunCol: [0.86, 0.58, 0.4] },
    splats: ['Extinct', 'One for the museum', 'Dig site expanded'],
    route(S, T) {
      const m = (this.m = {});
      m.land = T.leap({ drop: 78, v: 17, r: 17, look: 'altar', flip: true });
      m.path = T.road({ to: 46, R: 74, drop: 13, w: 5.2, skin: 'temple' });
      T.hop(8, 5);
      m.spine = T.road({ to: 74, R: 72, drop: 21, w: 3.8, skin: 'bone', wave: 1.4, waves: 3 });
      T.hop(8, 5);
      m.skull = T.pad(11, { look: 'skull' });
      m.steps = [];
      for (let i = 0; i < 3; i++) {
        T.hop(7, 5);
        m.steps.push(T.lane({ len: 19, w: 4.8, skin: 'temple', bend: 9 }));
      }
      T.hop(8, 6);
      m.rocks = T.road({ to: 58, R: 64, drop: 18, w: 5, skin: 'basalt', boost: true });
      T.hop(9, 6);
      m.spine2 = T.road({ to: 48, R: 66, drop: 14, w: 4, skin: 'bone' });
      m.last = T.road({ to: 24, R: 74, drop: 5, w: 5, skin: 'temple', skew: 0.62 });
      m.edge = T.mark();
      S.litter(m.path, 'urn', { n: 9 });
      S.litter(m.rocks, 'skull', { n: 12 });
      S.litter(m.last, 'urn', { n: 7 });
    },
    scenery(S) {
      const { m } = this;
      for (const road of [m.spine, m.spine2])
        for (let i = 4; i < road.points.length - 3; i += 5) P.ribs(S.pen(road.points[i], 0, -1.2, 0), 8.6 + 1.6 * Math.sin((i / road.points.length) * Math.PI), 1);
      P.idol(S.pen(m.land, -13, 0, 9, 2.6));
      S.block(m.land, -13, 0, 9, 2.6, 4.5, 3.5, 15);
      P.idol(S.pen(m.land, 14, 0, 9, -2.6));
      S.block(m.land, 14, 0, 9, -2.6, 4.5, 3.5, 15);
      for (const road of [m.path, m.last, ...m.steps]) for (let i = 2; i < road.points.length; i += 7) for (const s of [-1, 1]) P.torch(S.pen(road.points[i], s * (road.points[i].w - 0.4), 0, 0, 0, 0.9).small());
      S.sign(m.path.points[2], 8.6, 5.4, 0, 'EXTINCTION\nTHIS WAY', '#fff', '#7a4030', 8, 3, -0.3);
      S.sign(m.edge, 0, 7, 2, 'CITY LIMITS', '#22e6ff', '#120c2c', 11, 2.8);
      S.scatter(26, 9, (o, r) => P.ammonite(o.at(0, 0, 0, r() * 6, 1 + r() * 0.7, r() * 2)), { r1: 150 });
      S.scatter(10, 17, (o, r) => P.idol(o.at(0, -4, 0, r() * 6, 1.4).slab(0x7a5d48, 0, -2, 0, 14, 5, 14, WOOD)), { r1: 170 });
      S.scatter(9, 22, (o, r) => { const q = o.at(0, 0, 0, r() * 6, 1, r() * 0.4 - 0.2); P.ribs(q, 9, 7, 5); q.pipe(0xefe3c4, [[0, 0, -10], [0, 0, 34]], 1.3); P.pads.skull(q.at(0, 3, 42), 5); }, { r0: 80, r1: 210 });
      S.scatter(44, 8, (o, r) => o.at(0, 0, 0, r() * 6, 1).rock(pick([0x4a3d48, 0x5d4636, 0x3d3540], r), 0, 0, 0, 5 + r() * 5, 5, 6, MATTE).rock(0xffffff, 1, -2.4, 1, 4, 3.4, 4, LAVA), { r1: 180 });
      S.scatter(20, 5, (o, r) => o.at(0, 0, 0, r() * 6, 1, r() * 3, r() * 3).bar(0xf3e8c8, [0, 0, -6], [0, 0, 6], 0.7).ball(0xf3e8c8, 0.8, 0, 6, 1.1).ball(0xf3e8c8, -0.8, 0, 6, 1.1).ball(0xf3e8c8, 0.8, 0, -6, 1.1).ball(0xf3e8c8, -0.8, 0, -6, 1.1), { r1: 140 });
      // Lava pours past on every side.
      S.scatter(9, 10, (o) => { for (let i = 0; i < 6; i++) o.box(0xffffff, 0, 20 - i * 14, 0, 7 - (i % 2), 15, 3, LAVA); o.rock(0x3d3540, 0, 30, 0, 12, 7, 9, MATTE); }, { r0: 70, r1: 190 });
      S.hazard('boulders', m.rocks, { n: 3, speed: 13, r: 2 });
    },
  },
  {
    name: 'Neon rooftops',
    line: 'Rent is steep. So is everything else.',
    look: { stars: 0.6, kind: 0, top: [0.03, 0.02, 0.13], horizon: [0.4, 0.1, 0.5], deep: [0.1, 0.05, 0.28], glow: [0.5, 0.1, 0.5], fogEnd: 900, ambient: [0.5, 0.46, 0.68], sunCol: [0.5, 0.44, 0.62] },
    splats: ['Landlord notified', 'Flat to let', 'Mind the awning'],
    route(S, T) {
      const m = (this.m = {});
      m.land = T.leap({ drop: 82, v: 17, r: 17, look: 'helipad', flip: true });
      m.neon = T.road({ to: 48, R: 72, drop: 15, w: 4.6, skin: 'neon', rail: true, boost: true });
      m.roofs = [];
      for (let i = 0; i < 5; i++) {
        T.hop(8, 5.5);
        m.roofs.push(T.lane({ len: 21, w: 6, skin: 'roof', bend: i % 2 ? 16 : 2 }));
      }
      T.hop(8, 5);
      m.board = T.road({ to: 44, R: 62, drop: 13, w: 4.4, skin: 'billboard' });
      T.hop(7, 5);
      m.drum = T.spring({ up: 16, len: 34, drop: 7, r: 5.5, look: 'trampoline' });
      m.roof = T.lane({ len: 26, w: 6, skin: 'roof' });
      m.neon2 = T.coil({ r: 20, turns: 2, drop: 36, w: 4.2, skin: 'neon', rail: true, side: -1 });
      T.hop(10, 6);
      m.last = T.road({ to: 28, R: 74, drop: 5, w: 5.4, skin: 'roof', skew: 0.62 });
      m.edge = T.mark();
      S.litter(m.roofs[0], 'box', { n: 6 });
      S.litter(m.roofs[2], 'can', { n: 9 });
      S.litter(m.roofs[4], 'box', { n: 6 });
      S.litter(m.board, 'can', { n: 10 });
      S.litter(m.last, 'box', { n: 8 });
    },
    scenery(S) {
      const { m } = this;
      m.roofs.concat(m.roof).forEach((road, i) => {
        const c = road.points[Math.floor(road.points.length / 2)];
        S.pen(c, 0, -1, 0).box([0x4c4470, 0x3d5170, 0x5d3f68][i % 3], 0, i < 5 ? -26 : -6, 0, 10.6, i < 5 ? 52 : 12, 19.6, 7);
        P.waterTower(S.pen(c, i % 2 ? 10 : -10, -4, 0, 0, 1).slab(0x343a52, 0, -1, 0, 8, 2, 8, MATTE));
      });
      const words = ['HOTEL', 'NOODLES 24H', 'KARAOKE', 'BIKE WASH', 'DOWNTOWN', 'FALL SALE', 'TAXI', 'DIVE BAR', 'GROUND FLOOR\nFAR BELOW', 'OPEN'];
      const inks = ['#ff2ea6', '#22e6ff', '#ffe14a', '#8dff5a', '#ff7a1c'];
      m.roofs.concat(m.roof).forEach((road, i) => S.sign(road.points[8], i % 2 ? -10 : 10, 6, 0, words[i], inks[i % 5], '#120c2c', 9, 3.2, i % 2 ? 0.4 : -0.4));
      P.noodles(S.pen(m.board.points[10], 14, -3, 0, 0, 2));
      P.neonArrow(S.pen(m.land, 13, 1, 6), 0xffe14a);
      S.scatter(48, 13, (o, r, i) => { P.skyscraper(o.at(0, 0, 0, r() * 6), 50 + r() * 50, pick([0x4c4470, 0x3d5170, 0x5d3f68, 0x39456b], r), 12 + r() * 6); if (i % 2) S.write(o.at(0, 5.5, 0, r() * 6), words[i % words.length], inks[i % 5], '#120c2c', 12, 3.6); }, { r1: 210, below: 100 });
      S.scatter(9, 7, (o, r) => P.noodles(o.at(0, 0, 0, r() * 6, 1.4)), { r1: 130 });
      S.scatter(14, 7, (o, r) => P.waterTower(o.at(0, 0, 0, r() * 6, 1.2)), { r1: 130 });
      S.scatter(16, 5, (o, r) => P.neonArrow(o.at(0, 0, 0, r() * 6, 1), pick([0xff2ea6, 0x22e6ff, 0xffe14a, 0x8dff5a], r)), { r1: 130 });
      S.sign(m.edge, 0, 7, 2, 'THE GARDEN', '#fff', '#2a9d3f', 11, 2.8);
      S.hazard('drone', m.roofs[1].points[7], { span: 11, period: 3.2, up: 1.5 });
      S.hazard('drone', m.roofs[3].points[7], { span: 11, period: 2.8, up: 1.5 });
      S.hazard('drone', m.board.points[14], { span: 10, period: 2.6, up: 1.5 });
      // Traffic that never lands.
      for (let k = 0; k < 14; k++) S.live(m.roofs[2].points[6], 0, 20 - k * 9, 0, (o, t) => { const a = t * (0.16 + 0.02 * (k % 5)) * (k % 2 ? 1 : -1) + k * 1.7, R = 95 + (k % 4) * 18; o.at(Math.sin(a) * R, 0, Math.cos(a) * R, a + (k % 2 ? 1.57 : -1.57)).slab(bright[k % 6], 0, 0, 0, 3, 1.1, 6.4).slab(0x2a3350, 0, 0.9, -0.3, 2.6, 0.9, 3).box(0xfff4c0, 0, 0, 3.2, 2.4, 0.4, 0.2, GLOW).box(0xff2a12, 0, 0, -3.2, 2.4, 0.4, 0.2, GLOW).box(0x22e6ff, 0, -0.7, 0, 2.2, 0.15, 5, GLOW); });
    },
  },
  {
    name: 'The garden',
    line: 'Nearly there. Mind the gnomes.',
    look: { kind: 3, top: [0.14, 0.48, 0.92], horizon: [0.82, 0.95, 0.86], deep: [0.62, 0.86, 0.6], glow: [0.4, 0.36, 0.16], fogEnd: 1100, ambient: [0.52, 0.56, 0.54], sunCol: [0.82, 0.78, 0.62] },
    splats: ['Compost', 'Pushing up daisies', 'The gnomes are laughing'],
    route(S, T) {
      const m = (this.m = {});
      m.land = T.leap({ drop: 80, v: 17, r: 18, look: 'pot', flip: true });
      m.lawn = T.road({ to: 48, R: 74, drop: 13, w: 5.4, skin: 'grass' });
      T.hop(8, 5);
      m.m1 = T.spring({ up: 14, len: 28, drop: 4, r: 6, look: 'mushroom' });
      T.lane({ len: 13, w: 5.5, skin: 'grass' });
      m.m2 = T.spring({ up: 15, len: 30, drop: 7, r: 6, look: 'mushroom' });
      m.fence = T.road({ to: 32, R: 70, drop: 7, w: 4, skin: 'fence' });
      T.hop(8, 5);
      m.hose = T.coil({ r: 20, turns: 2, drop: 38, w: 4, skin: 'hose', rail: true, side: -1 });
      m.tiles = [];
      for (let i = 0; i < 3; i++) {
        T.hop(7, 5);
        m.tiles.push(T.lane({ len: 18, w: 5, skin: 'terracotta', bend: 12 }));
      }
      T.hop(8, 5);
      m.flower = T.pad(13, { look: 'flower', check: true });
      m.lawn2 = T.road({ to: 46, R: 70, drop: 12, w: 5, skin: 'grass' });
      T.hop(8, 5);
      m.last = T.road({ to: 26, R: 74, drop: 3, w: 5, skin: 'fence', skew: 0.55, boost: true });
      m.edge = T.mark();
      S.litter(m.lawn, 'gnomelet', { n: 12 });
      S.litter(m.fence, 'apple', { n: 9 });
      S.litter(m.tiles[1], 'urn', { n: 5 });
      S.litter(m.lawn2, 'gnomelet', { n: 12 });
    },
    scenery(S) {
      const { m } = this;
      P.gnome(S.pen(m.lawn.points[14], -20, -10, 0, 1.9, 2.6), 0x2a9d3f, 0xffb01c);
      P.gnome(S.pen(m.lawn2.points[12], 21, -14, 0, -2.2, 3));
      P.gnome(S.pen(m.tiles[1].points[5], -22, -16, 0, 1.8, 2.6), 0x8a5ad0, 0x2a9d6f);
      P.wateringCan(S.pen(m.land, 24, -4, 6, -2, 2));
      P.wateringCan(S.pen(m.fence.points[8], -18, -6, 0, 1, 1.8), 0xffc21c);
      P.snail(S.pen(m.lawn.points[20], 12, 0, 0, 2.4, 1.6));
      P.flamingo(S.pen(m.flower, 9, 0, 6, -2.4));
      P.flamingo(S.pen(m.flower, -9, 0, 5, 2.4));
      S.sign(m.lawn.points[2], -9, 5, 0, 'KEEP OFF\nTHE GRASS', '#fff', '#2a7d35', 8, 3, 0.3);
      S.sign(m.edge, 0, 8, 2, 'THE BIG ONE', '#fff', '#d8232f', 13, 3.4);
      S.scatter(40, 11, (o, r) => P.sunflower(o.at(0, -8, 0, r() * 6, 1), 16 + r() * 8, 3 + r() * 1.6), { r1: 170 });
      S.scatter(60, 5, (o, r) => P.daisy(o.at(0, -4, 0, r() * 6, 1.3), 8, pick([0xffffff, 0xff9ac8, 0xb98cff, 0xffe08a], r)), { r1: 130 });
      S.scatter(40, 6, (o, r) => P.toadstool(o.at(0, -4, 0, 0, 1.4 + r()), pick([0xe5202c, 0xff7a1c, 0x8a5ad0], r)), { r1: 140 });
      S.scatter(12, 14, (o, r) => P.gnome(o.at(0, -8, 0, r() * 6, 1.6 + r()), pick(bright, r), pick(bright, r)), { r1: 170 });
      S.scatter(14, 10, (o, r) => { P.pads.pot(o, 6); P.daisy(o.at(1, 0, 0, r() * 6, 1.3), 9, pick([0xff9ac8, 0xffe08a], r)); P.daisy(o.at(-2, 0, 1, r() * 6, 1.1), 7, 0xffffff); }, { r1: 150 });
      S.scatter(20, 4, (o, r) => P.ladybird(o.at(0, 0, 0, r() * 6, 1.4)), { r1: 120 });
      S.scatter(12, 6, (o, r) => P.snail(o.at(0, 0, 0, r() * 6, 1.4)), { r1: 130 });
      S.scatter(10, 9, (o, r) => P.wateringCan(o.at(0, 0, 0, r() * 6, 1.4), pick([0x2fc7c9, 0xffc21c, 0xff6b8e], r)), { r1: 150 });
      S.scatter(16, 6, (o, r) => P.flamingo(o.at(0, -5, 0, r() * 6, 1.3)), { r1: 130 });
      S.hazard('bee', m.lawn.points[Math.floor(m.lawn.points.length * 0.5)], { span: 10, period: 3.4, up: 1.6 });
      S.hazard('bee', m.fence.points[Math.floor(m.fence.points.length * 0.5)], { span: 9, period: 3, up: 1.6 });
      S.hazard('bee', m.lawn2.points[Math.floor(m.lawn2.points.length * 0.5)], { span: 10, period: 2.8, up: 1.6 });
      for (let k = 0; k < 8; k++) S.live(m.lawn.points[10], 0, -k * 22, 0, (o, t) => { const a = t * 0.4 + k * 2, R = 60 + (k % 3) * 18, f = Math.sin(t * 11 + k) * 0.9; const q = o.at(Math.sin(a) * R, Math.sin(t * 1.4 + k) * 5, Math.cos(a) * R, a + 1.57, 1.8); q.post(0x18151c, 0, 0, 0, 0.2, 2.4, 0.2, MATTE, 0, 0, Math.PI / 2); for (const s of [-1, 1]) q.at(0, 0, 0, 0, 1, s * f).ball(hue((k * 0.21) % 1, 0.6), s * 1.3, 0, 0.4, 1.3, 0.08, 1.1, MATTE).ball(hue((k * 0.21) % 1, 0.7), s * 1, 0, -0.8, 0.9, 0.08, 0.8, MATTE); });
    },
  },
];

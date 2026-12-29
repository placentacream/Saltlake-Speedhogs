import { clamp, lerp, model, mul } from '../math.js';
import { controller, race } from '../state.js';
import { CHEESE, GLOW, GLOSS, MATTE, add, ball, beam, box, cone, dome, glow, hoop, hue, put, tube } from './classic.js';
import { boom, chime, hiss, moo, note } from './sound.js';
import { burst, finish, held, hud, placeBike, pop, shake, spark, steering } from './core.js';

// A rocket is strapped to the bike. Fly through the rings all the way up.
const RINGS = 32,
  REST = 1.6;
const flameTones = [0xfff2b0, 0xffb01c, 0xff5a12, 0xff2e4d];
let rings, extras, next, fuel, fly, hits, chain, landed, falling, start;

function build() {
  rings = [];
  extras = [];
  let x = 0,
    y = 24,
    d = 150;
  for (let i = 0; i < RINGS; i++) {
    rings.push({ x, y, d, r: i < 4 ? 13 : 11, done: 0 });
    // Cows and trouble float between the rings.
    if (i > 2 && i % 2) {
      const cow = i % 4 === 1;
      extras.push({ cow, x: x + (cow ? 0 : i % 8 === 3 ? 9 : -9), y: y + 25, d: d + 54, seed: i * 1.7, r: cow ? 5 : 7 });
    }
    const swing = Math.min(1, i / 5);
    x += swing * 46 * Math.sin(i * 0.72);
    y += 30 + 26 * Math.min(1, i / 9) + swing * 16 * Math.sin(i * 1.13);
    d += 96;
  }
  const last = rings[RINGS - 1];
  rings.moon = { x: last.x, y: last.y + 40, d: last.d + 460, r: 170 };
  // Come in over the forehead.
  rings.pad = { x: last.x, y: last.y + 40 + 148, d: last.d + 415 };
}
function cowAt(x, y, z, turn, tilt) {
  const m = model(x, y, z, 2.1, 2.1, 2.1, turn, tilt, tilt * 0.6);
  const at = (g, c, k, a, b, e, s, u = s, v = s) => add(g, mul(m, model(a, b, e, s, u, v)), c, k);
  at(ball, 0xffffff, GLOSS, 0, 0, 0, 0.62, 0.62, 1.1);
  at(ball, 0x27232b, GLOSS, 0.3, 0.18, 0.2, 0.42, 0.44, 0.46);
  at(ball, 0x27232b, GLOSS, -0.3, 0.1, -0.45, 0.4, 0.42, 0.34);
  at(ball, 0xffffff, GLOSS, 0, 0.45, -1.2, 0.34, 0.38, 0.44);
  at(ball, 0xffa3b5, GLOSS, 0, 0.3, -1.52, 0.25, 0.2, 0.18);
  for (const a of [-0.36, 0.36]) for (const e of [-0.65, 0.65]) at(tube, 0xffffff, MATTE, a, -0.75, e, 0.13, 0.75, 0.13);
  // Safety first.
  add(ball, mul(m, model(0, 0.45, -1.25, 0.02)), 0xffffff, GLOW);
  add(hoop, mul(m, model(0, 0.4, -0.95, 0.5, 0.5, 0.5)), 0xffc21c, GLOSS);
}

export const moon = {
  name: 'Moonshot',
  goal: 'Fly through the rings to the moon. Every ring is fuel.',
  keys: 'A / D turn · S or ↓ climb · W or ↑ dive · N turbo',
  touch: 'Arrows turn · BRAKE ↑ climbs · NOSE ↓ dives · N₂O turbo',
  far: 5200,
  ownGround: true,
  unbreakable: true,
  course: { name: 'Moonshot', distance: 100000, openGround: true },
  begin() {
    build();
    next = 0;
    fuel = 100;
    hits = 0;
    chain = 0;
    landed = falling = null;
    start = false;
    placeBike(0, 0, 26);
    fly = { x: 0, y: 0, d: 0, pitch: 0, yaw: 0, bank: 0, v: 30, spin: 0 };
  },
  respawn() {
    placeBike(0, 0, 26);
  },
  step(dt, w) {
    const p = race.p;
    p.health = 100;
    if (w.time < REST) {
      // A short run-up on the ground, then the rocket takes over.
      p.speed = Math.max(p.speed, 26 + w.time * 8);
      p.frontOmega = p.rearOmega = p.speed / 0.43;
      if (Math.ceil((REST - w.time) * 2) !== w.beep) {
        w.beep = Math.ceil((REST - w.time) * 2);
        note(440, 0.1, 0.3, 'square');
      }
      return;
    }
    if (!start) {
      start = true;
      Object.assign(fly, { x: p.worldX, y: p.alt, d: p.d, yaw: p.heading, v: p.speed });
      boom(1.4);
      hiss(2.4, 0.8, 300, 'lowpass', 2800);
      shake(1);
      pop('Ignition!', '#ffb01c');
    }
    const goal = next < RINGS ? rings[next] : rings.pad;
    if (landed) {
      landed.t += dt;
      // Settle on the cheese.
      const u = 1 - Math.exp(-landed.t * 2);
      // Slide over the surface, never through it.
      const m = rings.moon,
        at = [0, 1, 2].map((i) => lerp(landed.from[i], landed.to[i], u)),
        l = Math.hypot(...at);
      const out = m.r + 0.2 + (1 - u) * 5 * Math.abs(Math.cos(landed.t * 5));
      fly.x = m.x + (at[0] / l) * out;
      fly.y = m.y + (at[1] / l) * out;
      fly.d = m.d + (at[2] / l) * out;
      fly.pitch = lerp(landed.pitch, 0, u);
      fly.bank = lerp(fly.bank, 0, 1 - Math.exp(-dt * 4));
      fly.v = 0;
    } else {
      const turn = steering(),
        lift =
          (controller.padPitch || Number(held('s', 'arrowdown')) - Number(held('w', 'arrowup'))) *
          (falling ? 0.2 : 1);
      const flat = Math.hypot(goal.x - fly.x, goal.d - fly.d) || 1;
      const wantYaw = Math.atan2(goal.x - fly.x, goal.d - fly.d),
        wantPitch = Math.atan2(goal.y - 1 - fly.y, flat);
      const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
      // Point roughly at the next ring by itself. The rider does the rest.
      const help = falling ? 0 : next < 3 ? 1.5 : goal === rings.pad ? 2.2 : 0.72;
      fly.yaw += (turn * 0.95 + help * clamp(wrap(wantYaw - fly.yaw), -0.6, 0.6)) * dt;
      fly.pitch += (lift * 0.95 + help * clamp(wantPitch - fly.pitch, -0.6, 0.6)) * dt;
      if (falling) fly.pitch = lerp(fly.pitch, -1.2, 1 - Math.exp(-dt * 0.8));
      fly.pitch = clamp(fly.pitch, -1.25, 1.2);
      fly.bank = lerp(fly.bank, -turn * 0.75, 1 - Math.exp(-dt * 5));
      fly.spin *= Math.exp(-dt * 1.6);
      const speed = falling ? 75 : 62 + next * 0.9 + (race.boosting ? 34 : 0);
      fly.v = lerp(fly.v, speed, 1 - Math.exp(-dt * 1.6));
      const c = Math.cos(fly.pitch) * fly.v;
      const before = { x: fly.x, y: fly.y, d: fly.d };
      fly.x += Math.sin(fly.yaw) * c * dt;
      fly.d += Math.cos(fly.yaw) * c * dt;
      fly.y = Math.max(0.6, fly.y + Math.sin(fly.pitch) * fly.v * dt);
      if (!w.over) this.meet(before, dt, w);
    }
    // The rocket owns the bike in flight. Hand the pose to the usual physics.
    const c = Math.cos(fly.pitch) * fly.v;
    Object.assign(p, {
      worldX: fly.x,
      x: fly.x,
      d: fly.d,
      alt: fly.y,
      heading: fly.yaw,
      camera: fly.yaw,
      speed: c,
      side: 0,
      vy: Math.sin(fly.pitch) * fly.v,
      pitch: fly.pitch,
      lean: fly.bank + fly.spin,
      leanV: 0,
      pitchRate: 0,
      spinRate: 0,
      grounded: false,
      airtime: 0,
    });
    p.chase = null;
    if (!falling && !landed)
      if (Math.random() < 0.7)
        spark(
          fly.x - Math.sin(fly.yaw) * 3 + (Math.random() - 0.5) * 0.4,
          fly.y + 0.7 - Math.sin(fly.pitch) * 3,
          -fly.d + Math.cos(fly.yaw) * 3,
          (Math.random() - 0.5) * 5,
          (Math.random() - 0.5) * 5,
          (Math.random() - 0.5) * 5,
          0.4,
          race.boosting ? 1 : 0.6,
          flameTones[Math.floor(Math.random() * 4)],
          { fall: 0 }
        );
  },
  meet(before, dt, w) {
    const ring = rings[next];
    if (ring && fly.d >= ring.d) {
      const u = clamp((ring.d - before.d) / (fly.d - before.d || 1), 0, 1);
      const gap = Math.hypot(lerp(before.x, fly.x, u) - ring.x, lerp(before.y, fly.y, u) + 1 - ring.y);
      const good = gap < ring.r;
      ring.done = good ? 1 : -1;
      next++;
      if (good) {
        hits++;
        chain++;
        fuel = Math.min(100, fuel + 15);
        race.p.nitro = Math.min(100, race.p.nitro + 14);
        fly.v += 9;
        chime(chain);
        if (gap < 3) pop('Bullseye!', '#8dff5a', 0.7);
        for (let i = 0; i < 26; i++) {
          const a = (i / 26) * 6.283;
          spark(ring.x + Math.cos(a) * ring.r, ring.y + Math.sin(a) * ring.r, -ring.d, Math.cos(a) * 14, Math.sin(a) * 14, -fly.v * 0.8, 0.9, 1.6, hue(i / 26), { fall: 0 });
        }
      } else {
        chain = 0;
        note(200, 0.25, 0.25, 'sawtooth', 120);
      }
    }
    for (const e of extras) {
      if (e.hit || Math.hypot(e.x - fly.x, e.y - fly.y - 1, e.d - fly.d) > e.r) continue;
      e.hit = true;
      if (e.cow) {
        moo();
        fuel = Math.min(100, fuel + 10);
        pop('Moo-n cow! Free fuel', '#ffffff', 0.9);
        burst(e.x, e.y, -e.d, 24, 14, 1.2, [0xffffff, 0xffa3b5], { fall: 0 });
      } else {
        fuel -= 14;
        fly.spin = 6.283;
        fly.v *= 0.6;
        boom(1);
        shake(1.6);
        pop('UFO!', '#8dff5a', 0.8);
        burst(e.x, e.y, -e.d, 40, 22, 2, [0x8dff5a, 0xffb01c, 0xffffff], { fall: 0 });
      }
    }
    if (!falling) fuel -= dt * 6.4;
    if (fuel <= 0 && !falling) {
      falling = { from: fly.y, t: 0 };
      fuel = 0;
      note(420, 1.6, 0.35, 'sawtooth', 60);
      pop('Out of fuel!', '#ff5a3d', 1.4);
    }
    if (falling) {
      falling.t += dt;
      if (falling.t > 2.4 || fly.y < 2)
        finish(false, 'Out of puff', 'You got ' + Math.round(falling.from).toLocaleString('en-US') + ' m up and through ' + hits + ' of ' + RINGS + ' rings.', hits, (v) => v + ' rings');
      return;
    }
    const m = rings.moon,
      dx = fly.x - m.x,
      dy = fly.y - m.y,
      dd = fly.d - m.d,
      far = Math.hypot(dx, dy, dd);
    if (far < m.r + 5) {
      landed = { t: 0, from: [dx / far, dy / far, dd / far], to: [0.02, 1, -0.08], pitch: fly.pitch };
      boom(2);
      shake(2.5);
      for (let i = 0; i < 5; i++) burst(fly.x, fly.y, -fly.d, 34, 40, 6, [0xffe79a, 0xffc94a, 0xffffff], { fall: 3 });
      pop('It IS cheese!', '#ffe79a', 2.4);
      finish(true, 'The hog has landed', hits + ' of ' + RINGS + ' rings in ' + w.time.toFixed(1) + ' seconds. The moon is delicious.', hits, (v) => v + ' rings');
    } else if (fly.d > m.d + m.r + 60) {
      falling = { from: fly.y, t: 0 };
      pop('You missed the moon!', '#ff5a3d', 1.6);
    }
  },
  camera(shot, dt, w) {
    if (!start) return shot;
    const k = 1 - Math.exp(-dt * 7);
    const view = (w.view ??= { yaw: fly.yaw, pitch: 0 });
    view.yaw += (fly.yaw - view.yaw) * k;
    view.pitch += (fly.pitch - view.pitch) * k;
    const back = landed ? lerp(10, 22, clamp(landed.t / 2, 0, 1)) : 9.5 + fly.v * 0.02,
      c = Math.cos(view.pitch),
      s = Math.sin(view.pitch);
    const eye = [
      fly.x - Math.sin(view.yaw) * c * back,
      fly.y + 1.6 - s * back + 3.8 * c,
      -(fly.d - Math.cos(view.yaw) * c * back) + 0,
    ];
    const target = [fly.x + Math.sin(view.yaw) * c * 12, fly.y + 1.6 + s * 12 + 0.8, -(fly.d + Math.cos(view.yaw) * c * 12)];
    if (landed) {
      const a = landed.t * 0.35;
      return { ...shot, x: fly.x, d: fly.d, baseY: fly.y, eye: [fly.x + Math.sin(a) * 15, fly.y + 7, -fly.d + Math.cos(a) * 15], target: [fly.x, fly.y + 1.4, -fly.d], fov: 62 };
    }
    return { ...shot, x: fly.x, d: fly.d, baseY: fly.y, eye, target, reverseView: Math.cos(fly.yaw) < 0, fov: 70 + clamp(fly.v - 60, 0, 40) * 0.35 };
  },
  look() {
    const u = clamp(fly.y / 1150, 0, 1);
    const mix = (a, b) => a.map((v, i) => lerp(v, b[i], u));
    return {
      kind: u < 0.45 ? 3 : 0,
      stars: clamp((u - 0.25) * 2, 0, 1),
      top: mix([0.12, 0.42, 0.92], [0.015, 0.01, 0.06]),
      horizon: mix([0.98, 0.74, 0.52], [0.13, 0.05, 0.24]),
      glow: [0.5, 0.3, 0.12],
      glowDir: [-0.6, 0.35, -1],
      fogEnd: lerp(1500, 5000, u),
      ambient: [0.5, 0.48, 0.58],
    };
  },
  draw(w) {
    const p = race.p,
      t = w.time;
    if (fly.y < 900) {
      put(box, 0xf1e4d2, MATTE, 0, -0.5, -900, 5000, 1, 5000);
      for (let i = 0; i < 26; i++) put(box, i % 2 ? 0xe5202c : 0xffffff, MATTE, 0, 0.02, -i * 6, 9, 0.05, 6);
      for (let i = 0; i < 16; i++) {
        const a = i * 0.41 - 3;
        put(cone, 0xb79a8e, MATTE, Math.sin(a) * 1500, -5, -900 - Math.cos(a) * 1600, 260, 120 + 70 * Math.sin(i * 5), 260);
      }
    }
    for (let i = 0; i < 46; i++) {
      const y = 110 + (i % 23) * 27,
        x = Math.sin(i * 4.1) * 190 + (i % 2 ? 60 : -60),
        d = 120 + (i % 23) * 92;
      if (Math.abs(y - fly.y) > 520) continue;
      for (let j = 0; j < 4; j++) glow(x + j * 15 - 22, y + Math.sin(i + j) * 5, -d, 22 - Math.abs(j - 1.5) * 4, 0xffffff, 0.5, true);
    }
    for (let i = Math.max(0, next - 1); i < Math.min(RINGS, next + 9); i++) {
      const r = rings[i],
        live = i === next,
        spin = 0.12 * Math.sin(t * 2 + i);
      if (r.done > 0) continue;
      const c = r.done < 0 ? 0x5a4a5a : live ? hue((t * 0.9) % 1, 0.6) : hue(i / 12, 0.5);
      put(hoop, c, GLOW, r.x, r.y, -r.d, r.r * (live ? 1 + 0.04 * Math.sin(t * 12) : 1), r.r, r.r * 0.8, 0, spin);
      if (r.done < 0) continue;
      for (let j = 0; j < 12; j++) {
        const a = j * 0.5236 + t * (live ? 2.4 : 1);
        glow(r.x + Math.cos(a) * r.r, r.y + Math.sin(a) * r.r + 0.6, -r.d, live ? 3.4 : 2.2, j % 2 ? 0xff7a1c : 0xffd23d, 0.75);
      }
    }
    for (const e of extras) {
      if (e.hit || Math.abs(e.d - fly.d) > 900) continue;
      if (e.cow) cowAt(e.x, e.y + Math.sin(t * 1.3 + e.seed) * 2, -e.d, t * 0.7 + e.seed, Math.sin(t + e.seed) * 0.6);
      else {
        const x = e.x + Math.sin(t * 1.5 + e.seed) * 4;
        e.live = x;
        put(ball, 0xaab7c4, GLOSS, x, e.y, -e.d, 6.5, 1.5, 6.5, 0, 0.12 * Math.sin(t * 3));
        put(dome, 0x7dffb0, GLOW, x, e.y + 0.8, -e.d, 2.8, 2.5, 2.8);
        for (let j = 0; j < 8; j++) {
          const a = j * 0.785 + t * 4;
          put(ball, hue(j / 8), GLOW, x + Math.cos(a) * 5.4, e.y - 0.4, -e.d + Math.sin(a) * 5.4, 0.5);
        }
        glow(x, e.y - 1, -e.d, 9, 0x8dff5a, 0.4);
      }
    }
    const m = rings.moon;
    put(ball, 0xffe08a, CHEESE, m.x, m.y, -m.d, m.r);
    glow(m.x, m.y, -m.d + m.r * 0.2, m.r * 1.75, 0xffd98a, 0.28);
    for (const s of [-1, 1]) put(ball, 0x2a2330, GLOSS, m.x + s * 50, m.y + 45, -m.d + m.r * 0.9, 17, 25, 8);
    for (let i = -6; i <= 6; i++) put(ball, 0x2a2330, GLOSS, m.x + i * 9.5, m.y - 46 + i * i * 0.95, -m.d + m.r * 0.93 - Math.abs(i) * 1.2, 7);
    if (landed) {
      put(tube, 0xdddddd, GLOSS, fly.x + 4, fly.y + 4, -fly.d, 0.12, 9, 0.12);
      put(box, 0xffd22e, GLOW, fly.x + 6.1, fly.y + 7.2, -fly.d, 4, 2.4, 0.1, 0.1 * Math.sin(t * 4));
      put(box, 0xe5202c, GLOW, fly.x + 6.1, fly.y + 7.2, -fly.d, 4.04, 0.7, 0.14, 0.1 * Math.sin(t * 4));
    }
    if (start && !landed) {
      // The rocket, bolted along the bike's back.
      const frame = model(fly.x, fly.y, -fly.d, 1, 1, 1, -fly.yaw, fly.bank + fly.spin, fly.pitch);
      for (const s of [-1, 1]) {
        add(tube, mul(frame, model(s * 0.42, 0.62, 0.55, 0.17, 1.5, 0.17, 0, 0, Math.PI / 2)), 0xe5202c, GLOSS);
        add(cone, mul(frame, model(s * 0.42, 0.62, -0.2, 0.17, 0.45, 0.17, 0, 0, -Math.PI / 2)), 0xffffff, GLOSS);
      }
      if (!falling) {
        const l = race.boosting ? 5 : 3 + Math.sin(t * 50) * 0.4;
        for (const s of [-1, 1])
          for (let i = 0; i < 6; i++) {
            const q = mul(frame, model(s * 0.42, 0.62, 1.4 + (i * l) / 6));
            glow(q[12], q[13], q[14], 0.5 - i * 0.05, flameTones[Math.min(3, 1 + (i >> 1))], 0.55);
          }
      }
    }
    hud({
      score: Math.round(fly.y).toLocaleString('en-US') + ' m',
      label: hits + ' / ' + RINGS + ' rings',
      bar: fuel / 100,
      barLabel: next < RINGS ? 'Rocket fuel' : 'Aim for the moon!',
    });
  },
};

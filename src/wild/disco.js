import { clamp, lerp, model, mul } from '../math.js';
import { race } from '../state.js';
import { GLOW, GLOSS, MATTE, MIRROR, TILE, add, ball, box, cone, dome, glow, hoop, hue, put, tube } from './classic.js';
import { boom, chime, disco as music, hiss, note, startDisco } from './sound.js';
import { burst, crash, finish, hud, nudge, placeBike, pop, shake, spark, stretchStride } from './core.js';

// A dance floor laid over the desert. Hot pads keep the streak and the speed.
const LENGTH = 6200,
  HALF = 12,
  GAP = 26,
  BEAT = 60 / 128;
let pads, balls, combo, best, score, last, flash, stage, total;

const wave = (d) => 2.6 * Math.sin(d / 47) + 1.6 * Math.sin(d / 29 + 1);
const height = (x, d) => (d < 30 ? 0 : wave(d) * clamp((d - 30) / 60, 0, 1));
const line = (d) => 7.2 * Math.sin(d / 121) + 2.2 * Math.sin(d / 57 + 2);
const stages = [
  [8, 'On fire!'],
  [18, 'Inferno!'],
  [32, 'Total meltdown!'],
  [55, 'Hotter than the sun!'],
  [90, 'What is even happening'],
];

function cactus(x, y, z, t, i) {
  const hop = Math.abs(Math.sin((t / BEAT) * Math.PI)) * 2.2,
    sway = 0.22 * Math.sin((t / BEAT) * Math.PI + i);
  const m = model(x, y + hop, z, 1.5, 1.5, 1.5, x > 0 ? -0.7 : 0.7, sway);
  const at = (g, c, k, a, b, e, s, u = s, v = s, ry = 0, rz = 0, rx = 0) =>
    add(g, mul(m, model(a, b, e, s, u, v, ry, rz, rx)), c, k);
  const green = [0x1fbf62, 0x17a3a0, 0x7cc428][i % 3];
  at(tube, green, GLOSS, 0, 4, 0, 1.35, 7, 1.35);
  at(ball, green, GLOSS, 0, 7.5, 0, 1.35);
  for (const s of [-1, 1]) {
    const up = 1.2 * Math.max(0, Math.sin((t / BEAT) * Math.PI + (s > 0 ? 1.57 : 0)));
    at(tube, green, GLOSS, s * 1.9, 4.2 + up * 0.3, 0, 0.6, 2, 0.6, 0, 1.57);
    at(ball, green, GLOSS, s * 2.8, 4.2 + up * 0.3, 0, 0.62);
    at(tube, green, GLOSS, s * 2.8, 5.5 + up * 0.6, 0, 0.6, 2.4, 0.6);
    at(ball, green, GLOSS, s * 2.8, 6.7 + up * 0.6, 0, 0.6);
    // Sunglasses, obviously.
    at(box, 0x120c18, GLOSS, s * 0.62, 6.5, 1.25, 1, 0.65, 0.3);
  }
  at(box, 0x120c18, GLOSS, 0, 6.65, 1.25, 0.5, 0.18, 0.3);
  at(ball, 0xffffff, GLOW, 0, 5.4, 1.2, 0.62, 0.2, 0.24);
  at(dome, 0xff3dc8, GLOSS, 0, 8.3, 0, 0.7);
}

export const disco = {
  name: 'Disco inferno',
  goal: 'Hit the hot pads. Keep the streak. Go stupidly fast.',
  keys: 'Shift gas · A / D steer · N nitro',
  touch: 'Hold GAS, steer with the arrows, N₂O for nitro',
  far: 1500,
  ownGround: true,
  unbreakable: true,
  ownMusic: true,
  course: { name: 'Disco Inferno', distance: 100000, openGround: true, heightAt: height },
  begin() {
    pads = [];
    balls = [];
    for (let d = 90, i = 0; d < LENGTH - 40; d += GAP, i++) {
      pads.push({ d, x: line(d), state: 0 });
      if (i > 12 && i % 14 === 0) balls.push({ d: d + 13, base: line(d + 13), side: i % 2 ? 1 : -1, hit: null });
    }
    total = pads.length;
    combo = best = score = stage = 0;
    last = 0;
    flash = 0;
    startDisco();
    placeBike(0, 0, 26);
  },
  respawn() {
    placeBike(race.p.d, clamp(line(race.p.d), -HALF + 2, HALF - 2), 24);
  },
  step(dt, w) {
    const p = race.p;
    p.health = 100;
    const heat = clamp(combo / 45, 0, 1);
    w.k = lerp(w.k ?? 1, 1 + 1.75 * heat ** 0.75, 1 - Math.exp(-dt * 2));
    if (w.time < dt * 1.5) w.k = 1;
    stretchStride(w.k, dt);
    music(w.over ? 1 : 0.1 + heat * 1.1);
    flash = Math.max(0, flash - dt * 3);
    // At full tilt the pads come quicker than hands can, so the floor carries
    // the bike round the curve. Steering corrects the rest.
    const off = line(p.d) - p.x;
    if (!race.wreck && !w.over && Math.abs(off) < 5) {
      const curve = line(p.d + 0.5) - line(p.d - 0.5);
      nudge(curve * p.speed * w.k * dt * heat * 0.85 + off * (1 - Math.exp(-dt * (0.7 + heat * 1.3))), 0);
    }
    // Springy sides keep everyone on the dance floor.
    if (!race.wreck && Math.abs(p.worldX) > HALF - 0.6) {
      const s = Math.sign(p.worldX);
      p.worldX = p.x = s * (HALF - 0.6);
      if (Math.sin(p.heading) * s > 0) {
        p.heading *= 0.4;
        p.side = -s * 3;
        note(160, 0.16, 0.2, 'sine', 320);
      }
    }
    for (const b of balls) {
      if (b.hit) {
        b.hit.vy -= 25 * dt;
        b.x += b.hit.vx * dt;
        b.y += b.hit.vy * dt;
        b.d += b.hit.vd * dt;
        continue;
      }
      b.x = clamp(b.base + b.side * (5.2 + 1.2 * Math.sin(w.time * 1.8 + b.d)), -HALF + 1.5, HALF - 1.5);
      b.y = height(0, b.d) + 1.8;
      if (w.over || race.wreck || Math.abs(b.d - p.d) > 2 + p.speed * w.k * dt || Math.abs(b.x - p.x) > 2.1) continue;
      b.hit = { vx: (b.x - p.x) * 6, vy: 17, vd: p.speed * w.k * 1.2 };
      combo = Math.floor(combo / 3);
      stage = stages.filter(([n]) => combo >= n).length;
      shake(1.4);
      boom(0.7);
      p.speed *= 0.7;
      pop('Mirror ball!', '#cfe8ff', 0.8);
      burst(b.x, b.y, -b.d, 34, 16, 0.7, [0xffffff, 0xcfe8ff, 0xff3dc8]);
    }
    if (w.over) return;
    while (last < pads.length && pads[last].d <= p.d) {
      const pad = pads[last++];
      const hit = Math.abs(p.x - pad.x) < 2.7 && !race.wreck;
      pad.state = hit ? 1 : -1;
      if (hit) {
        combo++;
        best = Math.max(best, combo);
        score += 10 * combo;
        flash = 1;
        p.nitro = Math.min(100, p.nitro + 5);
        chime(combo % 18, 0.17);
        const c = hue((last * 0.09) % 1, 0.6);
        burst(pad.x, p.alt + 0.4, -pad.d - 3, 14, 10, 1, [c, 0xffffff], { fall: 4 });
        if (stage < stages.length && combo >= stages[stage][0]) {
          pop(stages[stage][1], ['#ffb01c', '#ff5a12', '#ff3dc8', '#4de1ff', '#8dff5a'][stage], 1.4);
          stage++;
          shake(0.7);
          hiss(0.9, 0.5, 500, 'lowpass', 5000);
        }
      } else if (combo > 0) {
        if (combo > 7) pop('Streak lost', '#ffffff', 0.7);
        combo = Math.floor(combo / 2);
        stage = stages.filter(([n]) => combo >= n).length;
        note(220, 0.25, 0.22, 'sawtooth', 110);
      }
    }
    if (p.d >= LENGTH) {
      const hits = pads.filter((q) => q.state === 1).length;
      for (let i = 0; i < 6; i++) burst((i - 2.5) * 6, p.alt + 8, -p.d - 50, 44, 26, 2.4, [0xff3dc8, 0x4de1ff, 0xffd22e, 0x8dff5a]);
      finish(true, best > 54 ? 'Too hot to handle' : 'Last dance', hits + ' of ' + total + ' pads, a best streak of ' + best + ', and ' + score.toLocaleString('en-US') + ' points.', score, (v) => v.toLocaleString('en-US') + ' points');
    }
  },
  camera(shot, dt, w) {
    const rush = (w.k ?? 1) - 1;
    shot.fov += 6 + rush * 13;
    shot.eye[1] += 0.7 + rush * 0.5;
    // The usual height smoothing trails behind at these speeds.
    if (!race.wreck) {
      shot.eye[1] = Math.max(shot.eye[1], height(0, -shot.eye[2]) + 2.7, race.p.alt + 2.3);
      shot.target[1] = lerp(shot.target[1], race.p.alt + 1.2, 0.6);
    }
    return shot;
  },
  look: (w) => {
    const beat = 1 - ((w.time / BEAT) % 1),
      heat = clamp(combo / 45, 0, 1),
      c = hue((w.time * 0.05) % 1, 0.32);
    return {
      kind: 2,
      stars: 0.9,
      pulse: beat,
      top: [0.03, 0.01, 0.1],
      horizon: [lerp(c[0] * 0.8, 0.9, heat), lerp(c[1] * 0.4, 0.22, heat), lerp(c[2], 0.12, heat)],
      glow: [0.6 + heat * 0.5, 0.15 + heat * 0.2, 0.5 - heat * 0.35],
      glowDir: [0, 0.1, -1],
      fog: [0.13, 0.03, 0.2],
      fogEnd: 520,
      ambient: [0.55, 0.45, 0.7],
      sunCol: [0.6, 0.5, 0.75],
      tint: [1.05, 0.9, 1.15],
    };
  },
  draw(w) {
    const p = race.p,
      t = w.time,
      beat = t / BEAT,
      n = Math.floor(beat),
      pulse = 1 - (beat % 1),
      heat = clamp(combo / 45, 0, 1);
    const from = Math.floor(p.d / 4) - 4;
    for (let i = from; i < from + 72; i++) {
      const d = i * 4 + 2,
        y = height(0, d),
        tilt = Math.atan((height(0, d + 2) - height(0, d - 2)) / 4);
      if (d > LENGTH + 260) break;
      for (let j = 0; j < 6; j++) {
        const k = (((i * 7 + j * 13 + n * 5) % 11) + 11) % 11,
          on = k < 4;
        const c = hue((((j * 0.13 + i * 0.045 + n * 0.11) % 1) + 1) % 1, on ? 0.3 + 0.16 * pulse : 0.1, 0.95);
        if (heat > 0) c[0] = lerp(c[0], on ? 0.95 : 0.3, heat * 0.55);
        put(box, c, TILE, (j - 2.5) * 4, y - 0.27, -d, 4, 0.5, 4.06, 0, 0, tilt);
      }
      for (const s of [-1, 1]) put(box, hue((((i * 0.03 - t * 0.5) % 1) + 1) % 1, 0.6), GLOW, s * (HALF + 0.3), y + 0.25, -d, 0.45, 0.6, 4.1, 0, 0, tilt);
    }
    put(box, 0x1a0b2c, MATTE, 0, -8, -p.d, 3000, 1, 3000);
    for (let i = last; i < pads.length && pads[i].d < p.d + 330; i++) {
      const q = pads[i],
        y = height(0, q.d) + 0.1,
        c = hue((i * 0.09) % 1, 0.62),
        s = 1.9 + 0.25 * pulse,
        tilt = Math.atan((height(0, q.d + 2) - height(0, q.d - 2)) / 4);
      put(tube, c, GLOW, q.x, y, -q.d, s, 0.12, s, 0, 0, tilt);
      put(tube, 0xffffff, GLOW, q.x, y + 0.05, -q.d, s * 0.6, 0.12, s * 0.6, 0, 0, tilt);
      if (q.d < p.d + 170) {
        glow(q.x, y + 1, -q.d, 3.4 + pulse, c, 0.65);
        for (let j = 0; j < 3; j++) {
          const u = (t * 1.4 + j / 3 + i * 0.37) % 1;
          glow(q.x + Math.sin(j * 2.1 + i) * 1.1, y + u * 3, -q.d, 1.3 * (1 - u), j % 2 ? 0xffd23d : 0xff7a1c, 0.9 * (1 - u));
        }
      }
    }
    for (const b of balls) {
      if (b.x === undefined || b.d < p.d - 15 || b.d > p.d + 340 || b.y < -30) continue;
      put(ball, 0xffffff, MIRROR, b.x, b.y, -b.d, 1.75, 1.75, 1.75, t * 1.5);
      glow(b.x, b.y, -b.d, 4.2, 0xcfe8ff, 0.3 + 0.3 * pulse);
    }
    for (let i = Math.floor(p.d / 34) - 1; i < p.d / 34 + 9; i++) {
      const d = i * 34;
      for (const s of [-1, 1]) {
        const y = height(0, d) - 3;
        if ((i + (s > 0 ? 1 : 0)) % 2) cactus(s * 23, y, -d, t, Math.abs(i));
        else {
          // Speaker stacks thump on the beat.
          for (let j = 0; j < 3; j++) {
            put(box, 0x17121f, GLOSS, s * 20, y + 3 + j * 5, -d, 5, 4.8, 4);
            const r = 1.75 + 0.35 * pulse;
            put(tube, hue((((j * 0.2 + n * 0.17) % 1) + 1) % 1, 0.55), GLOW, s * 20, y + 3 + j * 5, -d + 2.05, r, 0.15, r, 0, 0, Math.PI / 2);
            put(ball, 0x17121f, GLOSS, s * 20, y + 3 + j * 5, -d + 2.1, r * 0.72, r * 0.72, 0.5 + 0.4 * pulse);
          }
        }
      }
    }
    for (let i = Math.max(1, Math.ceil(p.d / 170)); i * 170 < p.d + 420 && i * 170 <= LENGTH; i++) {
      const d = i * 170,
        y = height(0, d),
        c = i * 170 + 170 > LENGTH ? 0xffffff : hue((i * 0.21 + t * 0.25) % 1, 0.6);
      for (let j = 0; j < 3; j++) put(hoop, j === 1 ? 0xffffff : c, GLOW, 0, y, -d - j * 2, 14.5 + j, 14.5 + j, 6);
      put(ball, 0xffffff, MIRROR, 0, y + 12, -d, 2.6, 2.6, 2.6, t);
      put(tube, 0x888899, GLOSS, 0, y + 15.2, -d, 0.08, 2, 0.08);
    }
    if (!race.wreck && combo > 3) {
      // The bike catches fire, and the fire takes the colours of the floor.
      const s = Math.sin(p.heading),
        c = Math.cos(p.heading),
        size = 0.5 + heat * 1.15;
      for (let i = 0; i < 7 + heat * 9; i++) {
        const u = (t * 2.6 + i * 0.618) % 1,
          back = 0.3 + u * (1.4 + heat * 4.6),
          off = Math.sin(i * 2.4) * (0.25 + heat * 0.35);
        const tone = stage > 2 ? hue((u + t) % 1, 0.6) : [0xffb01c, 0xff8a14, 0xff5a12, 0xff2e4d][Math.floor(u * 4)];
        glow(p.worldX - s * back + c * off, p.alt + 0.45 + u * (0.9 + heat), -p.d + c * back + s * off, size * (1.1 - u), tone, 0.5 * (1 - u));
      }
    }
    const speed = Math.round(Math.hypot(p.speed, p.side) * (w.k ?? 1) * 3.6);
    hud({
      score: score.toLocaleString('en-US'),
      label: 'Streak ' + combo + ' · ' + speed + ' km/h',
      bar: p.d / LENGTH,
      barLabel: Math.max(0, Math.round(LENGTH - p.d)).toLocaleString('en-US') + ' m of floor left',
    });
  },
};

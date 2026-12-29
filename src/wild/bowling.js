import { clamp, cross, lerp, mul, norm } from '../math.js';
import { race } from '../state.js';
import { GLOW, GLOSS, LANE, LAVA, MATTE, add, ball, box, cone, glow, hoop, hue, pin as pinShape, put, tube } from './classic.js';
import { boom, chime, fanfare, hiss, note } from './sound.js';
import { burst, finish, hud, placeBike, pop, shake, spark, stretchStride } from './core.js';

// You are the bowling ball.
const LINE = 230,
  HALF = 11;
const frames = [
  { name: 'Ten pins', count: 10, tall: 8, worth: 1 },
  { name: 'The pins can dance', count: 10, tall: 8, worth: 2, dance: true },
  { name: 'The pins are leaving', count: 10, tall: 6, worth: 3, flee: true },
  { name: 'One hundred pins', count: 100, tall: 5, worth: 1 },
  { name: 'The big one', count: 1, tall: 42, worth: 100 },
];
let frame, pins, score, hitAt, phase, phaseAt, strikes, speedAtHit, extra, roll;

function rack(f) {
  pins = [];
  const r = f.tall * 0.17,
    gap = f.count === 100 ? r * 3.1 : r * 3.6;
  if (f.count === 1) pins.push(makePin(0, LINE + 40, f.tall));
  else if (f.count === 10)
    for (let row = 0; row < 4; row++)
      for (let i = 0; i <= row; i++) pins.push(makePin((i - row / 2) * gap, LINE + row * gap * 0.87, f.tall));
  else
    for (let row = 0; row < 14; row++) {
      const across = row < 7 ? row + 1 : 7 + (row % 2);
      for (let i = 0; i < across && pins.length < 100; i++) pins.push(makePin((i - (across - 1) / 2) * gap, LINE + row * gap * 0.87, f.tall));
      if (row === 13) while (pins.length < 100) pins.push(makePin(((pins.length % 8) - 3.5) * gap, LINE + (14 + Math.floor((100 - pins.length) / 8)) * gap * 0.87, f.tall));
    }
}
function makePin(x, d, tall) {
  return { x, d, y: 0, homeX: x, homeD: d, tall, r: tall * 0.17, vx: 0, vy: 0, vd: 0, axis: [1, 0, 0], angle: 0, rate: 0, down: false };
}
function strike(q, vx, vd, power) {
  if (!q.down) {
    q.down = true;
    const f = frames[frame];
    score += f.worth;
    extra++;
    chime(extra % 18, f.count === 100 ? 0.09 : 0.2);
    hiss(0.12, 0.35, 2300, 'bandpass', 900);
    note(620 + Math.random() * 260, 0.07, 0.25, 'triangle', 300);
  }
  q.vx += vx;
  q.vd += vd;
  q.vy += power * (0.45 + Math.random() * 0.4);
  const flat = Math.hypot(q.vx, q.vd) || 1;
  // Tip away from the blow.
  q.axis = norm([-q.vd / flat, (Math.random() - 0.5) * 0.35, -q.vx / flat]);
  q.rate = clamp(flat / q.tall, 0.4, 6) * (1.2 + Math.random() * 0.8);
}
// Rotate about an axis through the pin's middle, so it tumbles in the air.
function pinMatrix(q) {
  const [x, y, z] = q.axis,
    c = Math.cos(q.angle),
    s = Math.sin(q.angle),
    k = 1 - c,
    t = q.tall;
  const R = [
    c + x * x * k, y * x * k + z * s, z * x * k - y * s,
    x * y * k - z * s, c + y * y * k, z * y * k + x * s,
    x * z * k + y * s, y * z * k - x * s, c + z * z * k,
  ];
  // Standing pins turn about the foot and airborne ones about the middle.
  const cy = q.y + t * 0.42;
  return new Float32Array([
    R[0] * t, R[1] * t, R[2] * t, 0,
    R[3] * t, R[4] * t, R[5] * t, 0,
    R[6] * t, R[7] * t, R[8] * t, 0,
    q.x - R[3] * t * 0.42, cy - R[4] * t * 0.42, -q.d - R[5] * t * 0.42, 1,
  ]);
}
function setUp(w) {
  hitAt = null;
  extra = 0;
  phase = 'run';
  phaseAt = w.time;
  rack(frames[frame]);
  placeBike(0, 0, 24);
  if (w.time > 0.5) {
    pop(frames[frame].name, '#ffd22e', 1.8);
    note(523, 0.15, 0.25, 'square');
  }
}
const radius = () => lerp(1.5, frame === 4 ? 3.4 : 2.1, clamp((race.p.d - 10) / 150, 0, 1));

export const bowling = {
  name: 'Hog bowling',
  goal: 'You are the ball. Flatten everything.',
  keys: 'Shift gas · A / D steer · N nitro. The orange strips are fast.',
  touch: 'Hold GAS, steer with the arrows, N₂O for nitro',
  far: 1200,
  ownGround: true,
  unbreakable: true,
  downTime: 1.2,
  course: { name: 'Hog Bowling', distance: 100000, openGround: true },
  begin() {
    frame = score = strikes = roll = 0;
    setUp(race.wild);
  },
  respawn() {
    if (hitAt === null) setUp(race.wild);
    else placeBike(race.p.d, 0, 10);
  },
  step(dt, w) {
    const p = race.p,
      f = frames[frame];
    p.health = 100;
    if (phase === 'run') stretchStride(1.35, dt);
    else if (!race.wreck) p.speed *= Math.exp(-dt * 0.9);
    roll += (p.speed * dt * 1.35) / radius();
    // The bumpers are up.
    if (!race.wreck && Math.abs(p.worldX) > HALF - 1.2) {
      const s = Math.sign(p.worldX);
      p.worldX = p.x = s * (HALF - 1.2);
      if (Math.sin(p.heading) * s > 0) {
        p.heading *= -0.35;
        p.side = -s * 4;
        note(180, 0.2, 0.3, 'sine', 380);
        burst(p.worldX, 1, -p.d, 10, 8, 0.7, [0xff3dc8, 0xffffff]);
      }
    }
    for (const at of [70, 135])
      if (p.d > at && p.d < at + 14 && Math.abs(p.x) < 4 && !race.wreck) {
        p.speed = Math.min(62, p.speed + 34 * dt);
        p.frontOmega = p.rearOmega = p.speed / 0.43;
        if (w.zip !== frame + at / 1000) {
          w.zip = frame + at / 1000;
          note(300, 0.4, 0.25, 'sawtooth', 1200);
        }
      }
    const R = radius();
    for (const q of pins) {
      if (!q.down) {
        if (f.dance) {
          q.x = q.homeX + 5 * Math.sin(w.time * 1.9);
          q.y = Math.abs(Math.sin(w.time * 6)) * 0.9;
          q.axis = [0, 0, 1];
          q.angle = 0.16 * Math.sin(w.time * 6);
        }
        if (f.flee && p.d > 60) {
          q.d += dt * clamp((p.d - 60) * 0.16, 0, 13);
          q.x = clamp(q.x + Math.sin(w.time * 5 + q.homeX) * dt * 4, -HALF + 1.5, HALF - 1.5);
          q.y = Math.abs(Math.sin(w.time * 13 + q.homeX)) * 0.7;
        }
      }
      const dx = q.x - p.worldX,
        dd = q.d - p.d,
        gap = Math.hypot(dx, dd);
      if (!race.wreck && phase !== 'done' && gap < q.r + R && q.y < R * 2) {
        const v = Math.max(8, p.speed * 1.35);
        if (hitAt === null) {
          hitAt = w.time;
          phase = 'smash';
          phaseAt = w.time;
          speedAtHit = p.speed * 1.35 * 3.6;
          boom(f.count === 1 ? 2 : 1.2);
          shake(f.count === 1 ? 2.6 : 1.3);
          w.timeScale = 0.35;
        }
        const nx = dx / (gap || 1),
          nd = dd / (gap || 1);
        burst(q.x - nx * q.r, 1.6, -(q.d - nd * q.r), f.count === 100 ? 5 : 18, 14, 1.1, [0xffd22e, 0xff5a12, 0xffffff]);
        strike(q, (nx * 0.9 + (Math.random() - 0.5) * 0.25) * v * 0.5, (nd * 0.45 + 0.3) * v * 0.5, v * (f.count === 1 ? 0.13 : 0.3));
        // Clear the overlap so one blow counts once.
        q.x += nx * (q.r + R - gap + 0.2);
        q.d += nd * (q.r + R - gap + 0.2);
      }
      if (!q.down) continue;
      q.vy -= 19 * dt;
      q.x += q.vx * dt;
      q.y += q.vy * dt;
      q.d += q.vd * dt;
      q.angle += q.rate * dt;
      // Lying down, the middle rests one radius off the boards.
      const lie = Math.abs(Math.cos(q.angle)),
        floor = -q.tall * 0.42 * (1 - lie) + q.r * (1 - lie);
      if (q.y < floor) {
        q.y = floor;
        if (q.vy < -5) {
          if (q.tall > 20) {
            boom(1.6);
            shake(2.4);
            for (let i = 0; i < 6; i++) burst(q.x, 2, -q.d - i * 6 + 15, 24, 22, 2.6, [0xffd22e, 0xff5a12, 0xffffff]);
          } else if (Math.random() < 0.5) hiss(0.1, 0.2, 1300, 'bandpass', 600);
        }
        q.vy = q.vy < -3 ? -q.vy * 0.35 : 0;
        const drag = Math.exp(-dt * 1.7);
        q.vx *= drag;
        q.vd *= drag;
        // Fall flat rather than balancing on an edge.
        const flat = (Math.round((q.angle - Math.PI / 2) / Math.PI) * Math.PI + Math.PI / 2 - q.angle) * 5;
        q.rate = lerp(q.rate, clamp(flat, -5, 5), 1 - Math.exp(-dt * 7));
      }
      if (q.x < -HALF + q.r || q.x > HALF - q.r) if (Math.random() < 0.2) q.vy += 2;
    }
    // Pins knock each other over.
    if (hitAt !== null)
      for (const a of pins) {
        if (!a.down || a.y > a.tall * 0.8 || Math.hypot(a.vx, a.vd) < 3) continue;
        for (const b of pins) {
          if (b === a || b.down) continue;
          const dx = b.x - a.x,
            dd = b.d - a.d,
            gap = Math.hypot(dx, dd);
          if (gap > a.r + b.r + a.tall * 0.2) continue;
          const v = Math.hypot(a.vx, a.vd) * 0.68;
          strike(b, (dx / (gap || 1)) * v, (dd / (gap || 1)) * v, v * 0.3);
          a.vx *= 0.75;
          a.vd *= 0.75;
        }
      }
    if (w.over) return;
    if (phase === 'smash' && w.time - phaseAt > 0.55) w.timeScale = Math.min(1, w.timeScale + dt * 2.5);
    const farthest = pins.reduce((v, q) => Math.max(v, q.down ? 0 : q.d), LINE);
    const passed = phase === 'run' && p.d > farthest + 25;
    if (phase !== 'done' && (passed || (phase === 'smash' && w.time - phaseAt > (f.count === 1 ? 3.4 : 2.5)))) {
      phase = 'done';
      phaseAt = w.time;
      w.timeScale = 1;
      const left = pins.length - extra;
      if (!left) {
        strikes++;
        if (f.count > 1) score += 10;
        pop(f.count === 1 ? 'Colossal!' : 'Strike!', '#8dff5a', 1.4);
        fanfare();
      } else {
        pop(extra ? extra + ' down' : 'Gutter ball', extra ? '#ffffff' : '#ff5a3d', 1.4);
        note(260, 0.3, 0.2, 'triangle', 200);
      }
    }
    if (phase === 'done' && w.time - phaseAt > 1.5) {
      if (++frame < frames.length) setUp(w);
      else {
        frame = frames.length - 1;
        finish(
          strikes > 1,
          strikes === 5 ? 'Perfect game' : strikes > 2 ? 'Bowled over' : 'Good roll',
          score + ' points with ' + strikes + (strikes === 1 ? ' strike' : ' strikes') + ', and nobody asked for their shoes back.',
          score,
          (v) => v + ' points'
        );
      }
    }
  },
  camera(shot, dt, w) {
    const p = race.p;
    shot.eye[1] += 1.9;
    shot.eye[2] += 4.5;
    shot.target[1] += 1;
    if (frames[frame].count === 1 && p.d > 90) shot.target[1] += clamp((p.d - 90) / 40, 0, 1) * 4;
    if (hitAt !== null) {
      // Pull up and back to watch the mess.
      const u = clamp((w.time - hitAt) * 1.1, 0, 1),
        s = u * u * (3 - 2 * u);
      const big = frames[frame].count === 1 ? 2.1 : 1;
      return {
        ...shot,
        eye: shot.eye.map((v, i) => lerp(v, [HALF * 0.6, 16 * big, -LINE + 20 * big][i], s)),
        target: shot.target.map((v, i) => lerp(v, [0, 3 * big, -LINE - 16 * big][i], s)),
      };
    }
    return shot;
  },
  look: (w) => ({
    kind: 2,
    stars: 0.7,
    pulse: 0.5 + 0.5 * Math.sin(w.time * 5),
    top: [0.05, 0.02, 0.16],
    horizon: [0.5, 0.08, 0.36],
    glow: [0.9, 0.35, 0.2],
    glowDir: [0, 0.15, -1],
    fog: [0.3, 0.06, 0.27],
    fogEnd: 620,
    ambient: [0.55, 0.48, 0.6],
    sun: [-0.3, 0.8, 0.55],
    sunCol: [0.75, 0.68, 0.65],
    tint: [1.05, 0.95, 1.05],
  }),
  draw(w) {
    const p = race.p,
      t = w.time,
      f = frames[frame];
    put(box, 0xe8a55c, LANE, 0, -0.5, -200, HALF * 2, 1, 640);
    put(box, 0xffffff, LAVA, 0, -2.2, -200, 420, 1, 900);
    for (const s of [-1, 1])
      for (let i = -5; i < 48; i++) {
        put(box, hue((((i * 0.05 - t * 0.6) % 1) + 1) % 1, 0.58), GLOW, s * (HALF + 0.4), 0.6, -i * 10, 0.8, 1.5, 9.4);
        if (i % 4 === 0) {
          put(tube, 0x35204a, GLOSS, s * 19, 7, -i * 10, 0.8, 22, 0.8);
          put(ball, hue((i * 0.11 + t * 0.3 + 5) % 1, 0.6), GLOW, s * 19, 19, -i * 10, 1.8 + 0.2 * Math.sin(t * 6 + i));
          glow(s * 19, 19, -i * 10, 6, hue((i * 0.11 + t * 0.3 + 5) % 1, 0.5), 0.5);
        }
      }
    // Lane arrows and the two speed strips.
    for (let i = -3; i <= 3; i++) put(cone, 0x7d2b1a, MATTE, i * 2.6, 0.03, -46 + Math.abs(i) * -4 + 12, 0.7, 3, 0.06, 0, 0, -Math.PI / 2);
    for (const at of [70, 135])
      for (let i = 0; i < 7; i++)
        put(box, (i + Math.floor(t * 14)) % 3 ? 0xff7a1c : 0xfff0a0, GLOW, 0, 0.04, -at - i * 2, 8, 0.07, 1.4);
    put(box, 0xe5202c, GLOW, 0, 0.03, -LINE + 14, HALF * 2, 0.05, 0.5);
    // The pinsetter at the end of the alley.
    put(box, 0x2a1440, GLOSS, 0, 32, -LINE - 190, 74, 22, 6);
    put(box, 0xff3dc8, GLOW, 0, 43.4, -LINE - 187, 76, 1.2, 1);
    put(box, 0x4de1ff, GLOW, 0, 20.6, -LINE - 187, 76, 1.2, 1);
    for (let i = 0; i < 5; i++) {
      const on = i < frame || (i === frame && Math.sin(t * 8) > 0);
      put(pinShape, on ? 0xffd22e : 0x573a70, GLOW, (i - 2) * 12, 24, -LINE - 186, 14);
    }
    for (const q of pins) {
      if (q.d < p.d - 60 && hitAt === null) continue;
      const m = pinMatrix(q);
      add(pinShape, m, 0xfffaf0, GLOSS);
      for (const y of [0.63, 0.69]) add(tube, mul(m, ring(y, 0.086)), 0xe5202c, GLOSS);
      if (f.dance || f.flee || f.count === 1)
        for (const s of [-1, 1]) {
          add(ball, mul(m, blob(s * 0.035, 0.86, 0.088, 0.022)), 0x17121f, GLOSS);
          add(box, mul(m, blob(s * 0.037, 0.9 + (q.down ? 0.012 : 0), 0.094, 0.04, 0.008, 0.01)), 0x17121f, MATTE);
        }
      if (!q.down) put(tube, 0x8a5426, GLOW, q.x, 0.02, -q.d, q.r * 0.9, 0.02, q.r * 0.9);
    }
    if (!race.wreck && phase !== 'done') {
      // The ball is a cage of hoops, so the rider stays in view.
      const R = radius(),
        y = R * 0.92,
        heat = clamp(p.speed / 45, 0, 1);
      for (let i = 0; i < 3; i++) put(hoop, i % 2 ? 0xff5a12 : 0xffc21c, GLOW, p.worldX, y, -p.d, R, R, R * 0.7, ((i + 0.5) * Math.PI) / 3 - p.heading, 0, -roll + i);
      for (let i = 0; i < 24; i++) {
        const u = (t * 1.9 + i * 0.618) % 1,
          a = i * 2.4;
        glow(p.worldX + Math.cos(a) * R * 0.95, y + Math.sin(a) * R * 0.85 + u * 1.2, -p.d + u * R * 2.6, R * 0.55 * (1.1 - u) * (0.5 + heat * 0.6), i % 3 ? 0xff7a1c : 0xffd23d, 0.6 * (1 - u) * heat);
      }
      if (Math.random() < heat * 0.6) spark(p.worldX + (Math.random() - 0.5) * R, 0.3, -p.d + 1, (Math.random() - 0.5) * 6, 5 * Math.random(), 9, 0.7, 0.5, 0xffb01c);
    }
    hud({
      score,
      label: 'Frame ' + (frame + 1) + ' of 5 · ' + f.name,
      bar: f.count === 1 ? clamp((p.speed * 1.35) / 75, 0, 1) : extra / pins.length,
      barLabel: hitAt === null ? Math.max(0, Math.round(LINE - p.d)) + ' m to the pins' : extra + ' down at ' + Math.round(speedAtHit) + ' km/h',
    });
  },
};
function blob(x, y, z, a, b = a, c = a) {
  return new Float32Array([a, 0, 0, 0, 0, b, 0, 0, 0, 0, c, 0, x, y, z, 1]);
}
function ring(y, r) {
  return new Float32Array([r, 0, 0, 0, 0, 0.025, 0, 0, 0, 0, r, 0, 0, y, 0, 1]);
}

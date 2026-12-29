import { clamp, model, mul, perspective, view } from '../math.js';
import { canvas, $ } from '../render/context.js';
import { race, track } from '../state.js';
import { center, hill, terrain, yaw } from '../world/terrain.js';
import { GLOW, GLOSS, LAVA, MATTE, ball, box, cone, drawSky, flush, glow, hoop, inset, put, skin } from './classic.js';
import { boom, chime, hiss, note } from './sound.js';
import { burst, crash, finish, hud, placeBike, playerX, pop, shake, spark } from './core.js';

// Outrun a wall of lava down a mountain road. Ice creams push it back.
const GOAL = 3000;
const hot = [0xff3b0a, 0xff8a14, 0xffd23d, 0xfff0a0];
let front, pace, cones, bombs, nextBomb, caught, mirrorEye;

const jumps = [260, 520, 860, 1180, 1500, 1830, 2160, 2480, 2790];

// The crest leans over whatever is in front of it.
const rows = [
  [-230, 0.62], [-90, 0.72], [-36, 0.88], [-12, 1], [3, 1.02], [11, 0.95], [15, 0.82],
  [12, 0.7], [5, 0.52], [1, 0.34], [2, 0.16], [8, 0.03], [13, -0.12],
];
const columns = 40;
const sheetData = new Float32Array(columns * (rows.length - 1) * 36);
function wall(time) {
  const point = (i, j) => {
    const x = ((i / columns) * 2 - 1) * 170;
    const tall = 30 + 5 * Math.sin(x * 0.055 + time * 1.7) + 3 * Math.sin(x * 0.13 - time * 2.3);
    const [f, h] = rows[j];
    const lag = -0.0016 * x * x + 4 * Math.sin(x * 0.09 + time * 1.4) * h;
    const d = front + f + lag;
    return [center(front) + x, hill(front) - 4 + (h * tall + 0.9 * Math.sin(x * 0.4 + j + time * 5)), -d];
  };
  let prior = Array.from({ length: columns + 1 }, (_, i) => point(i, 0)),
    n = 0;
  for (let j = 1; j < rows.length; j++) {
    const row = Array.from({ length: columns + 1 }, (_, i) => point(i, j));
    for (let i = 0; i < columns; i++)
      for (const p of [prior[i], prior[i + 1], row[i + 1], prior[i], row[i + 1], row[i]]) {
        sheetData[n++] = p[0];
        sheetData[n++] = p[1];
        sheetData[n++] = p[2];
        sheetData[n++] = 0;
        sheetData[n++] = 1;
        sheetData[n++] = 0;
      }
    prior = row;
  }
  return sheetData;
}

function dropBomb(w) {
  const lead = race.p.speed * 2.1 + 14 + Math.random() * 55;
  const d = race.p.d + lead,
    x = center(d) + (Math.random() < 0.45 ? race.p.x : (Math.random() * 2 - 1) * 5);
  if (d < GOAL - 20) bombs.push({ d, x, y: hill(d), left: 2, seed: Math.random() * 9 });
  nextBomb = w.time + Math.max(0.42, 1.35 - w.time * 0.011) * (0.7 + Math.random() * 0.6);
}
function land(b) {
  burst(b.x, b.y + 0.5, -b.d, 26, 15, 1.5, hot);
  burst(b.x, b.y + 1, -b.d, 8, 5, 3, [0x3a2a2a], { smoke: true, fall: -2, grow: 1.6 });
  const gap = Math.hypot(playerX() - b.x, race.p.d - b.d);
  if (gap < 90) {
    boom(0.5);
    shake(0.7 * (1 - gap / 90));
  }
  if (gap < 3.4 && crash(16, Math.sign(playerX() - b.x) || 1)) pop('Direct hit!', '#ff7a3d');
  for (const t of race.traffic)
    if (!t.exploded && Math.hypot(t.X - b.x, t.d - b.d) < 4) t.ignite = true;
}

export const lava = {
  name: 'Lava run',
  goal: 'Outrun the wave for 3 km. Ice creams freeze it.',
  keys: 'Shift gas · A / D steer · N nitro · Space brake',
  touch: 'Hold GAS, steer with the arrows, N₂O for nitro',
  far: 900,
  course: {
    name: 'Lava Run',
    distance: 3700,
    curves: 0.72,
    hills: 0.8,
    cars: true,
    items: jumps.map((d) => ({ kind: 'jump', d, height: 2.5, width: 8.5 })),
  },
  begin() {
    front = -150;
    pace = 20;
    caught = false;
    nextBomb = 5;
    bombs = [];
    cones = [];
    for (let d = 190, i = 0; d < GOAL - 60; d += 165 + (i % 3) * 25, i++)
      cones.push({ d, x: [-3, 2.6, 0, 3.4, -1.4][i % 5], taken: false });
    race.traffic = race.traffic.filter((t) => t.d < GOAL + 200);
    placeBike(0, 0, 22);
  },
  respawn() {
    // Ahead of the wave, but not by much.
    placeBike(Math.min(GOAL - 30, Math.max(race.p.d + 6, front + 62)), 0, 20);
  },
  step(dt, w) {
    const p = race.p;
    if (!w.over || caught) {
      const gap = p.d - front;
      pace = 27 + 13 * clamp(w.time / 55, 0, 1) + clamp((gap - 95) * 0.3, -3, 30);
      if (race.wreck) pace *= 0.75;
      if (caught) pace = 30;
      front += pace * dt;
    }
    for (const t of race.traffic) {
      if (t.d > front + 9 || t.gulped) continue;
      t.gulped = true;
      if (p.d - t.d < 130) burst(t.X, hill(t.d) + 2, -t.d, 16, 16, 2, hot);
    }
    race.traffic = race.traffic.filter((t) => t.d > front - 6 || t === race.driven);
    if (w.over) return;
    for (const c of cones) {
      if (c.taken || Math.abs(p.d - c.d) > 2.6 || Math.abs(p.x - c.x) > 2.2 || race.wreck) continue;
      c.taken = true;
      front -= 48;
      p.nitro = 100;
      pop('Brain freeze!', '#9ff0ff');
      note(1400, 0.5, 0.2, 'sine', 300);
      chime(9);
      burst(center(c.d) + c.x, p.alt + 1.5, -c.d, 34, 9, 0.8, [0xffffff, 0x9ff0ff, 0xff9ac8]);
    }
    if (w.time > nextBomb) dropBomb(w);
    for (const b of bombs) {
      b.left -= dt;
      if (b.left <= 0) land(b);
    }
    bombs = bombs.filter((b) => b.left > 0);
    if (front > p.d - 5) {
      caught = true;
      w.shake = 2;
      boom(1.6);
      hiss(1.8, 0.8, 4200, 'lowpass', 200);
      burst(playerX(), p.alt + 1, -p.d, 60, 16, 2, hot);
      crash(20);
      finish(false, 'Melted', 'The lava got you after ' + Math.round(p.d).toLocaleString('en-US') + ' m.', Math.round(p.d), (v) => (v >= GOAL ? 'escaped!' : v.toLocaleString('en-US') + ' m'));
    } else if (p.d >= GOAL) {
      pop('You made it!', '#9ff0ff');
      finish(true, 'Not even singed', 'You outran a volcano in ' + w.time.toFixed(1) + ' seconds.', GOAL, () => 'escaped!');
    }
  },
  camera(shot, dt, w) {
    if (caught) {
      // Look back and watch it arrive.
      const p = race.p,
        x = playerX();
      const y = terrain(p.d, p.x) + 5;
      return { ...shot, reverseView: true, eye: [x + 4, y, -p.d - 16], target: [x, y + 5, -p.d + 20], fov: 72 };
    }
    if (w.time < 1.5) {
      // Meet the wave first, then turn round and run.
      const p = race.p,
        x = playerX(),
        y = terrain(p.d, p.x);
      return { ...shot, reverseView: true, eye: [x, y + 5, -p.d - 9], target: [x, y + 5, -p.d + 12], fov: 70 };
    }
    return shot;
  },
  look: (w) => ({
    kind: 1,
    top: [0.16, 0.05, 0.07],
    horizon: [0.93, 0.33, 0.1],
    glow: [1, 0.45, 0.1],
    glowDir: [0.25, 0.12, -1],
    fog: [0.62, 0.22, 0.1],
    fogEnd: 420,
    tint: [1.12, 0.8, 0.66],
    ambient: [0.5, 0.32, 0.28],
    sunCol: [0.9, 0.55, 0.35],
  }),
  draw(w) {
    const p = race.p,
      t = w.time;
    skin(wall(t), 0xffffff, LAVA);
    // A volcano sits on the horizon, wherever the road points.
    const vx = center(p.d) + 150,
      vd = p.d + 640;
    put(cone, 0x3d1210, GLOW, vx, -30, -vd, 330, 270, 200);
    put(cone, 0xff5a12, GLOW, vx, 178, -vd, 78, 64, 60);
    for (let i = 0; i < 26; i++) {
      const u = (t * 0.35 + i / 26) % 1,
        a = i * 2.4;
      glow(vx + Math.cos(a) * u * 130, 235 + u * 190 - u * u * 220, -vd + 20, 26 * (1 - u) + 8, hot[i % 4], 1 - u);
    }
    for (const c of cones) {
      if (c.taken || c.d < p.d - 12 || c.d > p.d + 330) continue;
      const x = center(c.d) + c.x,
        y = hill(c.d) + 1.5 + 0.3 * Math.sin(t * 4 + c.d),
        z = -c.d,
        a = t * 2.4;
      put(cone, 0xe0a24d, GLOSS, x, y + 0.5, z, 0.62, 1.7, 0.62, a, 0, Math.PI);
      put(ball, 0xff8fc4, GLOSS, x, y + 0.75, z, 0.74);
      put(ball, 0xfff6e4, GLOSS, x, y + 1.5, z, 0.6);
      put(ball, 0xe8152c, GLOSS, x, y + 2.15, z, 0.2);
      glow(x, y + 0.9, z, 3.6, 0x66d9ff, 0.5);
    }
    for (const b of bombs) {
      const u = b.left / 2,
        h = u * 95,
        x = b.x + h * 0.35,
        z = -b.d - h * 0.75;
      put(ball, 0xffffff, LAVA, x, b.y + h + 1, z, 1.7, 1.5, 1.7, t * 5, t * 3);
      glow(x, b.y + h + 1, z, 5, 0xff7a1c, 0.9);
      for (let i = 1; i < 7; i++)
        glow(x + i * 0.9, b.y + h + 1 + i * 2.6, z - i * 1.95, 3.6 - i * 0.42, hot[1 + (i % 2)], 0.62 - i * 0.08);
      const s = 3.4 * (1 + u * 0.7),
        blink = Math.floor(b.left * 9) % 2;
      put(hoop, blink ? 0xffe23d : 0xff2a12, GLOW, b.x, b.y + 0.25, -b.d, s, s, 1.2, 0, 0, Math.PI / 2);
      put(hoop, 0xffe23d, GLOW, b.x, b.y + 0.24, -b.d, 1, 1, 1, 0, 0, Math.PI / 2);
    }
    if (GOAL - p.d < 420) {
      const x = center(GOAL),
        y = hill(GOAL),
        turn = yaw(GOAL);
      for (const s of [-1, 1]) put(box, 0xeafcff, GLOSS, x + s * 7.5, y + 6, -GOAL, 1.6, 13, 1.6, turn);
      put(box, 0x59d5ff, GLOW, x, y + 12, -GOAL, 17, 2.6, 1.4, turn);
      for (let i = 0; i < 14; i++)
        put(box, i % 2 ? 0xffffff : 0x16324a, GLOW, x - 7.15 + i * 1.1, y + 12, -GOAL + 0.8, 1.1, 1.1, 0.1, turn);
    }
    const near = clamp(1 - (p.d - front - 12) / 85, 0, 1);
    if (!w.over && Math.random() < 0.25 + near) {
      const a = playerX() + (Math.random() - 0.5) * 34;
      spark(a, p.alt + Math.random() * 9, -p.d + 10, (Math.random() - 0.5) * 4, 1 + Math.random() * 3, -p.speed - 14 - near * 26, 1.3, 0.16 + near * 0.3, hot[Math.floor(Math.random() * 4)], { fall: 1 });
    }
    if (!w.over && near > 0.45) w.shake = Math.max(w.shake, (near - 0.45) * 0.45);
    if ((w.rumble ?? 0) < t && !w.over) {
      w.rumble = t + 0.5;
      hiss(0.75, 0.05 + near * 0.42, 170, 'lowpass', 90);
    }
    $('wildHeat').style.opacity = w.over ? 0 : (near * 0.75).toFixed(2);
    hud({
      score: Math.max(0, Math.round(GOAL - p.d)).toLocaleString('en-US') + ' m',
      label: 'to safety',
      bar: 1 - (p.d - front) / 170,
      barLabel: 'Lava ' + Math.max(0, Math.round(p.d - front - 5)) + ' m behind you',
    });
  },
  // The rear-view mirror. The wave is behind you, so this is where you see it.
  after(w, look) {
    if (w.over) return;
    const p = race.p,
      x = playerX();
    mirrorEye = [x, p.alt + 3, -p.d];
    // The road behind, which the race only draws ahead of the camera.
    for (let d = p.d; d > front - 4; d -= 7) {
      const m = Math.atan((hill(d) - hill(d - 7)) / 7);
      put(box, 0x33323c, MATTE, center(d - 3.5), hill(d - 3.5) - 0.2, -d + 3.5, 11.6, 0.3, 9, yaw(d - 3.5), 0, m);
      put(box, 0x7d5a45, MATTE, center(d - 3.5), hill(d - 3.5) - 0.5, -d + 3.5, 150, 0.3, 12, yaw(d - 3.5), 0, m);
    }
    const back = [center(p.d - 30) * 0.7 + x * 0.3, hill(p.d - 30) + 4.5, -p.d + 30];
    const tall = canvas.height > canvas.width,
      width = tall ? 0.62 : 0.36,
      height = tall ? 0.09 : 0.17;
    inset((1 - width) / 2, 1 - height - 0.025, width, height, (aspect) => {
      drawSky({ ...look, glow: [0, 0, 0] }, mirrorEye, back, 40, aspect, -1);
      const projection = perspective((40 * Math.PI) / 180, aspect, 0.5, 600);
      projection[0] *= -1;
      flush(look, mul(projection, view(mirrorEye, back)), mirrorEye, back);
    });
  },
};

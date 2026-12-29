import { clamp, lerp, model, mul } from '../math.js';
import { race } from '../state.js';
import { hill } from '../world/terrain.js';
import { City } from '../world/city.js';
import { GLOW, GLOSS, MATTE, add, ball, beam, box, cone, dome, glow, hoop, put, tube } from './classic.js';
import { boom, chime, hiss, note } from './sound.js';
import { burst, crash, finish, held, hud, placeBike, playerX, pop, shake, spark } from './core.js';

// A 50 metre garden gnome backs down the avenue, throwing toadstools and
// firing lasers from its eyes. Fireworks bring it down.
const END = 3750,
  HP = 170;
const bang = [0xff3d7f, 0xffd22e, 0x4de1ff, 0x8dff5a, 0xffffff];
let boss, rockets, shrooms, minis, ray, reload, side, lives, nextAttack, nextMini, turn, kills, hat, wrecked;

const headY = () => boss.y + 34 * boss.stand;

function gnomeParts(m, t, { walk = 0, eyes = 0x2b4fff, arms = 0, hats = 1, beard = 0xf4f1ea, coat = 0x2b6be0 }) {
  const at = (g, c, k, x, y, z, a, b = a, d = a, ry = 0, rz = 0, rx = 0) =>
    add(g, mul(m, model(x, y, z, a, b, d, ry, rz, rx)), c, k);
  // One unit is a tenth of the gnome's height. It faces +Z, towards the rider.
  const step = Math.sin(walk);
  for (const s of [-1, 1]) {
    const lift = Math.max(0, s * step) * 0.9;
    at(tube, 0x37508a, MATTE, s * 0.95, 1.5 + lift * 0.6, 0, 0.62, 1.9, 0.62);
    at(ball, 0x5b3218, GLOSS, s * 1, 0.42 + lift, 0.45, 0.85, 0.48, 1.3);
    at(ball, 0xd29a4c, GLOSS, s * 1, 0.62 + lift, 1.6, 0.3);
  }
  at(ball, coat, GLOSS, 0, 3.4, 0, 2.05, 1.85, 1.8);
  at(tube, 0x26180f, GLOSS, 0, 2.75, 0, 2, 0.45, 1.75);
  at(box, 0xffcc33, GLOSS, 0, 2.75, 1.75, 0.85, 0.65, 0.2);
  for (const s of [-1, 1]) {
    const raise = lerp(0.5 + 0.18 * Math.sin(walk + s), 2.5, s < 0 ? arms : arms * 0.35);
    const ax = s * (1.7 + Math.sin(raise) * 0.95),
      ay = 4.35 - Math.cos(raise) * 0.95;
    at(ball, coat, GLOSS, s * 1.65, 4.3, 0, 0.72);
    at(tube, coat, GLOSS, ax, ay, 0.1, 0.5, 2.1, 0.5, 0, s * raise);
    at(ball, 0xf3b48b, GLOSS, s * (1.7 + Math.sin(raise) * 2.15), 4.35 - Math.cos(raise) * 2.15, 0.1, 0.56);
  }
  at(ball, 0xf5b993, GLOSS, 0, 5.95, 0, 1.38, 1.3, 1.3);
  // Beard, moustache, nose and cheeks.
  at(cone, beard, MATTE, 0, 5.75, 0.72, 1.35, 3.1, 0.85, 0, 0, Math.PI - 0.14);
  for (const s of [-1, 1]) {
    at(ball, beard, MATTE, s * 0.55, 5.55, 1.32, 0.66, 0.28, 0.32, 0, s * -0.28);
    at(ball, 0xf08a72, GLOSS, s * 0.78, 5.95, 1.02, 0.33);
    at(ball, 0xffffff, GLOSS, s * 0.46, 6.35, 1.06, 0.33, 0.36, 0.25);
    at(ball, eyes, eyes === 0x2b4fff ? GLOSS : GLOW, s * 0.44, 6.33, 1.27, 0.17);
    at(box, beard, MATTE, s * 0.48, 6.78, 1.12, 0.75, 0.16, 0.2, 0, s * (eyes === 0x2b4fff ? 0.15 : 0.42));
  }
  at(ball, 0xf49a7a, GLOSS, 0, 5.95, 1.45, 0.46);
  for (let i = 0; i < hats; i++) {
    const s = 0.62 ** i;
    at(cone, [0xe3202b, 0x2fae4a, 0xffc21c][i % 3], GLOSS, 0, 6.72 + i * 0.1, -0.05, 1.42 * s, 3.4 * s, 1.42 * s, 0, 0, -0.1);
    if (!i) at(tube, 0xb5121d, GLOSS, 0, 6.8, -0.02, 1.47, 0.32, 1.47);
  }
}

function fire() {
  side = -side;
  const p = race.p;
  rockets.push({ x: playerX() + side * 0.6, y: p.alt + 1.1, z: -p.d - 1, vx: side * 9, vy: 9, vz: -p.speed - 32, age: 0, hue: Math.floor(Math.random() * 5) });
  note(520, 0.16, 0.12, 'sawtooth', 1300);
  hiss(0.18, 0.14, 2600, 'bandpass', 700);
}
function hurt(r) {
  burst(r.x, r.y, r.z, 16, 17, 1.6, [bang[r.hue], 0xffffff], { fall: 5 });
  hiss(0.24, 0.3, 1500, 'lowpass', 220);
  if (boss.hp <= 0) return;
  const before = boss.hp;
  boss.hp--;
  boss.flinch = 1;
  if (before / HP > 0.66 && boss.hp / HP <= 0.66) {
    hat = { x: boss.x, y: headY() + 4, z: -boss.d, vx: 14, vy: 24, vz: 9, spin: 0 };
    boss.hats = 1;
    pop('There was a hat under the hat!', '#8dff5a');
    boom(1);
  } else if (before / HP > 0.33 && boss.hp / HP <= 0.33) {
    boss.mad = true;
    pop('Now it’s angry', '#ff5a3d');
    note(90, 1.3, 0.6, 'sawtooth', 48);
    shake(1.4);
  }
  if (boss.hp <= 0) {
    pop('Timber!', '#ffd22e');
    ray = null;
    shrooms.length = 0;
    note(300, 2, 0.4, 'sawtooth', 50);
  }
}
function attack(w) {
  turn++;
  const p = race.p;
  if (turn % 3 === 0) ray = { x: clamp(p.x, -4.6, 4.6), t: 0 };
  else {
    const count = boss.mad ? 4 : turn > 6 ? 3 : 2;
    boss.throwing = 1;
    for (let i = 0; i < count; i++) {
      const time = 1.7 + i * 0.28;
      const d = p.d + p.speed * time + 5 + i * 9,
        x = i === 0 ? p.x : (Math.random() * 2 - 1) * 5;
      if (d < END) shrooms.push({ x: clamp(x, -5, 5), d, t: 0, time, from: [boss.x - 9, headY() - 3, -boss.d + 6] });
    }
  }
  nextAttack = w.time + (boss.mad ? 1.75 : 2.6);
}
function hitPlayer(message) {
  if (!crash(13)) return;
  lives--;
  shake(1.3);
  boom(0.7);
  pop(message, '#ff5a3d');
  if (lives <= 0) {
    finish(false, 'Gnomed', 'Its health was down to ' + Math.ceil((100 * boss.hp) / HP) + '%. So close to being a garden ornament.', kills, (v) => v + ' little gnomes');
  }
}

export const gnome = {
  name: 'Gnomezilla',
  goal: 'Blast the giant gnome before it reaches the harbour',
  keys: 'Hold J, K or the mouse to fire · Shift gas · A / D steer · N nitro',
  touch: 'Hold GAS and FIRE, steer with the arrows',
  far: 900,
  course: { ...City.base, name: 'Gnomezilla', city: true, crowd: false, cars: true },
  begin() {
    placeBike(30, 0, 24);
    boss = { d: 150, x: 0, y: hill(150), hp: HP, stand: 1, walk: 0, hats: 2, flinch: 0, throwing: 0, fall: 0, mad: false };
    rockets = [];
    shrooms = [];
    minis = [];
    ray = hat = null;
    reload = 0;
    side = 1;
    lives = 4;
    turn = 0;
    kills = 0;
    wrecked = false;
    nextAttack = 4.5;
    nextMini = 2;
    race.rivals = [];
  },
  respawn() {
    placeBike(clamp(race.p.d, 0, END), 0, 20);
  },
  step(dt, w) {
    const p = race.p;
    boss.flinch = Math.max(0, boss.flinch - dt * 6);
    boss.throwing = Math.max(0, boss.throwing - dt * 1.3);
    if (boss.hp > 0) {
      const goal = p.d + 112,
        speed = clamp((goal - boss.d) * 1.5 + p.speed, 0, 75);
      boss.d = Math.min(END + 112, boss.d + speed * dt);
      const before = Math.floor(boss.walk / Math.PI);
      boss.walk += dt * clamp(speed / 7, 1.6, 5.2);
      if (Math.floor(boss.walk / Math.PI) !== before) {
        boom(0.35);
        shake(0.32);
        for (const s of [-1, 1]) burst(boss.x + s * 5, hill(boss.d) + 1, -boss.d + 4, 5, 9, 4, [0xb7ab98], { smoke: true, fall: 1, grow: 1 });
        // Every step bounces the traffic.
        for (const t of race.traffic)
          if (t.mass && !t.exploded && Math.abs(t.d - boss.d) < 9 && Math.abs(t.X ?? 9) < 9) t.ignite = true;
      }
      boss.x = 3.2 * Math.sin(w.time * 0.6);
    } else if (boss.fall < 1.5) {
      boss.fallV = (boss.fallV || 0.05) + dt * (0.25 + boss.fall * 1.6);
      boss.fall = Math.min(1.5, boss.fall + boss.fallV * dt);
      if (boss.fall >= 1.5) {
        boom(2);
        shake(3);
        for (let i = 0; i < 9; i++)
          burst(boss.x + (Math.random() - 0.5) * 20, boss.y + 4, -boss.d - i * 5, 26, 30, 3, bang, { fall: 7 });
        finish(true, 'Gnome more', 'You flattened it with ' + (END - Math.round(p.d)).toLocaleString('en-US') + ' m to spare, plus ' + kills + ' little ones.', kills, (v) => v + ' little gnomes');
      }
    }
    boss.y = hill(boss.d);

    reload -= dt;
    if (!w.over && !race.wreck && reload <= 0 && (held('j', 'k') || w.pointer)) {
      reload = 0.17;
      fire();
    }
    for (const r of rockets) {
      r.age += dt;
      const tx = boss.x - r.x,
        ty = boss.y + (22 + 14 * Math.sin(r.hue * 2)) - r.y,
        tz = -boss.d + 7 - r.z;
      const far = Math.hypot(tx, ty, tz),
        speed = 95 + p.speed,
        k = 1 - Math.exp(-dt * (1.5 + r.age * 7));
      r.vx = lerp(r.vx, (tx / far) * speed, k);
      r.vy = lerp(r.vy, (ty / far) * speed, k);
      r.vz = lerp(r.vz, (tz / far) * speed, k);
      r.x += r.vx * dt;
      r.y += r.vy * dt;
      r.z += r.vz * dt;
      if (Math.random() < 0.5) spark(r.x, r.y, r.z, 0, 0, 0, 0.35, 0.7, bang[r.hue], { fall: 0 });
      if (far < 9 || r.age > 4) {
        r.dead = true;
        if (far < 14) hurt(r);
      }
    }
    rockets = rockets.filter((r) => !r.dead);
    if (hat) {
      hat.vy -= 20 * dt;
      hat.x += hat.vx * dt;
      hat.y += hat.vy * dt;
      hat.z += hat.vz * dt;
      hat.spin += dt * 3;
      if (hat.y < boss.y - 30) hat = null;
    }
    for (const m of minis) {
      if (m.fly) {
        m.fly.vy -= 22 * dt;
        m.x += m.fly.vx * dt;
        m.y += m.fly.vy * dt;
        m.d += m.fly.vd * dt;
        m.spin += dt * 13;
      } else {
        m.x = clamp(m.x + Math.sin(w.time * 3 + m.seed) * dt * 3, -5, 5);
        m.y = hill(m.d) + Math.abs(Math.sin(w.time * 9 + m.seed)) * 0.4;
        if (!race.wreck && Math.abs(m.d - p.d) < 1.8 && Math.abs(m.x - p.x) < 1.35 && Math.abs(p.alt - m.y) < 2) {
          m.fly = { vx: (m.x - p.x) * 9 + (Math.random() - 0.5) * 8, vy: 13 + Math.random() * 9, vd: p.speed * 1.25 };
          kills++;
          chime(kills % 12);
          note(1100, 0.22, 0.2, 'square', 500);
          burst(m.x, m.y + 1, -m.d, 12, 8, 0.5, bang);
        }
      }
    }
    minis = minis.filter((m) => m.d > p.d - 25 && m.y > hill(m.d) - 6);
    if (w.over || boss.hp <= 0) return;
    if (w.time > nextMini && p.d < END - 150) {
      const d = p.d + 120 + Math.random() * 50,
        x = (Math.random() * 2 - 1) * 4;
      for (let i = 0; i < 3; i++) minis.push({ d: d + i * 5, x: clamp(x + (Math.random() - 0.5) * 2, -5, 5), y: hill(d), seed: Math.random() * 9, spin: 0 });
      nextMini = w.time + 1.5;
    }
    if (w.time > nextAttack && !ray) attack(w);
    for (const s of shrooms) {
      s.t += dt;
      if (s.t < s.time) continue;
      s.dead = true;
      const y = hill(s.d);
      burst(s.x, y + 1, -s.d, 28, 13, 1.7, [0xff2e4d, 0xffffff, 0xff8a14]);
      burst(s.x, y + 1, -s.d, 5, 4, 3.4, [0x8a5a6a], { smoke: true, fall: -1, grow: 1.4 });
      boom(0.4);
      shake(0.35);
      if (Math.hypot(p.x - s.x, p.d - s.d) < 3.3) hitPlayer('Toadstool to the face!');
    }
    shrooms = shrooms.filter((s) => !s.dead);
    if (ray) {
      const before = ray.t;
      ray.t += dt;
      if (before < 1 && ray.t >= 1) {
        note(1800, 0.8, 0.3, 'sawtooth', 160);
        hiss(0.8, 0.4, 3500, 'bandpass', 900);
      }
      if (ray.t > 1 && ray.t < 1.7) {
        shake(0.25);
        if (Math.abs(p.x - ray.x) < 1.35) hitPlayer('Lasered!');
        for (let i = 0; i < 2; i++) {
          const d = p.d + Math.random() * 90;
          spark(ray.x, hill(d) + 0.3, -d, (Math.random() - 0.5) * 9, 6 + Math.random() * 8, 0, 0.6, 0.8, 0xff4a2a);
        }
      }
      if (ray.t > 1.8) ray = null;
    }
    if (p.d >= END) finish(false, 'It got away', 'The gnome is in the harbour, and the harbour is ruined. It had ' + Math.ceil((100 * boss.hp) / HP) + '% health left.', kills, (v) => v + ' little gnomes');
  },
  camera(shot, dt, w) {
    // Tip the view up so the whole gnome fits, and follow it down at the end.
    const up = boss.hp > 0 ? 6.2 : lerp(6.2, 2, clamp(boss.fall / 1.5, 0, 1));
    shot.target[1] += up * 0.36;
    shot.fov = 70 + (race.boosting ? 7 : 0);
    if (boss.hp <= 0 && !race.wreck) shot.target[1] += 0.6;
    return shot;
  },
  look: () => ({
    kind: 3,
    top: [0.2, 0.24, 0.55],
    horizon: [1, 0.62, 0.42],
    glow: [0.9, 0.4, 0.2],
    glowDir: [-0.4, 0.2, -1],
    fog: [0.9, 0.58, 0.46],
    fogEnd: 620,
    tint: [1.08, 0.95, 0.92],
  }),
  draw(w) {
    const p = race.p,
      t = w.time;
    const base = model(boss.x, boss.y, -boss.d, 5, 5, 5, 0, 0.03 * Math.sin(boss.walk) + boss.flinch * 0.02 * Math.sin(t * 50), -boss.fall);
    const charging = ray && ray.t < 1.75;
    gnomeParts(base, t, {
      walk: boss.walk,
      eyes: charging || boss.mad ? 0xff2412 : 0x2b4fff,
      arms: boss.hp > 0 ? Math.sin(boss.throwing * Math.PI) : 1,
      hats: boss.hats,
      beard: boss.flinch > 0.5 ? 0xffb0a0 : 0xf4f1ea,
    });
    put(tube, 0x1a1622, GLOW, boss.x, boss.y + 0.12, -boss.d, 12, 0.05, 9);
    if (boss.mad && boss.hp > 0)
      for (let i = 0; i < 12; i++) {
        const u = (t * 1.6 + i / 12) % 1;
        glow(boss.x + Math.sin(i * 2.4) * 4, headY() - 8 + u * 9, -boss.d + 7.5, 3.6 * (1 - u) + 0.6, i % 2 ? 0xff7a1c : 0xffd23d, 0.8 * (1 - u));
      }
    if (hat) put(cone, 0xe3202b, GLOSS, hat.x, hat.y, hat.z, 7.2, 17, 7.2, 0, hat.spin, hat.spin * 0.7);
    for (const r of rockets) {
      const v = Math.hypot(r.vx, r.vy, r.vz);
      const n = [r.x - (r.vx / v) * 1.6, r.y - (r.vy / v) * 1.6, r.z - (r.vz / v) * 1.6];
      beam(bang[r.hue], GLOW, n, [r.x, r.y, r.z], 0.17);
      glow(n[0], n[1], n[2], 1.5, 0xffb84a, 0.9);
    }
    for (const s of shrooms) {
      const u = clamp(s.t / s.time, 0, 1),
        y = hill(s.d);
      const x = lerp(s.from[0], s.x, u),
        z = lerp(s.from[2], -s.d, u),
        h = lerp(s.from[1], y, u) + 26 * Math.sin(u * Math.PI);
      const m = model(x, h, z, 1, 1, 1, t * 3, t * 5, t * 4);
      add(tube, mul(m, model(0, -0.6, 0, 0.55, 1.7, 0.55)), 0xfbeed6, GLOSS);
      add(dome, mul(m, model(0, 0, 0, 1.7, 1.4, 1.7)), 0xe3202b, GLOSS);
      for (let i = 0; i < 6; i++) add(ball, mul(m, model(Math.cos(i * 1.05) * 1.18, 0.95, Math.sin(i * 1.05) * 1.18, 0.33)), 0xffffff, GLOSS);
      const c = Math.floor(s.t * 9) % 2 ? 0xffe23d : 0xff2a12;
      put(hoop, c, GLOW, s.x, y + 0.2, -s.d, 3.2, 3.2, 1.2, 0, 0, Math.PI / 2);
      put(hoop, c, GLOW, s.x, y + 0.2, -s.d, 3.2 * (1 - u) + 0.3, 3.2 * (1 - u) + 0.3, 1, 0, 0, Math.PI / 2);
    }
    if (ray) {
      const live = ray.t > 1 && ray.t < 1.7,
        r = live ? 0.95 + 0.2 * Math.sin(t * 60) : 0.05;
      // A warning stripe on the road, then the beam runs along it.
      for (let d = p.d - 6; d < p.d + 95; d += 7) {
        const c = live || Math.floor(ray.t * 10) % 2 ? 0xff2412 : 0xffd23d;
        put(box, c, GLOW, ray.x, hill(d) + 0.16, -d, live ? 2.4 : 0.8, 0.06, 5);
      }
      const reach = live ? p.d - 12 : p.d + 26;
      for (const s of [-1, 1])
        beam(live ? 0xffd9c8 : 0xff2412, GLOW, [boss.x + s * 2.2, headY() - 2.4, -boss.d + 6.4], [ray.x + s * 0.4, hill(reach) + 0.3, -reach], r * 0.6);
      for (const s of [-1, 1]) glow(boss.x + s * 2.2, headY() - 2.3, -boss.d + 7, live ? 7 : 3 + 3 * ray.t, 0xff3a1a, 1);
      if (live) for (let i = 0; i < 14; i++) glow(ray.x, hill(p.d + i * 7) + 0.9, -p.d - i * 7, 3.4, 0xff3a1a, 0.55);
    }
    for (const m of minis) {
      const g = model(m.x, m.y, -m.d, 0.21, 0.21, 0.21, m.fly ? m.spin : Math.sin(t * 4 + m.seed) * 0.5, m.fly ? m.spin * 0.7 : 0);
      gnomeParts(g, t, { walk: t * 12 + m.seed, arms: 1, coat: [0x2b6be0, 0xd63aa8, 0x18a558][Math.floor(m.seed) % 3] });
    }
    hud({
      score: '♥'.repeat(Math.max(0, lives)) || '0',
      label: Math.max(0, Math.round(END - p.d)).toLocaleString('en-US') + ' m to the harbour · ' + kills + ' flattened',
      bar: boss.hp / HP,
      barLabel: 'Gnomezilla',
    });
  },
};

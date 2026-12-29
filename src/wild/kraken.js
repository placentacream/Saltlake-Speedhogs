import { clamp, dot, lerp, model, mul, norm } from '../math.js';
import { race } from '../state.js';
import { BRICK, GLOSS, GLOW, GROUND, METAL, SKIN, WATER } from './gfx.js';
import { ball, bake, beam, box, cone, glow, hoop, kit, once, put, rock, setSea, sheetGrid, stamp, tube, waveAt } from './gfx.js';
import { boom, chime, hiss, note, roar, splash, thunder } from './sound.js';
import { burst, finish, held, hud, pop, shake, spark } from './core.js';
import { along, bikeFrame, carry, dice, ease, facing, follow, mix, settle, steering, upFor, wrap } from './pilot.js';
import { barrel, chest, galleon } from './props.js';

// A jet-ski of a bike, a storm, and eight arms. An arm that slams down sticks
// for a moment, and makes a ramp straight to the eye.
const ARMS = 8,
  LINKS = 22,
  REACH = 104,
  HITS = 5;
const purple = 0x8a2f7d;
let s, boss, arms, ink, gold, lives, taken, hitAt, nextSlam, ride, bolt, nextBolt, wake;

const ships = [
  { at: [-150, -120], turn: 0.8, make: galleon({ hull: 0x7a4a2a, trim: 0xd9a441, sail: 0xf4ecd8, flag: 0xd8232f }) },
  { at: [175, 60], turn: -1.9, make: galleon({ hull: 0x5a3140, trim: 0xf0c04c, sail: 0xe4c9c9, flag: 0x15101c }) },
  { at: [-60, 190], turn: 2.9, make: galleon({ hull: 0x3f5a63, trim: 0xe9e2cf, sail: 0xcfe0e4, flag: 0x2c62c9 }) },
];
const lighthouse = once(() =>
  bake(() => {
    const from = dice(77);
    for (let i = 0; i < 26; i++) {
      const a = i * 2.4,
        r = from(4, 26);
      put(rock, 0x4f4a55, GROUND, Math.cos(a) * r, from(-4, 3), Math.sin(a) * r, from(5, 11), from(4, 10), from(5, 11), a);
    }
    for (let i = 0; i < 8; i++) put(tube, i % 2 ? 0xd8232f : 0xf6f0e2, BRICK, 0, 10 + i * 5.5, 0, 6.6 - i * 0.42, 5.5, 6.6 - i * 0.42);
    put(tube, 0x2c2f36, METAL, 0, 53, 0, 5, 1, 5);
    put(tube, 0xfff0b0, GLOW, 0, 56, 0, 2.6, 5, 2.6);
    for (let i = 0; i < 10; i++) put(tube, 0x2c2f36, METAL, Math.cos(i * 0.628) * 3.4, 56, Math.sin(i * 0.628) * 3.4, 0.16, 6, 0.16);
    put(cone, 0xd8232f, GLOSS, 0, 59, 0, 4.6, 5, 4.6);
    put(ball, 0xf0c04c, METAL, 0, 64.4, 0, 0.7);
    for (let i = 0; i < 5; i++) put(box, 0xffc766, GLOW, 0, 14 + i * 8, 6.3 - i * 0.6, 1.4, 2.2, 0.6);
  })
);
const wreck = once(() =>
  bake(() => {
    // Half a galleon, going down by the head.
    stamp(ships[0].make(), model(0, -16, 0, 1, 1, 1, 0, 0.35, 0.75));
  })
);

function link(a, i, t) {
  // Two shapes of the same arm: held up and writhing, or flat out as a ramp.
  const u = i / (LINKS - 1),
    wig = Math.sin(t * 1.7 + a.i * 1.9 + u * 5) * (3 + u * 9),
    wig2 = Math.cos(t * 1.3 + a.i * 2.7 + u * 4) * (2 + u * 7);
  const high = a.windup || 0;
  const up = { r: 25 + Math.sin(u * 2.6) * (30 - high * 16) + wig * 0.35 - high * u * 14, y: -8 + Math.sin(u * 1.75) * (42 + high * 34) + wig2 * 0.4 + u * high * 16, side: wig * (1 - high * 0.6) };
  const flat = { r: 20 + u * REACH, y: lerp(27, 0.6, 1 - (1 - u) ** 1.5) + (a.k > 0.97 ? Math.sin(t * 23 + u * 9) * 0.12 : 0), side: Math.sin(u * 6 + a.i) * 1.5 * (1 - a.k) };
  const r = lerp(up.r, flat.r, a.k),
    y = lerp(up.y, flat.y, a.k) - boss.sunk,
    side = lerp(up.side, flat.side, a.k);
  const c = Math.cos(a.angle),
    q = Math.sin(a.angle);
  return [c * r - q * side, y, q * r + c * side];
}
const thick = (u) => 4.7 * (1 - u) ** 0.75 + 0.75;
function hurtPlayer(text, push) {
  if (race.wild.time - hitAt < 1.7 || ride || race.wild.over) return;
  hitAt = race.wild.time;
  lives--;
  s.spin = 12.566;
  s.jump = 15;
  s.v = 18;
  s.push = push;
  shake(2);
  boom(1);
  splash(1.4);
  pop(text, '#ff5a3d', 0.9);
  if (lives <= 0) finish(false, 'Sent to the locker', 'The kraken had ' + boss.hp + ' of ' + HITS + ' eyefuls left to take.', (HITS - boss.hp) * 1000 + taken * 50, (v) => v.toLocaleString('en-US') + ' points');
}

export const kraken = {
  name: 'Kraken',
  goal: 'Ride up a fallen arm. Punch the eye.',
  keys: 'A / D steer · Shift faster · N nitro · Space brake',
  touch: 'Arrows steer · hold GAS to go faster · N₂O for nitro',
  far: 1500,
  ownGround: true,
  unbreakable: true,
  course: { name: 'Kraken', distance: 100000, openGround: true },
  begin() {
    setSea(1);
    s = { x: 0, z: 150, yaw: 0.35, v: 38, y: 0, spin: 0, jump: 0, push: null };
    boss = { hp: HITS, sunk: 74, turn: 0, flinch: 0, blink: 0, open: 0, dead: 0 };
    arms = Array.from({ length: ARMS }, (_, i) => ({ i, angle: (i / ARMS) * Math.PI * 2 + 0.2, k: 0, state: 'idle', t: 0 }));
    ink = [];
    wake = [];
    const from = dice(909);
    gold = Array.from({ length: 26 }, (_, i) => {
      const a = i * 2.4,
        r = from(66, 185);
      return { x: Math.cos(a) * r, z: Math.sin(a) * r, seed: i, chest: i % 5 === 0 };
    });
    lives = 4;
    taken = 0;
    hitAt = -9;
    nextSlam = 5.4;
    ride = null;
    bolt = 0;
    nextBolt = 2;
    carry([s.x, 0, s.z], facing(s.yaw), [0, 1, 0], s.v);
  },
  respawn() {},
  step(dt, w) {
    const t = w.time,
      p = race.p;
    // It comes up for air, roaring.
    if (boss.hp > 0) boss.sunk = lerp(boss.sunk, t > 0.7 ? 0 : 74, ease(1.5, dt));
    if (t > 1.3 && !w.woke) {
      w.woke = true;
      roar(1.2);
      shake(2);
      splash(2);
      for (let i = 0; i < 9; i++) burst(Math.cos(i * 0.7) * 30, 3, Math.sin(i * 0.7) * 30, 16, 30, 4, [0xffffff, 0xbfe6f2], { fall: 26 });
    }
    boss.flinch = Math.max(0, boss.flinch - dt * 0.8);
    bolt = Math.max(0, bolt - dt * 4);
    if (t > nextBolt) {
      nextBolt = t + 3 + Math.random() * 5;
      bolt = 1;
      thunder();
    }
    const want = Math.atan2(s.x, s.z);
    boss.turn += wrap(want - boss.turn) * ease(1.6, dt);

    if (ride) this.climb(dt, w);
    else this.surf(dt, w);
    for (const a of arms) this.arm(a, dt, w);

    for (const g of gold) {
      if (g.got || ride || Math.hypot(g.x - s.x, g.z - s.z) > 4.2) continue;
      g.got = true;
      taken += g.chest ? 5 : 1;
      p.nitro = Math.min(100, p.nitro + (g.chest ? 40 : 15));
      chime(taken % 16);
      if (g.chest) pop('Treasure!', '#ffd22e', 0.8);
      burst(s.x, s.y + 1, s.z, 12, 9, 0.6, [0xffd22e, 0xfff1b8, 0xffffff]);
    }
    for (const b of ink) {
      b.t += dt;
      if (b.t < b.time || b.done) continue;
      b.done = true;
      splash(1);
      burst(b.x, waveAt(b.x, b.z, t), b.z, 26, 15, 2, [0x2a1240, 0x5a2a7a, 0x120818], { fall: 18 });
      if (Math.hypot(b.x - s.x, b.z - s.z) < 5) hurtPlayer('Inked!', null);
    }
    ink = ink.filter((b) => b.t < b.time + 3);
    if (boss.hp <= 0) {
      boss.dead += dt;
      boss.sunk += dt * (3 + boss.dead * 7);
      if (Math.random() < 0.3) burst((Math.random() - 0.5) * 50, 4, (Math.random() - 0.5) * 50, 10, 20, 3, [0xffffff, 0xbfe6f2, 0xff9ac8], { fall: 16 });
      return;
    }
    if (w.over) return;
    if (t > nextSlam && !ride) {
      const count = boss.hp <= 2 ? 2 : 1;
      // Every other arm lands where the bike is going, the rest just behind it.
      const early = (w.volley || 0) % 2 ? 1.95 : 1.25;
      const lead = Math.atan2(s.z - Math.cos(s.yaw) * s.v * early, s.x + Math.sin(s.yaw) * s.v * early);
      const free = arms.filter((a) => a.state === 'idle').sort((a, b) => Math.abs(wrap(a.angle - lead)) - Math.abs(wrap(b.angle - lead)));
      free.slice(0, count).forEach((a, i) => {
        a.state = 'aim';
        a.t = -i * 0.6;
        a.goal = lead + i * 0.5;
      });
      note(70, 1, 0.4, 'sawtooth', 130);
      nextSlam = t + (boss.hp <= 2 ? 6.4 : 7.2);
      w.volley = (w.volley || 0) + 1;
      // It spits as well, once it is cross.
      if (boss.hp < HITS)
        for (let i = 0; i < 2 + (HITS - boss.hp); i++) {
          const time = 3 + i * 0.35,
            a = Math.random() * 6.28,
            r = i ? 9 + Math.random() * 16 : 0;
          ink.push({ x: s.x + Math.sin(s.yaw) * s.v * time * 0.7 + Math.cos(a) * r, z: s.z - Math.cos(s.yaw) * s.v * time * 0.7 + Math.sin(a) * r, t: 0, time });
        }
    }
  },
  surf(dt, w) {
    const steer = steering();
    const cruise = held(' ') ? 18 : 37 * ((held('shift') ? 1.2 : 1) + (race.boosting ? 0.5 : 0));
    s.v += (cruise - s.v) * ease(1.5, dt);
    s.yaw += steer * 1.75 * dt;
    s.lean = lerp(s.lean || 0, steer * 0.62, ease(10, dt));
    if (!steer) {
      // Left alone, the bike circles, and drifts towards an arm that is stuck.
      const stuck = arms.filter((a) => a.state === 'stuck').sort((a, b) => this.off(a).gap - this.off(b).gap)[0];
      const a = Math.atan2(s.z, s.x),
        r = Math.hypot(s.x, s.z);
      let to = [-Math.sin(a), Math.cos(a)];
      if (to[0] * Math.sin(s.yaw) - to[1] * Math.cos(s.yaw) < 0) to = to.map((v) => -v);
      const pull = clamp((r - 104) / 40, -1, 1);
      to = [to[0] - Math.cos(a) * pull, to[1] - Math.sin(a) * pull];
      let rate = 0.9;
      if (stuck) {
        const q = this.off(stuck);
        if (q.gap < 60) {
          to = [q.at[0] - s.x, q.at[2] - s.z];
          rate = 0.75;
        }
      }
      s.yaw += clamp(wrap(Math.atan2(to[0], -to[1]) - s.yaw), -0.7, 0.7) * rate * dt;
    }
    s.x += Math.sin(s.yaw) * s.v * dt;
    s.z -= Math.cos(s.yaw) * s.v * dt;
    const r = Math.hypot(s.x, s.z);
    // The body is solid and the bay has an edge.
    const limit = clamp(r, 46, 215);
    if (r !== limit) {
      s.x *= limit / r;
      s.z *= limit / r;
    }
    const sea = waveAt(s.x, s.z, w.time);
    const n = norm([waveAt(s.x - 1.5, s.z, w.time) - waveAt(s.x + 1.5, s.z, w.time), 3, waveAt(s.x, s.z - 1.5, w.time) - waveAt(s.x, s.z + 1.5, w.time)]);
    s.jump -= 26 * dt;
    s.y += s.jump * dt;
    if (s.y <= sea + 0.25) {
      if (s.jump < -9) {
        splash(0.7);
        burst(s.x, sea, s.z, 14, 9, 1, [0xffffff, 0xbfe6f2], { fall: 18 });
      }
      const climb = (sea + 0.25 - s.y) / dt;
      s.y = sea + 0.25;
      // Fast enough, a crest is a ramp.
      s.jump = clamp(climb, -3, s.v > 42 ? 9 : 5);
    }
    s.spin *= Math.exp(-dt * 2);
    s.up = norm(mix(s.up || n, n, ease(9, dt)));
    const flat = facing(s.yaw),
      f = norm(along(flat, s.up, -dot(flat, s.up)));
    carry([s.x, s.y, s.z], f, upFor(f, s.lean + s.spin, s.up), s.v);
    if (s.y < sea + 0.6) {
      for (const k of [-1, 1]) if (Math.random() < 0.75) spark(s.x - f[0] * 1.2 + Math.cos(s.yaw) * k * 0.7, s.y + 0.2, s.z - f[2] * 1.2, Math.cos(s.yaw) * k * 7 - f[0] * 5, 4 + Math.random() * 5, Math.sin(s.yaw) * k * 7 - f[2] * 5, 0.7, 0.75, 0xe8f8ff, { fall: 17 });
      if ((w.trail ?? 0) < w.time) {
        w.trail = w.time + 0.05;
        wake.push({ x: s.x, z: s.z, yaw: s.yaw, t: 0 });
        if (wake.length > 40) wake.shift();
      }
    }
    for (const q of wake) q.t += dt;
    if (w.over) return;
    for (const a of arms) {
      if (a.state !== 'stuck') continue;
      const q = this.off(a);
      if (q.gap < 7.5 && s.y < q.at[1] + 7) {
        ride = { a, u: Math.max(q.u, 0.2), flying: 0 };
        pop('Up the arm!', '#8dff5a', 0.9);
        note(300, 0.6, 0.3, 'sawtooth', 900);
        shake(0.6);
      }
    }
  },
  // Nearest place on a flattened arm.
  off(a) {
    let best = { gap: 1e9 };
    for (let i = 3; i < LINKS; i++) {
      const at = link(a, i, race.wild.time),
        gap = Math.hypot(at[0] - s.x, at[2] - s.z);
      if (gap < best.gap) best = { gap, u: i / (LINKS - 1), at };
    }
    return best;
  },
  climb(dt, w) {
    const a = ride.a,
      t = w.time;
    if (!ride.flying) {
      a.k = 1;
      a.t = 0;
      ride.u -= (dt * 58) / REACH;
      const i = ride.u * (LINKS - 1),
        here = link(a, i, t),
        ahead = link(a, Math.max(0, i - 0.7), t);
      const f = norm(ahead.map((v, k) => v - here[k])),
        up = upFor(f, Math.sin(t * 9) * 0.08);
      const at = along(here, up, thick(ride.u) * 0.93);
      if (ride.from === undefined) ride.from = 0;
      ride.from = Math.min(1, ride.from + dt * 6);
      [s.x, s.y, s.z] = mix([s.x, s.y, s.z], at, ride.from);
      carry([s.x, s.y, s.z], f, up, 58);
      if (Math.random() < 0.8) spark(...at, (Math.random() - 0.5) * 9, 6, (Math.random() - 0.5) * 9, 0.6, 0.7, 0xff9ac8, { fall: 16 });
      if (ride.u < 0.1) {
        ride.flying = 0.001;
        ride.start = [s.x, s.y, s.z];
        w.timeScale = 0.32;
        note(200, 0.9, 0.35, 'sine', 1400);
      }
      return;
    }
    ride.flying += dt * (ride.hit ? 1 : 1.9);
    if (!ride.hit) {
      const u = Math.min(1, ride.flying),
        eye = this.eye(boss.hp % 2 ? 1 : -1);
      const at = mix(ride.start, eye, u);
      at[1] += Math.sin(u * Math.PI) * 7;
      const f = norm(eye.map((v, k) => v - ride.start[k]));
      [s.x, s.y, s.z] = at;
      carry(at, f, upFor(f, u * 6.283), 60);
      if (u < 1) return;
      ride.hit = true;
      ride.flying = 0.001;
      ride.start = at;
      const out = Math.atan2(at[2], at[0]);
      ride.land = [Math.cos(out + 0.5) * 112, 0, Math.sin(out + 0.5) * 112];
      w.timeScale = 1;
      boss.hp--;
      boss.flinch = 1;
      boss.blink = 1;
      boom(2);
      roar(1);
      shake(3);
      for (let i = 0; i < 4; i++) burst(...at, 36, 26 + i * 6, 2.4, [0xffe23d, 0xff3dc8, 0xffffff, 0x8dff5a], { fall: 10 });
      pop(['Kraken cracked!', 'One more!', 'It’s seeing stars!', 'Right in the eye!', 'Pow!'][boss.hp], '#ffd22e', 1.4);
      for (const b of arms) if (b.state !== 'idle') b.state = 'rise';
      nextSlam = w.time + 4.5;
      if (boss.hp <= 0) {
        w.timeScale = 0.6;
        finish(true, 'Calamari for everyone', 'Five in the eye, ' + lives + (lives === 1 ? ' heart' : ' hearts') + ' to spare and ' + taken + ' gold, in ' + w.time.toFixed(0) + ' seconds.', 5000 + lives * 500 + taken * 50, (v) => v.toLocaleString('en-US') + ' points');
      }
      return;
    }
    const u = Math.min(1, ride.flying / 1.5),
      end = [ride.land[0], waveAt(ride.land[0], ride.land[2], t), ride.land[2]];
    const at = mix(ride.start, end, u);
    at[1] += Math.sin(u * Math.PI) * 30;
    const yaw = Math.atan2(end[0] - ride.start[0], -(end[2] - ride.start[2]));
    const f = facing(yaw, -Math.PI * 2 * (1 - u) + Math.cos(u * Math.PI) * 0.4);
    [s.x, s.y, s.z] = at;
    const r = [Math.cos(yaw), 0, Math.sin(yaw)];
    carry(at, f, norm([r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]]), 40);
    if (u < 1) return;
    s.yaw = yaw - 1.2;
    s.v = 46;
    s.jump = 0;
    ride = null;
    splash(1.6);
    burst(s.x, s.y, s.z, 30, 14, 1.6, [0xffffff, 0xbfe6f2], { fall: 18 });
  },
  arm(a, dt, w) {
    a.t += dt;
    if (a.state === 'idle') {
      a.k = Math.max(0, a.k - dt * 1.4);
      a.windup = Math.max(0, (a.windup || 0) - dt * 2);
    } else if (a.state === 'aim') {
      if (a.t < 0) return;
      a.windup = Math.min(1, a.windup + dt * 1.6);
      a.angle += wrap(a.goal - a.angle) * ease(4, dt);
      if (a.t > 1.35) {
        a.state = 'slam';
        a.t = 0;
        hiss(0.4, 0.4, 700, 'bandpass', 2400);
      }
    } else if (a.state === 'slam') {
      a.k = Math.min(1, a.k + dt * (1.2 + a.k * 9));
      if (a.k < 1) return;
      a.state = 'stuck';
      a.t = 0;
      a.windup = 0;
      boom(1.4);
      splash(1.6);
      shake(1.8);
      for (let i = 6; i < LINKS; i += 2) {
        const q = link(a, i, w.time);
        burst(q[0], 1, q[2], 9, 17, 2.2, [0xffffff, 0xbfe6f2], { fall: 20 });
      }
      const q = this.off(a);
      if (q.gap < 5) hurtPlayer('Tentacled!', null);
      else if (w.volley < 3) pop('Ride up the arm!', '#8dff5a', 1.6);
    } else if (a.state === 'stuck') {
      if (a.t > 5) a.state = 'rise';
    } else {
      a.k = Math.max(0, a.k - dt * 0.9);
      if (!a.k) {
        a.state = 'idle';
        a.t = 0;
      }
    }
  },
  eye(side) {
    const c = Math.cos(boss.turn),
      q = Math.sin(boss.turn),
      x = side * 10.5,
      z = 18.5;
    return [c * x + q * z, 27 - boss.sunk, -q * x + c * z];
  },
  camera(shot, dt, w) {
    if (w.time < 2.4) {
      settle();
      const u = w.time / 2.4;
      return { ...shot, x: s.x, d: -s.z, eye: [s.x + 7 - u * 5, s.y + 3 + u, s.z + 10], target: [0, 14 + u * 8, 0], fov: 66 };
    }
    if (ride) {
      const out = follow(shot, dt, { back: ride.flying ? 15 : 12, high: 5, ahead: 12, look: 3, rate: 6, fov: 80, up: [0, 1, 0] });
      if (ride.hit) {
        const a = Math.atan2(s.z, s.x);
        out.eye = [Math.cos(a) * 150, 24, Math.sin(a) * 150];
        out.target = [s.x * 0.5, s.y * 0.6 + 8, s.z * 0.5];
        out.up = undefined;
        w.view = null;
      }
      return out;
    }
    // Look between where the bike is going and what it is running from.
    const f = facing(s.yaw),
      to = norm([-s.x, 0, -s.z]);
    let lookAt = mix(f, to, 0.56);
    if (Math.hypot(...lookAt) < 0.25) lookAt = f;
    const v = (w.gaze = norm(mix(w.gaze || lookAt, norm(lookAt), ease(5, dt))));
    settle();
    const at = [s.x, s.y, s.z],
      eye = along(at, v, -12.5);
    eye[1] = Math.max(s.y + 5, waveAt(eye[0], eye[2], w.time) + 3);
    const target = along(at, v, 16);
    target[1] = s.y + 6.6;
    return { ...shot, x: s.x, d: -s.z, baseY: s.y, eye, target, fov: 70 + (race.boosting ? 8 : 0) };
  },
  look: () => ({
    kind: 1,
    cloud: [0.17 + bolt * 0.5, 0.2 + bolt * 0.5, 0.29 + bolt * 0.55],
    top: [0.1, 0.13, 0.22],
    horizon: [0.42 + bolt * 0.3, 0.5 + bolt * 0.3, 0.55 + bolt * 0.3],
    glow: [0.35, 0.3, 0.16],
    glowDir: [0.6, 0.12, -1],
    fog: [0.3 + bolt * 0.2, 0.37 + bolt * 0.2, 0.43 + bolt * 0.2],
    fogStart: 120,
    fogEnd: 900,
    ambient: [0.46 + bolt * 0.5, 0.5 + bolt * 0.5, 0.62 + bolt * 0.5],
    sun: [0.5, 0.62, -0.5],
    sunCol: [0.75, 0.7, 0.6],
    tint: [0.92, 0.98, 1.06],
  }),
  draw(w) {
    const t = w.time;
    put(sheetGrid, 0x12465c, WATER, s.x, 0, s.z, 900, 1, 900);
    for (const q of ships) {
      const [x, z] = q.at,
        y = waveAt(x, z, t);
      stamp(q.make(), model(x, y - 0.8, z, 1, 1, 1, q.turn, 0.07 * Math.sin(t * 0.9 + x), 0.05 * Math.sin(t * 0.7 + z)));
      // Their guns are no help at all.
      const u = (t * 0.5 + x) % 4;
      if (u < 0.05 && !w.over) {
        const a = Math.atan2(-z, -x);
        burst(x + Math.cos(a) * 10, y + 5, z + Math.sin(a) * 10, 7, 9, 2.6, [0xffe0a0, 0xffffff], { smoke: true, fall: -1, grow: 1 });
        hiss(0.5, 0.12, 400, 'lowpass', 80);
      }
    }
    stamp(lighthouse(), model(-250, 0, -260, 1.3, 1.3, 1.3));
    const sweep = t * 0.9;
    beam(0xfff0b0, GLOW, [-250, 73, -260], [-250 + Math.cos(sweep) * 420, 60, -260 + Math.sin(sweep) * 420], 1.1);
    glow(-250, 73, -260, 26, 0xffe9a8, 0.9);
    stamp(wreck(), model(130, 4 + Math.sin(t) * 0.6, -170, 1, 1, 1, 2.2));
    for (const g of gold) {
      if (g.got) continue;
      const y = waveAt(g.x, g.z, t) + 0.1,
        at = kit(model(g.x, y, g.z, 1.6, 1.6, 1.6, g.seed + t * 0.4, 0.2 * Math.sin(t * 2 + g.seed)));
      if (g.chest) chest(at, t);
      else barrel(at);
      if (Math.hypot(g.x - s.x, g.z - s.z) < 130) glow(g.x, y + 2, g.z, g.chest ? 6 : 3, 0xffd23d, 0.5);
    }
    for (const q of wake) for (const k of [-1, 1]) {
      const spread = 0.8 + q.t * 2.6,
        x = q.x + Math.cos(q.yaw) * k * spread,
        z = q.z + Math.sin(q.yaw) * k * spread;
      if (q.t < 2) glow(x, waveAt(x, z, t) + 0.15, z, 0.9 + q.t * 0.9, 0xe8f8ff, 0.4 * (1 - q.t / 2), true);
    }
    this.monster(t);
    for (const a of arms) {
      const lit = a.state === 'stuck',
        warn = a.state === 'aim' && a.t > 0;
      let last = link(a, 0, t);
      for (let i = 1; i < LINKS; i++) {
        const u = i / (LINKS - 1),
          q = link(a, i, t),
          r = thick(u),
          color = lit && Math.floor(t * 7 - i * 0.5) % 4 === 0 ? 0x6dff4a : i % 2 ? purple : 0x7b2870;
        beam(color, lit && color === 0x6dff4a ? GLOW : SKIN, last, q, r);
        put(ball, color, lit && color === 0x6dff4a ? GLOW : SKIN, ...q, r * 1.04);
        // Suckers run down the underside.
        if (i < LINKS - 1) {
          const out = [Math.cos(a.angle), 0, Math.sin(a.angle)],
            side = [-out[2], 0, out[0]],
            under = lerp(1, -0.25, a.k);
          for (const k of [-1, 1]) {
            const at = q.map((v, j) => v + out[j] * r * 0.8 * under + side[j] * k * r * 0.5 - (j === 1 ? r * 0.35 * (1 - under) : 0));
            put(ball, 0xe59ac4, GLOSS, ...at, r * 0.33);
            put(ball, 0xc46c9e, GLOSS, ...along(at, out, r * 0.16 * under), r * 0.2);
          }
        }
        last = q;
      }
      if (warn) {
        const blink = Math.floor(a.t * 10) % 2;
        for (let i = 4; i < 13; i++) {
          const r = 14 + i * 8.6,
            x = Math.cos(a.goal) * r,
            z = Math.sin(a.goal) * r;
          put(hoop, blink ? 0xff3b1c : 0xffd23d, GLOW, x, waveAt(x, z, t) + 1.2, z, 4.4, 4.4, 2, 0, 0, 1.57);
        }
      }
      if (lit) {
        const q = link(a, LINKS - 5, t);
        put(cone, 0x8dff5a, GLOW, q[0], q[1] + 13 + Math.sin(t * 7) * 1.5, q[2], 2.6, 5, 2.6, 0, 0, Math.PI);
        for (let i = 4; i < LINKS; i += 3) glow(...link(a, i, t), 9, 0x6dff4a, 0.35);
      }
    }
    for (const b of ink) {
      if (b.done) continue;
      const u = b.t / b.time,
        x = lerp(0, b.x, u),
        z = lerp(0, b.z, u),
        y = 30 * (1 - u) + Math.sin(u * Math.PI) * 52;
      put(ball, 0x2a1240, GLOSS, x, y, z, 2.6 + Math.sin(t * 20) * 0.3);
      for (let i = 1; i < 5; i++) put(ball, 0x3a1a58, GLOSS, x * (1 - i * 0.03), y + i * 1.6, z * (1 - i * 0.03), 2 - i * 0.35);
      put(hoop, Math.floor(b.t * 8) % 2 ? 0xff3b1c : 0xffd23d, GLOW, b.x, waveAt(b.x, b.z, t) + 0.9, b.z, 5, 5, 1.6, 0, 0, 1.57);
    }
    // Rain, close to the camera.
    for (let i = 0; i < 70; i++) {
      const u = (t * 1.6 + i * 0.618) % 1,
        x = s.x + ((i * 37) % 60) - 30,
        z = s.z + ((i * 53) % 60) - 30;
      put(box, 0xb9d4e6, GLOW, x + u * 4, s.y + 26 - u * 28, z, 0.035, 1.8, 0.035, 0, 0.14);
    }
    // Floats and a jet on the bike.
    const at = kit(bikeFrame());
    for (const k of [-1, 1]) {
      at(tube, 0xffb01c, GLOSS, k * 0.75, 0.1, 0.05, 0.24, 2.5, 0.24, 0, 0, Math.PI / 2);
      at(cone, 0xd8232f, GLOSS, k * 0.75, 0.1, -1.2, 0.24, 0.75, 0.24, 0, 0, -Math.PI / 2 + 0.12);
      for (const z of [-0.6, 0.6]) at(tube, 0x4a4f58, METAL, k * 0.42, 0.3, z, 0.05, 0.8, 0.05, 0, k * 1.1);
    }
    hud({
      score: '♥'.repeat(Math.max(0, lives)) || '0',
      label: taken + ' gold · ' + Math.round(s.v * 3.6) + ' km/h',
      bar: boss.hp / HITS,
      barLabel: 'Kraken',
    });
  },
  monster(t) {
    const m = mul(model(0, -boss.sunk, 0, 1, 1, 1, boss.turn, boss.flinch * 0.16 * Math.sin(t * 26), boss.flinch * -0.2), model(0, Math.sin(t * 1.1) * 1.6, 0)),
      at = kit(m),
      flash = boss.flinch > 0.6 && Math.floor(t * 18) % 2,
      skin = flash ? 0xffffff : purple,
      breathe = 1 + 0.025 * Math.sin(t * 1.6);
    at(ball, skin, SKIN, 0, 10, 0, 23, 22, 21);
    at(ball, skin, SKIN, 0, 39, -8, 20 * breathe, 25, 21 * breathe, 0, 0, -0.28);
    at(ball, skin, SKIN, 0, 58, -17, 13 * breathe, 18, 14 * breathe, 0, 0, -0.45);
    at(cone, skin, SKIN, 0, 68, -22, 8, 17, 8, 0, 0, -0.6);
    for (const k of [-1, 1]) {
      at(ball, 0x9c3a8c, SKIN, k * 17, 58, -18, 13, 9, 2.6, k * -0.4, k * 0.5);
      // Eyes the size of a garage, brows, and a scowl.
      at(ball, 0x4a1545, SKIN, k * 10.5, 26, 12.6, 8.8, 8.4, 7.2);
      const shut = boss.flinch > 0.25;
      at(ball, 0xfff3b0, GLOSS, k * 10.5, 26, 14.8, 7.3, shut ? 1.6 : 7, 6);
      if (!shut) {
        at(ball, 0xff8a1c, GLOW, k * 10.3, 26, 17.6, 4.6, 4.8, 3.6);
        at(ball, 0x0e0812, GLOSS, k * 10.2, 26, 19.4, 3.4, 1.3, 2.1);
        at(ball, 0xffffff, GLOW, k * 10.2 + 1.7, 28.4, 20.7, 0.9);
      } else for (let i = 0; i < 4; i++) at(box, 0x0e0812, GLOSS, k * 10.5, 26, 20.6, 7, 0.9, 0.9, 0, i * 0.785);
      at(box, 0x5d1d56, SKIN, k * 10.5, 34.6, 16, 14, 3.2, 5, 0, k * 0.34);
      for (let i = 0; i < 6; i++) at(ball, 0xb65aa4, SKIN, k * (17 - i * 1.1), 40 + i * 5, 4 - i * 2.6, 2.4 - i * 0.2);
    }
    // The beak opens when it is about to strike.
    const open = 0.15 + 0.5 * Math.max(...arms.map((a) => a.windup || 0), boss.flinch);
    at(ball, 0x2a0c26, GLOSS, 0, 12, 17, 6.4, 5, 5);
    at(cone, 0xf0b23c, GLOSS, 0, 14 + open * 3, 17, 4.8, 9.5, 4, 0, 0, 1.75 - open * 0.5);
    at(cone, 0xd8962c, GLOSS, 0, 9.5 - open * 3, 17, 4, 7.5, 3.4, 0, 0, 1.45 + open * 0.7);
    for (let i = 0; i < 26; i++) {
      const a = i * 2.4 + t * 0.2,
        r = 24 + (i % 5) * 2.4;
      glow(Math.cos(a) * r, 0.8, Math.sin(a) * r, 5, 0xe8f8ff, 0.5 * clamp(1 - boss.sunk / 60, 0, 1), true);
    }
  },
};
if (__TEST__)
  (window.wildPilots ??= {}).kraken = () => {
    const a = arms.filter((q) => q.state === 'stuck').sort((q, b) => kraken.off(q).gap - kraken.off(b).gap)[0];
    if (!a || ride) return 0;
    const q = kraken.off(a);
    return clamp(wrap(Math.atan2(q.at[0] - s.x, -(q.at[2] - s.z)) - s.yaw) * 2, -1, 1);
  };

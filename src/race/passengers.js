import { I, clamp, dot, lerp, model, norm } from '../math.js';
import { ball, rod } from '../render/mesh.js';
import { race, track } from '../state.js';
import { center, terrain } from '../world/terrain.js';
import { stepMonkeyRag } from '../world/jungle.js';
import { eject } from '../physics/ejection.js';
import { bladePose, gloveHit, strikeLoad } from './combat.js';
import { bloodSpray, emitBlood } from '../physics/injuries.js';
import { noticeText } from '../ui/hud.js';
import { creditDown, playerDistance, results } from './results.js';
import { flipPivot } from '../physics/suspension.js';
import { playerBody } from './walking.js';
import { crashAudio, impactVoice } from './sound.js';

const silverbacks = [];
function resetApes() {
  silverbacks.length = 0;
  for (const [d, x] of [
    [1120, -2],
    [2180, 2],
  ])
    silverbacks.push({
      d,
      x,
      hp: 180,
      cd: 0,
      punch: 0,
      arm: 1,
      dx: 0,
      flash: 0,
      walk: 0,
      strike: 0,
      angle: 0,
      home: d,
      patrol: 1,
      pace: 0,
    });
}
function pillionFrame() {
  const m = model(
    center(race.p.d) + race.p.x,
    race.p.alt,
    -race.p.d,
    1,
    1,
    1,
    -race.p.heading,
    race.p.lean + (race.p.fallAngle || 0),
    race.p.pitch
  );
  flipPivot(m, race.p);
  return m;
}
function pillionPose(g) {
  const m = pillionFrame(),
    t = g.board,
    hit = g.boxing;
  const pt = (x, y, z) =>
    [0, 1, 2].map((k) => m[12 + k] + x * m[k] + (y - (race.p.susp || 0)) * m[4 + k] + z * m[8 + k]);
  const ease = (x) => {
    x = clamp(x, 0, 1);
    return x * x * (3 - 2 * x);
  };
  const wind = hit ? ease(hit.t / 0.17) : 0,
    release = hit ? ease((hit.t - 0.32) / 0.24) : 0;
  const drive = hit ? ease((hit.t - 0.17) / 0.13) * (1 - release) : 0;
  const twist = hit ? hit.side * (drive * 0.28 - 0.13 * wind * (1 - release)) : 0;
  const bob = 0.027 * Math.sin(race.elapsed * 6);
  const a = [pt(0, 1.25, 0.79), pt(twist, 1.79 + bob, 0.84), pt(twist * 1.5, 2.12 + bob, 0.68)];
  for (const s of [-1, 1]) {
    const shoulder = pt(0.48 * s + twist, 1.79 + bob, 0.79);
    let elbow = pt(s * 0.68, 1.42, 0.59),
      hand = pt(s * 0.41, 1.26, 0.2);
    if (hit && s === hit.side) {
      const blend = (u, v, w) => u.map((x, k) => lerp(x, v[k], w));
      const pull = wind * (1 - release);
      hand = blend(hand, pt(s * 0.71, 1.94, 1.11), pull);
      const delta = hit.aim.map((x, k) => x - shoulder[k]),
        reach = Math.min(1.24, Math.hypot(...delta) + 0.12);
      const end = norm(delta).map((x, k) => shoulder[k] + x * reach);
      hand = blend(hand, end, drive);
      elbow = blend(elbow, pt(s * 0.99, 1.66, 1.26), pull);
      elbow = blend(elbow, blend(shoulder, end, 0.52), drive);
    }
    a.push(shoulder, elbow, hand, pt(s * 0.38, 0.95, 0.5), pt(s * 0.34, 0.62, 0.84));
  }
  if (t < 1) {
    const w = ease(t);
    return a.map((q, i) =>
      q.map((x, k) => lerp(g.launch[i][k], x, w) + (k === 1 ? Math.sin(Math.PI * t) * 0.87 : 0))
    );
  }
  return a;
}
function passengerStep(g, dt) {
  if (race.wreck || race.foot || race.driven || !race.p.body) {
    const a = pillionPose(g);
    g.riding = false;
    g.boxing = null;
    g.launch = null;
    if (race.wreck) {
      collapseApe(g, a, 1, 0);
      for (const q of g.rag.pts) q.u = g.carry.slice();
    } else {
      g.d = race.p.d - 1;
      g.x = race.p.x + 2;
      g.home = g.d;
      g.cd = 1.8;
      g.punch = 0;
      g.lastFist = null;
    }
    return;
  }
  g.d = race.p.d;
  g.x = race.p.x;
  g.angle = Math.PI - race.p.heading;
  const C = Math.cos(race.p.heading),
    S = Math.sin(race.p.heading);
  g.carry = [race.p.speed * S + race.p.side * C, race.p.vy + 2, -race.p.speed * C + race.p.side * S];
  g.board = Math.min(1, g.board + dt / clamp(5.5 / Math.max(1, race.p.speed), 0.115, 0.32));
  if (g.board < 1) return;
  g.launch = null;
  g.cd = Math.max(0, g.cd - dt);
  if (!g.boxing && !g.cd) {
    let best = 2.45;
    for (const r of race.rivals) {
      if (r.dead || r.debris || !r.body?.doll || Math.abs(r.d - race.p.d) > 3) continue;
      const dx = center(r.d) + r.x - center(race.p.d) - race.p.x,
        dz = race.p.d - r.d;
      const across = dx * C + dz * S,
        ahead = dx * S - dz * C + 0.79;
      const dist = Math.hypot(across, ahead, r.alt - race.p.alt);
      if (Math.abs(across) < 0.45 || dist >= best) continue;
      best = dist;
      g.boxing = { r, t: 0, side: Math.sign(across), aim: r.body.doll.points[1].pos.slice() };
    }
  }
  const h = g.boxing;
  if (!h) return;
  h.t += dt;
  const r = h.r;
  if (h.t > 0.56 || r.dead || r.debris || !r.body?.doll) {
    g.boxing = null;
    g.cd = 0.39;
    return;
  }
  const points = r.body.doll.points;
  if (h.t < 0.25) h.aim = points[1].pos.slice();
  const fist = pillionPose(g)[h.side < 0 ? 5 : 10],
    old = h.last || fist;
  h.last = fist;
  if (h.done || h.t < 0.17 || h.t > 0.35) return;
  const v = fist.map((x, k) => x - old[k]);
  for (const i of [2, 1, 3, 9, 0]) {
    const q = points[i];
    if (q.island) continue;
    const dis = q.pos.map((x, k) => x - old[k]),
      u = clamp(dot(dis, v) / (dot(v, v) + 1e-9), 0, 1);
    if (Math.hypot(...dis.map((x, k) => x - u * v[k])) > 0.27 + (q.radius || 0.17)) continue;
    h.done = true;
    const dir = norm([C * h.side, 0.32, S * h.side]),
      result = strikeLoad(r, i, 48, dir, h.side);
    for (const j of [1, 2, 3, 9]) for (let k = 0; k < 3; k++) points[j].vel[k] += dir[k] * (j === 2 ? 8 : 5);
    r.flinch = 0.55;
    r.stun = 0.65;
    r.kickRate = h.side * 10;
    r.side += h.side * 3.4;
    r.leanV -= h.side * 3.6;
    r.health -= i === 2 ? 65 : 52;
    bloodSpray(r.body, i, 22, dir, false, true);
    impactVoice('body', 1, 0);
    if (result.fall || r.health <= 0) {
      creditDown(r, results.self);
      eject(r, h.side);
      r.dead = true;
      race.knockouts++;
      noticeText('SILVERBACK  ·  ' + r.name + ' DOWN!');
    } else noticeText('SILVERBACK  ·  ' + r.name + ' HIT!');
    break;
  }
}

function apePose(g) {
  if (g.riding) return pillionPose(g);
  if (g.rag) return g.rag.pts.map((q) => q.a);
  const X = center(g.d) + g.x,
    Y = terrain(g.d, g.x),
    F = Math.cos(g.angle),
    S = Math.sin(g.angle);
  const swing = 0,
    bob = 0.09 * g.pace * Math.abs(Math.sin(g.walk)) + 0.022 * Math.sin(race.elapsed * 3);
  const pt = (x, y, z) => [X + F * x + S * z, Y + y, -g.d + F * z - S * x];
  const a = [pt(0, 0.75 + bob, -0.23), pt(0, 1.37 + bob, 0.02), pt(0, 1.73 + bob, 0.29)];
  for (const s of [-1, 1]) {
    const f = Math.sin(g.walk) * s * g.pace,
      lift = Math.cos(g.walk) * s * g.pace;
    a.push(
      pt(s * 0.53, 1.39 + bob, 0.05),
      pt(s * 0.77, 0.82 + swing * 0.61, 0.19 + f * 0.17),
      pt(
        s * (0.69 + swing * 0.19),
        0.18 + swing * 1.89 + g.strike * 3 + 0.24 * Math.max(0, lift),
        0.52 + f * 0.48 + g.strike * 5
      ),
      pt(s * 0.28, 0.47, -0.02 - f * 0.14),
      pt(s * 0.29, 0.13 + 0.21 * Math.max(0, -lift), -0.28 - f * 0.42)
    );
  }
  // Local shoulder, elbow and knuckles. Hold the extension briefly before recovery.
  if (g.punch > 0) {
    const t = g.punch,
      side = g.arm,
      i = side < 0 ? 3 : 8,
      j = 11 - i;
    const ease = (x) => {
      x = clamp(x, 0, 1);
      return x * x * (3 - 2 * x);
    };
    const load = ease(t / 0.32),
      drive = ease((t - 0.32) / 0.145),
      release = ease((t - 0.53) / 0.32);
    const shift = (k, x, y, z, w = 1) => {
      const v = pt(x, y, z);
      a[k] = a[k].map((b, l) => b + (v[l] - b) * w);
    };
    const reach = drive * (1 - release),
      coil = load * (1 - drive);
    const twist = side * (coil * 0.79 - reach * 0.95),
      lean = 0.56 * reach - 0.21 * coil;
    shift(1, -side * 0.16 * reach, 1.38 - 0.15 * coil + 0.1 * reach, 0.02 + lean, load * (1 - release));
    shift(2, -side * 0.27 * reach, 1.75 - 0.17 * coil, 0.29 + lean, load * (1 - release));
    for (const sign of [-1, 1]) {
      const k = sign < 0 ? 3 : 8;
      shift(
        k,
        sign * 0.53 * Math.cos(twist) - side * 0.16 * reach,
        1.43 - 0.14 * coil + 0.09 * reach,
        0.05 + lean - sign * 0.53 * Math.sin(twist),
        load * (1 - release)
      );
    }
    const w = load * (1 - release);
    shift(
      i + 1,
      side * (1.04 - 0.7 * drive),
      1.55 + 0.38 * Math.sin(drive * Math.PI),
      -0.65 + 2.26 * drive,
      w
    );
    shift(
      i + 2,
      side * (0.86 - 1.03 * drive),
      1.94 - 0.68 * drive + 0.24 * Math.sin(drive * Math.PI),
      0.03 + 2.14 * drive,
      w
    );
    shift(j + 1, -side * 0.86, 0.9, 0.53 - 0.8 * drive, w);
    shift(j + 2, -side * 0.61, 0.38 + 0.49 * coil, 0.9 - 0.95 * drive, w);
  }
  return a;
}
function apeVolumes(g, a = apePose(g)) {
  const list = a.map((q, i) => [
    q,
    [0.4, 0.49, 0.33, 0.33, 0.24, 0.25, 0.21, 0.17, 0.33, 0.24, 0.25, 0.21, 0.17][i],
    i,
  ]);
  const bone = (i, j, r) => {
    const u = a[i],
      v = a[j],
      n = Math.ceil(Math.hypot(...u.map((x, k) => x - v[k])) / r);
    for (let l = 1; l < n; l++) list.push([u.map((x, k) => x + ((v[k] - x) * l) / n), r, i]);
  };
  bone(0, 1, 0.4);
  bone(1, 2, 0.27);
  for (const i of [3, 8]) {
    bone(1, i, 0.3);
    bone(i, i + 1, 0.24);
    bone(i + 1, i + 2, 0.2);
    bone(0, i + 3, 0.21);
    bone(i + 3, i + 4, 0.16);
  }
  list.push([
    [a[2][0] + 0.25 * Math.sin(g.angle), a[2][1] - 0.06, a[2][2] + 0.25 * Math.cos(g.angle)],
    0.21,
    2,
  ]);
  return list;
}
function apeContact(g) {
  const a = apePose(g),
    shapes = apeVolumes(g, a),
    walking = race.foot && !race.driven;
  const targets = [];
  if (walking) {
    for (const y of [0.33, 0.89, 1.42]) targets.push([race.foot.x, race.foot.y + y, -race.foot.d, 0.33]);
  } else if (race.driven) {
    for (const z of [-1.32, 0, 1.32])
      targets.push([
        race.driven.X - z * Math.sin(race.driven.az),
        race.p.alt + 0.74,
        -race.driven.d + z * Math.cos(race.driven.az),
        0.96,
      ]);
  } else {
    const m = model(
      race.p.worldX,
      race.p.alt,
      -race.p.d,
      1,
      1,
      1,
      -race.p.heading,
      race.p.lean,
      race.p.pitch
    );
    for (const [y, z, r] of [
      [0.43, -0.83, 0.42],
      [0.43, 0.77, 0.42],
      [0.64, 0, 0.38],
      [0.93, -0.42, 0.31],
      [0.94, 0.37, 0.29],
      [1.29, 0, 0.34],
      [1.63, -0.2, 0.24],
    ])
      targets.push([
        m[12] + y * m[4] + z * m[8],
        m[13] + y * m[5] + z * m[9],
        m[14] + y * m[6] + z * m[10],
        r,
      ]);
  }
  const fist = a[g.arm < 0 ? 5 : 10],
    old = g.lastFist || fist;
  g.lastFist = fist;
  let slap = false,
    depth = 0,
    nx = 0,
    nd = 0;
  for (const [x, y, z, r] of targets) {
    if (g.punch >= 0.32 && g.punch <= 0.56 && !g.connected) {
      const u = fist[0] - old[0],
        v = fist[1] - old[1],
        w = fist[2] - old[2];
      const t = clamp(
        ((x - old[0]) * u + (y - old[1]) * v + (z - old[2]) * w) / (u * u + v * v + w * w + 1e-9),
        0,
        1
      );
      if (Math.hypot(x - old[0] - t * u, y - old[1] - t * v, z - old[2] - t * w) < r + 0.29) slap = true;
    }
    for (const [q, R, i] of shapes) {
      if (g.punch && [g.arm < 0 ? 4 : 9, g.arm < 0 ? 5 : 10].includes(i)) continue;
      const dy = y - q[1],
        rr = R + r;
      if (Math.abs(dy) >= rr) continue;
      const ax = x - q[0],
        ad = q[2] - z,
        len = Math.hypot(ax, ad),
        over = Math.sqrt(rr * rr - dy * dy) - len;
      if (over > depth) {
        depth = over;
        nx = len ? ax / len : 0;
        nd = len ? ad / len : -1;
      }
    }
  }
  if (slap) g.connected = true;
  const speed = race.driven ? Math.hypot(race.driven.VX, race.driven.v) : Math.abs(race.p.speed);
  const ram = depth > 0 && !walking && speed > 4 && race.elapsed >= (g.nextRam || 0);
  if (depth > 0) {
    const push = Math.min(depth + 0.002, 0.38);
    if (walking) {
      race.foot.x += nx * push;
      race.foot.d += nd * push;
    } else if (race.driven) {
      g.x -= nx * push;
      g.d -= nd * push;
    } else {
      race.p.worldX += nx * push * 0.65;
      race.p.d += nd * push * 0.65;
      race.p.x = race.p.worldX - center(race.p.d);
      g.x -= nx * push * 0.35;
      g.d -= nd * push * 0.35;
      const C = Math.cos(race.p.heading),
        S = Math.sin(race.p.heading),
        forward = nx * S + nd * C,
        side = nx * C - nd * S;
      const impulse = Math.max(0, -(race.p.speed * forward + race.p.side * side)) * (ram ? 0.62 : 1);
      race.p.speed += impulse * forward;
      race.p.side += impulse * side;
    }
  }
  const sign = Math.sign(nx || Math.sin(g.angle)) || -g.arm || 1;
  if (ram) {
    g.nextRam = race.elapsed + 0.65;
    hurtApe(g, Math.min(105, Math.round(speed * 1.7)), -sign, speed);
    if (race.driven) {
      race.driven.VX *= 0.86;
      race.driven.v *= 0.86;
    }
  }
  if (!(slap || ram) || g.rag) return;
  const fx = 13 * Math.sin(g.angle) - g.arm * 7 * Math.cos(g.angle),
    fd = -13 * Math.cos(g.angle) - g.arm * 7 * Math.sin(g.angle);
  if (walking) {
    race.foot.vx += fx;
    race.foot.vd += fd;
    race.foot.vy = 7;
  } else if (race.driven) {
    if (slap) {
      race.driven.VX += fx * 0.4;
      race.driven.v += fd * 0.4;
      race.driven.spin += sign * 0.8;
    }
  } else {
    race.p.side += slap ? fx * Math.cos(race.p.heading) - fd * Math.sin(race.p.heading) : sign * 4;
    race.p.health = Math.max(0, race.p.health - (slap ? 42 : 18));
    if (race.p.body && (slap || speed > 24)) {
      const rider = race.p.body;
      eject(race.p, sign, slap ? 32 : 24);
      if (slap)
        for (const n of rider.doll.points)
          if (!n.island) {
            n.vel[0] += fx;
            n.vel[1] += 6.7;
            n.vel[2] -= fd;
          }
    }
  }
  if (slap) {
    impactVoice('body', 1, 0);
    noticeText('SILVERBACK  ·  KNOCKOUT');
  }
  crashAudio(1);
}
function hurtApe(g, damage, side, force = 0) {
  if (g.rag) return;
  const a = apePose(g);
  g.hp = Math.max(0, g.hp - damage);
  g.flash = 0.14;
  g.dx += side * Math.min(5, damage * 0.08);
  emitBlood(a[1], [side, 2, -force * 0.25], 12, [side, 1, 0], !g.hp, true);
  impactVoice('body', 0.9, 0);
  noticeText(g.hp ? 'SILVERBACK  ' + Math.ceil(g.hp / 1.8) + '%' : 'SILVERBACK DOWN');
  if (g.hp) return;
  results.self.gorillas++;
  collapseApe(g, a, side, force);
}
function collapseApe(g, a, side, force) {
  const pts = a.map((v, i) => ({
      a: v,
      r: [0.35, 0.44, 0.29, 0.26, 0.2, 0.17, 0.18, 0.12, 0.26, 0.2, 0.17, 0.18, 0.12][i],
      w: i < 2 ? 0.3 : 1,
      u: [side * 3 + v[1], 2 + v[1] * 1.5, -force * 0.34 + Math.sin(i) * 2],
    })),
    links = [];
  function link(i, j, min = 1) {
    links.push([i, j, Math.hypot(...a[i].map((x, k) => x - a[j][k])), min]);
  }
  link(0, 1);
  link(1, 2);
  link(0, 2, 0.8);
  link(3, 8);
  for (const i of [3, 8]) {
    link(0, i);
    link(1, i);
    link(2, i, 0.8);
    link(i, i + 1);
    link(i + 1, i + 2);
    link(i, i + 2, 0.35);
    link(0, i + 3);
    link(i + 3, i + 4);
    link(0, i + 4, 0.4);
  }
  g.rag = { pts, links, age: 0 };
}
function stepApes(dt) {
  if (!track.course?.jungle) return;
  for (const g of silverbacks) {
    if (g.riding) {
      passengerStep(g, dt);
      continue;
    }
    if (g.rag) {
      if (g.rag.age <= 6) stepMonkeyRag(g, dt);
      continue;
    }
    const d = playerDistance(),
      gap = g.d - d;
    if (Math.abs(gap) > 115) continue;
    const x = race.foot && !race.driven ? race.foot.x - center(d) : race.p.x,
      dx = x - g.x,
      s = Math.sign(dx) || 1;
    const h = (race.foot && !race.driven ? race.foot.y : race.p.alt) - terrain(g.d, g.x);
    g.flash = Math.max(0, g.flash - dt);
    g.cd = Math.max(0, g.cd - dt);
    g.strike = Math.max(0, g.strike - dt);
    const range = Math.hypot(dx, gap);
    if (
      !g.offered &&
      range < 4.2 &&
      !race.wreck &&
      !race.foot &&
      !race.driven &&
      race.p.body &&
      race.p.speed > 3 &&
      race.p.grounded &&
      Math.abs(h) < 0.85 &&
      !silverbacks.some((o) => o.riding)
    ) {
      g.offered = true;
      if (g.hp === 180 && Math.random() < 0.5) {
        g.launch = apePose(g);
        g.riding = true;
        g.board = 0;
        g.punch = 0;
        g.cd = 0;
        g.lastFist = null;
        passengerStep(g, dt);
        noticeText('SILVERBACK ON BOARD!');
        continue;
      }
    }
    const chase = !race.wreck && range < 70 && Math.abs(d - g.home) < 115;
    if (Math.abs(g.home + g.patrol * 9 - g.d) < 0.6) g.patrol *= -1;
    const tx = chase ? dx : g.patrol * 2.7 - g.x,
      td = chase ? -gap : g.home + g.patrol * 9 - g.d;
    const dist = Math.hypot(tx, td) || 0.001;
    const target = Math.atan2(tx, -td),
      diff = target - g.angle;
    if (g.punch < 0.29) g.angle += clamp(Math.atan2(Math.sin(diff), Math.cos(diff)), -10 * dt, 10 * dt);
    const speed = g.punch ? 0 : chase ? clamp((dist - 1.7) * 5, 0, 11) : 2;
    const oldX = g.x,
      oldD = g.d;
    g.x = clamp(g.x + ((tx / dist) * speed + g.dx) * dt, -8, 8);
    g.d += (td / dist) * speed * dt;
    g.dx *= Math.exp(-5 * dt);
    const step = Math.hypot(g.x - oldX, g.d - oldD);
    g.walk += step * (speed > 4 ? 2.25 : 3.65);
    g.pace += ((speed ? 1 : 0) - g.pace) * Math.min(1, dt * 14);
    if (race.wreck) {
      g.punch = 0;
      g.lastFist = null;
      continue;
    }
    const closing =
      race.foot && !race.driven
        ? 0
        : Math.max(
            0,
            (race.p.speed * Math.cos(race.p.heading) - race.p.side * Math.sin(race.p.heading)) *
              Math.sign(gap)
          );
    if (!g.cd && !g.punch && range < 2.35 + closing * 0.41 && Math.abs(dx) < 3.1 && h < 2) {
      g.punch = 0.001;
      g.arm = -g.arm;
      g.connected = false;
      g.lastFist = null;
    }
    if (g.punch) {
      g.punch += dt;
      if (g.punch > 0.85) {
        g.punch = 0;
        g.cd = 0.38;
      }
    }
    if (range < 6) apeContact(g);
  }
}
function apeMelee(sw) {
  if (!track.course?.jungle || sw.hit || sw.time < 0.045 || sw.time > 0.23 || !playerBody()?.doll) return;
  const hand = playerBody().doll.points[sw.side < 0 ? 5 : 11];
  if (!hand || hand.island) return;
  const b = sw.blade ? bladePose(sw) : null;
  for (const g of silverbacks) {
    if (g.rag || g.riding || Math.abs(g.d - playerDistance()) > 4) continue;
    const volumes = apeVolumes(g);
    for (let j = 0; j <= (b ? 5 : 0); j++) {
      const pos = b ? b.base.map((v, k) => v + b.dir[k] * j * 0.18) : hand.pos;
      if (volumes.some(([q, r]) => Math.hypot(...q.map((v, k) => v - pos[k])) < r + 0.16)) {
        sw.hit = true;
        if (!sw.blade) gloveHit(pos, hand.vel, sw, sw.charge ? 60 : 25);
        hurtApe(g, (sw.bat ? 32 : sw.blade ? 39 : sw.elbow ? 10 : 16) + (sw.charge ? 16 : 0), sw.side);
        return;
      }
    }
  }
}
function drawApes(d) {
  for (const g of silverbacks) {
    if (Math.abs(g.d - d) > 110) continue;
    drawApePose(
      apePose(g),
      g.riding ? Math.PI - race.p.heading - (g.boxing?.side || 0) * 0.95 : g.angle,
      g.flash
    );
  }
}
function drawApePose(a, angle, flash) {
  const fur = flash ? '853527' : '29252a',
    skin = '474044',
    silver = '8c8983';
  const orb = (i, c, x, y = x, z = x) => ball(I, c, ...a[i], x, y, z);
  const bone = (i, j, r, c = fur) => rod(I, c, a[i], a[j], r);
  bone(0, 1, 0.39);
  orb(0, fur, 0.43, 0.4, 0.38);
  orb(1, fur, 0.61, 0.48, 0.42);
  bone(1, 2, 0.27);
  orb(2, fur, 0.31, 0.34, 0.3);
  const face = model(...a[2], 1, 1, 1, angle);
  ball(face, skin, 0, -0.075, 0.22, 0.235, 0.225, 0.15);
  ball(face, '201c1e', 0, -0.09, 0.35, 0.135, 0.085, 0.055);
  for (const s of [-1, 1]) {
    ball(face, 'e1a345', s * 0.1, 0.015, 0.35, 0.033, 0.025, 0.023);
    ball(face, fur, s * 0.103, 0.07, 0.319, 0.139, 0.052, 0.064, 0, s * 0.19);
    const i = s < 0 ? 3 : 8;
    bone(1, i, 0.29, silver);
    orb(i, fur, 0.33);
    bone(i, i + 1, 0.24);
    orb(i + 1, fur, 0.24);
    bone(i + 1, i + 2, 0.19);
    orb(i + 2, skin, 0.26, 0.235, 0.27);
    bone(0, i + 3, 0.21);
    bone(i + 3, i + 4, 0.15);
    orb(i + 4, skin, 0.16, 0.13, 0.23);
  }
}

export { apeMelee, apeVolumes, drawApePose, drawApes, hurtApe, resetApes, silverbacks, stepApes };

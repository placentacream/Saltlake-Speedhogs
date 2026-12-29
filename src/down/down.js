import './down.css';
import { clamp, lerp, model, mul, perspective, view } from '../math.js';
import { $, canvas } from '../render/context.js';
import { race } from '../state.js';
import { downPrograms, GLOSS, GLOW, LAVA, MATTE, drawSigns, drawSky, flush, glow, hue, inset } from './gfx.js';
import { boom, chime, hiss, note, wind } from '../wild/sound.js';
import { burst, crash, finish, held, hud, intro, placeBike, pop, shake, spark, steering } from '../wild/core.js';
import { overlap } from './decks.js';
import { live as put, pen, place } from './pen.js';
import { litter as shapes, pads } from './props.js';
import { AXIS, FASTEST_FALL, G } from './route.js';
import { STALK, TOP, buildStage } from './stage.js';

// Only Down. Start at the edge of space and get to the bottom in one piece.
const HURTS = 19,
  SPLAT = 28;
let stage,
  from = 0,
  bones,
  brolly,
  open,
  air,
  check,
  index,
  settled,
  falls,
  nuts,
  chase,
  cam,
  leap,
  bumped,
  fresh = 0,
  lastKey,
  shown,
  ref = null,
  trail;

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const body = () => race.wreck && race.p.debris?.find((q) => q.name === 'rider');
// Decks are found relative to whoever is asking, or else the rider.
function heightAt(x, d, y) {
  return stage.decks.under(x, d, y ?? ref ?? (body()?.y ?? race.p.alt) + 0.5);
}
const velocity = (p) => {
  const s = Math.sin(p.heading),
    c = Math.cos(p.heading);
  return [p.speed * s + p.side * c, p.speed * c - p.side * s];
};
function setVelocity(p, vx, vd) {
  const s = Math.sin(p.heading),
    c = Math.cos(p.heading);
  p.speed = vx * s + vd * c;
  p.side = vx * c - vd * s;
}
function move(p, dx, dd, dy = 0) {
  p.worldX += dx;
  p.x = p.worldX;
  p.d += dd;
  p.alt += dy;
}
function locate(p, everywhere) {
  const { spine } = stage.T;
  let best = index,
    near = Infinity;
  const a = everywhere ? 0 : Math.max(0, index - 4),
    b = everywhere ? spine.length : Math.min(spine.length, index + 26);
  for (let i = a; i < b; i++) {
    const q = spine[i];
    if (q.air) continue;
    const dy = (q.y - p.alt) * 1.6;
    if (everywhere && Math.abs(dy) > 40) continue;
    const gap = (q.x - p.worldX) ** 2 + (q.d - p.d) ** 2 + dy * dy;
    if (gap < near) {
      near = gap;
      best = i;
    }
  }
  index = best;
}
const zoneAt = (y) => {
  let i = 0;
  while (i < stage.zones.length - 1 && stage.zones[i + 1].from > y - 1) i++;
  return i;
};

function splat(message, color = '#ff5a3d') {
  const w = race.wild,
    p = race.p;
  if (race.wreck || w.over) return;
  falls++;
  bones = 0;
  open = 0;
  w.unbreakable = false;
  p.vy = clamp(p.vy, -9, 4);
  crash(16);
  w.unbreakable = true;
  boom(1.3);
  shake(1.6);
  const words = stage.zones[zoneAt(p.alt)].splats;
  pop(message || words[falls % words.length], color, 1.6);
  burst(p.worldX, p.alt + 0.6, -p.d, 34, 11, 1, [0xffffff, 0xffe14a, 0xff5a3d]);
}
// Missed everything. No crash, just straight back to the last safe deck.
function gone() {
  falls++;
  pop('Missed it!', '#ff5a3d', 1.2);
  note(700, 0.9, 0.3, 'sawtooth', 90);
  respawn();
}
function respawn() {
  const c = stage.T.checks[check];
  ref = c.y + 1.2;
  placeBike(c.d, c.x, 8, c.a);
  ref = null;
  race.p.alt = c.y;
  race.p.vy = 0;
  bones = brolly = 100;
  open = 0;
  air = { time: 0, top: c.y, fell: 0 };
  index = c.i;
  leap = null;
  cam = null;
  settled = 0;
  fresh = 1.5;
  if (stage.zones[c.zone].chase) startChase();
  else chase = null;
}
function startChase() {
  const c = stage.T.checks[check],
    first = c === stage.zones[c.zone].check;
  chase = { zone: c.zone, from: c.i, front: stage.T.spine[c.i].s - (first ? 34 : 48), on: !first };
}
// Send the bike to a set landing spot, whatever it was doing before.
function fling(pad) {
  const p = race.p,
    { up, speed, a } = pad.road.throw,
    time = air.time;
  const { far, drop } = pad.road.throw;
  // Aim from here at the line the pad was built to throw along.
  const tx = pad.x + Math.sin(a) * far,
    td = pad.d + Math.cos(a) * far;
  const t = far / speed;
  p.heading = Math.atan2(tx - p.worldX, td - p.d);
  setVelocity(p, (tx - p.worldX) / t, (td - p.d) / t);
  p.vy = up;
  p.alt = Math.max(p.alt, pad.y) + 0.35;
  p.grounded = false;
  air = { time: 0.2, top: p.alt, fell: 0 };
  leap = { from: { y: pad.y }, to: { x: tx, d: td, y: pad.y - drop } };
  const loud = pad.road.loud;
  if (loud) {
    boom(2);
    shake(1.4);
    pop('Fire!', '#ffb01c');
    burst(p.worldX, p.alt, -p.d, 50, 16, 2.4, [0xffffff, 0xffb01c, 0xff5a12, 0x59616b], { fall: 2 });
  } else {
    note(180, 0.42, 0.5, 'sine', 620);
    if (time > 0.1) pop('Boing!', '#8dff5a', 0.6);
    burst(p.worldX, p.alt, -p.d, 14, 7, 0.7, [0xffffff, 0xffe14a]);
  }
}
function land(deck, ground, dt) {
  const p = race.p,
    look = deck?.road || {},
    w = race.wild;
  const [vx, vd] = velocity(p),
    pace = Math.hypot(vx, vd) || 1;
  const ahead = heightAt(p.worldX + (vx / pace) * 0.7, p.d + (vd / pace) * 0.7, ground + 0.6);
  const slope = Math.abs(ahead - ground) < 0.8 ? ((ahead - ground) / 0.7) * pace : 0;
  const hit = Math.max(0, slope - p.vy),
    drop = air.top - ground;
  if (look.throw) return fling(deck);
  if (deck?.round && look.look === 'castle') return win();
  if (!look.soft && hit > SPLAT) {
    p.vy = slope;
    return splat(deck ? '' : 'Found the ground');
  }
  if (look.soft && hit > 10) {
    hiss(0.5, 0.4, 500, 'lowpass', 90);
    note(120, 0.3, 0.4, 'sine', 60);
    burst(p.worldX, ground + 0.4, -p.d, 26, 9, 1.6, look.look === 'cloud' || look.skin === 'cloud' ? [0xffffff, 0xf0f4ff] : [0xffffff, 0xffe14a, 0xff8fc4], { fall: 3 });
    if (hit > 25) shake(0.8);
  } else if (hit > 6) {
    boom(clamp(hit / 30, 0.1, 0.8));
    shake(clamp((hit - 6) / 16, 0, 1.1));
    burst(p.worldX, ground + 0.2, -p.d, Math.round(hit), 6, 0.6, [0xd8d2c4, 0xffffff]);
  }
  if (!look.soft && hit > HURTS) {
    bones -= (hit - HURTS) * 5.5;
    if (bones <= 0) return splat('');
    pop('Ouch!', '#ff8a14', 0.7);
  } else if (drop > 14) pop(Math.round(drop) + ' m drop!', '#8dff5a', 0.9);
  if (!deck) return win(true);
  p.vy = slope - Math.min(hit, 4);
  p.alt = Math.max(p.alt + p.vy * dt * 0.5, ground + 0.02);
  air.fell = 0;
  leap = null;
  locate(p, true);
}
function win(rough) {
  const w = race.wild,
    p = race.p;
  if (w.over) return;
  p.vy = 9;
  for (let i = 0; i < 6; i++) burst(p.worldX + Math.sin(i) * 12, p.alt + 6 + i * 2, -p.d + Math.cos(i) * 12, 40, 22, 1.8, [0xffe14a, 0xff4f8b, 0x59c8ff, 0x8dff5a, 0xffffff], { fall: 5 });
  boom(1.2);
  pop('Down!', '#ffe14a', 2);
  const t = w.time,
    clock = Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0');
  const start = from ? 'from ' + stage.zones[from].name : 'all ' + TOP.toLocaleString('en-US') + ' metres';
  finish(
    true,
    'You got down',
    `${start[0].toUpperCase() + start.slice(1)} in ${clock}, with ${falls ? falls + (falls === 1 ? ' splat' : ' splats') : 'no splats at all'} and ${nuts} gold rings.${rough ? ' You even missed the castle.' : ''}`,
    from ? null : Math.round(t),
    (v) => Math.floor(v / 60) + ':' + String(v % 60).padStart(2, '0'),
    true
  );
}

// ---- Bumping into things -----------------------------------------------------
function bump(part, moving) {
  const p = race.p,
    q = overlap(part, p.worldX, p.alt + 0.9, p.d, 0.75);
  if (!q) return;
  const [vx, vd] = velocity(p),
    rx = vx - (moving ? part.vx || 0 : 0),
    rd = vd - (moving ? part.vd || 0 : 0);
  if (part.stomp) {
    if (fresh < 0 && (part.falling || part.y < p.alt + 1)) return splat('Flattened!');
    return;
  }
  if (part.zap) {
    if (bumped > 0 || fresh > 0) return;
    bumped = 1;
    p.vy = 5;
    bones -= 45;
    note(2200, 0.25, 0.3, 'sawtooth', 200);
    hiss(0.4, 0.6, 5000, 'highpass');
    pop('Zapped!', '#fff6b0');
    burst(p.worldX, p.alt + 1, -p.d, 26, 12, 0.7, [0xfff6b0, 0xffffff, 0x59d5ff]);
    if (bones <= 0) splat('Extra crispy', '#fff6b0');
    return;
  }
  move(p, q.n[0] * q.depth, q.n[2] * q.depth, Math.max(0, q.n[1] * q.depth));
  const vn = rx * q.n[0] + p.vy * q.n[1] + rd * q.n[2];
  if (vn >= 0) return;
  const k = Math.min(-vn * (moving ? 1.35 : 1.08), moving ? 8 : 20);
  let kx = vx + q.n[0] * k,
    kd = vd + q.n[2] * k;
  // A knock can send the bike anywhere, but not faster than it was going.
  const most = Math.max(13, Math.hypot(vx, vd)) / Math.max(1, Math.hypot(kx, kd));
  if (most < 1) {
    kx *= most;
    kd *= most;
  }
  setVelocity(p, kx, kd);
  if (q.n[1] > 0) p.vy += q.n[1] * k;
  if (-vn < 6 || bumped > 0) return;
  bumped = 0.5;
  if (moving) p.vy = Math.max(p.vy, 3.5);
  bones -= clamp((-vn - 6) * 2.4, 4, 40);
  boom(0.5);
  shake(0.9);
  burst(p.worldX, p.alt + 1, -p.d, 16, 9, 0.7, [0xffffff, 0xffe14a]);
  if (bones <= 0) splat('Bonk!');
  else pop(moving ? 'Whack!' : 'Bonk!', '#ffe14a', 0.6);
}

// Jumping a gap lines the bike up with whatever comes after it.
function hop(p) {
  const { spine } = stage.T;
  for (let i = Math.max(0, index - 1); i < Math.min(spine.length - 1, index + 6); i++) {
    const q = spine[i];
    if (!q.jump || Math.hypot(q.x - p.worldX, q.d - p.d) > 9 || Math.cos(p.heading - q.a) < 0.4) continue;
    let j = i + 1;
    while (spine[j].air) j++;
    const to = spine[j].pad ? spine[j] : spine[Math.min(j + 3, spine.length - 1)];
    return { from: q, to, hop: !q.leap && q.y - to.y < 20 };
  }
  return null;
}
function flying(dt, deck, ground, across) {
  const p = race.p;
  air.time += dt;
  if (!leap && air.time < 0.3) leap = hop(p);
  // Stay on the tracks over the crests.
  if (deck?.a && p.alt - ground < (deck.road.rail ? 4 : 2)) {
    if (p.vy > -14 && (deck.road.rail || !leap)) p.vy -= (deck.road.rail ? 26 : 13) * dt;
    if (deck.road.rail) rails(deck, across, dt);
  }
  air.top = Math.max(air.top, p.alt);
  const steer = steering(),
    push = Number(held('w', 'arrowup')) - Number(held('s', 'arrowdown'));
  let [vx, vd] = velocity(p),
    pace = Math.hypot(vx, vd),
    way = pace > 1 ? Math.atan2(vx, vd) : p.heading;
  way += steer * (open ? 1.7 : 1.05) * dt;
  pace = clamp(pace + push * 8 * dt, 0, Math.max(pace, 32));
  if (steer && pace < 6) pace += 5 * dt;
  vx = Math.sin(way) * pace;
  vd = Math.cos(way) * pace;
  if (leap) {
    // A little help lining up with a landing that is a hundred metres away.
    const time = Math.max(0.6, (p.alt - leap.to.y) / Math.max(8, -p.vy)),
      ease = 1 - Math.exp(-dt * (leap.hop ? 1.5 : 0.55));
    vx += ((leap.to.x - p.worldX) / time - vx) * ease;
    vd += ((leap.to.d - p.d) / time - vd) * ease;
  }
  if (pace > 1.5) p.heading += wrap(Math.atan2(vx, vd) - p.heading) * (1 - Math.exp(-dt * 7));
  setVelocity(p, vx, vd);
  const level = 1 - Math.exp(-dt * 6);
  p.pitch += (clamp(p.vy * 0.012, -0.32, 0.12) - wrap(p.pitch)) * level;
  p.lean += (clamp(-steer * 0.35, -0.4, 0.4) - p.lean) * level;
  p.pitchRate = p.leanV = p.spinRate = 0;
  const want = held(' ') && brolly > 0 && p.vy < 1 && air.time > 0.2;
  if (want && !open) {
    hiss(0.25, 0.5, 900, 'bandpass', 300);
    note(300, 0.12, 0.2, 'triangle', 500);
  }
  open = want ? Math.min(1, open + dt * 7) : Math.max(0, open - dt * 6);
  if (want) {
    brolly = Math.max(0, brolly - dt * 24);
    p.vy += (-7.5 - p.vy) * (1 - Math.exp(-dt * 4.5));
    air.top = Math.min(air.top, p.alt + 8);
  }
  p.vy = Math.max(p.vy, -FASTEST_FALL);
  if (!leap) leap = stage.T.leaps.find((l) => p.alt < l.from.y + 1 && p.alt > l.from.y - 25 && Math.hypot(p.worldX - l.from.x, p.d - l.from.d) < 22 && Math.cos(wrap(way - l.from.a)) > 0.3) || null;
  if (leap && p.alt < leap.to.y - 4) leap = null;
  if (p.vy < -22) air.fell += -p.vy * dt;
  else air.fell = Math.max(0, air.fell - dt * 40);
  // Nothing but sky below, brolly or not.
  air.lost = ground < 1 && !leap && p.alt > 60 && p.alt < stage.T.spine[index].y - 14 ? (air.lost || 0) + dt : 0;
  if (air.lost > 1.7) return gone();
  if (air.fell > 38 && !leap && !deck?.road?.soft && !(brolly > 4 && ground > 0) && p.alt - ground > 6) return gone();
  // Hung up with one wheel on the ledge behind: hop clear of it.
  air.hung = p.grounded && pace < 4 ? (air.hung || 0) + dt : 0;
  if (air.hung > 0.25) {
    move(p, Math.sin(p.heading) * 1.8, Math.cos(p.heading) * 1.8, 0.3);
    p.speed = 7;
    p.side = p.pitch = 0;
    p.vy = 1;
    p.grounded = false;
    air.hung = 0;
  }
  if (p.vy < 0 && p.alt + p.vy * dt * 2.5 <= ground + 0.04 && air.time > 0.12) land(deck, ground, dt);
}
function rails(deck, across, dt) {
  const p = race.p,
    over = Math.abs(across) - lerp(deck.a.w, deck.b.w, 0.5) + 0.85;
  if (over <= 0) return;
  const s = Math.sign(across),
    nx = Math.cos(deck.a.a) * s,
    nd = -Math.sin(deck.a.a) * s;
  move(p, -nx * over, -nd * over);
  const [vx, vd] = velocity(p),
    out = vx * nx + vd * nd;
  if (out <= 0) return;
  setVelocity(p, vx - nx * out * 1.1, vd - nd * out * 1.1);
  // Turn the bike along the rail instead of grinding into it.
  const along = wrap(deck.a.a - p.heading);
  if (Math.abs(along) < 1.5) p.heading += along * (1 - Math.exp(-dt * 9));
  if (out < 3) return;
  hiss(0.12, 0.22, 3000, 'highpass');
  for (let i = 0; i < 5; i++) spark(p.worldX + nx * 0.8, p.alt + 0.5, -p.d - nd * 0.8, Math.random() * 6 - 3, 2 + Math.random() * 3, Math.random() * 6 - 3, 0.4, 0.25, 0xffd23d);
}
function rolling(dt, deck, across) {
  const p = race.p,
    look = deck?.road || {};
  air.time = air.fell = air.lost = 0;
  leap = null;
  air.top = p.alt;
  open = Math.max(0, open - dt * 8);
  brolly = Math.min(100, brolly + dt * 26);
  bones = Math.min(100, bones + dt * 3);
  if (look.throw && Math.hypot(p.worldX - deck.x, p.d - deck.d) < deck.r * 0.8) return fling(deck);
  if (look.look === 'castle' || !deck) return win(!deck);
  if (look.rail && deck.a) rails(deck, across, dt);
  // Roads without rails nudge a drifting bike back in line, unless told otherwise.
  if (!look.rail && deck.a && p.speed > 4) {
    const w = lerp(deck.a.w, deck.b.w, 0.5),
      off = wrap(p.heading - deck.a.a),
      side = Math.sign(across);
    const near = clamp((Math.abs(across) / w - 0.4) * 2.4, 0, 1);
    if (Math.abs(off) < 1.3 && Math.sin(off) * side > -0.05 && steering() * side <= 0) p.heading -= (off + side * 0.12) * (1 - Math.exp(-dt * 6 * near));
  }
  if (look.flow) move(p, Math.sin(deck.a.a) * look.flow * dt, Math.cos(deck.a.a) * look.flow * dt);
  if (look.boost && held('shift') && p.speed > 2 && p.speed < 27) p.speed += 5 * dt;
  if (deck.spin) {
    const a = deck.spin * dt,
      dx = p.worldX - deck.x,
      dd = p.d - deck.d,
      c = Math.cos(a),
      s = Math.sin(a);
    move(p, dx * c + dd * s - dx, dd * c - dx * s - dd);
    p.heading += a;
    if (cam) cam.yaw += a;
  }
  if (look.notes) {
    const key = Math.floor(lerp(deck.a.s, deck.b.s, stage.along) / look.notes);
    if (key !== lastKey) {
      lastKey = key;
      const tune = [0, 2, 4, 7, 9, 12, 9, 7, 4, 2];
      note(262 * 2 ** (tune[((key % 10) + 10) % 10] / 12), 0.5, 0.35, 'triangle');
    }
  }
  settled += dt;
  if (settled > 0.3) {
    const { checks } = stage.T;
    let c = check;
    while (c + 1 < checks.length && checks[c + 1].y > p.alt - 2.5) c++;
    if (c > check) {
      const z = checks[c].zone;
      const before = checks[check].zone;
      check = c;
      if (z !== before) enter(z);
      else pop('Checkpoint!', '#8dff5a', 0.6);
      chime(12);
    }
  }
}
function enter(z) {
  const w = race.wild;
  w.zone = z;
  intro(stage.zones[z].name, stage.zones[z].line, '');
  boom(0.4);
  if (stage.zones[z].chase && !chase) startChase();
}
function pursue(dt) {
  const p = race.p,
    { spine, leaps } = stage.T;
  if (!chase) return;
  const me = spine[index].s,
    gap = me - chase.front;
  const end = leaps.find((l) => l.zone === chase.zone + 1) || leaps.at(-1);
  if (p.alt < end.from.y - 6 || zoneAt(p.alt) > chase.zone) {
    chase = null;
    pop('Phew!', '#9ff0ff');
    return;
  }
  if (!chase.on) {
    if (me - spine[chase.from].s < 9) return;
    chase.on = true;
    pop('LAVA! Behind you!', '#ff7a1c', 1.6);
    boom(2);
    shake(1.5);
  }
  if (race.wreck) return;
  chase.front += clamp(9.5 + (gap - 45) * 0.16, 8, 26) * dt;
  const near = clamp(1 - (gap - 6) / 40, 0, 1);
  shake(near * 0.32);
  if ((chase.rumble ?? 0) < race.wild.time) {
    chase.rumble = race.wild.time + 0.5;
    hiss(0.75, 0.08 + near * 0.4, 190, 'lowpass', 90);
  }
  if (gap < 3 && spine[Math.max(0, index)].y < p.alt + 5) {
    burst(p.worldX, p.alt + 1, -p.d, 50, 14, 2, [0xfff2b0, 0xffb01c, 0xff5a12]);
    splat('Deep fried', '#ff7a1c');
  }
}
function collect(p) {
  const k = Math.floor(p.alt / 12);
  for (const j of [k - 1, k, k + 1])
    for (const n of stage.nutBands.get(j) || []) {
      if (n.taken || Math.abs(n.y - p.alt - 0.8) > (n.big ? 6 : 1.9)) continue;
      if (Math.hypot(n.x - p.worldX, n.d - p.d) > (n.big ? 6 : 1.7)) continue;
      n.taken = true;
      nuts++;
      trail = race.wild.time - (trail?.at ?? -9) < 1.2 ? { at: race.wild.time, n: trail.n + 1 } : { at: race.wild.time, n: 0 };
      bones = Math.min(100, bones + 4);
      brolly = Math.min(100, brolly + (n.big ? 30 : 8));
      race.p.nitro = Math.min(100, race.p.nitro + 4);
      chime(trail.n);
      for (let i = 0; i < 7; i++) spark(n.x, n.y, -n.d, Math.random() * 8 - 4, Math.random() * 6, Math.random() * 8 - 4, 0.5, 0.4, 0xffd23d);
    }
}
function scatter(p, dt) {
  const [vx, vd] = velocity(p);
  for (const q of stage.litter) {
    if (Math.abs(q.y - p.alt) > 90) continue;
    if (!q.v) {
      if (race.wreck || Math.abs(q.y - p.alt) > 2 || Math.hypot(q.x - p.worldX, q.d - p.d) > 1.45) continue;
      q.v = [vx * (0.9 + Math.random() * 0.5) + Math.random() * 6 - 3, 4 + Math.random() * 6, vd * (0.9 + Math.random() * 0.5) + Math.random() * 6 - 3];
      q.spin = Math.random() * 14 - 7;
      p.speed *= 0.985;
      note(240 + Math.random() * 500, 0.09, 0.22, 'square', 120);
      continue;
    }
    if (q.y < stage.zones.at(-1).to - 60) continue;
    q.v[1] -= G * 1.4 * dt;
    q.x += q.v[0] * dt;
    q.y += q.v[1] * dt;
    q.d += q.v[2] * dt;
    q.turn += q.spin * dt;
    if (q.v[1] < 0) {
      const h = stage.decks.under(q.x, q.d, q.y + 0.2);
      if (q.y < h) {
        q.y = h;
        q.v[1] *= -0.42;
        q.v[0] *= 0.7;
        q.v[2] *= 0.7;
        q.spin *= 0.6;
      }
    }
    // Knock the next one over too.
    if (Math.abs(q.v[0]) + Math.abs(q.v[2]) > 3)
      for (const o of stage.litter) if (!o.v && Math.abs(o.y - q.y) < 1.8 && Math.hypot(o.x - q.x, o.d - q.d) < 1.5) (o.v = [q.v[0] * 0.8, 3, q.v[2] * 0.8]), (o.spin = -q.spin || 4);
  }
}

export const down = {
  programs: downPrograms,
  name: 'Only Down',
  goal: 'Get to the bottom in one piece.',
  keys: 'Shift go · A / D steer · Space brake, or brolly in the air · N nitro · R last checkpoint',
  touch: 'Gas and arrows to ride · hold BROLLY in the air to float',
  far: 5600,
  ownGround: true,
  unbreakable: true,
  downTime: 1.8,
  course: { name: 'Only Down', distance: 100000, openGround: true, layered: true, heightAt },
  // Begin from one of the ten worlds instead of the top.
  start(n) {
    from = clamp(n | 0, 0, 9);
  },
  prepare() {
    if (stage) return;
    stage = buildStage();
    stage.nutBands = new Map();
    for (const n of stage.nuts) {
      const k = Math.floor(n.y / 12);
      if (!stage.nutBands.has(k)) stage.nutBands.set(k, []);
      stage.nutBands.get(k).push(n);
    }
    let s = 0;
    stage.T.spine.forEach((p, i, all) => (p.s = s += i ? Math.hypot(p.x - all[i - 1].x, p.y - all[i - 1].y, p.d - all[i - 1].d) : 0));
    down.stage = stage;
    $('downGauge').replaceChildren(
      ...stage.zones.map((z) => {
        const el = document.createElement('i');
        el.style.flexGrow = z.from - z.to;
        el.style.background = 'rgb(' + z.look.horizon.map((v) => Math.round(v * 255)) + ')';
        return el;
      }),
      Object.assign(document.createElement('b'), { id: 'downDot' })
    );
  },
  begin(w) {
    for (const n of stage.nuts) n.taken = false;
    for (const q of stage.litter) Object.assign(q, q.home, { v: null, turn: 0 });
    falls = nuts = 0;
    bumped = 0;
    chase = null;
    shown = '';
    check = stage.T.checks.findIndex((c) => c.zone === from);
    index = stage.T.checks[check].i;
    w.zone = from;
    if (from) intro(stage.zones[from].name, stage.zones[from].line, this.keys);
    respawn();
    race.p.speed = 0;
  },
  respawn,
  step(dt, w) {
    const p = race.p,
      t = w.time;
    p.health = 100;
    bumped -= dt;
    fresh -= dt;
    for (const s of stage.decks.movers) s.angle += s.spin * dt;
    for (const h of stage.hazards) if (Math.abs(h.y - p.alt) < 130) h.update(t, dt);
    scatter(p, dt);
    if (w.over) {
      if (!race.wreck && p.alt <= heightAt(p.worldX, p.d) + 0.1 && p.vy < 0) p.vy = -p.vy * 0.4;
      p.speed *= Math.exp(-dt * 2.5);
      p.side *= Math.exp(-dt * 2.5);
      return;
    }
    pursue(dt);
    if (race.wreck) return;
    const ground = stage.decks.under(p.worldX, p.d, p.alt + 0.2),
      deck = stage.decks.hit.s,
      across = stage.decks.hit.across;
    stage.along = stage.decks.hit.along;
    down.landing = { ground, deck };
    if (p.alt - ground > 0.55 || (!p.grounded && air.time > 0)) flying(dt, deck, ground, across);
    else if (p.grounded) rolling(dt, deck, across);
    if (race.wreck || w.over) return;
    if (p.grounded) locate(p, false);
    else settled = 0;
    const stalk = { x: AXIS.x, d: AXIS.d, y: 0, r: STALK - 1, h: TOP + 60 };
    bump(stalk, false);
    for (const s of stage.solids.near(p.worldX, p.d)) if (!race.wreck && Math.abs(s.y - p.alt) < 90) bump(s, false);
    for (const h of stage.hazards)
      if (Math.abs(h.y - p.alt) < 60)
        for (const part of h.parts) {
          if (race.wreck) break;
          bump(part, true);
        }
    if (!race.wreck) collect(p);
    wind(clamp((-p.vy - 6) / 30, 0, 1) * (open ? 0.4 : 1));
  },

  camera(shot, dt, w) {
    const p = race.p,
      r = body(),
      x = r ? r.x : p.worldX,
      y = r ? r.y - 0.5 : p.alt,
      d = r ? -r.z : p.d;
    const [vx, vd] = velocity(p);
    const way = !r && Math.hypot(vx, vd) > 4 ? Math.atan2(vx, vd) : p.heading;
    if (!cam) cam = { yaw: p.heading, x, y, d, dive: 0, slope: 0, back: 8 };
    const k = (n) => 1 - Math.exp(-dt * n);
    cam.yaw += wrap(way - cam.yaw) * k(r ? 0.5 : 4.2);
    cam.x += (x - cam.x) * k(26);
    cam.d += (d - cam.d) * k(26);
    cam.y += (y - cam.y) * k(p.grounded ? 14 : 26);
    const s = Math.sin(cam.yaw),
      c = Math.cos(cam.yaw);
    // Tip forward over the front wheel as the fall gets longer.
    const high = down.landing ? y - down.landing.ground : 0;
    const want = r || p.grounded ? 0 : clamp(high / 34, 0, 1) * clamp((-p.vy + 2) / 16, 0, 1);
    cam.dive += (want - cam.dive) * k(want > cam.dive ? 2.6 : 5);
    const slope = p.grounded && !r ? clamp((heightAt(x + s * 9, d + c * 9, y + 3) - y) / 9, -0.6, 0.4) : 0;
    cam.slope += ((Math.abs(slope) < 0.55 ? slope : 0) - cam.slope) * k(3.5);
    const v = cam.dive,
      back = lerp(8.4, 5.6, v) + clamp(p.speed / 30, 0, 1) * 1.4,
      up = lerp(3.5, 8.4, v) - cam.slope * 5;
    let ex = cam.x - s * back,
      ed = cam.d - c * back,
      ey = cam.y + up;
    ey = Math.max(ey, heightAt(ex, ed, cam.y + 4) + 1.1);
    const look = lerp(7, 7.5, v);
    let eye = [ex, ey, -ed],
      target = [cam.x + s * look, cam.y + lerp(1.1 + cam.slope * 8, -10, v), -(cam.d + c * look)];
    if (r) {
      eye = [cam.x - s * 7, cam.y + 4, -(cam.d - c * 7)];
      target = [cam.x, cam.y + 0.6, -cam.d];
    }
    if (w.over) {
      const a = (performance.now() - w.over.at) / 2600;
      eye = [cam.x + Math.sin(a) * 26, 14 + a * 3, -cam.d + Math.cos(a) * 26];
      target = [cam.x, cam.y + 6, -cam.d];
    } else if (!from && w.time < 3.4) {
      // Open on the whole drop, then settle in behind the bike.
      const u = clamp((w.time - 1) / 2.4, 0, 1),
        e = u * u * (3 - 2 * u);
      const a = [AXIS.x + 165, TOP + 130, -AXIS.d + 150],
        b = [AXIS.x, TOP - 190, -AXIS.d];
      eye = eye.map((q, i) => lerp(a[i], q, e));
      target = target.map((q, i) => lerp(b[i], q, e));
    }
    return { ...shot, d, x, baseY: y, eye, target, reverseView: false, fov: 66 + clamp(-p.vy - 10, 0, 30) * 0.5 + (race.boosting ? 6 : 0), offset: 0, heightOffset: 0 };
  },

  look(w) {
    const y = cam ? cam.y : TOP,
      { zones } = stage;
    const i = zoneAt(y),
      z = zones[i].look,
      n = zones[Math.min(i + 1, zones.length - 1)],
      u = clamp((n.from + 55 - y) / 55, 0, 1) * (n !== zones[i]);
    const mix = (key, base) => {
      const a = z[key] ?? base,
        b = n.look[key] ?? base;
      return Array.isArray(a) ? a.map((q, j) => lerp(q, b[j], u)) : lerp(a, b, u);
    };
    const p = race.p,
      under = race.wreck ? [0, 0, 0, 0] : [p.worldX, p.alt, -p.d, clamp(1 + (p.alt - (down.landing?.ground ?? 0)) * 0.03, 1, 3)];
    const ground = down.landing?.ground ?? 0,
      high = p.alt - ground;
    const soft = down.landing?.deck?.road?.soft || down.landing?.deck?.road?.throw || down.landing?.deck?.road?.look === 'castle';
    const speed = Math.min(FASTEST_FALL, Math.sqrt(p.vy * p.vy * (p.vy < 0) + 2 * G * high));
    const safe = open ? 8 : speed;
    return {
      kind: u > 0.5 ? n.look.kind : z.kind,
      stars: mix('stars', 0),
      top: mix('top'),
      horizon: mix('horizon'),
      deep: mix('deep'),
      fog: mix('deep').map((q, j) => lerp(q, mix('horizon')[j], 0.4)),
      glow: mix('glow'),
      glowDir: [-0.58, 0.5, 0.4],
      fogEnd: mix('fogEnd'),
      ambient: mix('ambient'),
      sunCol: mix('sunCol'),
      set: stage.set,
      under,
      ring: high > 1.6 && ground > 1 && !race.wreck && !w.over ? clamp(1.4 + high * 0.045, 1.4, 5) : 0,
      ringCol: soft || safe < HURTS ? [0.35, 1, 0.3] : safe < SPLAT ? [1, 0.75, 0.1] : [1, 0.12, 0.08],
    };
  },

  draw(w) {
    const p = race.p,
      t = w.time,
      y = cam ? cam.y : p.alt;
    for (const h of stage.hazards) {
      if (Math.abs(h.y - y) > 260) continue;
      if (h.drawParts) h.drawParts((x, yy, d, a) => place(put, x, yy, d, a), t);
      else h.draw(place(put, h.x, h.y, h.d, h.a), t);
    }
    for (const q of stage.live) if (Math.abs(q.y - y) < q.reach) q.draw(place(put, q.x, q.y, q.d, q.a), t);
    for (const pad of stage.T.pads) if (pad.spin && Math.abs(pad.y - y) < 420) pads[pad.look.look](place(put, pad.x, pad.y, pad.d, pad.s.angle), pad.r, 0);
    for (const q of stage.litter) {
      if (Math.abs(q.y - y) > 70 || Math.hypot(q.x - p.worldX, q.d - p.d) > 130) continue;
      const o = place(put, q.x, q.y, q.d, q.a);
      shapes[q.kind](q.v ? o.at(0, 0.5, 0, q.turn * 0.4, 1, q.turn, q.turn * 0.7).at(0, -0.5, 0) : o, q.i);
    }
    const band = Math.floor(y / 12);
    for (let j = band - 9; j <= band + 3; j++)
      for (const n of stage.nutBands.get(j) || []) {
        if (n.taken || n.big) continue;
        place(put, n.x, n.y, n.d, t * 3).hoop(0xffd22e, 0, 0, 0, 0.5, 0.5, 1.4);
        glow(n.x, n.y, -n.d, 1.1, 0xffb01c, 0.28);
      }
    for (const f of stage.rings) {
      if (f.y > y + 40 || f.y < y - 240) continue;
      const o = place(put, f.x, f.y, f.d, f.a).at(0, 0, 0, 0, 1, 0, Math.atan2(f.vy, f.v));
      o.hoop(hue((f.i * 0.2 + t * 0.5) % 1, 0.6), 0, 0, 0, f.r, f.r, f.r * 0.7, GLOW, 0, t);
      for (let i = 0; i < 6; i++) o.at(0, 0, 0, 0, 1, i * 1.047 + t).star(0xffe14a, 0, f.r, 0, 0.8, 0.8, 0.3, GLOW);
    }
    this.guide(t);
    if (chase?.on) this.lava(t);
    if (open > 0.02 && !race.wreck) this.canopy(t);
    if (!race.wreck && -p.vy > 14)
      for (let i = 0; i < 2; i++) spark(p.worldX + Math.random() * 16 - 8, p.alt - 9, -p.d + Math.random() * 16 - 8, 0, 4, 0, 0.5, 0.14, 0xffffff, { fall: 0 });
    const zone = stage.zones[zoneAt(p.alt)];
    hud({ score: Math.max(0, Math.round(p.alt)).toLocaleString('en-US') + ' m', label: 'to go · ' + zone.name, bar: bones / 100, barLabel: 'Bones' });
    const state = Math.round(brolly) + '|' + Math.round((p.alt / TOP) * 400) + '|' + nuts;
    if (state !== shown) {
      shown = state;
      $('downBrolly').style.width = brolly + '%';
      $('downNuts').textContent = nuts;
      if ($('downDot')) $('downDot').style.top = clamp(100 - (p.alt / TOP) * 100, 0, 100) + '%';
    }
    document.body.classList.toggle('mirrored', !!chase?.on && !w.over && !race.wreck);
    $('wildHeat').style.opacity = chase?.on && !w.over ? (0.7 * clamp(1 - (stage.T.spine[index].s - chase.front - 5) / 40, 0, 1)).toFixed(2) : 0;
  },
  // A bouncing arrow over the next place to be.
  guide(t) {
    if (race.wild.over || race.wreck) return;
    const { spine } = stage.T;
    let i = index + 2;
    if (!leap) while (i < spine.length - 1 && !(spine[i].pad && !spine[i].skip) && !(!spine[i].air && spine[i - 1].air)) i++;
    const q = leap?.to || spine[i];
    if (!q) return;
    const o = place(put, q.x, q.y + 6 + Math.sin(t * 5) * 0.8, q.d, t * 2);
    o.cone(0xffe14a, 0, 2.4, 0, 1.7, -2.8, 1.7, GLOW).tube(0xffe14a, 0, 3.6, 0, 0.7, 2.6, 0.7, GLOW);
    glow(q.x, q.y + 8, -q.d, 5, 0xffb01c, 0.35);
  },
  lava(t) {
    const { spine } = stage.T;
    const i1 = spine.findIndex((q) => q.s > chase.front);
    const o = pen(put);
    for (let i = Math.max(stage.zones[chase.zone].check.i, i1 - 46); i <= i1; i++) {
      const q = spine[i],
        back = chase.front - q.s,
        w = (q.pad || q.w || 4) * 1.12,
        tall = 1.3 + 3.4 * Math.exp(-back * 0.16) + 0.4 * Math.sin(i * 1.7 + t * 5);
      o.ball(0xffffff, q.x, q.y - 0.4, q.d, w, tall, q.pad || 3.4, LAVA, q.a);
      if (i > i1 - 7) {
        o.ball(0xffd98a, q.x + Math.sin(i * 9 + t * 3) * w * 0.6, q.y + tall * 0.7, q.d, 0.9, 0.9, 0.9, LAVA);
        glow(q.x, q.y + tall, -q.d, 9, 0xff5a12, 0.35);
      }
    }
    if (i1 > 0 && Math.random() < 0.8) {
      const q = spine[i1];
      spark(q.x + Math.random() * 8 - 4, q.y + 3, -q.d, Math.random() * 8 - 4, 5 + Math.random() * 6, Math.random() * 8 - 4, 1, 0.8, [0xfff2b0, 0xffb01c, 0xff5a12][Math.floor(Math.random() * 3)]);
    }
  },
  canopy() {
    const p = race.p,
      frame = mul(model(p.worldX, p.alt, -p.d, 1, 1, 1, -p.heading, p.lean * 0.6), model(0, 0, 0.1));
    const o = pen(put, frame),
      s = open;
    o.bar(0xe9edf2, [0, 1.3, 0], [0, 4.3, 0], 0.05);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const q = o.at(0, 4.4, 0, a);
      q.ball(i % 2 ? 0xffffff : 0xe5202c, 0, -0.55 * s, 1.15 * s, 0.86 * s, 0.34, 1.2 * s, GLOSS, 0, 0, -0.42).bar(0xc7ced8, [0, -0.1, 0], [0, -1 * s, 2.2 * s], 0.025).bead(0xffe14a, 0, -1.05 * s, 2.25 * s, 0.09);
    }
    o.bead(0xffe14a, 0, 4.6, 0, 0.16).box(0x2b2f38, 0, 1.3, 0.1, 0.08, 0.08, 0.3, MATTE);
  },
  after(w, look, vp, eye) {
    drawSigns(stage.signs, look, vp, eye);
    if (!chase?.on || w.over || race.wreck) return;
    // A rear-view mirror while the lava is behind you.
    const p = race.p,
      s = Math.sin(cam.yaw),
      c = Math.cos(cam.yaw);
    const from = [p.worldX + s * 1, p.alt + 3.4, -p.d - c * 1],
      to = [p.worldX - s * 20, p.alt + 3.6 - cam.slope * 18, -p.d + c * 20];
    const tall = canvas.height > canvas.width,
      width = tall ? 0.62 : 0.34,
      height = tall ? 0.09 : 0.17;
    inset((1 - width) / 2, 1 - height - (tall ? 0.13 : 0.12), width, height, (aspect) => {
      drawSky({ ...look, glow: [0, 0, 0] }, from, to, 46, aspect, -1);
      const projection = perspective((46 * Math.PI) / 180, aspect, 0.5, 600);
      projection[0] *= -1;
      flush({ ...look, ring: 0, under: [0, 0, 0, 0] }, mul(projection, view(from, to)), from, to);
    });
  },
  // For the test rider.
  snap() {
    cam = null;
    air.time = 0;
    locate(race.p, true);
  },
  peek: () => ({ index, check, bones, brolly, falls, nuts, leap, chase: chase && { ...chase }, air: { ...air } }),
};

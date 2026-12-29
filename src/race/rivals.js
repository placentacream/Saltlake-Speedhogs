import { City } from '../world/city.js';
import { PI, clamp, lerp } from '../math.js';
import { race, track } from '../state.js';
import { center, hill, roadPitch, yaw } from '../world/terrain.js';
import { mounted } from './combat.js';
import { noticeText } from '../ui/hud.js';
import { playerDistance, results } from './results.js';
import { walkClear } from './walking.js';

const palette = ['e9b42f', 'ed563f', '53badc', 'd8dedc', '6ecb78', 'b185df'];

function initSuspension(r) {
  Object.assign(r, {
    alt: hill(r.d),
    pitch: roadPitch(r.d),
    vy: 0,
    vx: 0,
    grounded: true,
    airtime: 0,
    susp: 0,
    suspV: 0,
    leanV: 0,
    wipeout: 0,
    fallSide: 1,
    fallAngle: 0,
    fallV: 0,
    steer: 0,
    frontOmega: 0,
    rearOmega: 0,
    frontSpin: 0,
    rearSpin: 0,
    frontTravel: 0,
    rearTravel: 0,
    frontTravelV: 0,
    rearTravelV: 0,
    normalAccel: 0,
    load: 1,
  });
}

// Wrecks stay in the physics simulation. A vacant place is independent of its wreck.
const entries = [];

function gridClear(r) {
  const x = center(r.d) + r.x;
  return (
    walkClear(x, r.d, r.alt) &&
    Math.hypot(race.p.worldX - x, race.p.d - r.d) > 2.5 &&
    (!race.foot || race.driven || Math.hypot(race.foot.x - x, race.foot.d - r.d) > 1.6) &&
    !race.rivals.some((b) => !b.dead && Math.abs(b.d - r.d) < 3 && Math.abs(b.x - r.x) < 1.4) &&
    !entries.some(
      (e) => e.bike && e.bike !== r && Math.abs(e.bike.d - r.d) < 3 && Math.abs(e.bike.x - r.x) < 1.4
    )
  );
}
function spawnEntry(e) {
  for (const back of [3, 7, 11, 15])
    for (const side of [e.side, -e.side]) {
      const d = clamp(e.d - back, 1, track.length - 5),
        x = side * 5.45;
      if (track.course?.city && City.height(x, d) > hill(d) + 0.05) continue;
      const r = {
        x,
        d,
        waiting: true,
        base: e.base,
        offset: e.offset,
        phase: Math.random() * 8,
        color: e.color,
        speed: 0,
        health: 100,
        lean: 0,
        attackTimer: 0,
        attackSide: 0,
        dead: false,
      };
      initSuspension(r);
      if (!gridClear(r)) continue;
      e.bike = r;
      e.runner = City.recruit(r);
      e.time = 0;
      r.mount = 0;
      return;
    }
  e.delay = 0.5;
}
function replaceRacers(dt) {
  if (track.course?.physicsTest || track.course?.island) return;
  for (const r of race.rivals) {
    if (r.local || !r.dead || r.police || r.replaced || results.crossed.has(r)) continue;
    r.replaced = true;
    entries.push({
      d: r.d,
      side: Math.sign(r.x) || 1,
      base: r.base,
      offset: r.offset,
      color: r.color,
      delay: 2,
    });
  }
  for (let i = entries.length - 1; i >= 0; i--) {
    const e = entries[i];
    if (!e.bike) {
      e.delay -= dt;
      if (e.delay <= 0) spawnEntry(e);
      continue;
    }
    const r = e.bike,
      w = e.runner;
    e.time += dt;
    if (w.points || w.escape || (!r.mount && e.time > 7)) {
      w.entry = null;
      if (!w.points && !w.escape) w.escape = { x: Math.sign(w.x || 1) * 9.2, forward: 1 };
      e.bike = e.runner = null;
      e.delay = 0.6;
      continue;
    }
    const dx = center(r.d) + r.x - w.x,
      dd = r.d - w.d,
      gap = Math.hypot(dx, dd);
    if (!r.mount && gap > 0.65) {
      City.approach(w, dx, dd, Math.min(5.8, gap * 5), dt);
      continue;
    }
    // Check clearance at takeoff only. Traffic must never suspend a jump.
    if (!r.mount) {
      w.vx = w.vd = w.vy = 0;
      if (!gridClear(r)) continue;
      e.start = { x: w.x, d: w.d, y: w.alt || 0 };
    }
    const t = (r.mount = Math.min(1, r.mount + dt / 0.42));
    w.facing = -yaw(r.d);
    w.x = lerp(e.start.x, center(r.d) + r.x, t);
    w.d = lerp(e.start.d, r.d - 0.23, t);
    w.alt = lerp(e.start.y, r.alt + 0.24, t) + 0.32 * Math.sin(PI * t);
    if (t < 1) continue;
    City.releaseRecruit(w);
    r.waiting = false;
    r.pedestrian = w;
    r.name = 'ROOKIE ' + race.nextEntry++;
    mounted(r, 0);
    race.rivals.push(r);
    entries.splice(i, 1);
    if (Math.abs(r.d - playerDistance()) < 65) noticeText(r.name + ' JOINED THE RACE');
  }
}

export { entries, initSuspension, palette, replaceRacers };

export function rivalRecover(t, dt) {
  if (t.police || t.exploded || t.health <= 0 || t.testStopped || t.downTime < 4 || !t.debris) return;
  const frame = t.debris.find((p) => p.name === 'frame'),
    rider = t.debris.find((p) => p.name === 'rider'),
    pts = rider?.doll?.points;
  if (
    !frame ||
    !pts ||
    pts.some((p) => p.island) ||
    t.debris.some((p) => p.name !== 'frame' && p.name !== 'rider')
  )
    return;
  if (Math.hypot(frame.vx || 0, frame.vy || 0, frame.vz || 0) > 1.2) return;
  const d = -frame.z,
    x = frame.x - center(d);
  if (!Number.isFinite(d) || !Number.isFinite(x) || Math.abs(x) > 8) return;
  if (Math.hypot(pts[1].pos[0] - frame.x, pts[1].pos[2] - frame.z) > 3) return;
  if (Math.hypot(race.p.d - d, race.p.x - x) < 2.5) return;
  t.d = d;
  t.x = x;
  t.speed = 0;
  t.side = 0;
  t.lean = 0;
  t.heading = -yaw(d);
  t.spinRate = 0;
  t.dead = false;
  t.debris = null;
  t.body = null;
  t.downTime = 0;
  t.stun = 0.5;
  t.swing = null;
  t.lastVx = 0;
  initSuspension(t);
  mounted(t, 0);
}

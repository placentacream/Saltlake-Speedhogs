import { race, track } from '../state.js';
import { center, slope } from '../world/terrain.js';
import { pathAt } from '../world/path.js';
import { contactHeight } from './suspension.js';
import { edge, radius, lip, radial } from '../park/perimeter.js';
import { clamp } from '../math.js';
import { flowMove, flowStep, surfaceNormal } from './flow.js';
import { tyreTrack, scuff } from '../render/tracks.js';
import { thump } from '../race/sound.js';
import { noticeText } from '../ui/hud.js';
import { spill } from './steering.js';

export function usingFlow() {
  return race.physicsVariant === 3 && !race.legacyPhysics && race.mode !== 'demo';
}

// Wheel contacts use the inside of the actual circular perimeter. A height
// field alone cannot distinguish a vertical wall from its horizontal deck.
function patch(x, d, y, q) {
  q.wall = 0;
  if (race.park) {
    const a = x - clamp(x, edge.left + radius, edge.right - radius);
    const b = d - clamp(d, edge.near + radius, edge.far - radius);
    const r = Math.hypot(a, b);
    if (r > 0 && y < lip && r < radius + 1.5) {
      const down = Math.max(0, radius - y),
        len = Math.hypot(r, down);
      q.nx = -a / len;
      q.nd = -b / len;
      q.ny = down / len;
      q.gap = radius - len;
      q.wall = radius;
      return;
    }
  }
  surfaceNormal(contactHeight, x, d, y, q);
}

export function rideFlow(p, dt, turn, drive, brake, grip, resist, pitch = 0, roll = 0) {
  p.pitchRate ??= 0;
  p.airtime ??= 0;
  // The lip turns the suspension axes through ninety degrees in less
  // than a second. Refine only those contacts, with the same forces.
  if (race.park && dt > 1 / 360 && (p.wallContact || radial(p.worldX, p.d) > 0)) {
    const slices = Math.abs(p.alt - radius) < 3 ? 16 : 4;
    for (let i = 0; i < slices; i++) {
      rideFlow(p, dt / slices, turn, drive, brake, grip, resist, pitch, roll);
      if (p.wreck || (p === race.p && race.wreck)) break;
    }
    return;
  }
  const player = p === race.p;
  const body = flowStep(p, dt, { turn, drive, brake, grip, resist, pitch, roll }, patch);
  const { dx, dd, landing, front, rear } = body;
  // Speed and side are components in the bike frame. Changing coordinate
  // frames on a curved custom route must leave world momentum unchanged.
  let step = dd;
  if (track.path3) {
    const curvature = pathAt(p.d + 0.5).h - pathAt(p.d - 0.5).h;
    step /= clamp(1 - p.worldX * curvature, 0.55, 1.6);
  }
  flowMove(p, dt, dx, dd);
  if (track.path3) {
    const h = pathAt(p.d - dd * dt).h;
    p.d += (step - dd) * dt;
    const delta = pathAt(p.d).h - h;
    p.heading -= delta;
    if (player) p.camera -= delta;
    if (p.chase) for (const point of p.chase.samples) point.yaw -= delta;
  }
  p.x = p.worldX - center(p.d);
  p.vx = dx - step * slope(p.d);
  if (race.park) {
    const w = front.wall && front.load ? front : rear.wall && rear.load ? rear : null;
    const sin = w && Math.hypot(w.nx, w.nd);
    p.wallContact = sin ? { x: -w.nx / sin, d: -w.nd / sin, sin, cos: w.ny } : null;
    p.wallAir = !p.grounded && radial(p.x, p.d) > 0;
  }
  if (player) {
    tyreTrack(dt, p.skid);
    if (landing > 0.16) {
      const impact = Math.max(front.closing, rear.closing);
      race.crash = Math.min(0.18, Math.max(0, impact) * 0.009);
      thump(clamp(impact / 16, 0.12, 0.65), 0.19, 240);
      noticeText(landing.toFixed(1) + 's AIRTIME');
      if (impact > 4) scuff(p.worldX, p.alt, -p.d, dx, -dd, impact);
    }
  }
  // Only actual rider contact can shed the rider. The normal crash and
  // ragdoll path still owns damage and debris.
  if (p.body && Math.cos(p.pitch) * Math.cos(p.lean) < 0.46) {
    const head = p.body.doll.points[2].pos;
    const helmet = {};
    patch(head[0], -head[2], head[1], helmet);
    if (helmet.gap < 0.2) {
      spill(p, Math.sign(p.side) || 1, Math.max(5, Math.abs(p.vy)));
    }
  }
}

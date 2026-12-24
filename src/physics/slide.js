// Physics S, Slide. It rides like Carve until a tyre has been worked hard.
//
// Carve holds the bike to its line at speed: it steers the turning rate and
// damps sideways travel for as long as the key is down, so it can never slide.
// Here a hot rear tyre lets go of that help bit by bit. The bike drifts wider,
// then comes round, and the rider can catch it by letting go of the bars.
//
// In the air nothing stops a turn that began on the ground.
import { clamp, lerp } from '../math.js';
import { race } from '../state.js';

const G = 9.81,
  // Rear tread. It warms with the sideways work it does, mostly under power,
  // and cools in the wind. Above GREASY it starts to lose its hold.
  WARMING = 1.2,
  HALF_WORK = 60,
  COASTING = 0.3,
  COOLING = 0.35,
  WIND = 0.007,
  GREASY = 0.3,
  HOTTEST = 1.15,
  // What a greasy tyre costs in grip, and in the rider's hold on the line.
  GRIP_LOST = 0.2,
  HOLD_LOST = 0.9,
  // Tyres rubbing round on the road slow a spin once it is brisk.
  SCRUB = 5,
  BRISK = 4,
  // With the bars let go, the front wheel trails and settles the bike.
  TRAIL = 3,
  // Effort of a rider turning the bike in the air, in radians a second squared,
  // and how fast a turn dies away with and without that effort.
  SPIN = 13,
  FLIP = 16,
  SPIN_DRAG = [0.9, 1.9],
  FLIP_DRAG = [0.8, 2.1],
  // Evening up a lopsided bike before it lands.
  LEVEL = 9,
  LEVEL_DRAG = 4,
  LEVEL_MOST = 7;

export const slides = () => race.physicsVariant === 3 && race.leanMode && !race.legacyPhysics;

// How far the rear tyre has let go, from 0 to 1. `power` is force times slip.
export function warmTread(r, dt, power, motion) {
  const work = r.grounded ? Math.abs(power) * lerp(COASTING, 1, r.throttle || 0) : 0,
    tread = r.tread || 0;
  r.tread = clamp(
    tread + dt * ((WARMING * work) / (work + HALF_WORK) - (COOLING + WIND * motion) * tread),
    0,
    HOTTEST
  );
  const t = clamp((r.tread - GREASY) / (1 - GREASY), 0, 1);
  return t * t * (3 - 2 * t);
}
export const treadGrip = (greasy) => 1 - GRIP_LOST * greasy;
// Turning the bars keeps the slide going. Letting go lets the rider settle it.
export const heldSlide = (greasy, bar) => HOLD_LOST * greasy * Math.abs(bar);
export const spinDrag = (r, rate, grip, motion) =>
  (SCRUB * G * grip * rate * Math.min(1, (rate / BRISK) ** 2)) / Math.hypot(Math.max(6, motion), 0.8 * rate) +
  TRAIL * (1 - Math.abs(r.bar)) * rate;

// Winding up for a trick takes a moment. Letting go does not.
function windUp(effort = 0, stick, dt) {
  const easing = stick * effort < 0 || Math.abs(stick) < Math.abs(effort) ? 25 : 11;
  return lerp(effort, stick, 1 - Math.exp(-dt * easing));
}
const level = (angle, rate) => -clamp(LEVEL * angle + LEVEL_DRAG * rate, -LEVEL_MOST, LEVEL_MOST);

// Spinning, flipping and leaning in the air. Each returns an acceleration on its
// own axis, so holding left or right never tips the bike over its front wheel.
export function airSpin(p, dt, stick, rate) {
  p.spinEffort = windUp(p.spinEffort, p.grounded ? 0 : stick, dt);
  return SPIN * p.spinEffort - lerp(...SPIN_DRAG, Math.abs(p.spinEffort)) * rate;
}
export function airFlip(p, dt, stick, angle) {
  p.flipEffort = windUp(p.flipEffort, stick, dt);
  const effort = Math.abs(p.flipEffort),
    tipped = Math.atan2(Math.sin(angle), Math.cos(angle));
  const turn = FLIP * p.flipEffort - lerp(...FLIP_DRAG, effort) * p.pitchRate;
  return Math.abs(tipped) < 1.2 ? turn + (1 - effort) ** 2 * level(tipped, p.pitchRate) : turn;
}
export const airLean = (p) => level(p.lean, p.leanV) - 0.5 * p.leanV;

export function coolTyres(r) {
  r.tread = r.spinEffort = r.flipEffort = 0;
}

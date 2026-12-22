import { race, track } from '../state.js';
import { inLava, lavaLevel } from '../world/routes.js';
import { emitParticles } from '../render/particles.js';
import { noticeText } from '../ui/hud.js';
import { returnToRoad } from './reset.js';

// Riding into the lava on Inferno Ridge. The bike gets a moment to climb out,
// then it is fished out and put back on the road, a little cooked.
const limit = 0.85;
export function scorch(dt) {
  if (track.course?.wild !== 'inferno' || race.wreck || race.finishRun) return;
  const p = race.p,
    side = Math.abs(p.x),
    level = lavaLevel(p.d);
  if (!inLava(p.d, side) || p.alt > level + 0.25) {
    p.cooking = Math.max(0, (p.cooking || 0) - dt);
    return;
  }
  p.cooking = (p.cooking || 0) + dt;
  p.health -= 34 * dt;
  if (Math.random() < dt * 40) emitParticles(p, 2, true);
  if (p.cooking > limit && p.health > 0) {
    p.cooking = 0;
    returnToRoad();
    noticeText('CRISPY BACON  +3s');
  }
}

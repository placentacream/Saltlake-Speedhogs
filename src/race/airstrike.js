import { graphics, race, track } from '../state.js';
import { I, model } from '../math.js';
import { box, rod } from '../render/mesh.js';
import { unbend } from '../world/path.js';
import { City } from '../world/city.js';
import { rockTarget, shatterRocks } from '../world/scenery.js';
import { contactHeight, unbrokenGround } from '../physics/suspension.js';
import { noticeText } from '../ui/hud.js';
import { detonate } from './explosions.js';
import { results } from './results.js';

const delay = 1.6;
export const strikes = [];
let reload = 0;
export function clearStrikes() {
  strikes.length = 0;
  reload = 0;
  graphics.gunEye = null;
  graphics.gunMatrix = null;
}

// March the clicked camera ray in the same coordinates as the road mesh.
// Undo the projection shift used for tall screens and the airpark camera.
function pickStrike(u, v) {
  const { gunEye: eye, gunMatrix: m, aimShift } = graphics;
  if (!eye || !m || !aimShift) return;
  const [ox, oy, focus] = aimShift;
  const forward = [m[3], m[7], m[11]];
  const right = forward.map((f, i) => m[4 * i] - ox * f);
  const up = forward.map((f, i) => m[4 * i + 1] - oy * f);
  const sx = (2 * u - 1 - ox) / Math.hypot(...right) ** 2;
  const sy = (1 - 2 * v - oy) / Math.hypot(...up) ** 2;
  const ray = forward.map((f, i) => f + sx * right[i] + sy * up[i]);
  const scale = 1 / Math.hypot(...ray);
  function hit(t) {
    const [x, y, z] = unbend(
      eye.map((a, i) => a + t * scale * ray[i]),
      focus
    );
    const d = -z,
      bounds = track.course.bounds;
    if (bounds && (x < bounds.left || x > bounds.right || d < bounds.near || d > bounds.far)) return;
    if (track.course.city && City.wall(x, d, y, 0.025)) return { x, y, d };
    if (y <= contactHeight(x, d, y)) return { x, y, d };
    if (rockTarget(x, y, d)) return { x, y, d };
  }
  for (let t = 0.5; t <= 290; t += 0.5) {
    let target = hit(t);
    if (!target) continue;
    let lo = t - 0.5,
      hi = t;
    for (let i = 0; i < 8; i++) {
      const mid = (lo + hi) / 2,
        p = hit(mid);
      if (p) {
        target = p;
        hi = mid;
      } else lo = mid;
    }
    return target;
  }
}

export function requestStrike(u, v) {
  if (race.mode !== 'race' || race.finishRun || race.wreck || race.foot?.fall) return;
  if (reload > 0) return noticeText('AIRSTRIKE · ' + reload.toFixed(1) + ' s');
  const p = pickStrike(u, v);
  if (!p) return noticeText('AIM AT THE GROUND OR A BUILDING');
  strikes.push({ ...p, remaining: delay });
  reload = 3;
  noticeText('AIRSTRIKE INBOUND');
}
export function stepStrikes(dt) {
  reload = Math.max(0, reload - dt);
  for (let i = strikes.length - 1; i >= 0; i--) {
    const p = strikes[i];
    p.remaining -= dt;
    if (p.remaining > 0) continue;
    strikes.splice(i, 1);
    const { x, d } = p;
    // A strike on a wall or a rock excavates the ground underneath it.
    const y = unbrokenGround(x, d, -Infinity) + 0.1;
    shatterRocks(x, d, 27);
    detonate({ x, d, y, aircraft: true, airstrike: true, blastOwner: results.self });
  }
}
export function drawStrikes() {
  for (const { x, y, d, remaining } of strikes) {
    const t = remaining / delay;
    const color = Math.floor(remaining * 9) % 2 ? 'ff4016' : 'ffca42';
    // The beacon stays attached to the selected point as the camera moves.
    const at = (a) => [x + Math.cos(a) * (2 + 3 * t), y + 0.22, -d + Math.sin(a) * (2 + 3 * t)];
    for (let k = 0; k < 24; k++)
      if (k % 6 !== 5) rod(I, color, at((k * Math.PI) / 12), at(((k + 1) * Math.PI) / 12), 0.08);
    box(I, color, x, y + 2, -d, 0.13, 4, 0.13);
    box(I, 'fff1ae', x, y + 2.8, -d, 1.7, 0.11, 0.11);
    const h = 88 * (2 * t - t * t);
    const bomb = model(x + h * 0.14, y + h, -d - h * 0.18, 1, 1, 1, 0, -0.14, -0.18);
    box(bomb, '222933', 0, 0, 0, 0.66, 2.7, 0.66);
    box(bomb, 'ff762a', 0, -1, 0, 0.68, 0.32, 0.68);
    box(bomb, 'fff3a5', 0, 3.1, 0, 0.2, 3.6, 0.2);
    for (const a of [0, Math.PI / 2]) box(bomb, '686f73', 0, 1, 0, 1.65, 0.73, 0.09, a);
  }
}

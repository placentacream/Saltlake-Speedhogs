import { clamp, lerp } from '../math.js';
import { contactHeight } from '../physics/suspension.js';

// Aim in the direction of travel, independently of wheelies or air tricks.
export function islandCamera(p, dt, car = false, aspect = innerWidth / innerHeight) {
  const { x, d, alt } = p,
    dir = Math.sin(p.camera),
    forward = Math.cos(p.camera);
  const h = contactHeight(x, d, alt);
  const look = contactHeight(x + dir * 11, d + forward * 11, alt);
  const behind = contactHeight(x - dir * 5, d - forward * 5, alt);
  const air = clamp((alt - h - 1) / 11, 0, 1);
  const slope = clamp(Math.atan((look - behind) / 16), -0.41, 0.64);
  const tilt = lerp(slope - 0.32, -0.31 + 0.33 * clamp(p.vy / 26, -1, 1), air);
  p.islandTilt = lerp(p.islandTilt ?? tilt, tilt, 1 - Math.exp(-8 * dt));
  const speed = clamp(Math.hypot(p.side, p.speed) / 51, 0, 1);
  const length = (car ? 8.7 : 6.4) + 0.8 * speed;
  const boom = length * Math.cos(p.islandTilt);
  const ex = x - dir * boom,
    ed = d - forward * boom;
  const aim = alt + (car ? 1.24 : 1.05);
  let y = aim - length * Math.sin(p.islandTilt);
  for (let i = 1; i <= 6; i++) {
    const t = i / 6,
      ground = contactHeight(lerp(x, ex, t), lerp(d, ed, t), alt);
    y = Math.max(y, aim + (ground + 0.5 + t * 0.35 - aim) / t);
  }
  return {
    x,
    d,
    baseY: alt,
    dir,
    forward,
    eye: [ex, y, -ed],
    target: [x, aim, -d],
    reverseView: forward < 0,
    heightOffset: aspect < 1 ? -0.16 : -0.29,
    fov: (aspect < 1 ? 78 : 65) + speed * 5,
  };
}

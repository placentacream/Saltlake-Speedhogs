import { clamp, lerp } from '../math.js';
import { parkHeight, bankSlope, moonshot } from './layout.js';

// Advance with the simulation so the orbit and follow motion don't depend
// on the display frame rate. Spins rotate the chassis, never the camera.
export function followPark(p, s, dt) {
  const yawError = s.yaw - s.camera;
  s.camera += Math.atan2(Math.sin(yawError), Math.cos(yawError)) * (1 - Math.exp(-dt * 9));
  const air = Math.max(0, p.alt - parkHeight(p.x, p.d));
  const weight = clamp(air / 52, 0, 1);
  const high = weight * weight * (3 - 2 * weight);
  const targetSide = high * (1 - clamp(Math.abs(p.vy) / 34, 0, 1) ** 2);
  s.sweep = lerp(s.sweep, targetSide, 1 - Math.exp(-dt * 2.5));
  const nose = Math.atan(bankSlope(p.x, p.d, Math.sin(s.camera), Math.cos(s.camera)));
  const onRun =
    Math.abs(p.x) < moonshot.halfWidth && p.d >= -15 && p.d < moonshot.lip && Math.cos(s.camera) > 0.69;
  let tilt = nose - (onRun ? 0.095 : 0.29);
  if (!p.grounded) {
    const descent = clamp((-p.vy + 2) / 40, 0, 1);
    // Ease from the take-off tangent toward the horizon before looking
    // down onto the landing. Don't follow the sudden drop over the lip.
    const follow = Math.atan2(p.vy, Math.max(12, Math.abs(p.speed))) * Math.sign(p.speed || 1);
    const target = lerp(follow - 0.12, -0.36 - 0.42 * descent, clamp(p.airtime / 1.85, 0, 1));
    tilt = lerp(nose - 0.29, target, clamp(air / 11, 0, 1));
  }
  s.tilt = lerp(s.tilt, tilt, 1 - Math.exp(-dt * 9));
}

export function parkCamera(p, s) {
  const x = p.x,
    d = p.d,
    air = Math.max(0, p.alt - parkHeight(x, d));
  const high = clamp(air / 52, 0, 1);
  const facing = s.camera + s.sweep * 1.12;
  const dir = Math.sin(facing),
    forward = Math.cos(facing);
  const dist = 6.55 + high * 0.45;
  const back = Math.cos(s.tilt) * dist;
  const ex = x - dir * back,
    ed = d - forward * back;
  const anchor = p.alt + 1.03;
  let ey = anchor - Math.sin(s.tilt) * dist;
  // Keep the entire camera arm above banks, even when leaving a halfpipe.
  for (let i = 1; i <= 6; i++) {
    const u = i / 6;
    const y = parkHeight(lerp(x, ex, u), lerp(d, ed, u)) + 0.34 + u * 0.48;
    ey = Math.max(ey, anchor + (y - anchor) / u);
  }
  const portrait = innerHeight > innerWidth;
  const bias = lerp(portrait ? -0.16 : -0.31, -0.075, clamp(air / 25, 0, 1));
  return {
    d,
    x,
    baseY: p.alt,
    dir,
    forward,
    eye: [ex, ey, -ed],
    target: [x, anchor, -d],
    reverseView: forward < 0,
    heightOffset: bias,
    fov: (portrait ? 80 : 69) + 4 * clamp(Math.abs(p.speed) / 42, 0, 1) - high * 10,
  };
}

import { modeDStates } from '../physics/chassis.js';
import { contactHeight } from '../physics/suspension.js';
import { clamp, lerp } from '../math.js';
import { bankSlope, moonshot } from './layout.js';

// The park camera follows the engine's travel heading and stays above the ramp.
export function parkCamera(p, s, dt, car = false) {
  s.camera = p.camera;
  let air = Math.max(0, p.alt - contactHeight(p.x, p.d));
  const body = !car && modeDStates.get(p),
    normal = body?.normal,
    dx = Math.sin(s.camera),
    dz = Math.cos(s.camera);
  const slope = normal
    ? Math.atan2(normal[2] * dz - normal[0] * dx, Math.max(0.001, normal[1]))
    : Math.atan(bankSlope(p.x, p.d, dx, dz));
  const climbing = Math.atan2(p.vy, Math.max(4, Math.hypot(p.speed, p.side)));
  const support = body ? clamp(((p.frontLoad || 0) + (p.rearLoad || 0)) / 180, 0, 1) : +p.grounded;
  s.support = lerp(s.support ?? support, support, 1 - Math.exp(-dt * 12));
  const onRun = Math.abs(p.x) < moonshot.halfWidth && p.d >= -15 && p.d < moonshot.lip && dz > 0.69;
  const target = lerp(climbing, slope, 0.9) - (onRun ? 0.095 : 0.29);
  const descent = lerp(
    climbing - 0.12,
    -0.36 - 0.42 * clamp((-p.vy + 2) / 40, 0, 1),
    clamp((s.air?.time ?? 0) / 1.85, 0, 1)
  );
  const targetTilt = clamp(lerp(descent, target, s.support), -1.15, 1.08);
  // Slow boom rotation smoothly near the apex, without delaying vertical travel.
  const verticalSq = (p.vy || 0) ** 2,
    follow = car ? 1 : s.support + ((1 - s.support) * verticalSq) / (verticalSq + 16);
  const step = clamp(dt, 0, 0.08) * follow,
    decay = Math.exp(-13 * step),
    offset = s.tilt - targetTilt,
    rate = (s.tiltRate || 0) + 13 * offset;
  s.tilt = targetTilt + (offset + rate * step) * decay;
  s.tiltRate = ((s.tiltRate || 0) - 13 * rate * step) * decay;
  let x = p.x,
    d = p.d,
    facing = s.camera,
    dir = Math.sin(facing),
    forward = Math.cos(facing),
    dist = car ? 8.6 : 6.55,
    back = Math.cos(s.tilt) * dist,
    ex = x - dir * back,
    ed = d - forward * back,
    anchor = p.alt + (car ? 1.22 : 1.03),
    ey = anchor - Math.sin(s.tilt) * dist;
  for (let i = 1; i <= 6; i++) {
    let u = i / 6,
      y = contactHeight(lerp(x, ex, u), lerp(d, ed, u)) + 0.34 + u * 0.48;
    ey = Math.max(ey, anchor + (y - anchor) / u);
  }
  const clearance = Math.max(0, ey - anchor + Math.sin(s.tilt) * dist);
  s.clearance = Math.max(clearance, (s.clearance || 0) * Math.exp(-dt * 7));
  ey = anchor - Math.sin(s.tilt) * dist + s.clearance;
  let portrait = innerHeight > innerWidth,
    bias = lerp(portrait ? -0.16 : -0.31, -0.075, clamp(air / 25, 0, 1));
  return {
    d: d,
    x: x,
    baseY: p.alt,
    dir: dir,
    forward: forward,
    eye: [ex, ey, -ed],
    target: [x, anchor, -d],
    reverseView: forward < 0,
    heightOffset: bias,
    fov: (portrait ? 80 : 69) + 4 * clamp(Math.abs(p.speed) / 42, 0, 1),
  };
}

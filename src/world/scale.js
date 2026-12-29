import { clamp } from '../math.js';

// Dimensions in metres. The short panel is the height of a 6'6" rider.
export function scaleWalls() {
  return (scaleWalls.data ??= [
    { x: -5.5, h: 13 * 0.3048, label: '13 FT', color: '9d402b', stripe: 'ffc250' },
    { x: 5.5, h: 6.5 * 0.3048, label: '6.5 FT', color: '165463', stripe: '77e5d2' },
  ]);
}
export function scaleContact(x, y, d, ground) {
  if (Math.abs(d - 18) > 2) return ground;
  for (const wall of scaleWalls()) {
    const a = x - wall.x,
      b = y - wall.h / 2,
      c = 18 - d;
    const dx = a - clamp(a, -3.5, 3.5),
      dy = b - clamp(b, -wall.h / 2, wall.h / 2),
      dz = c - clamp(c, -0.4, 0.4);
    let distance = Math.hypot(dx, dy, dz),
      normal;
    if (distance >= ground.distance) continue;
    if (distance > 0) normal = [dx / distance, dy / distance, dz / distance];
    else {
      const X = Math.abs(a) - 3.5,
        Y = b - wall.h / 2,
        Z = Math.abs(c) - 0.4;
      distance = Math.max(X, Y, Z);
      normal =
        distance === Y ? [0, 1, 0] : distance === X ? [Math.sign(a) || 1, 0, 0] : [0, 0, Math.sign(c) || 1];
    }
    ground = { distance, n: normal, grip: 1 };
  }
  return ground;
}

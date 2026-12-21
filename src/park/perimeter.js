// The four cylinders meet in spherical corners. Distance is measured from
// the flat floor, so the same radius describes the surface and its plan view.
export const edge = { left: -256, right: 256, near: -80, far: 752 };
export const radius = 20;
export const lip = radius + 2;
const runOff = 10;
const left = edge.left + radius,
  right = edge.right - radius;
const near = edge.near + radius,
  far = edge.far - radius;

function offset(value, lo, hi) {
  return value - Math.max(lo, Math.min(hi, value));
}

export function radial(x, d) {
  return Math.hypot(offset(x, left, right), offset(d, near, far));
}

export function wallHeight(r) {
  return r >= radius ? lip : radius - Math.sqrt(radius * radius - r * r);
}

// Sweep the circular cross section by angle, including the vertical face
// which cannot be represented by a regular grid of terrain heights.
export function drawPerimeter(quad, flush) {
  function strip(x, d, a, X, D, b) {
    function point(x, d, angle, r, y) {
      return [x + r * Math.cos(angle), y, -d - r * Math.sin(angle)];
    }
    let u = point(x, d, a, 0, 0),
      v = point(X, D, b, 0, 0);
    for (let i = 1; i <= 33; i++) {
      const t = (Math.min(i, 32) * Math.PI) / 64;
      const r = radius * Math.sin(t),
        y = i === 33 ? lip : radius * (1 - Math.cos(t));
      const p = point(x, d, a, r, y),
        q = point(X, D, b, r, y);
      quad(u, p, q, v, i === 33 ? 'fff6d6' : i > 16 ? '222337' : '7a899d', 1);
      u = p;
      v = q;
    }
    // A rider who just clears the lip can land here and turn back.
    quad(u, point(x, d, a, radius + runOff, lip), point(X, D, b, radius + runOff, lip), v, '566279', 1);
  }
  const corners = [
    [right, far],
    [left, far],
    [left, near],
    [right, near],
  ];
  for (let i = 0; i < 4; i++) {
    const [x, d] = corners[i],
      [X, D] = corners[(i + 1) % 4];
    const a = (i * Math.PI) / 2,
      b = a + Math.PI / 2;
    for (let j = 0; j < 32; j++) strip(x, d, a + (j * Math.PI) / 64, x, d, a + ((j + 1) * Math.PI) / 64);
    strip(x, d, b, X, D, b);
    flush((x + X) / 2, lip / 2, (d + D) / 2, Math.hypot(x - X, d - D) / 2 + radius + lip);
  }
}

// The bike pivots around its centre of mass, 0.94 m above the contact
// patches. Its centre therefore follows a smaller concentric circle.
const pivot = 0.94;
const orbit = radius - pivot;

function velocity(p, vx, vd) {
  const s = Math.sin(p.heading),
    c = Math.cos(p.heading);
  p.speed = vx * s + vd * c;
  p.side = vx * c - vd * s;
  p.vx = vx;
}

// Give the existing tyre and steering solvers speeds in the tangent plane.
export function unfold(p) {
  const w = p.wallContact;
  if (!w) return;
  const s = Math.sin(p.heading),
    c = Math.cos(p.heading);
  const vx = p.speed * s + p.side * c,
    vd = p.speed * c - p.side * s;
  const change = (vx * w.x + vd * w.d) * (w.cos - 1) + p.vy * w.sin;
  velocity(p, vx + change * w.x, vd + change * w.d);
}

// Called after steering has advanced the bike in its local tangent plane.
// Project the trial motion onto the surface only when it would penetrate.
// Above the lip there is no constraint and the normal air solver takes over.
export function wallContact(p, dt, eject) {
  const w = p.wallContact;
  if (!w && !p.wallAir && !radial(p.x, p.d)) return false;
  // Vertical suspension is inactive over the wall. Discard stale axle
  // heights before it resumes, including after crossing the lip in flight.
  if (p.wallAir) p.prevF = p.prevR = p.prevFAxle = p.prevRAxle = null;
  p.wallContact = null;
  p.wallAir = false;
  const s = Math.sin(p.heading),
    c = Math.cos(p.heading);
  let vx = p.speed * s + p.side * c,
    vd = p.speed * c - p.side * s;
  if (w) {
    const along = vx * w.x + vd * w.d;
    const change = along * (w.cos - 1);
    p.x = p.worldX += dt * change * w.x;
    p.d += dt * change * w.d;
    vx += change * w.x;
    vd += change * w.d;
    p.vy = along * w.sin;
    velocity(p, vx, vd);
  }
  const dx = offset(p.x, left, right),
    dd = offset(p.d, near, far);
  if (!dx && !dd) return false;
  const r = Math.hypot(dx, dd);
  if (r > radius + 1e-6) return false; // outside, on the run-off deck
  const oldVy = p.vy;
  const vy = oldVy - 9.81 * dt;
  const y = p.alt + pivot + vy * dt;
  const down = Math.max(0, radius - y);
  const length = Math.hypot(r, down);
  if (y > lip || length < orbit - 1e-7) {
    p.wallAir = true;
    return false;
  }
  const x = dx / r,
    d = dd / r,
    sin = r / length,
    cos = down / length;
  const inward = (vx * x + vd * d) * sin - vy * cos;
  if (inward < -1e-6) {
    p.wallAir = true;
    return false;
  }
  const pitch = Math.asin(Math.max(-1, Math.min(1, (s * x + c * d) * sin)));
  if (!p.grounded && p.flipActive && p.body && Math.cos(p.pitch - pitch) < 0.45) {
    eject(p, Math.sign(p.side) || 1, Math.max(8, Math.abs(inward)));
    return true;
  }

  // Remove the normal velocity. For sustained rolling use the bisector
  // of successive normals, so the constraint does no work around a bend.
  const correction = length - orbit;
  p.x = p.worldX -= correction * sin * x;
  p.d -= correction * sin * d;
  p.alt = y + correction * cos - pivot;
  const dot = w ? (x * w.x + d * w.d) * sin * w.sin + cos * w.cos : 0;
  const impulse = inward / (1 + dot);
  vx -= impulse * (x * sin + (w ? w.x * w.sin : 0));
  vd -= impulse * (d * sin + (w ? w.d * w.sin : 0));
  p.vy = vy + impulse * (cos + (w ? w.cos : 0));
  velocity(p, vx, vd);
  p.wallContact = { x, d, sin, cos };
  p.normalAccel = (p.vy - oldVy) / dt;
  const load = Math.max(0, inward / dt / 9.81);
  p.patchF = p.frontLoad = 1157 * load;
  p.patchR = p.rearLoad = 1246 * load;
  p.frontTravel = p.rearTravel = 0;
  p.prevF = p.prevR = p.prevFAxle = p.prevRAxle = null;
  p.pitchRate = w ? (pitch - p.pitch) / dt : 0;
  p.pitch = pitch;
  p.grounded = true;
  p.airtime = 0;
  p.flipActive = p.jump = false;
  return true;
}

export function recoverOvershoot(p, car) {
  if (radial(p.x, p.d) < radius + runOff) return;
  const dx = (edge.left + edge.right) / 2 - p.x,
    dd = (edge.near + edge.far) / 2 - p.d;
  const distance = Math.hypot(dx, dd);
  const speed = Math.max(45, Math.hypot(p.speed, p.side));
  const vx = (dx * speed) / distance,
    vd = (dd * speed) / distance;
  // Push the rider and chassis together. Otherwise the sudden velocity
  // change tears the grip and saddle contacts apart on the next step.
  if (!car && p.body) {
    const s = Math.sin(p.heading),
      c = Math.cos(p.heading);
    const deltaX = vx - (p.speed * s + p.side * c);
    const deltaD = vd - (p.speed * c - p.side * s);
    for (const node of p.body.doll.points) {
      if (node.island) continue;
      node.vel[0] += deltaX;
      node.vel[2] -= deltaD;
    }
  }
  velocity(p, vx, vd);
  if (car) {
    car.VX = vx;
    car.v = vd;
  }
}

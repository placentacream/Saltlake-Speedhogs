import { clamp } from '../math.js';
import { sea } from './network.js';
import { landHeight } from './terrain.js';
import { vesselAt } from './sea-lanes.js';

export function launchBoat() {
  return {
    afloat: true,
    x: -896,
    d: 16,
    alt: sea,
    heading: 1.31,
    camera: 1.31,
    speed: 0,
    vx: 0,
    vd: 0,
    yaw: 0,
    pitch: 0,
    roll: 0,
  };
}

function rebound(b, nx, nd, depth, vx = 0, vd = 0) {
  b.x += nx * depth;
  b.d += nd * depth;
  const hit = Math.min(0, (b.vx - vx) * nx + (b.vd - vd) * nd);
  b.vx -= nx * hit * 1.16;
  b.vd -= nd * hit * 1.16;
}

// A rounded hull slides along another hull. Resolve velocity relative to
// the passing vessel so the launch can be nudged out of a ferry's way.
const sizes = { sail: [1.68, 3.68], speed: [1.34, 2.38], ferry: [3.36, 6.2], cargo: [7, 23.5] };
function marineTraffic(b, life, s, c) {
  for (const other of life.boats) {
    const q = vesselAt(other, life.clock);
    if (Math.abs(b.x - q.x) > 25 || Math.abs(b.d - q.d) > 25) continue;
    const h = Math.sin(q.heading),
      k = Math.cos(q.heading);
    const [beam, half] = sizes[other.kind],
      radius = 1.57 + beam * other.scale;
    const span = half * other.scale;
    for (let i = -1; i <= 1; i++) {
      const x = b.x + s * i * 2.2 - q.x,
        d = b.d + c * i * 2.2 - q.d;
      const u = clamp(x * h + d * k, -span, span);
      const dx = x - h * u,
        dd = d - k * u;
      if (dx * dx + dd * dd >= radius * radius) continue;
      const gap = Math.hypot(dx, dd) || 0.001;
      rebound(b, dx / gap, dd / gap, radius - gap, h * Math.abs(other.pace), k * Math.abs(other.pace));
    }
  }
}

function bed(map, x, d) {
  return landHeight(x, d, map.grade(x, d));
}
function shore(b, map, s, c) {
  for (let i = -1; i <= 1; i++) {
    const x = b.x + s * i * 2.35,
      d = b.d + c * i * 2.35;
    if (Math.abs(x + 600) < 26) {
      const dx = x + 600 - Math.sign(x + 600) * 13.7;
      const dd = d - clamp(Math.round(d / 515), -1, 1) * 515;
      // Concrete footings extend below the waterline.
      const u = dx - clamp(dx, -3.8, 3.8),
        v = dd - clamp(dd, -5, 5);
      const r = Math.hypot(u, v);
      if (r < 1.75 && r > 0) rebound(b, u / r, v / r, 1.75 - r);
    }
    const z = bed(map, x, d);
    if (z < sea - 0.84) continue;
    const gx = (bed(map, x - 0.6, d) - bed(map, x + 0.6, d)) / 1.2;
    const gd = (bed(map, x, d - 0.6) - bed(map, x, d + 0.6)) / 1.2;
    const slope = Math.hypot(gx, gd);
    if (slope > 0.0001) rebound(b, gx / slope, gd / slope, clamp((z - sea + 0.85) / slope, 0.04, 1));
  }
}

// Water drag acts on forward and lateral velocity separately. Steering
// banks the hull and turns the thrust vector without rotating momentum.
export function steerBoat(b, dt, input, map, life) {
  const h = Math.sin(b.heading),
    k = Math.cos(b.heading);
  const along = b.vx * h + b.vd * k,
    side = b.vx * k - b.vd * h;
  const throttle = input.padGas || Number(input.gas);
  const brake = input.padBrake || Number(input.backInput);
  const thrust = brake ? -(along > 1 ? 13 : 4.5) * brake : throttle * 10.5;
  const drive = thrust - (0.18 + Math.abs(along) * (along < 0 ? 0.065 : 0.008)) * along;
  b.yaw +=
    (input.turn * (0.78 + Math.min(1, Math.abs(along) / 8) * 0.66) * (along < -1 ? -1 : 1) - b.yaw) *
    (1 - Math.exp(-6.6 * dt));
  b.heading += b.yaw * dt;
  b.vx += (h * drive - k * side * 4.25) * dt;
  b.vd += (k * drive + h * side * 4.25) * dt;
  b.x += b.vx * dt;
  b.d += b.vd * dt;
  const s = Math.sin(b.heading),
    c = Math.cos(b.heading);
  marineTraffic(b, life, s, c);
  shore(b, map, s, c);
  b.speed = Math.hypot(b.vx, b.vd);
  const phase = life.clock * 2.8 + 0.09 * b.d + 0.08 * b.x;
  b.alt = sea + 0.08 * Math.sin(phase);
  b.pitch +=
    (clamp(0.008 * drive + 0.003 * along, -0.08, 0.16) + 0.013 * Math.cos(phase) - b.pitch) *
    (1 - Math.exp(-6 * dt));
  b.roll +=
    (-clamp(0.013 * b.yaw * along, -0.31, 0.31) + 0.023 * Math.sin(phase * 0.7) - b.roll) *
    (1 - Math.exp(-5 * dt));
  b.camera += (b.heading - b.camera) * (1 - Math.exp(-6 * dt));
}

export function boatCamera(b) {
  const dir = Math.sin(b.camera),
    forward = Math.cos(b.camera),
    boom = 10.2 + 0.07 * b.speed;
  return {
    x: b.x,
    d: b.d,
    baseY: sea,
    dir,
    forward,
    reverseView: forward < 0,
    eye: [b.x - dir * boom, sea + 4.8, -b.d + forward * boom],
    target: [b.x + 2 * dir, sea + 1.5, -b.d - 2 * forward],
    heightOffset: innerWidth < innerHeight ? -0.09 : -0.19,
    fov: (innerWidth < innerHeight ? 77 : 66) + b.speed * 0.18,
  };
}

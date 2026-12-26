import { refreshParkGround } from '../park/world.js';
import { blastSites, race, track, graphics } from '../state.js';
import { gl, program } from '../render/context.js';
import { box, ball, draw, mesh, tri } from '../render/mesh.js';
import { I, clamp, model, mul } from '../math.js';
import { pathPoint, pathAt } from '../world/path.js';
import { center } from '../world/terrain.js';
import { beachStart } from '../world/profiles.js';
import { City } from '../world/city.js';
import { carHeight } from '../render/car.js';
import { contactHeight, unbrokenGround } from '../physics/suspension.js';
import { gunDirection } from './weapons.js';
import { results } from './results.js';
import { detonate, puff } from './explosions.js';

const liveGrenades = [];
let nextThrow = 0,
  blastCountLoc,
  blastDataLoc;
export function remountDistance(d, offset) {
  const clear = (at) =>
    !blastSites.some((b) => b.radius && Math.hypot(at - b.d, center(at) + offset - b.x) < b.radius * 1.4 + 2);
  if (!blastSites.length || clear(d)) return d;
  for (let step = 4; step <= 96; step += 4) if (d >= step && clear(d - step)) return d - step;
  for (let step = 4; step <= 96; step += 4)
    if (d + step < track.length - 5 && clear(d + step)) return d + step;
  return d;
}
function clearBlasts() {
  for (const b of blastSites) for (const [g] of b.meshes) gl.deleteBuffer(g.b);
  const expired = blastSites.slice();
  blastSites.length = liveGrenades.length = nextThrow = 0;
  refreshParkGround(expired);
}
function craterEdge(a, p, wide) {
  const jag =
    0.19 * Math.sin(2 * a + p) +
    0.128 * Math.cos(3 * a - 2 * p) +
    0.073 * Math.sin(7 * a + p) +
    0.047 * Math.cos(13 * a + 3 * p);
  return 0.94 + (wide ? 0.44 : 1) * jag;
}
function blastSurface(x, d) {
  if (track.course?.city) return 5;
  if (track.course?.emerald && d >= beachStart) return 9;
  const side = Math.abs(x - center(d));
  if (track.course?.openGround || side < 5.9) return 4;
  if (track.course?.jungle || track.course?.emerald) return 8;
  return side < 9 ? 6 : 7;
}
function surfaceYield(x, d) {
  const blend = (a, b, t) => {
    t = clamp(t, 0, 1);
    return a + (b - a) * t * t * (3 - 2 * t);
  };
  const side = Math.abs(x - center(d));
  if (track.course?.city) {
    const j = Math.round(d / 150),
      cross = j >= 1 && j <= 25 ? Math.abs(d - 150 * j) - 8 : 99;
    return blend(0.76, 0.5, (Math.min(side - 6.22, cross) + 0.65) / 1.3);
  }
  if (track.course?.openGround) return 0.76;
  const soil = track.course?.emerald || track.course?.jungle ? 1.39 : blend(1.18, 1.46, (side - 8.1) / 1.8);
  const m = blend(0.76, soil, (side - 5.05) / 1.7);
  return track.course?.emerald ? blend(m, 1.62, (d - beachStart + 1) / 2) : m;
}
function groundCut(x, d, h) {
  let depth = 0,
    trench = 0,
    rim = 0;
  for (const b of blastSites) {
    if (
      !b.radius ||
      Math.abs(d - b.d) > 1.86 * b.radius ||
      Math.abs(x - b.x) > 1.86 * b.radius ||
      (track.course?.city && !b.airstrike && Math.abs(h - b.base) > 3)
    )
      continue;
    const dx = (x - b.x) / b.radius,
      dz = (d - b.d) / b.radius,
      p = b.phase,
      a = Math.atan2(dz, dx),
      q = Math.hypot(dx, dz) / craterEdge(a, p, b.wide);
    if (q >= 1.32) continue;
    const n = Math.sin(8 * dx + p) * Math.sin(6 * dz - p) + 0.45 * Math.cos(15 * dx + 12 * dz + p);
    const basin = Math.max(0, 1 - q * q);
    // A wide, nearly flat floor lets both wheels drop. Each charge adds
    // its own excavation, even where a grenade already broke the surface.
    if (b.wide) {
      const profile = 1 - clamp((q - 0.22) / 0.78, 0, 1);
      trench += b.depth * profile * profile * (3 - 2 * profile);
    } else
      depth = Math.max(
        depth,
        b.depth *
          (0.35 * b.soil + 0.65 * surfaceYield(x, d)) *
          basin *
          basin *
          (1 + 0.78 * (dx * Math.cos(p) + dz * Math.sin(p)) + 0.105 * n)
      );
    const material = blastSurface(x, d),
      hard = material === 4 || material === 5;
    const lip = Math.max(0, 1 - ((q - 0.89) / 0.25) ** 2) ** 2;
    const buckle = Math.max(0, 1 - ((q - 1.075) / 0.245) ** 2) ** 2;
    rim = Math.max(
      rim,
      Math.min(
        0.19,
        Math.min(4, b.depth) *
          (lip * 0.104 + buckle * (hard ? 0.055 : 0.085)) *
          (0.91 + 0.23 * n + 0.21 * Math.cos(a * 5 + p))
      )
    );
  }
  return h - depth - trench + rim;
}
function breachWall(x, d, y, radius, bike) {
  const hit = City.solidWall(x, d, y, radius, bike);
  if (!hit) return;
  for (const b of blastSites) {
    if (b.airstrike) continue;
    const dx = b.x - x,
      dd = b.d - d,
      dy = b.y - y,
      reach = b.size - radius;
    if (reach <= Math.abs(dy)) continue;
    const span = Math.sqrt(reach * reach - dy * dy),
      len = Math.hypot(dx, dd);
    if (len < span) return;
    if (len - span < hit.depth && len > 0)
      Object.assign(hit, { nx: dx / len, nd: dd / len, depth: len - span });
  }
  return hit;
}
function blastMeshes(b) {
  const bins = Array.from({ length: 16 }, () => []),
    pt = (x, y, d) => pathPoint([x, y, -d]);
  function face(a, c, h, j, k) {
    tri(bins[k], a, c, h);
    tri(bins[k], a, h, j);
  }
  if (b.radius) {
    const ring = [],
      segments = 80;
    for (let i = 0; i <= 20; i++) {
      const row = [];
      for (let j = 0; j < segments; j++) {
        const ang = (2 * Math.PI * j) / segments,
          noise = Math.sin(j * 81 + i * 39 + b.phase),
          dist =
            b.radius *
            craterEdge(ang, b.phase, b.wide) *
            (i === 20 ? 1.335 : (i ? i + 0.31 * noise : 0) / 15);
        const x = b.x + dist * Math.cos(ang),
          d = b.d + dist * Math.sin(ang);
        row.push(pt(x, contactHeight(x, d, b.base) + (i === 20 ? -0.025 : 0.008), d));
      }
      row.push(row[0]);
      ring.push(row);
    }
    for (let i = 0; i < 20; i++)
      for (let j = 0; j < segments; j++) {
        const k = i + 2 * Math.sin(j * 0.55 + b.phase) + 1.6 * Math.cos(j * 14.53 + i * 9.2);
        let shade = k < 6 ? 0 : k < 11 ? 1 : k < 14 ? 2 : 3;
        if (i >= 10 && i + 0.74 * (k - i) > 12.55) {
          const a = (2 * Math.PI * (j + 0.5)) / segments,
            s = (b.radius * craterEdge(a, b.phase, b.wide) * (i + 0.5)) / 15;
          shade = blastSurface(b.x + s * Math.cos(a), b.d + s * Math.sin(a));
        }
        face(ring[i][j], ring[i + 1][j], ring[i + 1][j + 1], ring[i][j + 1], shade);
      }
  }
  if (b.radius > 0.45) {
    let seed = (b.phase * 1e8) | 0;
    const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) | 0) >>> 0) / 4294967296;
    for (let cluster = 0; cluster < 24; cluster++) {
      const bearing = b.phase + ((cluster + rnd()) * Math.PI) / 12,
        scale = Math.min(1, b.radius / 4) * (0.48 + 0.65 * rnd());
      for (let chip = 0; chip < 6; chip++) {
        const a = bearing + (rnd() - 0.5) * 0.24,
          rho = b.radius * craterEdge(a, b.phase, b.wide) * (0.77 + rnd() * (chip ? 0.54 : 0.22));
        const x = b.x + rho * Math.cos(a),
          d = b.d + rho * Math.sin(a),
          y = contactHeight(x, d, b.base);
        if (y < b.base - 0.65 || Math.abs(y - b.base) > 2) continue;
        const mat = blastSurface(x, d),
          tone = mat === 4 ? 10 : mat === 5 ? 12 : 14;
        const rad = scale * (chip === 0 ? 0.23 + 0.19 * rnd() : 0.05 + 0.14 * rnd()),
          tilt = a + rnd() * 2,
          hard = mat < 6;
        const top = [],
          foot = [],
          count = 4 + Math.floor(rnd() * 3);
        const cap = pt(x, y + rad * (hard ? 0.57 : 0.83), d);
        for (let n = 0; n < count; n++) {
          const ang = tilt + (6.283185 * (n + 0.23 * rnd())) / count,
            len = rad * (0.72 + 0.48 * rnd()),
            dx = len * Math.cos(ang),
            dd = len * Math.sin(ang);
          foot.push(pt(x + dx, y - rad * 0.45, d + dd));
          const height = rad * (0.35 + 0.16 * rnd() + 0.31 * Math.cos(ang - tilt));
          top.push(pt(x + 0.81 * dx, y + height, d + 0.81 * dd));
        }
        for (let n = 0; n < count; n++) {
          const m = (n + 1) % count;
          face(foot[n], foot[m], top[m], top[n], tone);
          tri(bins[rnd() < 0.78 ? tone + 1 : tone], cap, top[n], top[m]);
        }
      }
    }
  }
  if (!b.airstrike && track.course?.city && Math.abs(b.x) + b.size > 7) {
    function inside(i, j) {
      const a = (i * Math.PI) / 28,
        t = (j * Math.PI) / 26,
        l = b.size * 0.996;
      return [
        b.x + l * Math.sin(a) * Math.cos(t),
        b.y + l * Math.cos(a),
        b.d + l * Math.sin(a) * Math.sin(t),
      ];
    }
    for (let i = 0; i < 28; i++)
      for (let j = 0; j < 52; j++) {
        const [x, y, d] = inside(i + 0.5, j + 0.5);
        if (
          y < b.base - 0.1 ||
          City.collapsingAt(x, d) ||
          !City.solidWall(x, d, y, 0.15) ||
          blastSites.some((o) => o !== b && Math.hypot(x - o.x, y - o.y, d - o.d) < o.size - 0.04)
        )
          continue;
        face(
          pt(...inside(i, j)),
          pt(...inside(i + 1, j)),
          pt(...inside(i + 1, j + 1)),
          pt(...inside(i, j + 1)),
          Math.sin(i * 17 + j * 55) > 0.6 ? 3 : 0
        );
      }
  }
  for (const [g] of b.meshes) gl.deleteBuffer(g.b);
  b.meshes = bins.flatMap((v, i) =>
    v.length
      ? [
          [
            mesh(v),
            [
              '28292b',
              '424343',
              '60646a',
              '545557',
              '383e45',
              '818b98',
              '8d8068',
              'a79771',
              '647a43',
              'd5aa69',
              '26272b',
              '53565b',
              '737273',
              'a5a9ae',
              '4c5056',
              '85898f',
            ][i],
          ],
        ]
      : []
  );
  graphics.bound = null;
}
function scar(x, y, d, power, wide = false, airstrike = false) {
  if (!Number.isFinite(x + y + d) || race.mode !== 'race') return;
  const base = unbrokenGround(x, d, airstrike ? -Infinity : y),
    size = airstrike ? 24 : wide ? 10 : Math.min(5.6, power * 0.37);
  // Inside a pit a timed charge can burst before reaching the new bottom.
  // Only height above the intact surface attenuates that downward cut.
  const gap = wide ? Math.max(0, y - base) : Math.abs(y - base);
  const radius = Math.sqrt(Math.max(0, size * size - (0.78 * gap) ** 2));
  if (!radius && !track.course?.city) return;
  const soil = surfaceYield(x, d),
    depth = wide ? radius * 0.56 : radius * 0.26;
  let b;
  // Reuse the mesh and shader slot on repeat hits. Keep distinct holes
  // when a throw lands further along the trench or on another level.
  if (wide && radius > 8)
    b = blastSites.find(
      (site) =>
        site.wide &&
        Math.abs(site.radius - radius) < 1 &&
        Math.hypot(site.x - x, site.d - d) < 1.25 &&
        Math.abs(site.base - base) < 2
    );
  if (b) {
    blastSites.splice(blastSites.indexOf(b), 1);
    b.depth += depth;
  } else
    b = {
      x,
      y,
      d,
      base,
      size,
      radius,
      wide,
      park: !!race.park,
      airstrike,
      phase: Math.random() * 6.283185,
      depth,
      soil,
      meshes: [],
    };
  const old = blastSites.length >= 24 ? blastSites.shift() : null;
  if (old) for (const [g] of old.meshes) gl.deleteBuffer(g.b);
  blastSites.push(b);
  if (b.park) {
    refreshParkGround([b, old]);
    return b;
  }
  const overlaps = (a, c) => Math.hypot(a.x - c.x, a.d - c.d) < 1.9 * (a.size + c.size);
  for (const a of blastSites) if (overlaps(a, b) || (old && overlaps(a, old))) blastMeshes(a);
  return b;
}
function cutScene(on) {
  if (!blastSites.length) return;
  blastCountLoc ??= gl.getUniformLocation(program, 'cutCount');
  blastDataLoc ??= gl.getUniformLocation(program, 'cuts[0]');
  const data = [];
  if (on)
    for (const b of blastSites)
      if (Math.abs(b.d - race.p.d) < 360)
        data.push(
          ...pathPoint([b.x, b.y, -b.d]),
          track.course?.city && !b.airstrike ? b.size : -b.size,
          b.base,
          b.radius,
          b.wide ? -b.phase : b.phase,
          track.path3 ? pathAt(b.d).h : 0
        );
  gl.uniform1i(blastCountLoc, ((on === 2 ? -1 : 1) * data.length) / 8);
  if (data.length) gl.uniform4fv(blastDataLoc, new Float32Array(data));
}
function drawBlastSites() {
  const cull = gl.isEnabled(gl.CULL_FACE);
  if (blastSites.length) {
    gl.disable(gl.CULL_FACE);
    cutScene(2);
    for (const b of blastSites)
      if (Math.abs(b.d - race.p.d) < 350) for (const [g, col] of b.meshes) draw(g, I, col);
    cutScene(false);
    if (cull) gl.enable(gl.CULL_FACE);
  }
  for (const g of liveGrenades) {
    const m = mul(model(g.x, g.y, -g.d), g.rot);
    if (g.dynamite) {
      for (const x of [-0.077, 0.077]) {
        box(m, 'db3925', x, 0, 0, 0.14, 0.39, 0.14);
        box(m, 'f6c688', x, 0.197, 0, 0.119, 0.016, 0.119);
      }
      for (const h of [-0.105, 0.105]) box(m, '32282b', 0, h, 0, 0.31, 0.058, 0.16);
      box(m, 'daa15d', 0, 0.239, 0, 0.031, 0.1, 0.031);
      puff(m, Math.sin(g.fuse * 32) > 0 ? 'ff5816' : 'ffda67', 0, 0.29, 0, 0.092, 0.092, 0.092);
      continue;
    }
    ball(m, '677632', 0, 0, 0, 0.15, 0.16, 0.15);
    box(m, '20251c', 0, 0.145, 0, 0.105, 0.085, 0.105);
    box(m, '404632', 0.115, 0.08, 0, 0.044, 0.21, 0.066, 0, 0.32);
    ball(m, 'fff0a2', 0, 0.195, 0, 0.049, 0.049, 0.049);
    if (Math.sin(g.fuse * 26) > 0) puff(m, 'ff8c24', 0, 0.21, 0, 0.09, 0.09, 0.09);
  }
}
function grenadeContact(g, x, y, z, depth, bounce, grip, vx = 0, vy = 0, vz = 0) {
  const radius = 0.15;
  g.x += x * depth;
  g.y += y * depth;
  g.d -= z * depth;
  const ax = g.vx - vx,
    ay = g.vy - vy,
    az = -g.vd - vz,
    normal = ax * x + ay * y + az * z;
  if (normal >= 0) return;
  const impulse = -normal * (1 + (bounce * -normal) / (1 - normal));
  const sx = ax - normal * x - radius * (g.wy * z - g.wz * y),
    sy = ay - normal * y - radius * (g.wz * x - g.wx * z),
    sz = az - normal * z - radius * (g.wx * y - g.wy * x);
  const f = Math.min(1 / 3.5, (grip * impulse) / Math.max(1e-8, Math.hypot(sx, sy, sz)));
  g.vx += impulse * x - f * sx;
  g.vy += impulse * y - f * sy;
  g.vd -= impulse * z - f * sz;
  const torque = (2.5 * f) / radius;
  g.wx += torque * (y * sz - z * sy);
  g.wy += torque * (z * sx - x * sz);
  g.wz += torque * (x * sy - y * sx);
}
function grenadeSpin(g, t) {
  const speed = Math.hypot(g.wx, g.wy, g.wz);
  if (speed < 0.00001) return;
  const x = g.wx / speed,
    y = g.wy / speed,
    z = g.wz / speed,
    c = Math.cos(speed * t),
    s = Math.sin(speed * t);
  for (let i = 0; i < 12; i += 4) {
    const a = g.rot[i],
      b = g.rot[i + 1],
      h = g.rot[i + 2],
      q = (1 - c) * (a * x + b * y + h * z);
    g.rot[i] = a * c + s * (y * h - z * b) + q * x;
    g.rot[i + 1] = b * c + s * (z * a - x * h) + q * y;
    g.rot[i + 2] = h * c + s * (x * b - y * a) + q * z;
  }
}
function grenadeCar(g, car) {
  const dx = g.x - car.X,
    dd = g.d - car.d;
  if (Math.abs(dx) > 3 || Math.abs(dd) > 3) return;
  const c = Math.cos(car.az || 0),
    s = Math.sin(car.az || 0),
    localX = c * dx - s * dd,
    localD = s * dx + c * dd,
    localY = g.y - carHeight(car) - 0.83;
  const x = localX - clamp(localX, -1, 1),
    d = localD - clamp(localD, -2.14, 2.14),
    y = localY - clamp(localY, -0.8, 0.8),
    l = Math.hypot(x, d, y);
  if (l >= 0.15 || l < 1e-7) return;
  grenadeContact(
    g,
    (x * c + d * s) / l,
    y / l,
    (x * s - d * c) / l,
    0.15 - l,
    0.47,
    0.36,
    car.VX || 0,
    car.vy || 0,
    -car.v || 0
  );
}
function tossGrenade() {
  if (
    race.mode !== 'race' ||
    race.driven ||
    race.foot?.fall ||
    (!race.foot && race.wreck) ||
    race.elapsed < nextThrow ||
    race.finishRun
  )
    return;
  const p = race.p,
    f = race.foot,
    h = f ? (f.heading ?? f.angle ?? p.camera) : p.heading,
    si = Math.sin(h),
    co = Math.cos(h);
  const ray = p.gun || p.grenade ? gunDirection() : null,
    dx = ray ? ray[0] : si,
    dd = ray ? -ray[2] : co;
  liveGrenades.push({
    dynamite: !!p.dynamite,
    x: (f ? f.x : (p.worldX ?? p.x + center(p.d))) + 0.65 * dx,
    y: (f ? f.y : p.alt) + 1.44,
    d: (f || p).d + 0.65 * dd,
    vx: (f ? f.vx || 0 : p.speed * si + p.side * co) + dx * 19,
    vd: (f ? f.vd || 0 : p.speed * co - p.side * si) + dd * 19,
    vy: (f ? f.vy || 0 : p.vy || 0) + 5.2 + (ray ? ray[1] * 19 : 0),
    rot: model(0, 0, 0),
    wx: -11 * co,
    wy: 3,
    wz: -11 * si,
    fuse: 1.65,
  });
  nextThrow = race.elapsed + 0.58;
}
function grenadeStep(dt) {
  for (let i = liveGrenades.length - 1; i >= 0; i--) {
    const g = liveGrenades[i];
    g.fuse -= dt;
    const steps = Math.max(1, Math.ceil((Math.hypot(g.vx, g.vd, g.vy) * dt) / 0.12)),
      t = dt / steps;
    for (let k = 0; k < steps; k++) {
      g.vy -= 9.81 * t;
      g.x += g.vx * t;
      g.y += g.vy * t;
      g.d += g.vd * t;
      if (track.course?.city) {
        const wall = City.wall(g.x, g.d, g.y, 0.15);
        if (wall) grenadeContact(g, wall.nx, 0, -wall.nd, wall.depth, 0.51, 0.42);
      }
      for (const car of race.traffic) grenadeCar(g, car);
      const height = contactHeight(g.x, g.d, g.y);
      if (g.y - height < 0.155) {
        const h = (x, d) => contactHeight(g.x + x, g.d + d, g.y),
          nx = (h(-0.09, 0) - h(0.09, 0)) / 0.18,
          nz = (h(0, 0.09) - h(0, -0.09)) / 0.18;
        const inv = 1 / Math.hypot(nx, 1, nz),
          depth = 0.15 - (g.y - height) * inv,
          hard = blastSurface(g.x, g.d) <= 5;
        if (depth > 0) {
          grenadeContact(g, nx * inv, inv, nz * inv, depth, hard ? 0.45 : 0.21, hard ? 0.5 : 0.79);
          const damp = Math.exp(-t * (hard ? 0.45 : 2.6));
          g.wx *= damp;
          g.wy *= damp;
          g.wz *= damp;
        }
      }
      grenadeSpin(g, t);
    }
    if (g.fuse <= 0) {
      liveGrenades.splice(i, 1);
      detonate({
        grenade: true,
        dynamite: g.dynamite,
        aircraft: true,
        blastOwner: results.self,
        x: g.x,
        y: g.y,
        d: g.d,
      });
    }
  }
}

export {
  blastSites,
  blastSurface,
  craterEdge,
  groundCut,
  clearBlasts,
  breachWall,
  scar,
  cutScene,
  drawBlastSites,
  tossGrenade,
  grenadeStep,
};

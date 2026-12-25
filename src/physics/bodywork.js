import { gl } from '../render/context.js';
import { PI, clamp, model, mul } from '../math.js';
import { box, cube, cyl, draw } from '../render/mesh.js';
import { controller, graphics, race } from '../state.js';
import { diag, physicsBreakdown } from './metrics.js';

import { bike } from '../render/bike.js';
import { carFrame, carVy, fittings, styleOf } from '../render/car.js';
import { repairCost, results } from '../race/results.js';

const carColors = ['c4cbd2', '496978', 'a5463a', 'f4e6cc', '678c76', '2c3b4e'];

function lattice() {
  let points = [];
  for (let z = 0; z < 9; z++)
    for (let y = 0; y < 4; y++)
      for (let x = 0; x < 5; x++) {
        let i = points.length,
          n = {
            pos: [x * 0.5 - 1, y * 0.45 + 0.15, z * 0.525 - 2.1],
            d: [0, 0, 0],
            v: [0, 0, 0],
            rest: [0, 0, 0],
            links: [],
          };
        points.push(n);
        for (let j of [x ? i - 1 : -1, y ? i - 5 : -1, z ? i - 20 : -1])
          if (j >= 0) {
            points[j].links.push(n);
            n.links.push(points[j]);
          }
      }
  return { points, panels: [], time: 0, rev: 0, maxOffset: 0 };
}
function dent(t, dx, dz, y, nx, nz, ny, j, closing = 0, by = null) {
  if (j < 680 || ![dx, dz, y, nx, nz, ny, j].every(Number.isFinite)) return;
  let body = (t.shell ??= lattice()),
    c = Math.cos(t.az),
    s = Math.sin(t.az),
    sign = t.targetV < 0 ? -1 : 1;
  let x = clamp(sign * (dx * c - dz * s), -1, 1),
    z = clamp(-sign * (dx * s + dz * c), -2, 2);
  let force = [sign * (nx * c - nz * s), ny, -sign * (nx * s + nz * c)];
  panelImpact(t, x, y, z, [nx, ny, -nz], j * clamp(0.67 + j / 28000, 0.67, 1));
  let severity = clamp((j - 680) / 9200, 0, 1.3);
  for (let n of body.points) {
    let dist = (n.pos[0] - x) ** 2 + (n.pos[1] - y) ** 2 + (n.pos[2] - z) ** 2;
    let scale = 0.25 + severity * 0.48,
      core = Math.exp(-dist / scale),
      rim = Math.exp(-dist / (scale * 2.1));
    let w = 1.26 * core - 0.26 * rim;
    for (let k = 0; k < 3; k++) {
      let fold = k === 1 && Math.abs(ny) < 0.5 ? 0.18 * Math.sin(9 * n.pos[1] + 3 * x + 2 * z) * core : 0;
      let delta = (force[k] * w + fold) * severity;
      // Softer front/rear rails buckle around a stiffer passenger cell.
      const end = clamp((Math.abs(n.pos[2]) - 0.75) / 1.1, 0, 1);
      const crush = clamp((j - 1100) / 8700, 0, 1);
      const yieldFactor = k === 2 ? 0.32 + 0.56 * end : k === 0 ? 0.46 + 0.17 * end : 0.31;
      const inward = -Math.sign(n.pos[2]) * force[2];
      const buckle =
        k === 1 && inward > 0
          ? 0.18 * crush * end * inward * Math.exp(-dist / 1.45) * Math.sin(n.pos[2] * 5.3)
          : 0;
      const limit = k === 2 ? 0.26 + 0.55 * end : k === 0 ? 0.49 : 0.36;
      const old = n.rest[k];
      n.rest[k] = clamp(old + delta * yieldFactor + buckle, -limit, limit);
      n.v[k] += clamp((n.rest[k] - old) * 8, -4, 4);
    }
  }
  body.time = 1.3;
  const dv = j / t.mass;
  const prior = t.damage;
  t.damage = Math.min(1, t.damage + severity * 0.092 + Math.min(0.65, dv * dv * 0.00056));
  const owner = by || (t === race.driven ? results.self : null);
  repairCost(t, owner, t.damage - prior);
  // Use normal closing speed for ignition and the car's own change of speed for ejection.
  if (!t.exploded && !t.tumble && dv >= 12) {
    if (closing >= 50 && dv >= 23 && force[2] > 0.9 && z < -1.35 && Math.abs(x) < 0.8) {
      t.ignite = true;
      t.blastOwner = owner;
    }
    if (!t.impact || dv > t.impact.dv) t.impact = { dv, nx, nz, y, side: force[0], front: force[2] };
  }
  t.rollV += sign * (nx * c - nz * s) * j * 0.00025;
  t.diveV += sign * (nx * s + nz * c) * j * 0.00012;
}
function flex(t, dt) {
  let body = t.shell;
  if (!body || body.time <= 0) return;
  body.time -= dt;
  body.rev++;
  for (let n of body.points)
    for (let k = 0; k < 3; k++) {
      let f = 430 * (n.rest[k] - n.d[k]) - 31 * n.v[k];
      for (let b of n.links) f += 59 * (b.d[k] - n.d[k]);
      n.v[k] += dt * f;
    }
  let maxOffset = 0;
  for (let n of body.points)
    for (let k = 0; k < 3; k++) {
      n.d[k] += dt * n.v[k];
      maxOffset = Math.max(maxOffset, Math.abs(n.d[k]));
    }
  body.maxOffset = maxOffset;
}
function deform(body, p, out = p.slice()) {
  if (!p.every(Number.isFinite)) return p.slice();
  let X = clamp((p[0] + 1) * 2, 0, 3.9999),
    Y = clamp((p[1] - 0.15) / 0.45, 0, 2.9999),
    Z = clamp((p[2] + 2.1) / 0.525, 0, 7.9999);
  let i = Math.floor(X),
    j = Math.floor(Y),
    k = Math.floor(Z);
  out[0] = p[0];
  out[1] = p[1];
  out[2] = p[2];
  X -= i;
  Y -= j;
  Z -= k;
  for (let a = 0; a < 2; a++)
    for (let b = 0; b < 2; b++)
      for (let c = 0; c < 2; c++) {
        let node = body.points[i + a + 5 * (j + b) + 20 * (k + c)],
          w = (a ? X : 1 - X) * (b ? Y : 1 - Y) * (c ? Z : 1 - Z);
        for (let l = 0; l < 3; l++) out[l] += node.d[l] * w;
      }
  if (body.dimples)
    for (let d of body.dimples) {
      let r2 = (p[0] - d.origin[0]) ** 2 + (p[1] - d.origin[1]) ** 2 + (p[2] - d.origin[2]) ** 2;
      let amount = d.depth * (1.18 * Math.exp(-r2 / 0.044) - 0.18 * Math.exp(-r2 / 0.14));
      for (let k = 0; k < 3; k++) out[k] += amount * d.dir[k];
    }
  return out;
}
function skin(t, m, col, x, y, z, w, h, l) {
  if (!t.shell) {
    box(m, col, x, y, z, w, h, l);
    return;
  }
  let body = t.shell,
    g = body.panels[t.panelIndex++] ?? null;
  if (!g) {
    g = { b: gl.createBuffer(), rev: -1 };
    body.panels[t.panelIndex - 1] = g;
  }
  if (g.rev !== body.rev) {
    let size = [w, h, l],
      step = body.dimples ? 0.14 : 0.31,
      counts = size.map((v) => Math.ceil(v / step));
    let [A, B, C] = counts,
      needed = 72 * (A * B + A * C + B * C);
    if (g.data?.length !== needed) g.data = new Float32Array(needed);
    let data = g.data,
      at = 0;
    function face(a, b, c) {
      let x = b[0] - a[0],
        y = b[1] - a[1],
        z = b[2] - a[2],
        u = c[0] - a[0],
        v = c[1] - a[1],
        w = c[2] - a[2];
      let nx = y * w - z * v,
        ny = z * u - x * w,
        nz = x * v - y * u,
        len = Math.hypot(nx, ny, nz) || 1;
      nx /= len;
      ny /= len;
      nz /= len;
      for (let i = 0; i < 3; i++) {
        let p = i === 0 ? a : i === 1 ? b : c;
        data[at++] = p[0];
        data[at++] = p[1];
        data[at++] = p[2];
        data[at++] = nx;
        data[at++] = ny;
        data[at++] = nz;
      }
    }
    for (let axis = 0; axis < 3; axis++)
      for (let sign of [-1, 1]) {
        let u = (axis + 1) % 3,
          v = (axis + 2) % 3,
          U = Math.ceil(size[u] / (body.dimples ? 0.14 : 0.31)),
          V = Math.ceil(size[v] / (body.dimples ? 0.14 : 0.31));
        function point(i, j) {
          let p = [x, y, z];
          p[axis] += sign * 0.5 * size[axis];
          p[u] += (i / U - 0.5) * size[u];
          p[v] += (j / V - 0.5) * size[v] * sign;
          return deform(body, p);
        }
        let row = [],
          next = [];
        for (let j = 0; j <= V; j++) row[j] = point(0, j);
        for (let i = 0; i < U; i++) {
          for (let j = 0; j <= V; j++) next[j] = point(i + 1, j);
          for (let j = 0; j < V; j++) {
            face(row[j], next[j], next[j + 1]);
            face(row[j], next[j + 1], row[j + 1]);
          }
          let tmp = row;
          row = next;
          next = tmp;
        }
      }
    gl.bindBuffer(gl.ARRAY_BUFFER, g.b);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
    graphics.bound = null;
    g.n = data.length / 6;
    g.rev = body.rev;
  }
  draw(g, m, col);
}
const loose = { debris: [] };
function scatter(parts, owner, v, w, mass) {
  if (!parts?.length) return;
  let x = 0,
    y = 0,
    z = 0;
  for (let a of parts) {
    x += a.m[12];
    y += a.m[13];
    z += a.m[14];
  }
  x /= parts.length;
  y /= parts.length;
  z /= parts.length;
  for (let a of parts) a.m = mul(model(-x, -y, -z), a.m);
  loose.debris.push({
    name: 'fragment',
    parts,
    owner,
    mass,
    x,
    y,
    z,
    vx: v[0],
    vy: v[1],
    vz: v[2],
    spin: w[0],
    yawRate: w[1],
    roll: w[2],
    rx: 0,
    ry: 0,
    rz: 0,
    bounce: 0.19,
    age: 0,
  });
}

function hinge(t, i, a) {
  let panels = styleOf(t).parts;
  let [, x, y, z, w, h, l] = panels[i],
    hood = i === 4;
  let pivot = hood ? z + l / 2 : z - l / 2;
  return mul(
    model(x, y, pivot, 1, 1, 1, hood ? 0 : Math.sign(x) * a, 0, hood ? a : 0),
    model(-x, -y, -pivot)
  );
}
function breakPanel(...a) {
  if (!diag.active) return breakPanelRaw(...a);
  const t = performance.now();
  try {
    return breakPanelRaw(...a);
  } finally {
    physicsBreakdown.breakPanel = (physicsBreakdown.breakPanel || 0) + performance.now() - t;
    diag.calls.breakPanel = (diag.calls.breakPanel || 0) + 1;
  }
}
function breakPanelRaw(t, i, b) {
  let { parts: panels, angles: deck } = styleOf(t);
  let [col, x, y, z, w, h, l] = panels[i],
    { mass, type } = fittings.get(i);
  let frame = carFrame(t),
    base = b.rot ? mul(frame, b.rot) : deck.has(i) ? mul(frame, deck.get(i)) : frame;
  let pos = t.shell ? deform(t.shell, [x, y, z]) : [x, y, z];
  let [nx, ny, nz] = b.normal;
  let impulse = b.shotImpulse
    ? Math.min(b.shotImpulse, mass * 22)
    : Math.min((b.load * mass) / t.mass, Math.sqrt(2 * mass * b.work));
  let omega = b.rate || 0;
  let count = type === 'glass' ? 8 : 1;
  for (let k = 0; k < count; k++) {
    let dx = count === 1 ? 0 : (((k % 4) - 1.5) * w) / 4,
      dy = count === 1 ? 0 : ((Math.floor(k / 4) - 0.5) * h) / 2;
    let m = mul(
      base,
      model(pos[0] + dx, pos[1] + dy, pos[2], count === 1 ? w : w * 0.24, count === 1 ? h : h * 0.48, l)
    );
    let armX = m[12] - t.X,
      armZ = m[14] + t.d;
    let spin = type === 'hood' ? omega : 0,
      yaw = type === 'door' ? Math.sign(x) * omega : 0;
    let v = [
      t.VX - t.spin * armZ + (nx * impulse) / mass + yaw * l * 0.5 + (dx * impulse) / mass,
      carVy(t) + (ny * impulse) / mass + spin * l * 0.5 + (dy * impulse) / mass,
      -t.v + t.spin * armX + (nz * impulse) / mass,
    ];
    scatter(
      [{ g: cube, m, col: col || t.color }],
      t,
      v,
      [spin + b.torqueX, -t.spin + yaw + b.torqueY, b.torqueZ],
      mass / count
    );
  }
  t.mass -= mass;
  t.VX -= (nx * impulse) / t.mass;
  t.v += (nz * impulse) / t.mass;
  b.gone = true;
  t.liveBounds = null;
}
function wheelKey(x, z) {
  return (x > 0 ? 2 : 0) + (z > 0 ? 1 : 0);
}
function hubHeight(t, k) {
  return 0.39 + (t.support?.[k].travel || 0);
}
function wheelDamage(t, x, y, z, N, j) {
  for (let side of [-1, 1])
    for (let end of [-1, 1]) {
      let k = wheelKey(side, end);
      if (t.missing?.[k]) continue;
      const hub = hubHeight(t, k);
      let gap = Math.hypot(
        Math.max(0, Math.abs(x - 0.89 * side) - 0.125),
        Math.max(0, Math.hypot(y - hub, z - end * 1.23) - 0.39)
      );
      let load = j * Math.exp((-gap * gap) / 0.23);
      if (load < 100) continue;
      t.hubs ??= [0, 0, 0, 0];
      t.hubs[k] += (load * load) / (2 * t.mass);
      if (t.hubs[k] < 22000) continue;
      t.missing ??= {};
      t.missing[k] = true;
      let m = mul(carFrame(t), model(0.89 * side, hub, end * 1.23));
      let parts = [
        { g: cyl, col: '222428', m: mul(m, model(0, 0, 0, 0.39, 0.25, 0.39, 0, PI / 2)) },
        { g: cyl, col: 'a2a5a4', m: mul(m, model(0, 0, 0, 0.23, 0.26, 0.23, 0, PI / 2)) },
      ];
      let dv = load / t.mass,
        omega = -(t.v * Math.cos(t.az) + t.VX * Math.sin(t.az)) / 0.39;
      scatter(
        parts,
        t,
        [
          t.VX - t.spin * (m[14] + t.d) + N[0] * dv,
          carVy(t) + N[1] * dv,
          -t.v + t.spin * (m[12] - t.X) + N[2] * dv,
        ],
        [omega * Math.cos(t.az), -t.spin, omega * Math.sin(t.az)],
        19
      );
      t.mass -= 19;
      t.inertia -= 19 * (0.89 ** 2 + 1.23 ** 2);
      t.VX -= (19 * N[0] * dv) / t.mass;
      t.v += (19 * N[2] * dv) / t.mass;
    }
}
function panelImpact(t, x, y, z, N, j) {
  let { parts: panels, angles: deck } = styleOf(t);
  wheelDamage(t, x, y, z, N, j);
  t.mounts ??= {};
  for (let [i, { mass, strength, type }] of fittings) {
    let [, cx, cy, cz, w, h, l] = panels[i],
      dx = x - cx,
      dy = y - cy,
      dz = z - cz;
    let dist = Math.hypot(
      Math.max(0, Math.abs(dx) - w / 2),
      Math.max(0, Math.abs(dy) - h / 2),
      Math.max(0, Math.abs(dz) - l / 2)
    );
    let J = j * Math.exp((-dist * dist) / (type === 'glass' ? 0.62 : 0.34));
    if (J < 100) continue;
    let b = (t.mounts[i] ??= { work: 0, rate: 0, angle: 0 });
    if (b.gone) continue;
    b.normal = N;
    b.load = J;
    b.work += (J * J) / (2 * t.mass);
    let inertia = (mass * (w * w + h * h + l * l)) / 12;
    let scale = (J * mass) / t.mass / inertia;
    let frame = carFrame(t);
    let arm = [0, 1, 2].map(
      (k) =>
        frame[k] * clamp(dx, -w / 2, w / 2) +
        frame[4 + k] * clamp(dy, -h / 2, h / 2) +
        frame[8 + k] * clamp(dz, -l / 2, l / 2)
    );
    let [ax, ay, az] = arm;
    b.torqueX = (ay * N[2] - az * N[1]) * scale;
    b.torqueY = (az * N[0] - ax * N[2]) * scale;
    b.torqueZ = (ax * N[1] - ay * N[0]) * scale;
    let ratio = b.work / ((strength * strength) / (2 * 1450));
    if ((type === 'door' || type === 'hood') && ratio > 0.16) {
      b.rate += ((J / t.mass) * 3) / l;
      b.open = true;
    }
    if (ratio >= 1) breakPanel(t, i, b);
  }
}
function movingPanels(t, dt) {
  if (!t.mounts) return;
  let { parts: panels, angles: deck } = styleOf(t);
  for (let [i, f] of fittings) {
    let b = t.mounts[i];
    if (!b?.open || b.gone) continue;
    let l = panels[i][6],
      hood = f.type === 'hood';
    let airflow = 0.5 * 1.2 * t.v * t.v * panels[i][4] * panels[i][5] * Math.sin(b.angle);
    let torque = hood ? airflow - 9.81 * f.mass * Math.cos(b.angle) : -airflow;
    b.rate += dt * ((1.5 * torque) / (f.mass * l) - 2 * b.rate);
    b.angle += b.rate * dt;
    if (b.angle < 0) {
      b.angle = 0;
      b.rate = Math.max(0, -0.2 * b.rate);
    }
    if (b.angle > 1.42) {
      b.work += (f.mass * l * l * b.rate * b.rate) / 6;
      b.angle = 1.42;
      b.rate *= -0.25;
    }
    b.rot = hinge(t, i, b.angle);
    t.liveBounds = null;
    if (b.work > (f.strength * f.strength) / 2900) breakPanel(t, i, b);
  }
}
function buckle(r, z, j, side) {
  if (j < 160) return;
  const damage = (r.crush ??= {}),
    key = z < 0 ? 'fork' : 'swingarm';
  const work = clamp((j - 160) / 2450, 0, 1) ** 1.5;
  damage[key] = clamp((damage[key] || 0) + work, 0, 1);
  damage[key + 'X'] = clamp((damage[key + 'X'] || 0) + work * side, -0.8, 0.8);
}
function bikeImpact(...a) {
  if (!diag.active) return bikeImpactRaw(...a);
  const t = performance.now();
  try {
    return bikeImpactRaw(...a);
  } finally {
    physicsBreakdown.bikeImpact = (physicsBreakdown.bikeImpact || 0) + performance.now() - t;
    diag.calls.bikeImpact = (diag.calls.bikeImpact || 0) + 1;
  }
}
function bikeImpactRaw(x, y, z, j, nx, ny, nz) {
  if (Math.abs(j) > 220)
    controller.padImpact = Math.max(controller.padImpact, clamp((Math.abs(j) - 220) / 1580, 0, 1));
  buckle(race.p, z, j, nx * Math.cos(race.p.heading) - nz * Math.sin(race.p.heading));
  race.p.mountWork ??= {};
  race.p.lost ??= {};
  let pieces;
  for (let [name, cx, cy, cz, mass, limit] of [
    ['plate', 0, 0.76, 1.1, 0.6, 680],
    ['lamp', 0, 0.97, -0.78, 0.95, 990],
    ['shield', 0.39, 0.44, 0.58, 0.65, 820],
    ['coverL', -0.244, 0.77, 0.14, 1.15, 1340],
    ['coverR', 0.244, 0.77, 0.14, 1.15, 1340],
    ['signalL', -0.26, 0.92, 0.87, 0.2, 620],
    ['signalR', 0.26, 0.92, 0.87, 0.2, 620],
    ['pegL', -0.35, 0.47, 0.23, 0.55, 1650],
    ['pegR', 0.35, 0.47, 0.23, 0.55, 1650],
    ['tank', 0, 0.93, -0.26, 11, Infinity],
    ['seat', 0, 0.92, 0.48, 4, Infinity],
    ['frontguard', 0, 0.74, -0.82, 1.8, 1550],
    ['nose', 0, 1, -0.68, 3, 2550],
    ['tail', 0, 0.9, 0.9, 1, 1450],
    ['rearguard', 0, 0.71, 0.78, 2, 2050],
    ['exhaust', 0.31, 0.39, 0.57, 5, 2900],
  ]) {
    if (race.p.lost[name]) continue;
    let load = j * Math.exp(-((x - cx) ** 2 + (y - cy) ** 2 + (z - cz) ** 2) / 0.31);
    if (load > 115) {
      const damage = (race.p.crush ??= {});
      damage[name + 'Dent'] = Math.min(1, (damage[name + 'Dent'] || 0) + ((load - 115) / 1350) ** 1.4);
      damage[name + 'Side'] = Math.sign(x - cx) || Math.sign(-nx) || 1;
    }
    race.p.mountWork[name] = (race.p.mountWork[name] || 0) + load * load;
    if (race.p.mountWork[name] < limit * limit) continue;
    if (!pieces) {
      graphics.capture = {};
      graphics.group = 'frame';
      bike(race.p, true);
      pieces = graphics.capture;
      graphics.capture = null;
    }
    race.p.lost[name] = true;
    let dv = load / 245,
      c = Math.cos(race.p.heading),
      s = Math.sin(race.p.heading);
    scatter(
      pieces[name],
      null,
      [
        race.p.speed * s + race.p.side * c + nx * dv,
        race.p.vy + ny * dv,
        -race.p.speed * c + race.p.side * s - nz * dv,
      ],
      [race.p.pitchRate + (cz - z) * dv, -race.p.spinRate + (cx - x) * dv, race.p.leanV + (y - cy) * dv],
      mass
    );
  }
}

export {
  bikeImpact,
  breakPanel,
  buckle,
  carColors,
  deform,
  dent,
  flex,
  hubHeight,
  lattice,
  loose,
  movingPanels,
  panelImpact,
  scatter,
  skin,
  wheelDamage,
  wheelKey,
};

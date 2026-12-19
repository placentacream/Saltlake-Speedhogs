import { City } from '../world/city.js';
import { graphics } from '../state.js';
import { I, PI, clamp, lerp, model, mul } from '../math.js';
import { ball, box, cube, cyl, part, draw } from './mesh.js';
import { center, grade, hill, roadPitch, yaw } from '../world/terrain.js';
import { inDebrisRange } from '../physics/wrecks.js';
import { deform, loose, panels, scatter, skin } from '../physics/bodywork.js';
import { batchParts } from './batching.js';
import { playerDistance } from '../ui/hud.js';
import { carShotMark } from '../race/weapons.js';

function drawLoose() {
  if (!loose.debris.length) return;
  batchParts(() => {
    for (let q of loose.debris) {
      if (!inDebrisRange(q) || (graphics.shadowPass && Math.abs(q.z + playerDistance()) > 120)) continue;
      if (q.frozenMatrices) {
        for (let i = 0; i < q.parts.length; i++) draw(q.parts[i].g, q.frozenMatrices[i], q.parts[i].col);
      } else {
        let m = q.rot ? mul(model(q.x, q.y, q.z), q.rot) : model(q.x, q.y, q.z);
        for (let a of q.parts) draw(a.g, mul(m, a.m), a.col);
      }
    }
  });
}
function carHeight(t) {
  return t.alt ?? hill(t.d);
}
function carVy(t) {
  return t.vy ?? grade(t.d) * t.v;
}
function carBase(t) {
  if (t.tumble) {
    const m = t.tumble.matrix.slice();
    m[12] = t.X - m[4] * t.tumble.h;
    m[13] = t.alt - m[5] * t.tumble.h;
    m[14] = -t.d - m[6] * t.tumble.h;
    return m;
  }
  let sign = t.targetV < 0 ? -1 : 1;
  return model(
    t.X ?? center(t.d) + t.x,
    carHeight(t),
    -t.d,
    1,
    1,
    1,
    -(t.az ?? -yaw(t.d)) + (sign < 0 ? PI : 0),
    0,
    t.pitch ?? roadPitch(t.d) * sign
  );
}
function carFrame(t) {
  if (t.tumble) return carBase(t);
  return mul(carBase(t), model(0, 0, 0, 1, 1, 1, 0, t.roll || 0, t.dive || 0));
}
const fittings = new Map();
function fitting(i, mass, strength, type = 'trim') {
  fittings.set(i, { mass, strength, type });
}
fitting(3, 24, 6500);
fitting(22, 15, 4500);
fitting(4, 16, 5300, 'hood');
fitting(5, 11, 2600);
fitting(6, 12, 2600);
for (let i of [7, 8, 10, 11]) fitting(i, 1.5, 1150);
fitting(13, 0.6, 1050);
for (let side of [-1, 1]) {
  for (let z of [-0.23, 0.69]) {
    fitting(panels.length, 23, 5400, 'door');
    panels.push([null, side * 0.966, 0.764, z, 0.065, 0.516, 0.89]);
  }
  fitting(panels.length, 1, 720);
  panels.push(['242e35', side * 1.025, 1.088, -0.55, 0.19, 0.104, 0.19]);
}
for (let z of [-0.79, 1.27]) {
  fitting(panels.length, 8, 3000, 'glass');
  panels.push(['52717d', 0, 1.2, z, 1.58, 0.345, 0.035]);
}
// Low coupe, notchback sedan, short hatch and station wagon.
function bodyStyle(kind) {
  let parts = panels.map((a) => a.slice()),
    angles = new Map();
  let [roof, front, rear, tail, width, deckY, bodyEnd] = [
    [1.21, -0.47, 0.42, 1.68, 1.47, 0.76, 1.99],
    [1.39, -0.52, 0.58, 1.19, 1.56, 0.84, 2.14],
    [1.44, -0.46, 1.03, 1.56, 1.56, 0.81, 1.75],
    [1.46, -0.55, 1.41, 1.94, 1.62, 0.84, 2.13],
  ][kind];
  let nose = kind === 2 ? -1.76 : -2.01,
    base = 0.24,
    glass = deckY + 0.025;
  function slab(i, col, x, y, z, w, h, l, angle = 0) {
    parts[i] = [col, x, y, z, w, h, l];
    if (angle) angles.set(i, mul(model(x, y, z, 1, 1, 1, 0, 0, angle), model(-x, -y, -z)));
  }
  function slope(i, col, y1, z1, y2, z2, w, h) {
    slab(
      i,
      col,
      0,
      (y1 + y2) / 2,
      (z1 + z2) / 2,
      w,
      h,
      Math.hypot(y2 - y1, z2 - z1),
      Math.atan2(y1 - y2, z2 - z1)
    );
  }
  let wind = front - (kind === 0 ? 0.79 : 0.57),
    glassTop = roof - 0.053;
  slab(0, null, 0, (base + deckY) / 2, (nose + bodyEnd) / 2, 1.86, deckY - base, bodyEnd - nose);
  slab(
    1,
    '17232d',
    0,
    (glass + glassTop) / 2,
    (front + rear) / 2,
    width - 0.08,
    glassTop - glass - 0.05,
    rear - front - 0.06
  );
  slab(
    2,
    '354f62',
    0,
    (glass + glassTop) / 2,
    (front + rear) / 2,
    width,
    glassTop - glass - 0.018,
    rear - front
  );
  slab(3, null, 0, roof - 0.038, (front + rear) / 2, width + 0.035, 0.076, rear - front + 0.08);
  slope(4, null, deckY - 0.04, nose, glass, wind, 1.8, 0.094);
  slope(20, '52758a', glass, wind, glassTop, front, width, 0.05);
  slope(21, '3a5769', glassTop, rear, glass, tail, width, 0.052);
  slab(22, null, 0, deckY - 0.015, (tail + bodyEnd) / 2, 1.8, 0.093, bodyEnd - tail);
  for (let i of [5, 6, 7, 8, 10, 11, 13]) {
    let a = parts[i],
      back = [6, 8, 11, 13].includes(i);
    a[3] = back ? bodyEnd + 0.025 : nose - 0.025;
    if (i === 5 || i === 6) {
      a[2] = 0.36;
      a[5] = 0.115;
    } else a[2] = i === 13 ? 0.51 : deckY - 0.135;
  }
  for (let sign of [-1, 1]) {
    let index = sign < 0 ? 14 : 17;
    for (let j = 0; j < 2; j++)
      slab(index + j, null, sign * 0.93, (deckY + 0.32) / 2, -0.36 + 0.84 * j, 0.041, deckY - 0.32, 0.817);
    slab(index + 2, '222e37', sign * 0.978, glass + 0.1, front, 0.175, 0.086, 0.16);
    slab(
      sign < 0 ? 9 : 12,
      null,
      (sign * width) / 2,
      (glass + glassTop) / 2,
      lerp(front, rear, 0.53),
      0.048,
      glassTop - glass,
      0.089
    );
    for (let [a, b] of [
      [wind, front],
      [tail, rear],
    ])
      (slope(parts.length, null, glass, a, glassTop, b, 0.067, 0.085),
        (parts[parts.length - 1][1] = (sign * width) / 2));
    slab(parts.length, '252d33', sign * 0.936, 0.305, 0, 0.06, 0.105, 1.67);
  }
  slab(parts.length, '263339', 0, 0.54, nose - 0.016, 0.83, 0.155, 0.045);
  return { parts, angles, roof, front: nose, rear: bodyEnd };
}
const fleet = [0, 1, 2, 3].map(bodyStyle);
function styleOf(t) {
  return fleet[t.style ?? 0];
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
function breakPanel(t, i, b) {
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
function wheelDamage(t, x, y, z, N, j) {
  for (let side of [-1, 1])
    for (let end of [-1, 1]) {
      let k = wheelKey(side, end);
      if (t.missing?.[k]) continue;
      let gap = Math.hypot(
        Math.max(0, Math.abs(x - 0.89 * side) - 0.125),
        Math.max(0, Math.hypot(y - 0.39, z - end * 1.23) - 0.39)
      );
      let load = j * Math.exp((-gap * gap) / 0.23);
      if (load < 100) continue;
      t.hubs ??= [0, 0, 0, 0];
      t.hubs[k] += (load * load) / (2 * t.mass);
      if (t.hubs[k] < 22000) continue;
      t.missing ??= {};
      t.missing[k] = true;
      let m = mul(carFrame(t), model(0.89 * side, 0.39, end * 1.23));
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
  let { parts: panels, angles: deck } = styleOf(t);
  if (!t.mounts) return;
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

function car(t) {
  let { parts: panels, angles: deck } = styleOf(t);
  t.panelIndex = 0;
  let x = center(t.d) + t.x,
    z = -t.d,
    m = carBase(t);
  ball(I, '504e45', x, hill(t.d) + 0.025, z, 1.1, 0.025, 2.1, yaw(t.d), 0, roadPitch(t.d));
  for (let s of [-1, 1])
    for (let q of [-1, 1]) {
      if (t.missing?.[wheelKey(s, q)]) continue;
      const wheelYaw = q < 0 ? -(t.wheelAngle || 0) : 0;
      part(cyl, m, '222428', s * 0.89, 0.39, q * 1.23, 0.39, 0.25, 0.39, wheelYaw, PI / 2);
      part(cyl, m, 'a2a5a4', s * 0.91, 0.39, q * 1.23, 0.23, 0.26, 0.23, wheelYaw, PI / 2);
      if (!graphics.shadowPass && t.punctures?.[wheelKey(s, q)])
        ball(m, '090909', s * 1.018, 0.53, q * 1.23, 0.012, 0.065, 0.065);
      if (!graphics.shadowPass) {
        let wheel = mul(
          m,
          model(
            s * 0.99,
            0.39,
            q * 1.23,
            1,
            1,
            1,
            q < 0 ? Math.atan2(t.vx || 0, Math.max(7, Math.abs(t.v))) * -0.6 : 0
          )
        );
        for (let j = 0; j < 3; j++)
          box(wheel, '4e5961', 0, 0, 0, 0.025, 0.38, 0.055, 0, 0, -(t.odometer || 0) / 0.39 + (j * PI) / 3);
      }
    }
  if (!t.tumble) m = mul(m, model(0, 0, 0, 1, 1, 1, 0, t.roll || 0, t.dive || 0));
  if (t.cruiser && !t.exploded) City.lightBar(t, m);
  for (let i = 0; i < panels.length; i++) {
    let a = panels[i],
      b = t.mounts?.[i];
    if (b?.gone) continue;
    t.panelIndex = i;
    let rot = b?.rot || deck.get(i);
    skin(
      t,
      rot ? mul(m, rot) : m,
      t.exploded ? (a[0] ? '242629' : '443832') : a[0] || t.color,
      ...a.slice(1)
    );
    if (!graphics.shadowPass)
      for (let h of t.shotMarks || []) if (h.index === i) carShotMark(rot ? mul(m, rot) : m, h, t.shell);
  }
}

export {
  breakPanel,
  car,
  carFrame,
  carHeight,
  carVy,
  drawLoose,
  fittings,
  movingPanels,
  panelImpact,
  styleOf,
  wheelDamage,
  wheelKey,
};

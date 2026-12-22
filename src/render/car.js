import { City } from '../world/city.js';
import { graphics, race, track } from '../state.js';
import { PI, lerp, model, mul } from '../math.js';
import { ball, box, cyl, part } from './mesh.js';
import { center, grade, hill, roadPitch, yaw } from '../world/terrain.js';
import { hubHeight, skin, wheelKey } from '../physics/bodywork.js';
import { roadWheel } from '../race/driving.js';
import { profilePass } from './profiling.js';
import { carShotMark } from '../race/weapons.js';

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
  const az = t.az ?? -yaw(t.d),
    g = grade(t.d) * sign;
  const bank = t.support ? t.roll : track.course?.city && !t.airborne ? -Math.atan(g * Math.sin(az)) : 0;
  return model(
    t.X ?? center(t.d) + t.x,
    carHeight(t),
    -t.d,
    1,
    1,
    1,
    -az + (sign < 0 ? PI : 0),
    bank,
    t.pitch ?? (track.course?.city ? Math.atan(g * Math.cos(az)) : roadPitch(t.d) * sign)
  );
}
function carFrame(t) {
  if (t.tumble) return carBase(t);
  return mul(carBase(t), model(0, 0, 0, 1, 1, 1, 0, t.support ? 0 : t.roll || 0, t.dive || 0));
}
const panels = [];
{
  let t = { color: null },
    add = (...args) => panels.push(args);
  add(t.color, 0, 0.65, 0, 1.9, 0.75, 3.9);
  add('202a31', 0, 1.12, 0.24, 1.7, 0.54, 1.87);
  add('384e5c', 0, 1.14, 0.25, 1.73, 0.41, 1.72);
  add(t.color, 0, 1.4, 0.24, 1.74, 0.12, 1.93);
  add(t.color, 0, 0.94, -1.27, 1.82, 0.18, 1.12);
  add('9dadb6', 0, 0.48, -1.99, 1.8, 0.18, 0.1);
  add('6a7a82', 0, 0.48, 1.99, 1.8, 0.17, 0.1);
  for (let s of [-1, 1]) {
    add('f7e6b9', s * 0.55, 0.78, -1.96, 0.35, 0.19, 0.075);
    add('c93229', s * 0.6, 0.8, 1.96, 0.33, 0.18, 0.075);
    add('526572', s * 0.86, 1.13, 0.25, 0.035, 0.48, 0.12);
  }
  add('e4ded0', 0, 0.64, 1.99, 0.41, 0.15, 0.026);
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
    [1.105, -0.17, 0.58, 1.38, 1.51, 0.705, 2.19],
  ][kind];
  let nose = kind === 4 ? -2.21 : kind === 2 ? -1.76 : -2.01,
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
  let wind = front - (kind === 4 ? 1.14 : kind === 0 ? 0.79 : 0.57),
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
  if (kind === 4) {
    // Low wedge, raked screen, broad haunches and rear engine cover. Reuse
    // the normal panel indices for damage, glass, door and bonnet hinges.
    slope(4, null, 0.53, nose, 0.745, wind, 1.84, 0.09);
    slab(0, null, 0, 0.402, 0, 1.92, 0.35, 4.36);
    slab(5, '242328', 0, 0.237, -2.205, 1.98, 0.105, 0.15);
    slab(6, '272325', 0, 0.32, 2.18, 1.94, 0.21, 0.12);
    slab(13, 'e6e1c9', 0, 0.467, 2.235, 0.44, 0.125, 0.033);
    slab(22, null, 0, 0.714, 1.73, 1.96, 0.134, 0.92);
    slab(parts.length - 1, '161d22', 0, 0.39, -2.198, 1.17, 0.135, 0.056);
    slab(parts.length, null, 0, 0.635, 0.52, 1.85, 0.18, 2.97);
    slab(parts.length, '16191c', 0, 0.594, 2.19, 1.84, 0.27, 0.055);
    for (const k of [-1, 1]) {
      const i = k < 0 ? 14 : 17;
      slab(i, null, k * 0.952, 0.53, -0.25, 0.072, 0.37, 1.32);
      slab(i + 1, '171a20', k * 0.97, 0.548, 0.59, 0.067, 0.3, 0.45);
      slab(k < 0 ? 7 : 10, 'fff3cc', k * 0.77, 0.401, -2.215, 0.31, 0.123, 0.049);
      slab(k < 0 ? 8 : 11, 'aa1219', k * 0.61, 0.615, 2.224, 0.47, 0.15, 0.043);
      slab(parts.length, null, k * 0.858, 0.672, 1.39, 0.32, 0.256, 1.58);
      slab(parts.length, null, k * 0.897, 0.646, -1.296, 0.207, 0.18, 1.34, -0.116);
      slab(parts.length, null, k * 0.84, 0.807, 0.932, 0.18, 0.17, 1.02, 0.228);
      slab(parts.length, '141d22', k * 0.728, 0.659, -1.846, 0.291, 0.041, 0.241, -0.215);
      slab(parts.length, null, k * 0.955, 0.278, 0.015, 0.135, 0.145, 1.74);
    }
  }

  return { parts, angles, roof, front: nose, rear: bodyEnd };
}
const fleet = [0, 1, 2, 3, 4].map(bodyStyle);
function styleOf(t) {
  return fleet[t.style ?? 0];
}

function supercarTrim(t, m) {
  if (t === race.driven && race.boosting && !graphics.shadowPass && !t.mounts?.[6]?.gone) {
    const plume = 0.34 + 0.09 * Math.sin(race.elapsed * 93);
    for (const k of [-1, 1])
      for (const x of [0.559, 0.704]) {
        ball(m, '348cff', k * x, 0.244, 2.31 + plume * 0.7, 0.067, 0.067, plume);
        ball(m, 'c5ffff', k * x, 0.244, 2.31 + plume * 0.33, 0.075, 0.075, plume * 0.53);
      }
  }
  if (!t.mounts?.[22]?.gone) {
    box(m, '181b20', 0, 0.837, 1.16, 1.46, 0.06, 1.26, 0, 0, 0.205);
    for (let i = 0; i < 7; i++)
      box(m, '373d43', 0, 0.994 - i * 0.029, 0.77 + i * 0.14, 1.38, 0.044, 0.084, 0, 0, 0.25);
    box(m, t.color, 0, 1.096, 1.934, 2.015, 0.062, 0.33, 0, 0, -0.08);
    for (const k of [-1, 1]) {
      box(m, '26292c', k * 0.634, 0.914, 1.91, 0.057, 0.33, 0.142, 0, 0, 0.25);
      box(m, t.color, k * 0.99, 1.096, 1.935, 0.057, 0.154, 0.39, 0, 0, -0.08);
    }
  }
  for (const k of [-1, 1]) {
    if (!t.mounts?.[k < 0 ? 8 : 11]?.gone)
      for (const x of [0.488, 0.728]) {
        part(cyl, m, '291c1f', k * x, 0.615, 2.25, 0.112, 0.028, 0.112, 0, 0, PI / 2);
        part(cyl, m, x > 0.6 ? 'ff3b24' : 'e31b14', k * x, 0.615, 2.267, 0.083, 0.021, 0.083, 0, 0, PI / 2);
      }
    if (!t.mounts?.[6]?.gone)
      for (const x of [0.559, 0.704]) {
        part(cyl, m, 'a6a8ad', k * x, 0.244, 2.23, 0.071, 0.19, 0.071, 0, 0, PI / 2);
        part(cyl, m, '14151a', k * x, 0.244, 2.33, 0.054, 0.018, 0.054, 0, 0, PI / 2);
      }
  }
}

function car(...a) {
  graphics.gloss = true;
  try {
    return profilePass((graphics.shadowPass ? 'shadow.' : 'main.') + 'cars', carRaw, ...a);
  } finally {
    graphics.gloss = false;
  }
}
function carRaw(t) {
  let { parts: panels, angles: deck } = styleOf(t);
  t.panelIndex = 0;
  let m = carBase(t);
  for (let s of [-1, 1])
    for (let q of [-1, 1]) {
      const k = wheelKey(s, q);
      if (t.missing?.[k]) continue;
      const hub = hubHeight(t, k),
        wheelYaw = q < 0 ? -(t === race.driven ? roadWheel(t, s) : t.wheelAngle || 0) : 0;
      part(cyl, m, '222428', s * 0.89, hub, q * 1.23, 0.39, 0.25, 0.39, wheelYaw, PI / 2);
      part(cyl, m, 'a2a5a4', s * 0.91, hub, q * 1.23, 0.23, 0.26, 0.23, wheelYaw, PI / 2);
      if (!graphics.shadowPass && t.punctures?.[k])
        ball(m, '090909', s * 1.018, hub + 0.14, q * 1.23, 0.012, 0.065, 0.065);
      if (!graphics.shadowPass) {
        let wheel = mul(
          m,
          model(
            s * (t.style === 4 ? 1.044 : 0.99),
            hub,
            q * 1.23,
            1,
            1,
            1,
            t === race.driven
              ? wheelYaw
              : q < 0
                ? Math.atan2(t.vx || 0, Math.max(7, Math.abs(t.v))) * -0.6
                : 0
          )
        );
        if (t.style === 4) {
          for (let j = 0; j < 5; j++) {
            const a = (2 * PI * j) / 5 - (t.odometer || 0) / 0.39;
            part(
              cyl,
              wheel,
              '24262a',
              0,
              0.149 * Math.sin(a),
              0.149 * Math.cos(a),
              0.052,
              0.015,
              0.052,
              0,
              PI / 2
            );
          }
        } else
          for (let j = 0; j < 3; j++)
            box(wheel, '4e5961', 0, 0, 0, 0.025, 0.38, 0.055, 0, 0, -(t.odometer || 0) / 0.39 + (j * PI) / 3);
      }
    }
  if (!t.tumble) m = carFrame(t);
  if (t.cruiser && !t.exploded) City.lightBar(t, m);
  if (t.style === 4 && !t.exploded) supercarTrim(t, m);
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

export { car, carFrame, carHeight, carVy, fittings, styleOf };

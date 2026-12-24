import { graphics } from '../state.js';
import { PI, cross, norm } from '../math.js';
import { box, cyl, mesh, part, rod, tri, vertex } from './mesh.js';

// Lofted panels for the stock motorcycle. Dented versions are built on demand
// in five steps and reused, so a crash does not rebuild a mesh every frame.
const motoShells = new Map();

function motoShape(kind, rows, wear, side) {
  const level = Math.min(5, Math.round(5 * wear)),
    key = kind + ':' + level + ':' + (level ? side : 0);
  if (motoShells.has(key)) return motoShells.get(key);
  const v = [],
    ring = [],
    N = 20;
  const profile = [];
  for (let i = 0; i < rows.length - 1; i++) {
    const a = rows[Math.max(0, i - 1)],
      b = rows[i],
      c = rows[i + 1],
      d = rows[Math.min(rows.length - 1, i + 2)];
    for (let j = 0; j < 3; j++) {
      const t = j / 3;
      profile.push(
        b.map(
          (x, k) =>
            x +
            0.5 *
              t *
              (c[k] - a[k] + t * (2 * a[k] - 5 * x + 4 * c[k] - d[k] + t * (3 * (x - c[k]) + d[k] - a[k])))
        )
      );
    }
  }
  profile.push(rows.at(-1));
  for (const [z, width, height, lift] of profile) {
    const strip = [];
    for (let j = 0; j < N; j++) {
      const a = ((j + 0.5) * 2 * Math.PI) / N,
        x = Math.cos(a),
        y = Math.sin(a);
      const buckle = level * 0.2 * Math.max(0, 0.5 + 0.5 * side * x) * (0.6 + 0.4 * Math.cos(z * 9 + 2 * y));
      strip.push([
        x * width * (1 - 0.46 * buckle),
        lift + y * height * (1 - 0.34 * buckle) - 0.09 * buckle,
        z * (1 - 0.22 * buckle),
      ]);
    }
    ring.push(strip);
  }
  const delta = (a, b) => a.map((x, k) => x - b[k]);
  const normals = ring.map((row, i) =>
    row.map((point, j) => {
      const tangent = delta(row[(j + 1) % N], row[(j + N - 1) % N]);
      const axis = delta(ring[Math.min(i + 1, ring.length - 1)][j], ring[Math.max(0, i - 1)][j]);
      return norm(cross(tangent, axis));
    })
  );
  function corner(i, j) {
    vertex(v, ring[i][j], normals[i][j]);
  }
  for (let j = 0; j < N; j++) {
    let k = (j + 1) % N;
    for (let i = 1; i < ring.length; i++) {
      corner(i - 1, j);
      corner(i - 1, k);
      corner(i, j);
      corner(i, j);
      corner(i - 1, k);
      corner(i, k);
    }
    if (j > 0 && j < N - 1) {
      const a = ring[0],
        b = ring[ring.length - 1];
      tri(v, a[0], a[k], a[j]);
      tri(v, b[0], b[j], b[k]);
    }
  }
  const g = mesh(v);
  g.moto = kind;
  graphics.bound = null;
  motoShells.set(key, g);
  return g;
}

// Cross sections from front to back: position, half width, half height, lift.
const motoForms = {
  tank: [
    [-0.5, 0.21, 0.24, 0.01],
    [-0.32, 0.46, 0.43, 0.06],
    [0, 0.52, 0.49, 0.01],
    [0.29, 0.39, 0.39, -0.045],
    [0.5, 0.215, 0.21, -0.12],
  ],
  seat: [
    [-0.5, 0.25, 0.29, -0.06],
    [-0.27, 0.45, 0.35, -0.09],
    [0.12, 0.48, 0.37, -0.08],
    [0.32, 0.5, 0.45, 0.05],
    [0.5, 0.31, 0.26, 0.2],
  ],
  guard: [
    [-0.5, 0.37, 0.13, -0.32],
    [-0.31, 0.49, 0.2, 0.11],
    [0, 0.51, 0.19, 0.31],
    [0.3, 0.49, 0.2, 0.12],
    [0.5, 0.35, 0.12, -0.35],
  ],
  cover: [
    [-0.5, 0.31, 0.24, 0.09],
    [-0.23, 0.5, 0.47, 0.03],
    [0.24, 0.49, 0.36, -0.02],
    [0.5, 0.25, 0.17, -0.17],
  ],
  pipe: [
    [-0.5, 0.23, 0.23, 0],
    [-0.38, 0.48, 0.48, 0],
    [0.35, 0.5, 0.5, 0],
    [0.5, 0.38, 0.38, 0],
  ],
  cowl: [
    [-0.5, 0.31, 0.36, -0.1],
    [-0.2, 0.47, 0.47, 0],
    [0.21, 0.51, 0.45, 0.05],
    [0.5, 0.4, 0.31, 0.1],
  ],
};

function slimMudguard(r) {
  const wear = Math.round(5 * (r.crush?.frontguardDent || 0)),
    key = 'slim' + wear;
  if (motoShells.has(key)) return motoShells.get(key);
  const v = [],
    rows = [];
  for (let i = 0; i <= 22; i++) {
    const row = [],
      z = i / 22 - 0.5;
    for (let j = 0; j <= 14; j++) {
      const a = (j * Math.PI) / 14,
        x = -0.5 * Math.cos(a) * (0.97 - 0.65 * z * z),
        y = (Math.sqrt(0.484 ** 2 - (z * 0.754) ** 2) - 0.382 - 0.034 * Math.cos(a) ** 2) / 0.208;
      row.push([x, y - 0.027 * wear * (1 + Math.sin(10 * z)), z]);
    }
    rows.push(row);
  }
  for (let i = 0; i < 22; i++)
    for (let j = 0; j < 14; j++) {
      const A = rows[i][j],
        B = rows[i + 1][j],
        C = rows[i + 1][j + 1],
        D = rows[i][j + 1];
      tri(v, A, B, C);
      tri(v, A, C, D);
      const lower = ([x, y, z]) => [x, y - 0.085, z],
        a = lower(A),
        b = lower(B),
        c = lower(C),
        d = lower(D);
      tri(v, a, c, b);
      tri(v, a, d, c);
      if (!j) {
        tri(v, A, a, b);
        tri(v, A, b, B);
      }
      if (j === 13) {
        tri(v, D, C, c);
        tri(v, D, c, d);
      }
      if (!i) {
        tri(v, A, D, d);
        tri(v, A, d, a);
      }
      if (i === 21) {
        tri(v, B, b, c);
        tri(v, B, c, C);
      }
    }
  const g = mesh(v);
  g.moto = true;
  graphics.bound = null;
  motoShells.set(key, g);
  return g;
}

export function raisedBars(front, steel) {
  const dark = '252a30';
  rod(front, dark, [0, 0.55, 0.36], [0, 0.681, 0.306], 0.041);
  rod(front, steel, [-0.129, 0.681, 0.306], [0.129, 0.681, 0.306], 0.024);
  for (const sign of [-1, 1]) {
    const p = (x, y, z) => [sign * x, y, z];
    box(front, dark, sign * 0.076, 0.682, 0.305, 0.041, 0.069, 0.066);
    rod(front, steel, p(0.122, 0.681, 0.306), p(0.215, 0.824, 0.319), 0.023);
    rod(front, steel, p(0.215, 0.824, 0.319), p(0.28, 0.835, 0.349), 0.022);
    rod(front, '181c21', p(0.28, 0.835, 0.349), p(0.448, 0.835, 0.401), 0.034);
    rod(front, steel, p(0.448, 0.835, 0.401), p(0.462, 0.835, 0.405), 0.031);
    box(front, dark, sign * 0.268, 0.836, 0.344, 0.054, 0.067, 0.072);
    rod(front, steel, p(0.273, 0.827, 0.315), p(0.344, 0.816, 0.278), 0.011);
    rod(front, steel, p(0.344, 0.816, 0.278), p(0.438, 0.811, 0.303), 0.011);
    rod(front, dark, p(0.264, 0.818, 0.334), p(0.12, 0.63, 0.245), 7e-3);
  }
}

export function buildMoto(
  r,
  chassis,
  paint,
  steel,
  dark,
  fx,
  frontLift,
  fz,
  forkDamage,
  rx,
  rearLift,
  rz,
  armDamage,
  front
) {
  const damage = r.crush || {},
    lost = r.lost || {};
  function mount(name) {
    graphics.group = name;
    return !lost[name];
  }
  function shell(kind, col, x, y, z, w, h, l, tilt = 0) {
    const rear = z > 0,
      def = damage[graphics.group + 'Dent'] || 0,
      stress = Math.min(1, def + 0.4 * (rear ? armDamage : forkDamage)),
      bend = (rear ? damage.swingarmX : damage.forkX) || 0;
    const side = Math.sign(damage[graphics.group + 'Side'] || bend || x || 1);
    part(
      motoShape(kind, motoForms[kind], stress, side),
      chassis,
      col,
      x + 0.095 * bend - 0.04 * def * side,
      y - 0.06 * stress,
      z * (1 - 0.12 * stress),
      w,
      h,
      l,
      bend * 0.17,
      stress * 0.19 * side,
      tilt + (rear ? -0.22 : 0.21) * stress
    );
  }
  mount('frame');
  for (const side of [-1, 1]) {
    part(cyl, chassis, '454e56', side * 0.216, 0.52, 0.016, 0.143, 0.062, 0.143, 0, PI / 2);
    part(cyl, chassis, steel, side * 0.252, 0.52, 0.016, 0.072, 0.014, 0.072, 0, PI / 2);
    rod(chassis, '99714b', [side * 0.13, 0.61, -0.2], [side * 0.21, 0.34, -0.22], 0.035);
    rod(chassis, '99714b', [side * 0.21, 0.34, -0.22], [side * 0.19, 0.32, 0.22], 0.036);
  }
  if (mount('tank')) {
    shell('tank', paint, 0, 0.925, -0.208, 0.531, 0.373, 0.687);
    part(cyl, chassis, steel, 0, 1.105 - 0.05 * (damage.tankDent || 0), -0.263, 0.059, 0.018, 0.059);
  }
  if (mount('seat')) {
    shell('seat', paint, 0, 0.89, 0.52, 0.47, 0.225, 0.8);
    shell('seat', '191d24', 0, 1.015, 0.395, 0.43, 0.145, 0.66);
  }
  for (const side of [-1, 1]) {
    if (mount(side < 0 ? 'coverL' : 'coverR')) {
      shell('cover', paint, side * 0.218, 0.77, 0.15, 0.092, 0.226, 0.432);
      if (!(damage[graphics.group + 'Dent'] > 0.35))
        box(chassis, 'f3cb75', side * 0.267, 0.783, 0.11, 0.012, 0.032, 0.235, 0, 0, -0.1);
    }
    if (mount(side < 0 ? 'signalL' : 'signalR')) {
      rod(chassis, '32363a', [side * 0.12, 0.908, 0.8], [side * 0.262, 0.92, 0.86], 0.019);
      box(chassis, 'ffa32b', side * 0.262, 0.922, 0.87, 0.088, 0.055, 0.066);
    }
    if (mount(side < 0 ? 'pegL' : 'pegR'))
      rod(chassis, steel, [side * 0.18, 0.48, 0.23], [side * 0.368, 0.46, 0.25], 0.031);
  }
  if (mount('frontguard'))
    part(slimMudguard(r), front, paint, 0, 0.382, 0, 0.296, 0.208, 0.754 - 0.12 * forkDamage);
  if (mount('rearguard'))
    shell('guard', paint, rx, 0.799 + rearLift, rz, 0.329, 0.215, 0.69 - 0.12 * armDamage);
  if (mount('nose')) {
    rod(chassis, dark, [0, 1.04, -0.43], [0, 1.06, -0.6], 0.045);
    shell('cowl', '253540', 0, 1.05, -0.625, 0.342, 0.229, 0.254, -0.19);
  }
  if (mount('lamp')) {
    part(cyl, chassis, '879398', 0, 0.965, -0.727, 0.139, 0.127, 0.139, 0, 0, PI / 2);
    part(cyl, chassis, 'fff2c1', 0, 0.965, -0.796, 0.112, 0.022, 0.112, 0, 0, PI / 2);
  }
  if (mount('tail')) {
    box(chassis, '302b31', 0, 0.939, 0.905, 0.298, 0.098, 0.087);
    box(chassis, 'ef3927', 0, 0.943, 0.953, 0.236, 0.065, 0.026);
    box(chassis, 'ff9980', 0, 0.952, 0.969, 0.17, 0.012, 9e-3);
  }
  if (mount('plate')) {
    rod(chassis, dark, [0, 0.89, 0.868], [0, 0.771, 1.09], 0.026);
    box(chassis, 'eae6cf', 0, 0.759, 1.102, 0.226, 0.105, 0.02, 0, 0, -0.26);
    box(chassis, '252938', 0, 0.76, 1.116, 0.143, 0.032, 7e-3, 0, 0, -0.26);
  }
  if (mount('exhaust')) {
    shell('pipe', '505b65', 0.31, 0.438, 0.53, 0.176, 0.176, 0.71, -0.17);
    if (!(damage.exhaustDent > 0.4)) {
      part(cyl, chassis, steel, 0.31, 0.49, 0.837, 0.088, 0.055, 0.088, 0, 0, PI / 2 - 0.17);
      part(cyl, chassis, '14171a', 0.31, 0.497, 0.87, 0.062, 0.029, 0.062, 0, 0, PI / 2 - 0.17);
    }
  }
  if (mount('shield')) shell('cover', steel, 0.391, 0.446, 0.578, 0.048, 0.111, 0.371, -0.17);
}

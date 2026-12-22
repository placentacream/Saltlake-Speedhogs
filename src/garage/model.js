import { BoxGeometry } from 'three/src/geometries/BoxGeometry.js';
import { CylinderGeometry } from 'three/src/geometries/CylinderGeometry.js';
import { SphereGeometry } from 'three/src/geometries/SphereGeometry.js';
import { TorusGeometry } from 'three/src/geometries/TorusGeometry.js';
import { model, mul, cross, norm } from '../math.js';

const pi = Math.PI;
const shapes = new Map(),
  kits = new WeakMap();
// Both WebGL contexts consume the same local-space positions and normals.
export function vertices(shape) {
  if (!shapes.has(shape)) {
    const geometry =
      shape === 'box'
        ? new BoxGeometry(2, 2, 2)
        : shape === 'ball'
          ? new SphereGeometry(1, 20, 12)
          : shape === 'tyre'
            ? new TorusGeometry(0.81, 0.19, 12, 36)
            : shape === 'rim'
              ? new TorusGeometry(0.955, 0.045, 8, 32)
              : shape === 'guard'
                ? new TorusGeometry(0.96, 0.04, 8, 26, pi * 0.58)
                : new CylinderGeometry(1, 1, 2, 24);
    if (shape === 'guard') geometry.rotateZ(-pi * 0.29);
    // Wreck contacts use each transform's half-extents. Normalise the
    // thickness of the torus so thin panels don't collide metres away.
    const thickness = { tyre: 0.19, rim: 0.045, guard: 0.04 }[shape];
    if (thickness) geometry.scale(1, 1, 1 / thickness).rotateX(-pi / 2);
    const { position, normal } = geometry.attributes;
    const data = [];
    for (const i of geometry.index.array)
      data.push(...position.array.subarray(3 * i, 3 * i + 3), ...normal.array.subarray(3 * i, 3 * i + 3));
    shapes.set(shape, new Float32Array(data));
  }
  return shapes.get(shape);
}

function assemble(t) {
  const { b, scale, frontArm, rearArm } = t;
  const { paint, metal, trim, rim } = b;
  const dark = '1c222e',
    rubber = '111523',
    steel = 'b1c4cd',
    gold = b.forkPaint;
  const kit = [];
  let group = 'frame',
    parent = 'body';
  const add = (shape, color, m) => kit.push({ group, parent, shape, color, m });
  const box = (col, x, y, z, w, h, d, ...angles) =>
    add('box', col, model(x, y, z, w / 2, h / 2, d / 2, ...angles));
  const ball = (col, ...a) => add('ball', col, model(...a));
  const disc = (col, x, y, z, r, w) => add('cyl', col, model(x, y, z, r, w / 2, r, 0, pi / 2));
  function tube(col, a, b, r) {
    const delta = b.map((v, i) => v - a[i]),
      y = norm(delta);
    const x = norm(cross(y, Math.abs(y[1]) > 0.94 ? [0, 0, 1] : [0, 1, 0])),
      z = cross(x, y);
    add(
      'cyl',
      col,
      new Float32Array([
        ...x.map((v) => v * r),
        0,
        ...delta.map((v) => v / 2),
        0,
        ...z.map((v) => v * r),
        0,
        ...a.map((v, i) => (v + b[i]) / 2),
        1,
      ])
    );
  }
  for (const front of [true, false]) {
    const slot = front ? 'front' : 'rear',
      wheel = t[slot],
      variant = b[slot];
    const r = wheel.r * scale,
      w = wheel.w * scale,
      hub = front ? -frontArm : rearArm;
    group = slot + 'wheel';
    parent = slot;
    add('tyre', '222429', model(0, 0, 0, r, w / 2, r, 0, pi / 2));
    add('rim', dark, model(0, 0, 0, 0.69 * r, w * 0.36, 0.69 * r, 0, pi / 2));
    for (const side of [-1, 1]) {
      const x = side * w * 0.38;
      add('rim', rim, model(x, 0, 0, 0.69 * r, 0.0225 * r, 0.69 * r, 0, pi / 2));
      if (variant === 4) disc(rim, x, 0, 0, 0.59 * r, 0.02);
      if (variant === 5)
        add('rim', 'fff2d2', model(side * w * 0.49, 0, 0, 0.843 * r, 0.022 * r, 0.843 * r, 0, pi / 2));
      const count = [10, 5, 3, 8, 3, 12, 4][variant];
      for (let i = 0; i < count; i++) {
        const a = (i * pi) / count;
        box(
          variant === 4 ? trim : rim,
          x,
          0,
          0,
          0.021,
          1.36 * r,
          variant === 0 || variant === 5 ? 0.012 : variant === 2 || variant === 6 ? 0.055 : 0.032,
          0,
          0,
          a
        );
      }
      if (side < 0 || (front && b.brakes)) {
        disc(steel, side * (w * 0.43), 0, 0, r * (b.brakes === 2 ? 0.45 : 0.38), 0.024);
        disc(dark, side * (w * 0.43 + 0.014), 0, 0, r * 0.26, 0.023);
      }
    }
    disc(trim, 0, 0, 0, r * 0.13, w + 0.07);
    if (variant === 3)
      for (let j = 0; j < 24; j++) {
        const a = (j * pi) / 12;
        box(dark, 0, Math.cos(a) * r, Math.sin(a) * r, w * 0.86, 0.033, 0.06, 0, 0, a);
      }
    parent = slot + 'Link';
    const axleWidth = w * 0.5 + 0.03;
    for (const side of [-1, 1]) {
      const axle = [side * axleWidth, r, hub];
      if (front) {
        group = side < 0 ? 'forkL' : 'forkR';
        const head = [side * 0.139, 1.1, -0.44];
        tube(steel, head, axle, 0.037);
        tube(
          gold,
          head,
          head.map((v, k) => v + 0.54 * (axle[k] - v)),
          0.052
        );
        tube(
          metal,
          axle,
          head.map((v, k) => v + 0.79 * (axle[k] - v)),
          0.046
        );
      } else {
        group = side < 0 ? 'swingL' : 'swingR';
        tube(metal, axle, [side * 0.16, 0.56, 0.08], 0.057);
        tube(b.frame === 2 ? metal : steel, axle, [side * 0.17, 0.89, 0.37], 0.034);
        if (b.frame !== 2)
          tube(
            trim,
            [side * 0.17, 0.89, 0.37],
            axle.map((v, k) => (v + [side * 0.17, 0.89, 0.37][k]) / 2),
            0.055
          );
      }
    }
    if (b.guards) {
      parent = slot + 'Guard';
      group = slot + 'guard';
      const gap = b.guards === 2 ? 0.155 : 0.056;
      add('guard', paint, model(0, 0, 0, r + gap, w * 0.52, r + gap, 0, pi / 2));
    }
  }
  parent = 'body';
  // Keep the saddle and hand grips in the rider's reach even with a long fork.
  group = 'frame';
  const body = scale * (0.6 + (0.4 * b.length) / 100);
  const end = 0.4 + rearArm * 0.63;
  for (const sign of [-1, 1]) {
    const side = 0.145 * scale * sign;
    const head = [side, 1.04, -0.44],
      foot = [side, 0.36, 0.18],
      hip = [side, 0.93, 0.25];
    tube(metal, head, hip, b.frame === 1 ? 0.105 : 0.049);
    tube(metal, hip, [side, 0.86, end], 0.035);
    tube(metal, foot, hip, 0.046);
    tube(metal, head, [side, 0.36, -0.32 * body], b.frame === 3 ? 0.067 : 0.042);
    tube(metal, [side, 0.36, -0.32 * body], foot, 0.036);
    if (b.frame === 0 || b.frame === 1) tube(metal, head, foot, b.frame === 1 ? 0.084 : 0.038);
    if (b.frame === 0) tube(metal, [side, 0.65, -0.105], [side, 0.93, 0.08], 0.038);
    if (b.frame === 2) tube(metal, foot, [side, 0.87, end], 0.033);
  }
  tube(steel, [-0.34, 0.43, 0.18], [0.34, 0.43, 0.18], 0.033);
  const motor = scale * [0.74, 0.92, 1.08, 1.28, 1.09, 1.32][b.engine];
  box(dark, 0, 0.56, 0, 0.47 * motor, 0.36 * motor, 0.52 * motor);
  for (const sign of [-1, 1]) {
    disc('394251', sign * 0.22 * motor, 0.51, 0.04, 0.164 * motor, 0.09 * motor);
    disc(steel, sign * 0.27 * motor, 0.51, 0.04, 0.1 * motor, 0.019);
    disc(metal, sign * 0.286 * motor, 0.51, 0.04, 0.069 * motor, 0.026);
    if (b.engine === 4) {
      const x = sign * 0.29 * motor;
      box('253144', x, 0.62, -0.06, 0.07, 0.42, 0.57);
      for (let i = 0; i < 6; i++)
        box(trim, x + sign * 0.038, 0.65, -0.272 + 0.062 * i, 0.018, 0.215, 0.026, 0, 0, 0.22);
      disc(dark, x + sign * 0.05, 0.555, 0.145, 0.138, 0.05);
      disc(rim, x + sign * 0.08, 0.555, 0.145, 0.085, 0.022);
      continue;
    }
    if (b.engine === 5) {
      const x = sign * 0.345 * motor;
      tube(steel, [x, 0.68, -0.12], [x, 0.57, -0.33], 0.068);
      disc(steel, x, 0.59, -0.22, 0.15, 0.11);
      disc(dark, x + sign * 0.06, 0.59, -0.22, 0.103, 0.021);
      for (let i = 0; i < 4; i++)
        box(trim, x + sign * 0.074, 0.59, -0.22, 0.016, 0.184, 0.017, 0, 0, (i * pi) / 4);
      disc(steel, x + sign * 0.088, 0.59, -0.22, 0.041, 0.027);
    }
    const n = [1, 2, 1, 3, 0, 3][b.engine];
    for (let j = 0; j < n; j++) {
      const z = (j - (n - 1) * 0.5) * 0.184;
      const tilt = b.engine === 1 ? (j ? 0.43 : -0.43) : -0.16;
      for (let k = 0; k < 4; k++)
        box(
          k === 3 ? trim : steel,
          sign * 0.17 * motor,
          0.64 + k * 0.048,
          z + k * 0.045 * tilt,
          0.2 * motor,
          0.026,
          n === 1 ? 0.32 : 0.152,
          0,
          0,
          tilt
        );
    }
    if (b.engine === 3) tube(rubber, [sign * 0.32, 0.68, -0.35], [sign * 0.32, 0.68, 0.36], 0.078);
  }
  if (b.tank) {
    group = 'tank';
    const w = [0, 0.25, 0.26, 0.33][b.tank] * scale;
    if (b.tank === 2) {
      box(paint, 0, 0.953, -0.245, 0.52 * scale, 0.299, 0.53 * body, 0, 0, 0.19);
      box(trim, 0, 1.04, -0.26, 0.538 * scale, 0.043, 0.55 * body, 0, 0, 0.19);
      box(paint, 0, 1.115, -0.32, 0.412 * scale, 0.094, 0.28 * body, 0, 0, 0.22);
    } else {
      ball(paint, 0, 0.962, -0.242, w, b.tank === 3 ? 0.257 : 0.207, 0.368 * body);
      ball(trim, 0, 0.985, -0.246, w * 1.015, 0.068, 0.366 * body);
    }
    add('cyl', rubber, model(0, b.tank === 3 ? 1.22 : 1.17, -0.31, 0.065, 0.0125, 0.065));
  }
  if (b.seat) {
    group = 'seat';
    box(paint, 0, 0.916, end * 0.49, 0.4 * scale, 0.131, end, 0, 0, b.seat === 2 ? -0.115 : 0.03);
    box(b.saddle, 0, 1.016, 0.286, 0.397, 0.11, 0.53);
    if (b.seat === 2) ball(paint, 0, 1.057, end * 0.77, 0.21 * scale, 0.153, 0.29, 0, 0, -0.16);
    if (b.seat === 3) {
      box(dark, 0, 1.207, end - 0.11, 0.355, 0.52, 0.101, 0, 0, 0.19);
      for (let i = 0; i < 4; i++)
        box(b.saddle, 0, 1.06 + i * 0.093, end - 0.198 + 0.018 * i, 0.338, 0.08, 0.104, 0, 0, 0.19);
    }
    if (b.seat === 4) {
      let last = [0, 1.0, end];
      for (let i = 1; i <= 14; i++) {
        const a = i * 0.88,
          next = [0.085 * Math.sin(a), 1.02 + 0.07 * (1 - Math.cos(a)) + i * 0.006, end + i * 0.024];
        tube(paint, last, next, 0.034 - i * 0.0013);
        last = next;
      }
    }
    group = 'tail';
    box('ff3129', 0, b.seat === 2 ? 1.017 : 0.91, end, 0.3, 0.074, 0.065);
    box(trim, 0, 0.874, end * 0.65, 0.421 * scale, 0.041, end * 0.67);
  }
  group = 'handlebar';
  parent = 'bars';
  tube(metal, [0, 0.92, -0.428], [0, 1.12, -0.52], 0.06);
  for (const side of [-1, 1]) {
    tube(steel, [0, 1.12, -0.52], [side * 0.254, 1.26, -0.494], 0.029);
    tube(rubber, [side * 0.25, 1.26, -0.494], [side * 0.456, 1.26, -0.428], 0.036);
    disc(trim, side * 0.456, 1.26, -0.428, 0.034, 0.029);
    tube(steel, [side * 0.256, 1.235, -0.509], [side * 0.42, 1.222, -0.542], 0.012);
  }
  parent = 'body';
  if (b.nose) {
    group = 'nose';
    tube(dark, [0, 1.01, -0.426], [0, 1, -0.685], 0.062);
    if (b.nose === 2) {
      ball(paint, 0, 1.026, -0.633, 0.326 * scale, 0.235, 0.33 * body);
      ball('243749', 0, 1.203, -0.64, 0.217, 0.141, 0.175, 0, 0, -0.45);
      box(trim, 0, 1.025, -0.828, 0.516 * scale, 0.063, 0.143);
      for (const side of [-1, 1])
        box(paint, side * 0.257 * scale, 0.824, -0.482, 0.073, 0.377, 0.45, 0, 0, -0.32);
    }
    if (b.nose === 5) {
      // A snout, two ears and a pair of amber eyes on the front of the bike.
      ball(paint, 0, 1.09, -0.64, 0.225 * scale, 0.21, 0.225);
      tube(trim, [0, 1.045, -0.78], [0, 1.03, -0.93], 0.125);
      for (const side of [-1, 1]) {
        ball('7b2338', side * 0.047, 1.032, -0.932, 0.026, 0.04, 0.014);
        ball(paint, side * 0.2, 1.285, -0.6, 0.075, 0.125, 0.038, side * 0.3, -side * 0.5);
        ball('d96a72', side * 0.203, 1.282, -0.628, 0.047, 0.088, 0.022, side * 0.3, -side * 0.5);
        tube(dark, [side * 0.108, 1.165, -0.76], [side * 0.112, 1.17, -0.843], 0.068);
        tube(b.lamp, [side * 0.112, 1.17, -0.843], [side * 0.113, 1.171, -0.857], 0.054);
        tube('fff6dc', [side * 0.13, 0.945, -0.8], [side * 0.165, 1.045, -0.87], 0.02);
      }
    } else if (b.nose === 6) {
      // Full land-speed shell: one long needle with a belly pan.
      ball(paint, 0, 0.93, -0.72, 0.27 * scale, 0.25, 0.62 * body);
      ball(paint, 0, 0.6, -0.12, 0.31 * scale, 0.24, 0.78 * body);
      ball(trim, 0, 0.93, -0.735, 0.276 * scale, 0.047, 0.63 * body);
      ball('243749', 0, 1.15, -0.62, 0.17, 0.12, 0.25, 0, 0, -0.2);
      tube(b.lamp, [0, 0.965, -0.72 - 0.56 * body], [0, 0.965, -0.735 - 0.585 * body], 0.062);
    } else if (b.nose === 4) {
      box(paint, 0, 1.074, -0.693, 0.582, 0.228, 0.158, 0, 0, 0.24);
      box(dark, 0, 1.064, -0.78, 0.556, 0.133, 0.075, 0, 0, 0.24);
      for (const side of [-1, 1])
        box(b.lamp, side * 0.138, 1.065, -0.822, 0.242, 0.042, 0.024, 0, side * 0.17, 0);
    } else
      for (const sign of b.nose === 1 ? [0] : [-1, 1]) {
        const z = b.nose === 2 ? -0.885 : -0.678,
          r = b.nose === 1 ? 0.137 : 0.085;
        tube(
          b.nose === 3 ? metal : dark,
          [sign * 0.123, 1.043, z + 0.083],
          [sign * 0.123, 1.043, z - 0.069],
          r
        );
        tube(b.lamp, [sign * 0.123, 1.043, z - 0.069], [sign * 0.123, 1.043, z - 0.089], r * 0.83);
      }
  }
  if (b.exhaust) {
    group = 'exhaust';
    for (const side of b.exhaust === 2 || b.exhaust === 4 ? [-1, 1] : [1]) {
      const x = side * (b.exhaust === 4 ? 0.39 : 0.32) * scale,
        y = b.exhaust === 3 ? 0.77 : 0.38;
      const outlet = [
        x,
        b.exhaust === 2 ? 1.28 : y + 0.127,
        b.exhaust === 2 ? 0.77 : b.exhaust === 4 ? rearArm + 0.26 : end + 0.07,
      ];
      tube(steel, [x * 0.56, 0.53, -0.24], [x, 0.375, 0.12], 0.049);
      tube(steel, [x, 0.375, 0.12], [x, y, 0.41], 0.048);
      tube(b.pipes, [x, y, 0.41], outlet, 0.087);
      const tip = outlet.map((v, i) => v + (v - [x, y, 0.41][i]) * 0.08);
      tube(trim, outlet, tip, 0.091);
      tube(
        dark,
        tip,
        tip.map((v, i) => v + (v - outlet[i]) * 0.24),
        0.067
      );
      const jet = norm(tip.map((v, i) => v - outlet[i]));
      const angle = -Math.atan2(jet[1], jet[2]);
      parent = 'boost';
      for (const [color, length, radius] of [
        ['ff7534', 0.28, 0.065],
        ['ffe385', 0.18, 0.081],
      ]) {
        const centre = tip.map((v, i) => v + length * jet[i]);
        ball(color, ...centre, radius, radius, length, 0, 0, angle);
      }
      parent = 'body';
    }
  }
  // Optional bolt-ons use the same mounts as the stock crash system.
  // Every item has its own support, even when the bodywork is stripped.
  group = 'nose';
  if (b.screen) {
    const tall = b.screen === 2,
      top = tall ? 1.61 : 1.41;
    const width = tall ? 0.44 : 0.37;
    for (const side of [-1, 1]) {
      const x = side * width * 0.48;
      tube(steel, [x * 0.7, 1.06, -0.46], [x, 1.07, -0.81], 0.019);
      tube(metal, [x, 1.07, -0.81], [x, top, -0.59], 0.017);
    }
    const angle = Math.atan2(0.22, top - 1.07);
    box(
      b.screen === 3 ? paint : '244359',
      0,
      (1.07 + top) / 2,
      -0.7,
      width,
      Math.hypot(0.22, top - 1.07),
      0.037,
      0,
      0,
      angle
    );
    box(trim, 0, top, -0.59, width, 0.026, 0.045, 0, 0, angle);
    if (b.screen === 3)
      for (let i = 0; i < 3; i++)
        box(dark, 0, 1.23 + 0.063 * i, -0.745 + i * 0.041, 0.32, 0.034, 0.065, 0, 0, angle);
  }
  if (b.lights) {
    const z = b.nose === 2 ? -1.02 : -0.91;
    const y = Math.max(0.91, t.front.r * 2 * scale + 0.13 + (b.guards === 2 ? 0.155 : 0));
    for (const side of [-1, 1]) tube(metal, [0.12 * side, 1.04, -0.47], [0.2 * side, y, z], 0.024);
    box(dark, 0, y, z, 0.63, 0.088, 0.075);
    if (b.lights === 2) {
      for (let i = -4; i <= 4; i++) box(b.lamp, i * 0.065, y, z - 0.04, 0.054, 0.057, 0.021);
    } else {
      for (const x of b.lights === 1 ? [-0.26, 0.26] : [-0.27, -0.09, 0.09, 0.27]) {
        tube(dark, [x, y, z + 0.05], [x, y, z - 0.075], 0.087);
        tube(b.lamp, [x, y, z - 0.075], [x, y, z - 0.09], 0.068);
      }
    }
  }
  group = 'frame';
  if (b.protection >= 2) {
    box(steel, 0, 0.295, -0.02, 0.64, 0.058, 0.72);
    box(metal, 0, 0.39, -0.425, 0.64, 0.25, 0.056, 0, 0, -0.46);
    for (const side of [-1, 1]) box(metal, side * 0.31, 0.34, 0, 0.04, 0.114, 0.67);
  }
  if (b.protection === 1 || b.protection === 3) {
    for (const side of [-1, 1]) {
      const x = side * 0.44 * scale;
      const corners = [
        [x, 0.34, 0.13],
        [x, 0.37, -0.4],
        [x, 0.72, -0.43],
        [x, 0.77, 0.12],
      ];
      for (let i = 0; i < 4; i++) tube(metal, corners[i], corners[(i + 1) % 4], 0.028);
      for (const i of [0, 2]) tube(steel, corners[i], [side * 0.13, ...corners[i].slice(1)], 0.027);
      tube(trim, [x, 0.37, -0.39], [x, 0.54, -0.41], 0.034);
    }
  }
  group = 'tail';
  if (b.wing) {
    const y = b.wing === 1 ? 1.09 : 1.37;
    const w = b.wing === 1 ? 0.58 : 1.04;
    for (const side of [-1, 1]) {
      tube(metal, [side * 0.15, 0.87, end * 0.86], [side * 0.21, y, end + 0.11], 0.03);
      if (b.wing !== 1)
        box(trim, (side * w) / 2, y, end + 0.11, 0.025, b.wing === 3 ? 0.235 : 0.135, 0.31, 0, 0, -0.12);
    }
    box(paint, 0, y, end + 0.11, w, 0.048, 0.26, 0, 0, -0.18);
    box(trim, 0, y + 0.023, end + 0.225, w, 0.022, 0.055, 0, 0, -0.18);
    if (b.wing === 3) box(metal, 0, y - 0.092, end + 0.13, w, 0.037, 0.23, 0, 0, -0.16);
  }
  if (b.luggage === 3) {
    const z = end * 0.82;
    tube(b.saddle, [-0.34, 1.18, z], [0.34, 1.18, z], 0.151);
    for (const side of [-1, 1]) disc(trim, side * 0.215, 1.18, z, 0.157, 0.042);
  } else if (b.luggage) {
    const hard = b.luggage === 2;
    for (const side of [-1, 1]) {
      const x = side * 0.363 * scale,
        z = end * 0.8;
      const y = hard ? 0.79 : 0.75,
        w = 0.24 * scale;
      tube(metal, [side * 0.14, 0.89, z], [x, 0.89, z], 0.033);
      box(hard ? steel : b.saddle, x, y, z, w, 0.36, 0.53);
      box(hard ? dark : b.saddle, x, y + 0.166, z, w + 0.025, 0.075, 0.558);
      for (const k of [-1, 1]) {
        box(hard ? dark : rubber, x, y, z + k * 0.17, w + 0.012, 0.37, 0.038);
        box(hard ? trim : steel, x + side * w * 0.55, y + 0.078, z + k * 0.17, 0.024, 0.055, 0.065);
      }
    }
  }
  // Side panels and number boards are independent of the tank and seat.
  group = 'frame';
  for (const side of [-1, 1]) {
    if (b.graphic) {
      const x = side * 0.349 * scale;
      tube(metal, [side * 0.14, 0.9, -0.21], [x, 0.9, -0.21], 0.035);
      box(paint, x, 0.95, -0.24, 0.026, 0.224, 0.51);
      const face = x + side * 0.017;
      if (b.graphic === 1) {
        for (let i = 0; i < 7; i++)
          for (let j = 0; j < 3; j++)
            if ((i + j) % 2 === 0) box(trim, face, 0.88 + j * 0.07, -0.45 + i * 0.07, 0.012, 0.069, 0.069);
      } else if (b.graphic === 2) {
        for (const z of [-0.373, -0.24, -0.107]) box(trim, face, 0.95, z, 0.012, 0.215, 0.072, 0, 0, 0.36);
      } else if (b.graphic === 4) {
        for (let i = 0; i < 4; i++) {
          const y = 0.875 + i * 0.05,
            long = [0.4, 0.3, 0.36, 0.25][i];
          box(trim, face, y, -0.475 + long / 2, 0.012, 0.042, long, 0, 0, -0.1 + i * 0.05);
          box(
            'ffd23a',
            face + side * 0.004,
            y,
            -0.482 + long * 0.31,
            0.01,
            0.019,
            long * 0.55,
            0,
            0,
            -0.1 + i * 0.05
          );
        }
      } else {
        box(trim, face, 0.986, -0.137, 0.013, 0.046, 0.25, 0, 0, 0.29);
        box(trim, face, 0.949, -0.24, 0.013, 0.115, 0.046, 0, 0, 0.38);
        box(trim, face, 0.915, -0.343, 0.013, 0.046, 0.25, 0, 0, 0.29);
      }
    }
    if (b.number) {
      const x = side * (b.luggage === 1 || b.luggage === 2 ? 0.52 : 0.28) * scale;
      const z = end * 0.66;
      tube(metal, [side * 0.134, 0.886, z], [x, 0.834, z], 0.03);
      box('fff5dc', x, 0.834, z, 0.027, 0.233, 0.344);
      const text = String(b.number);
      for (let i = 0; i < text.length; i++) {
        const centre = z + side * ((text.length - 1) / 2 - i) * 0.144;
        // Seven-segment digits read left to right on either side.
        const mask = [63, 6, 91, 79, 102, 109, 125, 7, 127, 111][Number(text[i])];
        const segments = [
          [0, 2],
          [-1, 1],
          [-1, -1],
          [0, -2],
          [1, -1],
          [1, 1],
          [0, 0],
        ];
        for (const [j, [u, v]] of segments.entries())
          if (mask & (1 << j))
            box(
              '151926',
              x + side * 0.016,
              0.834 + v * 0.042,
              centre + side * u * 0.046,
              0.011,
              u ? 0.086 : 0.019,
              u ? 0.021 : 0.102
            );
      }
    }
  }
  return kit;
}

export function visitBike(p, base, emit, boosting = false) {
  const t = p.build;
  if (!kits.has(t)) kits.set(t, assemble(t));
  const roots = { body: base, boost: boosting ? base : null };
  const steer = -(p.steer || 0) - 0.12 * (p.crush?.forkX || 0);
  roots.bars = mul(
    base,
    mul(
      model(
        0.12 * (p.crush?.forkX || 0),
        p.frontTravel || 0,
        -0.83 + 0.2 * (p.crush?.fork || 0),
        1,
        1,
        1,
        steer
      ),
      model(0, 0, 0.83)
    )
  );
  for (const slot of ['front', 'rear']) {
    const front = slot === 'front',
      damage = front ? 'fork' : 'swingarm';
    const hub = front ? -t.frontArm : t.rearArm;
    const lift = p[slot + 'Travel'] || 0,
      dx = (p.crush?.[damage + 'X'] || 0) * 0.1;
    const dz = (p.crush?.[damage] || 0) * (front ? 0.2 : -0.16);
    // Keep each suspension link attached to the moving hub. The fork
    // pivots at the head, the swingarm near the middle of the frame.
    const pivot = front ? 1.1 : 0.18,
      span = (front ? t[slot].r * t.scale : hub) - pivot;
    const link = model((-pivot * dx) / span, (-pivot * lift) / span, (-pivot * dz) / span);
    const axis = front ? 4 : 8;
    link[axis] += dx / span;
    link[axis + 1] += lift / span;
    link[axis + 2] += dz / span;
    roots[slot + 'Link'] = mul(base, link);
    const axle = mul(base, model(dx, t[slot].r * t.scale + lift, hub + dz, 1, 1, 1, front ? steer : 0));
    roots[slot + 'Guard'] = axle;
    roots[slot] = mul(axle, model(0, 0, 0, 1, 1, 1, 0, 0, p[slot + 'Spin'] || 0));
  }
  for (const part of kits.get(t)) {
    if (roots[part.parent] && !p.lost?.[part.group]) emit(part, mul(roots[part.parent], part.m));
  }
}
const meshes = new Map();
export function drawBuild(p, base, graphics, mesh, draw, boosting) {
  visitBike(
    p,
    base,
    ({ shape, group, color }, matrix) => {
      if (!meshes.has(shape)) {
        meshes.set(shape, mesh(vertices(shape)));
        graphics.bound = null;
      }
      graphics.group = group;
      draw(meshes.get(shape), matrix, color);
    },
    boosting && !graphics.capture
  );
}

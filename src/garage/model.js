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
    gold = 'f3a032';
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
      const count = [10, 5, 3, 8, 3][variant];
      for (let i = 0; i < count; i++) {
        const a = (i * pi) / count;
        box(
          variant === 4 ? trim : rim,
          x,
          0,
          0,
          0.021,
          1.36 * r,
          variant === 0 ? 0.012 : variant === 2 ? 0.055 : 0.032,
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
  const motor = scale * [0.74, 0.92, 1.08, 1.28][b.engine];
  box(dark, 0, 0.56, 0, 0.47 * motor, 0.36 * motor, 0.52 * motor);
  for (const sign of [-1, 1]) {
    disc('394251', sign * 0.22 * motor, 0.51, 0.04, 0.164 * motor, 0.09 * motor);
    disc(steel, sign * 0.27 * motor, 0.51, 0.04, 0.1 * motor, 0.019);
    disc(metal, sign * 0.286 * motor, 0.51, 0.04, 0.069 * motor, 0.026);
    const n = [1, 2, 1, 3][b.engine];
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
    box(rubber, 0, 1.016, 0.286, 0.397, 0.11, 0.53);
    if (b.seat === 2) ball(paint, 0, 1.057, end * 0.77, 0.21 * scale, 0.153, 0.29, 0, 0, -0.16);
    if (b.seat === 3) {
      box(dark, 0, 1.207, end - 0.11, 0.355, 0.52, 0.101, 0, 0, 0.19);
      for (let i = 0; i < 4; i++)
        box('522f32', 0, 1.06 + i * 0.093, end - 0.198 + 0.018 * i, 0.338, 0.08, 0.104, 0, 0, 0.19);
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
    for (const sign of b.nose === 1 ? [0] : [-1, 1]) {
      const z = b.nose === 2 ? -0.885 : -0.678,
        r = b.nose === 1 ? 0.137 : 0.085;
      tube(
        b.nose === 3 ? metal : dark,
        [sign * 0.123, 1.043, z + 0.083],
        [sign * 0.123, 1.043, z - 0.069],
        r
      );
      tube('fff0a2', [sign * 0.123, 1.043, z - 0.069], [sign * 0.123, 1.043, z - 0.089], r * 0.83);
    }
  }
  if (b.exhaust) {
    group = 'exhaust';
    for (const side of b.exhaust === 2 ? [-1, 1] : [1]) {
      const x = side * 0.32 * scale,
        y = b.exhaust === 3 ? 0.77 : 0.38;
      const outlet = [x, b.exhaust === 2 ? 1.28 : y + 0.127, b.exhaust === 2 ? 0.77 : end + 0.07];
      tube(steel, [x * 0.56, 0.53, -0.24], [x, 0.375, 0.12], 0.049);
      tube(steel, [x, 0.375, 0.12], [x, y, 0.41], 0.048);
      tube('727e8a', [x, y, 0.41], outlet, 0.087);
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

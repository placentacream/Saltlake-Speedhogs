import { gl } from './context.js';
import { I, clamp, model, mul } from '../math.js';
import { draw, vertex } from './mesh.js';
import { graphics, race, track } from '../state.js';
import { center } from '../world/terrain.js';
import { tracks } from '../world/scenery.js';
import { contactHeight, flipPivot } from '../physics/suspension.js';

const markBuffers = new Map();
function addMark(points, n, col) {
  tracks.push({ points, n, col, z: points[0][2] });
  if (tracks.length > 640) tracks.shift();
}
function rubber(a, b, width, col) {
  const dx = b[0] - a[0],
    dz = b[2] - a[2],
    l = Math.hypot(dx, dz);
  if (l < 0.01 || l > 2 || Math.abs(a[1] - b[1]) > l * 1.3 + 0.05) return;
  function corner(v, side) {
    const x = v[0] + ((side * dz) / l) * width,
      z = v[2] - ((side * dx) / l) * width;
    const y = contactHeight(x, -z, v[1]);
    return [x, y + 0.013, z];
  }
  const pts = [corner(a, -1), corner(a, 1), corner(b, 1), corner(b, -1)];
  if (pts.some((v, i) => Math.abs(v[1] - (i < 2 ? a : b)[1]) > 0.18)) return;
  addMark(pts, [0, 1, 0], col);
}
function scuff(x, y, z, vx, vz, strength) {
  const l = Math.hypot(vx, vz) || 1,
    h = contactHeight(x, -z, y);
  if (Math.abs(h - y) > 0.45) return;
  const len = 0.22 + 0.68 * clamp(strength / 13, 0, 1);
  for (let i = -1; i <= 1; i++) {
    let X = x + (i * 0.093 * vz) / l,
      Z = z - (i * 0.093 * vx) / l;
    const t = len * (i === 0 ? 1 : i < 0 ? 0.66 : 0.43),
      u = X + (t * vx) / l,
      v = Z + (t * vz) / l;
    rubber(
      [X, h, Z],
      [u, contactHeight(u, -v, h), v],
      i === 0 ? 0.069 : 0.019,
      i === 1 ? '938776' : '181b20'
    );
  }
}
function drawMarks(d) {
  for (const g of markBuffers.values()) g.data.length = 0;
  for (const m of tracks) {
    if (Math.abs(m.z + d) > 115) continue;
    if (!markBuffers.has(m.col)) markBuffers.set(m.col, { b: gl.createBuffer(), data: [], n: 0 });
    const g = markBuffers.get(m.col);
    for (const i of [0, 1, 2, 0, 2, 3]) vertex(g.data, m.points[i], m.n);
  }
  for (const [col, g] of markBuffers) {
    if (!g.data.length) continue;
    gl.bindBuffer(gl.ARRAY_BUFFER, g.b);
    graphics.bound = null;
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(g.data), gl.DYNAMIC_DRAW);
    g.n = g.data.length / 6;
    draw(g, I, col);
  }
}
function tyreTrack(dt, slip) {
  race.p.skid = slip;
  if (
    slip < 0.075 ||
    !race.p.rearLoad ||
    !race.p.grounded ||
    race.p.lost?.rearwheel ||
    Math.hypot(race.p.speed, race.p.side) < 2
  ) {
    race.p.print = null;
    return;
  }
  // Match the rendered rear wheel, including lean, pitch and suspension.
  const base = model(
    center(race.p.d) + race.p.x,
    race.p.alt,
    -race.p.d,
    1,
    1,
    1,
    -race.p.heading,
    (race.p.lean || 0) + (race.p.fallAngle || 0),
    race.p.pitch || 0
  );
  flipPivot(base, race.p);
  const rx = 0.1 * (race.p.crush?.swingarmX || 0),
    rz = 0.77 - 0.16 * (race.p.crush?.swingarm || 0);
  const rear = mul(base, model(rx, 0.43 + (race.p.rearTravel || 0), rz));
  const radial = Math.hypot(rear[5], rear[9]) || 1;
  const edge = -Math.sign(rear[1]) * 0.1175;
  const x = rear[12] - (0.43 * (rear[4] * rear[5] + rear[8] * rear[9])) / radial + edge * rear[0];
  const d = -(rear[14] - (0.43 * (rear[6] * rear[5] + rear[10] * rear[9])) / radial + edge * rear[2]);
  if (
    slip < 0.075 ||
    !race.p.rearLoad ||
    !race.p.grounded ||
    race.p.lost?.rearwheel ||
    Math.hypot(race.p.speed, race.p.side) < 2
  ) {
    race.p.print = null;
    return;
  }
  const a = race.p.print,
    b = [x, contactHeight(x, d, race.p.alt), -d];
  if (a) {
    if (Math.hypot(x - a[0], b[2] - a[2]) < 0.17) return;
    rubber(
      a,
      b,
      0.095 + 0.022 * slip,
      !track.course?.openGround && !track.course?.city && Math.abs(x - center(d)) > 5.9
        ? '705339'
        : slip > 0.32
          ? '121417'
          : '24272a'
    );
  }
  race.p.print = b;
}

export { addMark, drawMarks, scuff, tyreTrack };

export {rubber};

// The title uses Three's geometry and camera math. Bake each assembly into
// one interleaved WebGL buffer, including the parts which move in the shader.
import { BoxGeometry } from 'three/src/geometries/BoxGeometry.js';
import { CylinderGeometry } from 'three/src/geometries/CylinderGeometry.js';
import { SphereGeometry } from 'three/src/geometries/SphereGeometry.js';
import { TorusGeometry } from 'three/src/geometries/TorusGeometry.js';
import { Matrix4 } from 'three/src/math/Matrix4.js';
import { Vector3 } from 'three/src/math/Vector3.js';
import { Euler } from 'three/src/math/Euler.js';
import { Quaternion } from 'three/src/math/Quaternion.js';

const vec = (a) => new Vector3(...a);
const up = new Vector3(0, 1, 0);
const rgb = (s) => [0, 2, 4].map((i) => parseInt(s.substring(i, i + 2), 16) / 255);
export const TAU = 2 * Math.PI;
export const material = (color, finish = 0) => [...rgb(color), finish];
// Finishes 1-4 are polished metal, lacquer, visor and light. 5 is team paint.
export function assembly(detail = true) {
  const vertices = [],
    indices = [];
  let joint = 0;
  const shapes = new Map();
  const add = (key, create, at, scale, coat, orientation) => {
    if (!shapes.has(key)) shapes.set(key, create());
    const g = shapes.get(key);
    const q = orientation?.isQuaternion
      ? orientation
      : new Quaternion().setFromEuler(new Euler(...(orientation || [0, 0, 0])));
    const m = new Matrix4().compose(vec(at), q, vec(scale));
    const normal = m.clone().invert().transpose();
    const p = new Vector3(),
      n = new Vector3();
    const base = vertices.length / 11;
    for (let j = 0; j < g.attributes.position.count; j++) {
      p.fromBufferAttribute(g.attributes.position, j).applyMatrix4(m);
      n.fromBufferAttribute(g.attributes.normal, j).transformDirection(normal);
      vertices.push(p.x, p.y, p.z, n.x, n.y, n.z, ...coat, joint);
    }
    for (const i of g.index.array) indices.push(base + i);
  };
  function tube(a, b, r, coat, r2 = r, sides = detail ? 10 : 6) {
    const d = vec(b).sub(vec(a));
    const q = new Quaternion().setFromUnitVectors(up, d.clone().normalize());
    add(
      'c' + sides + '_' + r2 / r,
      () => new CylinderGeometry(r2 / r, 1, 1, sides),
      vec(a).lerp(vec(b), 0.5).toArray(),
      [r, d.length(), r],
      coat,
      q
    );
  }
  function ring(
    at,
    r,
    thickness,
    coat,
    rotation = [0, Math.PI / 2, 0],
    arc = TAU,
    segments = detail ? 48 : 24,
    sides = detail ? 10 : 6
  ) {
    add(
      [r, thickness, arc, segments, sides].join(),
      () => new TorusGeometry(r, thickness, sides, segments, arc),
      at,
      [1, 1, 1],
      coat,
      rotation
    );
  }
  function box(at, dims, coat, angles) {
    add('b', () => new BoxGeometry(), at, dims, coat, angles);
  }
  function ball(at, dims, coat, angles, segments = detail ? 16 : 8) {
    add('s' + segments, () => new SphereGeometry(1, segments, segments / 2), at, dims, coat, angles);
  }
  function face(a, b, c, coat, d) {
    const p = vec(a),
      n = vec(b).sub(p).cross(vec(c).sub(p)).normalize().toArray();
    const base = vertices.length / 11;
    for (const vert of d ? [a, b, c, d] : [a, b, c]) vertices.push(...vert, ...n, ...coat, joint);
    indices.push(base, base + 1, base + 2);
    if (d) indices.push(base, base + 2, base + 3);
  }
  // Rounded sections running from tail to nose. Each section defines
  // longitudinal position, centre height, half width and half height.
  function shell(sections, coat, segments = 12, power = 0.74) {
    const point = (s, i) => {
      const a = (TAU * i) / segments;
      const curve = (x) => Math.sign(x) * Math.pow(Math.abs(x), power);
      return [s[2] * curve(Math.sin(a)), s[1] + s[3] * curve(Math.cos(a)), s[0]];
    };
    for (let j = 1; j < sections.length; j++) {
      const from = sections[j - 1],
        to = sections[j];
      for (let i = 0; i < segments; i++)
        face(
          point(from, i),
          point(to, i),
          point(to, i + 1),
          typeof coat === 'function' ? coat(j, i) : coat,
          point(from, i + 1)
        );
    }
  }
  return {
    box,
    tube,
    ball,
    ring,
    face,
    shell,
    part(id) {
      joint = id;
    },
    finish() {
      if (vertices.length / 11 > 65536) throw Error('Intro mesh exceeds 16-bit index range');
      return { vertices: new Float32Array(vertices), indices: new Uint16Array(indices) };
    },
  };
}

import { graphics } from '../state.js';
import { mesh, tri } from './mesh.js';

// Jagged slabs thrown out of a crater. The number picks the shape.
const shardCache = [];

export function brokenSlab(id) {
  if (shardCache[id]) return shardCache[id];
  let state = id * 7351 + 478,
    rand = () => (state = (Math.imul(1664525, state) + 1013904223) >>> 0) / 4294967296;
  const verts = [],
    top = [],
    bottom = [],
    n = 5 + (id % 5);
  for (let i = 0; i < n; i++) {
    const a = ((i + rand() * 0.55) * 6.283185) / n,
      l = i === 1 ? 0.24 + rand() * 0.12 : 0.39 + 0.21 * rand(),
      x = l * Math.cos(a),
      z = l * Math.sin(a);
    top.push([x, 0.18 + 0.33 * rand(), z]);
    bottom.push([x * (0.62 + 0.44 * rand()), -0.22 - 0.3 * rand(), z * (0.6 + 0.42 * rand())]);
  }
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    tri(verts, [0.04, 0.48, -0.06], top[j], top[i]);
    tri(verts, [0, -0.47, 0], bottom[i], bottom[j]);
    tri(verts, top[i], top[j], bottom[j]);
    tri(verts, top[i], bottom[j], bottom[i]);
  }
  const g = mesh(verts);
  g.shard = id + 1;
  graphics.bound = null;
  return (shardCache[id] = g);
}

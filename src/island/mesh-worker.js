import copperSource from '../../examples/copper-pass.json';
import { buildIsland, size, step } from './terrain.js';
import { tileLand } from './geometry.js';

// This is the same generator used on first paint and by the terrain sampler.
// Transfer typed buffers rather than serialising thousands of vertices.
const map = buildIsland(JSON.parse(copperSource).course);
self.onmessage = ({ data: { id, i, j } }) => {
  const m = tileLand(map, i, j, size, step);
  const data = new Float32Array(m.data);
  const grid = map.block(i, j).slice();
  self.postMessage({ id, i, j, x: m.x, d: m.d, data, grid }, [data.buffer, grid.buffer]);
};

import { blastSites, track } from '../state.js';
import { parkTile } from './geometry.js';
import { airpark, parkHeights } from './layout.js';

// Worker globals are local to this thread. The main thread owns live contacts.
track.course = airpark;
parkHeights();
self.onmessage = ({ data: { i, j, sites } }) => {
  blastSites.length = 0;
  blastSites.push(...sites);
  const mesh = parkTile(i, j);
  self.postMessage(mesh, [mesh.data.buffer]);
};

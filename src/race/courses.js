import { edition } from '../edition.js';
import { makePath } from '../world/path.js';
import { City } from '../world/city.js';
import { jumpCrests, originalCourse } from '../world/terrain.js';
import { markingGeometry, surfaceCache } from '../world/scenery.js';
import { contactRows } from '../physics/suspension.js';
import { graphics, studioState, track } from '../state.js';
import { $, gl } from '../render/context.js';
import { airpark } from '../park/layout.js';
import { setRiderStyle } from '../render/rider.js';

export function clearGeometry() {
  for (const g of surfaceCache.values()) gl.deleteBuffer(g.b);
  surfaceCache.clear();
  contactRows.fill(undefined);
  if (markingGeometry) markingGeometry.start = null;
  graphics.bound = null;
}

// Stock races, generated editions and editor test runs must update the same
// geometry, collision samples, jump profile and HUD before spawning riders.
export function installCourse(route, marker = null) {
  track.course = route;
  track.length = route.distance;
  track.path3 = makePath(route.path, track.length);
  track.curveScale = route.curves;
  track.hillScale = route.hills;
  const jumps = route.items.filter((a) => a.kind === 'jump').map((a) => [a.d, a.height, a.width]);
  jumpCrests.splice(0, jumpCrests.length, ...jumps);
  clearGeometry();
  track.fixtures.clear();
  studioState.lastMarker = marker;
  $('courseMeta').textContent = route.name + ' · ' + (track.length / 1000).toFixed(1) + ' KM';
  $('finishDist').textContent = track.length.toLocaleString('en-US') + ' m';
}

export function selectCourse(id) {
  track.edition = id === 'custom' ? edition : null;
  setRiderStyle(track.edition?.rider);
  const crew = [track.edition?.rider.name, track.edition?.bike.name].filter(Boolean);
  const highlight = document.createElement('b');
  highlight.textContent = crew.at(-1) || 'Speedhogs';
  document
    .querySelector('.wordmark')
    .replaceChildren(crew.length ? (crew.length === 2 ? crew[0] + ' · ' : '') : 'Saltlake ', highlight);
  if (id === 'city') return installCourse({ ...City.base, city: true });
  if (id === 'hills') return installCourse(originalCourse);
  if (id === 'free') return installCourse(airpark);
  if (id === 'custom' && edition) return installCourse(edition.course);
  throw Error('Unknown course ' + id);
}

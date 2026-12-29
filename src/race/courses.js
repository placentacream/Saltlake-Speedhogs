import { islandCourse, beginTrial, arrive, setDestination } from '../island/runtime.js';
import { edition } from '../edition.js';
import copperSource from '../../examples/copper-pass.json';
import { makePath } from '../world/path.js';
import { City } from '../world/city.js';
import { jumpCrests, originalCourse } from '../world/terrain.js';
import { surfaceCache } from '../world/scenery.js';
import { contactRows } from '../physics/suspension.js';
import { graphics, studioState, track } from '../state.js';
import { $, gl } from '../render/context.js';
import { airpark } from '../park/layout.js';
import { setRiderStyle } from '../render/rider.js';

const copperPass = JSON.parse(copperSource);
const emerald = {
  name: 'Emerald Pass',
  jungle: true,
  emerald: true,
  distance: 3200,
  curves: 1,
  hills: 1,
  crowd: true,
  cars: true,
  rails: false,
  items: [],
};
const physicsTest = {
  name: 'Physics Test',
  physicsTest: true,
  distance: 500,
  curves: 0,
  hills: 0,
  crowd: false,
  cars: false,
  rails: false,
  items: [],
};
const longStraight = {
  name: 'The Long Straight',
  distance: 100000,
  curves: 0,
  hills: 0,
  crowd: false,
  cars: false,
  rails: false,
  items: [],
};
const driftPad = {
  name: 'Drift Pad',
  openGround: true,
  distance: 3200,
  curves: 0,
  hills: 0,
  crowd: false,
  cars: false,
  rails: false,
  items: [],
};

export function clearGeometry() {
  for (const g of surfaceCache.values()) gl.deleteBuffer(g.b);
  surfaceCache.clear();
  contactRows.fill(undefined);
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
  $('courseMeta').textContent = route.openGround
    ? route.name + ' · Free ride'
    : route.name + ' · ' + (track.length / 1000).toFixed(1) + ' KM';
  $('finishDist').textContent = route.openGround ? 'FREE RIDE' : track.length.toLocaleString('en-US') + ' m';
}

export function selectCourse(id) {
  // Custom editions may replace the menu's featured course. The island
  // still needs its authored Copper Pass footprint and matching event.
  track.edition = id === 'copper' ? copperPass : id === 'custom' ? edition : null;
  setRiderStyle(track.edition?.rider);
  const crew = [track.edition?.rider.name, track.edition?.bike.name].filter(Boolean);
  const highlight = document.createElement('b');
  highlight.textContent = crew.at(-1) || 'Speedhogs';
  document
    .querySelector('.wordmark')
    .replaceChildren(crew.length ? (crew.length === 2 ? crew[0] + ' · ' : '') : 'Saltlake ', highlight);
  if (id === 'island' || id === 'tour' || id === 'marina') {
    installCourse(islandCourse(copperPass.course));
    if (id === 'tour') beginTrial('metro');
    if (id === 'marina') {
      arrive(id);
      setDestination(null);
    }
    return;
  }
  if (id === 'city') return installCourse({ ...City.base, city: true });
  if (id === 'hills') return installCourse(originalCourse);
  if (id === 'emerald') return installCourse(emerald);
  if (id === 'physics') return installCourse(physicsTest);
  if (id === 'long') return installCourse(longStraight);
  if (id === 'pad') return installCourse(driftPad);
  if (id === 'scale') return installCourse({ ...driftPad, name: 'Scale Test', scaleTest: true });
  if (id === 'free') return installCourse(airpark);
  if (track.edition) return installCourse(track.edition.course);
  throw Error('Unknown course ' + id);
}

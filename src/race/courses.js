import { City } from '../world/city.js';
import { jumpCrests, originalCourse } from '../world/terrain.js';
import { studioState, track } from '../state.js';
import { clearGeometry } from '../editor/studio.js';
import { $ } from '../render/context.js';

const stock = { city: { ...City.base, city: true }, hills: originalCourse };
export function selectCourse(id) {
  const route = stock[id];
  track.course = route;
  track.length = route.distance;
  track.path3 = null;
  track.curveScale = route.curves;
  track.hillScale = route.hills;
  jumpCrests.splice(0, jumpCrests.length, ...route.items.map((a) => [a.d, a.height, a.width]));
  clearGeometry();
  track.fixtures.clear();
  studioState.lastMarker = null;
  $('courseMeta').textContent = route.name + ' · ' + (track.length / 1000).toFixed(1) + ' KM';
  $('finishDist').textContent = track.length.toLocaleString('en-US') + ' m';
}

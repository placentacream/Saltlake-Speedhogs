import './render/context.js';
import { updateHud } from './ui/hud.js';
import { island, arrive, setDestination } from './island/runtime.js';
import { bindAtlas } from './island/atlas.js';
import './render/mesh.js';
import './world/terrain.js';
import './render/gear.js';
import './render/rider.js';
import { loose } from './physics/bodywork.js';
import { diag, physicsBreakdown } from './physics/metrics.js';
import './render/car.js';
import './ui/workshop.js';
import { leaveAwards, results } from './race/results.js';

import { scar, blastSites, grenadeStep } from './race/throwables.js';
import { center } from './world/terrain.js';
import { strikes } from './race/airstrike.js';
import { City } from './world/city.js';
import { blastWave } from './race/explosions.js';
import { stone, broken, rockTarget } from './world/scenery.js';
import { contactHeight, dynamics } from './physics/suspension.js';
import { haulers } from './race/haulage.js';
import { pollController } from './race/controller.js';
import { leavePark } from './park/mode.js';
import { edition } from './edition.js';
import { fresh, startRace } from './race/session.js';
import { selectCourse } from './race/courses.js';
import { scheduleGame } from './race/loop.js';
import { race, track, graphics } from './state.js';
import { update } from './race/simulation.js';
import { raceCamera, render } from './render/scene.js';
import { openEditor } from './editor/studio.js';
import { clearInputs } from './race/input.js';
import { updateAudio } from './race/sound.js';
import { aimMark } from './race/weapons.js';
import { demoTest } from './title/director.js';

import { pathPoint } from './world/path.js';
import { $ } from './render/context.js';
export { pollController };
export { playDemo } from './title/director.js';

export function launch(place) {
  $('handling').textContent = race.leanMode ? 'LEAN' : 'CLASSIC';
  if (place === 'editor') {
    race.mode = 'menu';
    selectCourse(edition ? 'custom' : 'city');
    fresh();
    openEditor();
  } else {
    selectCourse(place);
    startRace();
  }
  scheduleGame();
}

bindAtlas(launch);
$('raceMenu').onclick = $('toTitle').onclick = () => {
  if (document.body.hasAttribute('data-island')) island.edits = blastSites.splice(0);
  for (const attr of ['data-island', 'data-island-tools', 'data-split', 'data-boat'])
    document.body.removeAttribute(attr);
  island.boat = null;
  island.event = null;
  arrive('pier');
  if (island.map) setDestination('bay');
  island.players = 1;
  leaveAwards();
  race.mode = 'menu';
  clearInputs();
  leavePark();
  document.body.classList.remove('walking', 'driving', 'ejected', 'supercar');
  $('prompt').classList.remove('show');
  updateAudio();
  aimMark.style.display = 'none';
  $('overlay').classList.add('hidden');
  window.dispatchEvent(new Event('titlemenu'));
};
if (__TEST__)
  window.playtest = {
    race,
    track,
    update,
    render,
    raceCamera,
    launch,
    demoTest,
    island,
    updateHud,
    loose,
    diag,
    physicsBreakdown,
    graphics,
    get results() {
      return results;
    },
    contactHeight,
    City,
    strikes,
    blastWave,
    stone,
    broken,
    rockTarget,
    scar,
    blastSites,
    grenadeStep,
    dynamics,
    center,
    haulers,
    targetHelicopter: City.targetHelicopter,
    pollController,
    pathPoint,
  };

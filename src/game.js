import { startLocal } from './race/local.js';
import './render/context.js';
import './render/mesh.js';
import './world/terrain.js';
import './render/gear.js';
import './render/rider.js';
import './physics/bodywork.js';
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
  race.wild?.stop();
  $('handling').textContent = race.leanMode ? 'LEAN' : 'CLASSIC';
  if (place === 'editor') {
    race.mode = 'menu';
    selectCourse(edition ? 'custom' : 'city');
    fresh();
    openEditor();
  } else if (place.startsWith('wild-') || place.split(':')[0] === 'only-down') {
    // Keep event-only shaders and geometry off the title and race startup paths.
    return import('./wild/core.js').then(async ({ startWild }) => {
      const [id, option] = place.split(':');
      if (id === 'only-down') {
        const { down } = await import('./down/down.js');
        if (__TEST__) window.playtest.down = down;
        startWild(id, option, down);
      } else startWild(id);
      scheduleGame();
    });
  } else {
    if (place === 'local4') $('vehicleChoice').value = 'bike';
    selectCourse(place === 'local4' ? 'hills' : place);
    startRace();
    if (place === 'local4') startLocal();
  }
  scheduleGame();
}

$('raceMenu').onclick = $('toTitle').onclick = () => {
  leaveAwards();
  race.mode = 'menu';
  clearInputs();
  leavePark();
  race.wild?.stop();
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
    pollController,
    pathPoint,
  };

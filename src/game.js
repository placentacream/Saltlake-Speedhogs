import { leavePark } from './park/mode.js';
import { edition } from './edition.js';
import { fresh, startRace } from './race/session.js';
import { selectCourse } from './race/courses.js';
import { scheduleGame } from './race/loop.js';
import { race, track } from './state.js';
import { update } from './race/simulation.js';
import { render } from './render/scene.js';
import { openEditor } from './editor/studio.js';
import { clearInputs } from './race/input.js';
import { updateAudio } from './race/sound.js';
import { aimMark } from './race/weapons.js';
import { demoTest } from './title/director.js';
import { riderBuffers } from './render/rider.js';
import { pathPoint } from './world/path.js';
import { $ } from './render/context.js';
export { playDemo } from './title/director.js';

export function launch(place) {
  $('sound').textContent = race.sound ? 'SOUND ON' : 'SOUND OFF';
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

$('toTitle').onclick = () => {
  race.mode = 'menu';
  clearInputs();
  leavePark();
  updateAudio();
  aimMark.style.display = 'none';
  $('overlay').classList.add('hidden');
  window.dispatchEvent(new Event('titlemenu'));
};
if (__TEST__) window.playtest = { race, track, update, render, launch, demoTest, riderBuffers, pathPoint };

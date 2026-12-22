import { race, track } from '../state.js';
import { rank } from '../race/results.js';
import { heckle } from './commentary-options.js';
import { oink } from './oink.js';

// Salty heckles from the corner of the screen. Never more than one line at a
// time, never close together, and only about what just happened.
const lines = {
  start: ["LET'S GET MUDDY!", 'KICKSTANDS UP!', 'SNOUTS TO THE WIND!'],
  air: ['HOGS CAN FLY!', 'LOOK MA, NO WHEELS!', 'WHEN PIGS FLY!'],
  lead: ['TOP HOG!', 'EAT OUR DUST!', 'WHOLE HOG, BABY!'],
  wreck: ["THAT'LL BRUISE THE BACON!", 'HAM ON THE ROAD!', 'WALK IT OFF, PORKCHOP!'],
  lava: ['HOT TROTTERS! HOT TROTTERS!', "WHO'S COOKING?"],
  fast: ['GREASED LIGHTNING!', 'NEEEEEE!'],
  last: ['LAST ONE HOME IS SAUSAGE!'],
  finish: ['HOG WILD!'],
};
const gap = 7,
  hold = 2.6;
let said, panel, words;
function reset() {
  said = { run: race.p, until: 0, next: 0, air: 0, place: null, turns: {}, once: new Set() };
}
function say(kind, { force = false } = {}) {
  if (!force && race.elapsed < said.next) return;
  const list = lines[kind],
    turn = (said.turns[kind] = (said.turns[kind] ?? Math.floor(Math.random() * list.length)) + 1);
  words.textContent = list[turn % list.length];
  panel.hidden = false;
  // Restart the entrance.
  panel.classList.remove('pop');
  void panel.offsetWidth;
  panel.classList.add('pop');
  said.until = race.elapsed + hold;
  said.next = race.elapsed + gap;
  if (kind !== 'start') oink(0.3);
}
const first = (key, test) => test && !said.once.has(key) && said.once.add(key);

export function commentary() {
  panel ??= document.getElementById('salty');
  words ??= document.getElementById('saltySays');
  if (!panel) return;
  if (said?.run !== race.p || race.elapsed < said.until - hold - 1) reset();
  if (race.mode !== 'race' || !heckle.on || track.course?.openGround || track.course?.physicsTest) {
    panel.hidden = true;
    return;
  }
  if (race.elapsed > said.until) panel.hidden = true;
  const p = race.p,
    riding = !race.wreck && !race.foot && !race.driven;
  if (first('start', race.elapsed > 0.4)) return say('start', { force: true });
  if (race.finishRun) return void (first('finish', true) && say('finish', { force: true }));
  if (race.wreck) return void (said.down || ((said.down = true), say('wreck')));
  said.down = false;
  if (p.cooking > 0.1) return say('lava');
  if (riding && !p.grounded) said.air = Math.max(said.air, p.airtime || 0);
  else {
    const flown = said.air;
    said.air = 0;
    if (riding && flown > 1.6) return say('air');
  }
  const place = rank();
  if (said.place && place === 1 && said.place > 1 && race.rivals.length && race.elapsed > 6) say('lead');
  said.place = place;
  if (first('fast', riding && p.speed > 52)) return say('fast');
  if (race.rivals.length && place > race.rivals.length && p.d > track.length * 0.7 && first('last', true))
    say('last');
}

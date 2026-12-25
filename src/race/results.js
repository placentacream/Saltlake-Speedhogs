import { recordIslandWin } from '../island/runtime.js';
import { syncMusic } from '../music/player.js';
import { City } from '../world/city.js';
import { $, canvas } from '../render/context.js';
import { clamp } from '../math.js';
import { race, track } from '../state.js';
import { center, grade } from '../world/terrain.js';
import { silverbacks } from './passengers.js';
import { eject } from '../physics/ejection.js';
import { startRace } from './session.js';
import { noticeText } from '../ui/hud.js';
import { entries } from './rivals.js';
import { carStopped } from './driving.js';
import { updateAudio } from './sound.js';
import { aimMark } from './weapons.js';
import { clearInputs } from './input.js';

// Race records live independently of the bodies removed during cleanup.
let results;
function blankStats() {
  return {
    pedestrians: 0,
    police: 0,
    gorillas: 0,
    riders: 0,
    policeKOs: 0,
    helicopters: 0,
    fixtures: 0,
    vehicles: 0,
    damage: 0,
    peak: 0,
  };
}
function resetResults() {
  results = {
    self: blankStats(),
    riders: new WeakMap(),
    crossed: new WeakSet(),
    order: [],
    claims: new WeakMap(),
    eliminated: new WeakSet(),
  };
}
function statsFor(r) {
  if (!r || r.police) return null;
  if (r === race.p || r === race.parkedBike || r === race.driven) return results.self;
  if (!results.riders.has(r)) results.riders.set(r, blankStats());
  return results.riders.get(r);
}
function creditDown(r, by) {
  if (!by || r === race.p || results.eliminated.has(r) || by === results.riders.get(r)) return;
  results.eliminated.add(r);
  if (r.police) {
    by.policeKOs++;
    if (r.health <= 0) by.police++;
  } else by.riders++;
  by.damage += r.police ? 8200 : 4600;
}
// Fictional replacement values. Only charge the newly damaged fraction and
// cap combined claims from several riders at the value of the vehicle.
function repairCost(t, by, fraction) {
  if (!by || !(fraction > 0)) return;
  const prior = results.claims.get(t) || 0;
  const total = Math.min(1, prior + fraction);
  const value = t.cruiser ? 64000 : t.style === 4 ? 220000 : t.b?.rail ? 380000 : t.b ? 125000 : 32000;
  by.damage += (total - prior) * value;
  results.claims.set(t, total);
  if (prior < 1 && total >= 1) by.vehicles++;
}
function finishEntry(r, time, simulated = false) {
  const player = r === race.p;
  const vehicle = player ? race.driven || race.p : r;
  const passengers = track.course?.city ? City.passengers(vehicle) : [];
  if (player && !race.driven && track.course?.jungle && silverbacks.some((g) => g.riding && !g.rag))
    passengers.push({ ape: true });
  return {
    name: player
      ? { human: 'Speedhog', bunny: 'Bunny', skye: 'Skye', custom: 'My rider' }[$('characterChoice').value] ||
        'Speedhog'
      : r.name,
    player,
    time,
    simulated,
    color: r.color,
    pedestrian: r.pedestrian,
    passengers,
    stats: { ...statsFor(r) },
    vehicle: player && race.driven ? 'Car' : 'Bike',
  };
}
function recordCrossings(dt, previous) {
  if (track.course?.openGround) return;
  const field = results.order;
  let changed = false;
  function record(r, start) {
    const gap = r.d - start;
    const fraction = gap > 0 ? clamp((r.d - track.length) / gap, 0, 1) : 0;
    field.push(finishEntry(r, race.elapsed - dt * fraction));
    results.crossed.add(r);
    changed = true;
  }
  for (const r of race.rivals) {
    if (r.police || r.testSpawn || r.dead || r.debris || results.crossed.has(r)) continue;
    const s = statsFor(r);
    s.peak = Math.max(s.peak, Math.abs(r.speed));
    if (r.d >= track.length) record(r, r.racePrev ?? r.d);
  }
  if (!race.finishRun && !race.wreck && (!race.foot || race.driven)) {
    results.self.peak = Math.max(results.self.peak, Math.hypot(race.p.speed, race.p.side));
    if (race.p.d >= track.length && Math.abs(race.p.x) < 6 && Math.cos(race.p.heading) > 0)
      record(race.p, previous);
  }
  if (!changed) return;
  field.sort((a, b) => a.time - b.time);
  if (race.finishRun) return;
  const index = field.findIndex((e) => e.player);
  if (index < 0) return;
  race.finishRun = { time: field[index].time, place: index + 1, car: race.driven, delay: 0, crashed: false };
  race.boosting = false;
  race.p.throttle = 0;
  noticeText('FINISH · BRAKING');
}
// Once the player's stop/crash sequence ends, finish the remaining field
// off camera. Use each rider's pace and course gradient without running
// the whole city for another minute. These times are marked on the board.
function completeField() {
  const rows = results.order;
  if (rows.length >= 3) return;
  const remaining = race.rivals.filter(
    (r) => !r.dead && !r.debris && !r.police && !r.testSpawn && !results.crossed.has(r)
  );
  const candidates = [];
  function run(r, delay) {
    let time = race.elapsed + delay,
      d = r.d,
      v = Math.max(0, r.speed);
    while (d < track.length) {
      const goal = r.base + 3.2 * Math.sin(time * 0.48 + r.phase);
      const acc = clamp((goal - v) * 1.1 - 9.81 * grade(d), -8, 10);
      v = Math.max(1, v + acc * 0.1);
      time += Math.min(0.1, (track.length - d) / v);
      d += v * 0.1;
    }
    candidates.push(finishEntry(r, time, true));
  }
  for (const r of remaining) run(r, 0);
  for (const e of entries) {
    if (!e.bike || !e.runner || e.runner.points || e.runner.escape) continue;
    run(
      { ...e.bike, pedestrian: e.runner, name: 'ROOKIE ' + race.nextEntry++ },
      0.42 + Math.hypot(e.runner.x - center(e.bike.d) - e.bike.x, e.runner.d - e.bike.d) / 5.8
    );
  }
  candidates.sort((a, b) => a.time - b.time);
  rows.push(...candidates.slice(0, 3 - rows.length));
}

function raceDistance() {
  return race.finishRun ? track.length : race.driven ? race.p.d : (race.foot?.lastDistance ?? race.p.d);
}
function playerDistance() {
  return race.driven ? race.p.d : (race.foot?.d ?? race.p.d);
}
function rank() {
  return (
    race.finishRun?.place ??
    1 +
      results.order.length +
      race.rivals.filter(
        (r) => !r.police && !r.testSpawn && !r.dead && !results.crossed.has(r) && r.d > raceDistance()
      ).length
  );
}

// Time and position are recorded at the stripe. Keep the simulation and
// steering live until the vehicle stops, or give a crash time to play out.
function runPastLine(dt) {
  const result = race.finishRun,
    t = result.car;
  if (!t && !race.wreck && race.p.health <= 0) eject(race.p, Math.sign(race.p.side) || 1, race.p.speed);
  const crashNow = t ? t.tumble || t.exploded || race.foot?.fall : race.wreck;
  if (crashNow && !result.crashed) {
    result.crashed = true;
    result.delay = 0;
  }
  const stopped = t ? carStopped(t) : race.p.grounded && Math.hypot(race.p.speed, race.p.side) < 0.55;
  if (stopped || result.crashed) result.delay += dt;
  else result.delay = 0;
  if (result.delay >= (result.crashed ? 1.25 : 0.65)) finish();
}

const podiumSlots = [1, 0, 2];
const medalPaint = ['ffc044', 'c3d9ec', 'ef9260'];
function timeLabel(t) {
  const cs = Math.round(t * 100);
  return Math.floor(cs / 6000) + ':' + ((cs % 6000) / 100).toFixed(2).padStart(5, '0');
}
const placeLabel = (n) => n + (['', 'st', 'nd', 'rd'][n] || 'th');
function selectReport(i) {
  const row = results.order[i],
    s = row.stats;
  for (const [k, button] of results.buttons) button.setAttribute('aria-pressed', String(k === i));
  $('reportName').textContent = placeLabel(i + 1) + ' · ' + row.name + (row.player ? ' (you)' : '');
  const stats = [
    ['Race time', (row.simulated ? '~' : '') + timeLabel(row.time)],
    ['Top km/h', Math.round(s.peak * 3.6)],
    ['Passengers', row.passengers.length],
    ['Pedestrians killed', s.pedestrians],
    ['Police killed', s.police],
    ['Gorillas killed', s.gorillas],
    ['Rider KOs', s.riders],
    ['Police KOs', s.policeKOs],
    ['Helicopters down', s.helicopters],
    ['Vehicles wrecked', s.vehicles],
    ['Fixtures broken', s.fixtures],
    ['Vehicle', row.vehicle],
  ];
  $('statList').innerHTML =
    stats.map(([key, v]) => '<div><dt>' + key + '</dt><dd>' + v + '</dd></div>').join('') +
    '<div class="cost"><dt>Est. property damage</dt><dd>$' +
    Math.round(s.damage).toLocaleString('en-US') +
    '</dd></div>';
}
function finish() {
  if (race.mode !== 'race') return;
  completeField();
  race.mode = 'finished';
  if (race.finishRun.place === 1) recordIslandWin();
  syncMusic();
  race.boosting = false;
  clearInputs();
  updateAudio();
  $('speech').style.display = aimMark.style.display = 'none';
  $('overlay').classList.add('hidden');
  $('awards').hidden = false;
  document.body.classList.add('award-open');
  $('rostrum').appendChild(canvas);
  $('resultCourse').textContent =
    (track.course?.name || 'Race') + ' / ' + (track.length / 1000).toFixed(1) + ' km';
  $('resultPlace').textContent = 'You finished ' + placeLabel(race.finishRun.place);
  const names = $('podiumNames');
  names.textContent = '';
  results.buttons = new Map();
  for (const i of podiumSlots) {
    const row = results.order[i],
      b = document.createElement('button');
    b.style.setProperty('--medal', '#' + medalPaint[i]);
    names.appendChild(b);
    const line = (tag, text) => {
      const el = document.createElement(tag);
      el.textContent = text;
      b.appendChild(el);
    };
    line('strong', placeLabel(i + 1) + ' · ' + (row?.name || '—'));
    if (!row) {
      b.disabled = true;
      continue;
    }
    line('span', (row.simulated ? '~' : '') + timeLabel(row.time) + (row.player ? ' · YOU' : ''));
    if (row.passengers.length)
      line('small', '+ ' + row.passengers.map((w) => (w.ape ? 'Silverback' : 'Passenger')).join(' + '));
    b.onclick = () => selectReport(i);
    results.buttons.set(i, b);
  }
  const mine = race.finishRun.place - 1;
  $('yourResult').hidden = mine < 3;
  if (mine >= 3) {
    $('yourResult').onclick = () => selectReport(mine);
    results.buttons.set(mine, $('yourResult'));
  }
  $('resultHint').textContent =
    'Tap a name for stats.' +
    (results.order.some((r) => r.simulated) ? '  ~ Finish simulated after your stop.' : '');
  selectReport(mine);
  results.clock = 0;
  $('awards').scrollTop = 0;
  $('again').focus({ preventScroll: true });
}
function leaveAwards() {
  if (race.mode !== 'finished') return;
  document.body.insertBefore(canvas, $('gameVersion'));
  document.body.classList.remove('award-open');
  $('awards').hidden = true;
}
$('again').onclick = () => startRace();
export {
  creditDown,
  leaveAwards,
  medalPaint,
  playerDistance,
  podiumSlots,
  raceDistance,
  rank,
  recordCrossings,
  repairCost,
  resetResults,
  results,
  runPastLine,
  statsFor,
};

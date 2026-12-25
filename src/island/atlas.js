import { nearbyTeam, running, standings } from './crews.js';
import { $, canvas } from '../render/context.js';
import { race, track } from '../state.js';
import { views, split } from './local.js';
import { togglePause } from '../race/session.js';
import { drawRadar, drawAtlas, locate } from './chart.js';
import { island, arrive, beginTrial, setDestination } from './runtime.js';
import { courseIds, ids, metres, places, typeFor, timeLabel, stock, distance } from './trips.js';

const labels = { trial: 'Time trial', park: 'Practice', race: 'Race', view: 'Lookout' };
function write(id, text) {
  const node = $(id);
  if (node.textContent !== text) node.textContent = text;
}
function activeRiders() {
  return race.rivals.filter((r) => r.local);
}
let nextRadar = -1;
export function updateIslandHud() {
  const s = island,
    p = s.position || race.p;
  const foot = race.foot && !race.driven;
  if (race.mode !== 'race' && race.mode !== 'paused') return;
  if (race.elapsed === 0 || race.elapsed >= nextRadar || race.elapsed < nextRadar - 0.1) {
    nextRadar = race.elapsed + 1 / 18;
    drawRadar($('islandRadar'), s, p, activeRiders());
  }
  updateLocalHud(s);
  const current = s.here;
  const route = s.route;
  const trial = s.trial;
  const marina = current === 'marina' && s.players === 1 && !trial;
  const touring = trial?.course.id === 'metro' && trial.start != null;
  write(
    'islandRoad',
    s.boat ? 'Salt Lake' : trial && !touring ? places[trial.course.id][1] : s.road || 'Saltlake Island'
  );
  $('islandNav').classList.toggle('caution', !!(route?.advice || route?.missed));
  $('compass').hidden = !route;
  if (route) {
    const next =
      route.line.find((q) => distance(p, q) > Math.max(29, Math.abs(p.speed || 0) * 1.15)) || route.point;
    const turn = Math.atan2(next[0] - p.x, next[1] - p.d) - (p.camera ?? p.heading);
    $('compass').style.transform = 'rotate(' + turn + 'rad)';
    const cue = route.advice;
    write(
      'islandTurn',
      cue
        ? 'Brake  ·  ' + cue.hazard + ' in ' + metres(cue.distance)
        : route.missed
          ? 'Missed gate  ·  ' + metres(distance(p, route.point))
          : route.label + '  ·  ' + metres(route.length)
    );
  } else {
    const course = current && s.map.courses[current];
    const detail = course
      ? labels[typeFor(current)] + '  ·  ' + metres(course.length)
      : current
        ? places[current][1] || 'Lookout'
        : 'Free ride';
    write(
      'islandTurn',
      s.boat ? metres(distance(p, [-896, 16])) + ' to dock' : marina ? 'Boat hire' : detail
    );
  }
  const show = !!(
    current &&
    (places[current][1] || marina) &&
    !trial &&
    !race.rivals.some((p) => p.local && p.trial && !p.trial.done) &&
    !race.wreck &&
    (!foot || marina) &&
    (s.boat || Math.abs(p.speed) < 12) &&
    race.mode === 'race'
  );
  $('islandAction').hidden = !show;
  if (show) {
    write(
      'islandActionType',
      (marina ? 'Marina' : current in stock ? labels[typeFor(current)] : 'Time trial') +
        (matchMedia('(pointer:coarse)').matches ? '' : '  /  Enter')
    );
    write(
      'islandActionName',
      marina
        ? s.boat
          ? 'Return to dock'
          : 'Take a boat'
        : typeFor(current) === 'race'
          ? s.players > 1
            ? 'Race together'
            : 'Start race'
          : places[current][1]
    );
  }
  const result = s.result && s.result.until > race.elapsed ? s.result : null;
  $('islandTime').hidden = !(trial || result);
  if (trial) write('islandTime', trial.start === null ? 'Ride to start' : timeLabel(trial.elapsed));
  else if (result) write('islandTime', (result.faster ? 'New best  ' : 'Finish  ') + result.label);
  const team =
    s.boat || trial || result || s.players > 1 || race.wreck || race.mode !== 'race'
      ? null
      : nearbyTeam(s, p);
  const leader = team?.riders.find(running);
  $('islandCrew').hidden = !leader;
  if (leader) {
    write('crewTitle', team.title);
    write('crewLap', 'Lap ' + leader.lap);
    write('crewRanks', standings(team));
  }
  $('islandHelp').hidden = race.elapsed > 14 || !!trial || !!foot || !!race.wreck;
}
function updateLocalHud(s) {
  const el = $('localViews');
  el.hidden = !split();
  if (el.hidden) return;
  const riders = [race.p, ...activeRiders()];
  const frames = views(innerWidth, innerHeight, riders.length);
  if (el.children.length !== riders.length)
    el.replaceChildren(
      ...riders.map(() => {
        const status = document.createElement('div');
        status.innerHTML = '<b></b><span></span><i>↑</i>';
        return status;
      })
    );
  riders.forEach((p, i) => {
    const [x, y, w, h] = frames[i];
    const item = el.children[i],
      [badge, label, arrow] = item.children;
    const trial = i ? p.trial : s.trial;
    const result = s.localResults.find((r) => r.player === i + 1);
    const gate = trial?.course.gates[trial.index]?.point ?? (s.gps && s.map.nodes[s.gps.id]);
    item.style.left = x + 10 + 'px';
    item.style.bottom = y + 10 + 'px';
    item.style.maxWidth = w - 24 + 'px';
    badge.style.background = '#' + p.color;
    badge.textContent = 'P' + (i + 1);
    const speed = Math.round(3.6 * Math.hypot(p.speed, p.side));
    const score = trial
      ? '  ·  ' +
        Math.min(trial.index + 1, trial.course.gates.length) +
        '/' +
        trial.course.gates.length +
        '  ' +
        timeLabel(trial.elapsed)
      : '';
    label.textContent = result
      ? '#' + (s.localResults.indexOf(result) + 1) + '  ' + timeLabel(result.elapsed)
      : p.dead || (i === 0 && race.wreck)
        ? 'Remounting'
        : speed + ' km/h' + score;
    arrow.hidden = !gate || !!result;
    if (gate)
      arrow.style.transform = 'rotate(' + (Math.atan2(gate[0] - p.x, gate[1] - p.d) - p.camera) + 'rad)';
  });
}
export function bindAtlas(launch) {
  const dialog = $('islandAtlas'),
    select = $('atlasPlaces');
  for (const id of ids) select.add(new Option(places[id][0], id));
  const crewOptions = document.createElement('optgroup');
  crewOptions.label = 'Roaming racers';
  const byId = (id) => island.life.teams.find((t) => t.id === id);
  function show(id = select.value) {
    const s = island;
    select.value = id;
    const crew = byId(id);
    const meters = drawAtlas($('islandChart'), s, id, s.position || race.p, activeRiders(), crew);
    if (crew) {
      const leader = crew.riders.find(running) ?? crew.riders[0];
      write('atlasType', 'Roaming racers  /  Lap ' + leader.lap);
      write('atlasDetail', standings(crew) + '  ·  ' + metres(crew.route.length) + ' loop');
      $('atlasCancel').hidden = $('atlasStart').hidden = true;
      write('atlasRoute', s.team === crew ? 'Clear route' : 'Trace loop');
      write('atlasGo', 'Ride along');
    } else showPlace(s, id, meters);
    write('atlasProgress', progressText(s));
    $('riderCount').value = String(s.players);
    write(
      'localHint',
      s.players > 1
        ? 'P1 Shift + A/D/S · P2 ↑ ← → ↓ · P3 T/F/G/H · P4 I/J/K/L or gamepads'
        : crew
          ? 'Ride along starts you just ahead of the pack.'
          : 'Tap a pin or pick a crew to ride with.'
    );
  }
  function showPlace(s, id, meters) {
    const kind = typeFor(id);
    const course = s.map.courses[id];
    write('atlasType', labels[kind] + (s.progress.visited[id] ? '  /  Visited' : '  /  Unexplored'));
    const best = s.progress.best[id];
    const active = s.trial?.course.id === id;
    write(
      'atlasDetail',
      [
        active
          ? 'Gate ' + (s.trial.index + 1) + ' / ' + course.gates.length
          : meters > 40
            ? metres(meters) + ' away'
            : 'You’re here',
        active
          ? metres(s.route?.length ?? course.length) + ' left'
          : course
            ? metres(course.length) + ' event'
            : places[id][1],
        best ? 'Best ' + timeLabel(best) : s.progress.wins[id] ? 'Race won' : '',
      ]
        .filter(Boolean)
        .join('   ·   ')
    );
    const rental = id === 'marina' && s.players === 1;
    $('atlasStart').hidden = active || (kind === 'view' && !rental);
    write(
      'atlasStart',
      rental
        ? s.boat
          ? 'Resume boat ride'
          : 'Take a boat'
        : kind === 'park' && s.players > 1
          ? 'Ride together'
          : kind === 'race'
            ? s.players > 1
              ? 'Race together'
              : 'Start race'
            : kind === 'park'
              ? 'Enter ' + places[id][1]
              : places[id][1] || 'Ride'
    );
    $('atlasCancel').hidden = !s.trial && !activeRiders().some((p) => p.trial && !p.trial.done);
    write('atlasRoute', active ? 'Resume' : s.gps?.id === id ? 'Clear route' : 'Set route');
    write('atlasGo', active ? 'Restart trial' : 'Fast travel');
  }
  function progressText(s) {
    return (
      Object.keys(s.progress.visited).length +
      ' / ' +
      ids.length +
      ' places   ·   ' +
      Object.keys(s.progress.best).filter((k) => typeFor(k) === 'trial').length +
      ' / ' +
      ids.filter((k) => typeFor(k) === 'trial').length +
      ' trials  ·  ' +
      ids.filter((id) => typeFor(id) === 'race' && s.progress.wins[id]).length +
      ' / ' +
      ids.filter((id) => typeFor(id) === 'race').length +
      ' wins'
    );
  }
  function open() {
    if (!track.course?.island || dialog.open) return;
    if (race.mode === 'race') togglePause();
    if (race.mode !== 'paused') return;
    $('overlay').classList.add('hidden');
    crewOptions.remove();
    const teams = island.life.closed ? [] : island.life.teams.filter((t) => t.riders.some(running));
    $('crewLegend').hidden = !teams.length;
    if (teams.length) {
      crewOptions.replaceChildren(...teams.map((t) => new Option(t.title, t.id)));
      select.append(crewOptions);
    }
    dialog.showModal();
    show(
      island.trial?.course.id ||
        (teams.includes(island.team) && island.team.id) ||
        island.here ||
        island.gps?.id ||
        'pier'
    );
    $('atlasPlaces').focus({ preventScroll: true });
  }
  function close() {
    if (dialog.open) dialog.close();
    if (race.mode === 'paused') togglePause();
    canvas.focus();
  }
  function travel(id, trial = false, boat = false) {
    close();
    island.event = null;
    island.launching = boat;
    island.result = null;
    if (trial) beginTrial(id);
    else {
      const crew = byId(id);
      arrive(crew ? crew.route.stops[0] : id);
      setDestination(null);
      island.team = crew || null;
    }
    launch('island');
  }
  function event(id) {
    if (id === 'marina' && island.players === 1) {
      if (island.boat && dialog.open) return close();
      return travel(id, false, !island.boat);
    }
    if (!id || !places[id][1]) return;
    if (island.players > 1 && !island.map.courses[id]) {
      travel(id);
      return;
    }
    if (id in stock && !(island.players > 1 && island.map.courses[id])) {
      close();
      island.event = id;
      island.result = island.trial = null;
      launch(courseIds[id] ?? id);
    } else travel(id, true);
  }
  function back() {
    const id = island.event;
    if (!id) return;
    const finished = race.mode === 'finished';
    travel(finished ? stock[id] : id);
  }
  $('islandChart').onclick = (ev) => show(locate($('islandChart'), ev));
  $('islandMapButton').onclick = $('openIsland').onclick = open;
  $('islandAction').onclick = () => {
    if (!$('islandAction').hidden) event(island.here);
  };
  $('returnIsland').onclick = $('awardsIsland').onclick = back;
  $('atlasGo').onclick = () => travel(select.value, island.trial?.course.id === select.value);
  $('atlasStart').onclick = () => event(select.value);
  function cancelTrial() {
    island.trial = island.result = null;
    island.localResults = [];
    for (const p of activeRiders()) {
      p.trial = p.route = null;
      p.nextRoute = 0;
    }
  }
  $('atlasRoute').onclick = () => {
    if (island.trial?.course.id === select.value) return close();
    cancelTrial();
    if (island.boat) travel('marina');
    const team = byId(select.value);
    if (team) {
      const clear = island.team === team;
      setDestination(null);
      if (!clear) island.team = team;
    } else setDestination(island.gps?.id === select.value ? null : select.value);
    close();
  };
  $('atlasCancel').onclick = () => {
    cancelTrial();
    setDestination(null);
    close();
  };
  $('atlasClose').onclick = close;
  dialog.oncancel = (e) => {
    e.preventDefault();
    close();
  };
  select.onchange = () => show();
  function cycle(dir) {
    const count = select.options.length;
    show(select.options[(select.selectedIndex + dir + count) % count].value);
  }
  $('prevPlace').onclick = () => cycle(-1);
  $('nextPlace').onclick = () => cycle(1);
  $('riderCount').onchange = () => {
    island.players = Number($('riderCount').value);
    travel(select.value);
  };
  $('toolsIsland').onclick = () => {
    const on = document.body.toggleAttribute('data-island-tools');
    $('toolsIsland').setAttribute('aria-expanded', on);
  };
  window.addEventListener('resize', () => {
    if (dialog.open) show();
  });
  window.addEventListener('keydown', (e) => {
    if (!track.course?.island || e.ctrlKey || e.metaKey || e.altKey) return;
    if (race.mode !== 'race' || e.repeat) return;
    if (e.key === 'Tab' || e.key.toLowerCase() === 'i') {
      e.preventDefault();
      open();
    } else if (e.key === 'Enter' && !$('islandAction').hidden) {
      e.preventDefault();
      event(island.here);
    }
  });
}

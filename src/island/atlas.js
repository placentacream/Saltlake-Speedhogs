import { nearbyTeam, running, standings } from './crews.js';
import { $, canvas } from '../render/context.js';
import { race, track, usesChassis } from '../state.js';
import { views, split } from './local.js';
import { togglePause } from '../race/session.js';
import { drawRadar, drawAtlas, locate } from './chart.js';
import { island, arrive, beginTrial, setDestination } from './runtime.js';
import { courseIds, ids, metres, places, typeFor, timeLabel, stock, distance } from './trips.js';
import { medalForTime, showdownStandings, startShowdown, trapMedal, trialMedals } from './activities.js';
import { sectionAt } from './sections.js';
import { rampPoint } from './ramps.js';
import { noticeText } from '../ui/hud.js';

const labels = { trial: 'Time trial', park: 'Practice', race: 'Race', view: 'Lookout' };
const moods = ['Day', 'Sunset', 'Night'];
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
  const sd = s.showdown;
  const marina = current === 'marina' && s.players === 1 && !trial && !sd;
  const touring = trial?.course.id === 'metro' && trial.start != null;
  write(
    'islandRoad',
    s.boat
      ? 'Salt Lake'
      : sd
        ? sd.team.title
        : trial && !touring
          ? places[trial.course.id][1]
          : s.road || 'Saltlake Island'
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
    const fast = !s.boat && Math.abs(p.speed || 0) >= 12;
    const detail = course
      ? fast
        ? places[current][1] + '  ·  Slow to start'
        : labels[typeFor(current)] + '  ·  ' + metres(course.length)
      : current
        ? places[current][1]
          ? fast
            ? places[current][1] + '  ·  Slow to start'
            : places[current][1]
          : 'Lookout'
        : 'Free ride';
    write(
      'islandTurn',
      s.boat ? metres(distance(p, [-896, 16])) + ' to dock' : marina ? 'Boat hire' : detail
    );
  }
  const team =
    s.boat || trial || s.players > 1 || race.wreck || race.mode !== 'race'
      ? null
      : sd
        ? sd.team
        : s.result && s.result.until > race.elapsed
          ? null
          : nearbyTeam(s, p);
  const leader = team?.riders.find(running);
  const showPlaceAction = !!(
    current &&
    (places[current][1] || marina) &&
    !trial &&
    !sd &&
    !race.rivals.some((r) => r.local && r.trial && !r.trial.done) &&
    !race.wreck &&
    (!foot || marina) &&
    (s.boat || Math.abs(p.speed) < 12) &&
    race.mode === 'race'
  );
  const showCrewAction = !!(
    !showPlaceAction &&
    leader &&
    !sd &&
    !trial &&
    !s.boat &&
    s.players === 1 &&
    !foot &&
    !race.wreck &&
    race.mode === 'race'
  );
  const show = showPlaceAction || showCrewAction;
  $('islandAction').hidden = !show;
  $('islandAction').dataset.crew = showCrewAction ? team.id : '';
  if (showCrewAction) {
    write('islandActionType', 'Crew showdown' + (matchMedia('(pointer:coarse)').matches ? '' : '  /  Enter'));
    write('islandActionName', 'Challenge ' + team.title);
  } else if (showPlaceAction) {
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
  $('islandTime').hidden = !(trial || sd || result);
  if (trial)
    write(
      'islandTime',
      trial.start === null
        ? 'Ride to start'
        : 'G ' + (trial.index + 1) + '/' + trial.course.gates.length + '  ·  ' + timeLabel(trial.elapsed)
    );
  else if (sd) write('islandTime', '#' + sd.place + '/' + sd.total + '  ·  ' + timeLabel(sd.elapsed));
  else if (result) write('islandTime', (result.faster ? 'New best  ' : 'Finish  ') + result.label);
  $('islandCrew').hidden = !leader;
  if (leader) {
    write('crewTitle', team.title);
    write('crewLap', sd ? 'Showdown  ·  ' + metres(Math.max(0, sd.lap - sd.progress)) : 'Lap ' + leader.lap);
    write('crewRanks', sd ? showdownStandings(sd) : standings(team));
  }
  const stuntEl = $('islandStunt');
  if (stuntEl) {
    const st = s.stunt;
    const live =
      st && !split() && !trial && !race.wreck && race.mode === 'race' && (st.points > 0 || st.live);
    const banked = st && !live && !split() && !trial && race.mode === 'race' && st.banked;
    stuntEl.hidden = !(live || banked);
    stuntEl.classList.toggle('banked', !!banked);
    stuntEl.classList.toggle('lost', !!banked?.lost);
    if (live) {
      write(
        'stuntScore',
        (st.mult > 1 ? 'x' + st.mult + '  ·  ' : '') + Math.round(st.points).toLocaleString('en-US')
      );
      const feed = [...st.moves.slice(-2), st.live].filter(Boolean).join('  ·  ');
      write('stuntMoves', feed || 'Combo');
    } else if (banked) {
      write('stuntScore', banked.text);
      write(
        'stuntMoves',
        s.progress?.bestCombo ? 'Best ' + s.progress.bestCombo.toLocaleString('en-US') : ''
      );
    }
  }
  $('islandHelp').hidden = race.elapsed > 14 || !!trial || !!sd || !!foot || !!race.wreck;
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
  const trapOptions = document.createElement('optgroup');
  trapOptions.label = 'Speed traps';
  const rampOptions = document.createElement('optgroup');
  rampOptions.label = 'Stunt ramps';
  const crewOptions = document.createElement('optgroup');
  crewOptions.label = 'Roaming racers';
  const byId = (id) => island.life.teams.find((t) => t.id === id);
  const trapById = (id) => island.map?.activities?.traps.find((t) => t.id === id);
  const rampById = (id) => island.map?.activities?.ramps?.find((r) => r.id === id);
  function show(id = select.value) {
    const s = island;
    select.value = id;
    const crew = byId(id);
    const trap = trapById(id);
    const ramp = rampById(id);
    const meters = drawAtlas($('islandChart'), s, id, s.position || race.p, activeRiders(), crew, trap, ramp);
    if (crew) {
      const leader = crew.riders.find(running) ?? crew.riders[0];
      const racing = s.showdown?.team === crew;
      const won = !!s.progress.crews?.[crew.id];
      write('atlasType', 'Roaming racers  /  Lap ' + leader.lap + (won ? '  ·  Beaten' : ''));
      write('atlasDetail', standings(crew) + '  ·  ' + metres(crew.route.length) + ' loop');
      $('atlasCancel').hidden = !s.showdown;
      write('atlasCancel', 'End showdown');
      $('atlasStart').hidden = racing || s.players > 1;
      write('atlasStart', won ? 'Rematch crew' : 'Challenge crew');
      write('atlasRoute', racing ? 'Resume' : s.team === crew ? 'Clear route' : 'Trace loop');
      write('atlasGo', 'Ride along');
    } else if (trap) {
      const best = s.progress.traps?.[trap.id] || 0;
      const medal = trapMedal(trap, best);
      write(
        'atlasType',
        'Speed trap  ·  ' +
          sectionAt(trap.x, trap.d) +
          '  /  ' +
          (medal || (best ? 'Recorded' : 'Unrecorded'))
      );
      write(
        'atlasDetail',
        [
          meters > 40 ? metres(meters) + ' away' : 'Nearby',
          best ? 'Best ' + best + ' km/h' : 'Gold ' + trap.targets[2] + ' km/h',
          best && medal !== 'Gold' ? 'Gold ' + trap.targets[2] + ' km/h' : '',
        ]
          .filter(Boolean)
          .join('   ·   ')
      );
      $('atlasStart').hidden = true;
      $('atlasCancel').hidden = !s.trial && !s.showdown;
      write('atlasCancel', s.showdown ? 'End showdown' : 'End time trial');
      write('atlasRoute', s.gps?.id === trap.id ? 'Clear route' : 'Set route');
      write('atlasGo', 'Fast travel');
    } else if (ramp) {
      write('atlasType', 'Stunt ramp  ·  ' + sectionAt(ramp.x, ramp.d));
      write(
        'atlasDetail',
        [meters > 40 ? metres(meters) + ' away' : 'Nearby', ramp.height + ' m kicker  ·  Golden ring launch']
          .filter(Boolean)
          .join('   ·   ')
      );
      $('atlasStart').hidden = true;
      $('atlasCancel').hidden = !s.trial && !s.showdown;
      write('atlasCancel', s.showdown ? 'End showdown' : 'End time trial');
      write('atlasRoute', s.gps?.id === ramp.id ? 'Clear route' : 'Set route');
      write('atlasGo', 'Fast travel');
    } else showPlace(s, id, meters);
    write('atlasProgress', progressText(s));
    $('riderCount').value = String(s.players);
    if ($('skyMood')) $('skyMood').value = String(s.mood || 0);
    write(
      'localHint',
      s.players > 1
        ? 'P1 Shift + A/D/' +
            (usesChassis() ? 'Space' : 'S') +
            ' · P2 ↑ ← → ↓ · P3 T/F/G/H · P4 I/J/K/L or gamepads'
        : crew
          ? 'Challenge starts a 1-lap showdown in traffic. Ride along joins ahead.'
          : trap
            ? 'Fast travel places you on a 175 m run-up facing the speed trap.'
            : ramp
              ? 'Fast travel lines you up ' + ramp.runup + ' m before the ramp.'
              : 'Tap any pin, speed trap, ramp or crew. Press L to change sky.'
    );
  }
  function showPlace(s, id, meters) {
    const kind = typeFor(id);
    const course = s.map.courses[id];
    const [px, pd] = s.map.nodes[id];
    write(
      'atlasType',
      labels[kind] +
        '  ·  ' +
        sectionAt(px, pd) +
        (s.progress.visited[id] ? '  /  Visited' : '  /  Unexplored')
    );
    const best = s.progress.best[id];
    const active = s.trial?.course.id === id;
    const medal = best && course ? medalForTime(course, best) : '';
    const targets = !best && course && kind === 'trial' ? trialMedals(course) : null;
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
        best
          ? 'Best ' + timeLabel(best) + (medal ? ' (' + medal + ')' : '')
          : targets
            ? 'Gold ' + timeLabel(targets.gold)
            : s.progress.wins[id]
              ? 'Race won'
              : '',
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
    $('atlasCancel').hidden =
      !s.trial && !s.showdown && !activeRiders().some((p) => p.trial && !p.trial.done);
    write('atlasCancel', s.showdown ? 'End showdown' : 'End time trial');
    write('atlasRoute', active ? 'Resume' : s.gps?.id === id ? 'Clear route' : 'Set route');
    write('atlasGo', active ? 'Restart trial' : 'Fast travel');
  }
  function progressText(s) {
    const traps = Object.keys(s.progress.traps || {}).length,
      trapTotal = s.map.activities?.traps.length || 0;
    const rings = Object.keys(s.progress.rings || {}).length,
      ringTotal = s.map.activities?.rings.length || 0;
    const crews = Object.keys(s.progress.crews || {}).length;
    return (
      Object.keys(s.progress.visited).length +
      '/' +
      ids.length +
      ' places · ' +
      Object.keys(s.progress.best).filter((k) => typeFor(k) === 'trial').length +
      '/' +
      ids.filter((k) => typeFor(k) === 'trial').length +
      ' trials · ' +
      traps +
      '/' +
      trapTotal +
      ' traps · ' +
      rings +
      '/' +
      ringTotal +
      ' rings · ' +
      crews +
      '/8 crews'
    );
  }
  function open() {
    if (!track.course?.island || dialog.open) return;
    if (race.mode === 'race') togglePause();
    if (race.mode !== 'paused') return;
    $('overlay').classList.add('hidden');
    trapOptions.remove();
    rampOptions.remove();
    crewOptions.remove();
    const traps = island.map?.activities?.traps || [];
    if (traps.length) {
      trapOptions.replaceChildren(...traps.map((t) => new Option(t.name + ' trap', t.id)));
      select.append(trapOptions);
    }
    const ramps = island.map?.activities?.ramps || [];
    if (ramps.length) {
      rampOptions.replaceChildren(...ramps.map((r) => new Option(r.name, r.id)));
      select.append(rampOptions);
    }
    const teams = island.life.closed ? [] : island.life.teams.filter((t) => t.riders.some(running));
    $('crewLegend').hidden = !teams.length;
    if (teams.length) {
      crewOptions.replaceChildren(...teams.map((t) => new Option(t.title, t.id)));
      select.append(crewOptions);
    }
    dialog.showModal();
    show(
      island.trial?.course.id ||
        island.showdown?.team.id ||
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
  function travel(id, trial = false, boat = false, showdown = false) {
    close();
    island.event = null;
    island.launching = boat;
    island.result = null;
    const trap = trapById(id);
    const ramp = rampById(id);
    if (trial) beginTrial(id);
    else if (trap) {
      arrive('pier', { ...trap.approach });
      setDestination(trap.id);
    } else if (ramp) {
      const [x, d] = rampPoint(ramp, -ramp.runup);
      arrive('pier', { x, d, alt: island.map.heightAt(x, d), heading: ramp.heading, pitch: 0 });
      setDestination(ramp.id);
    } else {
      const crew = byId(id);
      arrive(crew ? crew.route.stops[0] : id);
      setDestination(null);
      island.team = crew || null;
    }
    launch('island');
    if (showdown) {
      const crew = byId(id);
      if (crew) startShowdown(island, crew, race);
    }
  }
  function event(id) {
    const crew = byId(id);
    if (crew && island.players === 1) {
      if (dialog.open) return travel(id, false, false, true);
      startShowdown(island, crew, race);
      noticeText('SHOWDOWN  ·  1 LAP VS ' + crew.title.toUpperCase());
      return;
    }
    if (id === 'marina' && island.players === 1) {
      if (island.boat && dialog.open) return close();
      return travel(id, false, !island.boat);
    }
    if (!id || !places[id]?.[1]) return;
    if (island.players > 1 && !island.map.courses[id]) {
      travel(id);
      return;
    }
    if (id in stock && !(island.players > 1 && island.map.courses[id])) {
      close();
      island.event = id;
      island.result = island.trial = island.showdown = null;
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
    if ($('islandAction').hidden) return;
    const crewId = $('islandAction').dataset.crew;
    event(crewId || island.here);
  };
  $('returnIsland').onclick = $('awardsIsland').onclick = back;
  $('atlasGo').onclick = () => travel(select.value, island.trial?.course.id === select.value);
  $('atlasStart').onclick = () => event(select.value);
  function cancelTrial() {
    island.trial = island.showdown = island.result = null;
    island.localResults = [];
    for (const p of activeRiders()) {
      p.trial = p.route = null;
      p.nextRoute = 0;
    }
  }
  $('atlasRoute').onclick = () => {
    if (island.trial?.course.id === select.value || island.showdown?.team.id === select.value) return close();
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
  if ($('skyMood'))
    $('skyMood').onchange = () => {
      island.mood = Number($('skyMood').value);
    };
  $('toolsIsland').onclick = () => {
    const on = document.body.toggleAttribute('data-island-tools');
    $('toolsIsland').setAttribute('aria-expanded', on);
  };
  window.addEventListener('resize', () => {
    if (dialog.open) show();
  });
  let lastGasHint = -10;
  window.addEventListener('keydown', (e) => {
    if (!track.course?.island || e.ctrlKey || e.metaKey || e.altKey) return;
    if (race.mode !== 'race' || e.repeat) return;
    const k = e.key.toLowerCase();
    if (e.key === 'Tab' || k === 'i') {
      e.preventDefault();
      open();
    } else if (k === 'l' && island.players === 1) {
      island.mood = ((island.mood || 0) + 1) % 3;
      noticeText('SKY  ·  ' + moods[island.mood].toUpperCase());
    } else if (
      (k === 'w' || e.key === 'ArrowUp') &&
      island.players === 1 &&
      !island.boat &&
      !race.foot &&
      !race.wreck &&
      race.p.grounded &&
      Math.abs(race.p.speed || 0) < 0.8 &&
      race.elapsed - lastGasHint > 2.5
    ) {
      lastGasHint = race.elapsed;
      noticeText('HOLD SHIFT FOR GAS  ·  A / D STEER');
    } else if (e.key === 'Enter' && !$('islandAction').hidden) {
      e.preventDefault();
      const crewId = $('islandAction').dataset.crew;
      event(crewId || island.here);
    }
  });
}

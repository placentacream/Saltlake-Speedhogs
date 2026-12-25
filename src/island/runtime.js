import { launchBoat } from './boating.js';
import { meetTeam, teamGuide } from './crews.js';
import { roadAdvice } from './advice.js';
import { districts } from './scenery.js';
import { buildIsland } from './terrain.js';
import { launch, sea, airpark, yard } from './network.js';
import {
  eventCourse,
  ids,
  loadProgress,
  saveProgress,
  nearPlace,
  departure,
  spawnAt,
  distance,
  places,
  timeLabel,
  tickTrial,
  trialAt,
} from './trips.js';

export const island = {
  map: null,
  progress: null,
  point: launch,
  here: null,
  position: null,
  trial: null,
  gps: null,
  team: null,
  boat: null,
  route: null,
  event: null,
  edits: [],
  players: 1,
};
export function islandCourse(copper) {
  if (!island.map) {
    const map = (island.map = buildIsland(copper));
    map.courses = Object.fromEntries(ids.map((id) => [id, eventCourse(map, id)]));
    map.districts = districts(map);
    map.course.roadside = map.districts.visit;
    island.progress = loadProgress();
    setDestination('bay');
  }
  return island.map.course;
}
export function recordIslandWin() {
  const { event, progress } = island;
  if (!event || !progress || progress.wins[event]) return;
  progress.wins[event] = true;
  saveProgress(progress);
}
export function setDestination(id) {
  island.team = null;
  island.gps = id ? { id, tree: island.map.pathsTo(id) } : null;
  island.route = null;
  island.nextUpdate = 0;
}
export function arrive(id) {
  island.team = null;
  island.result = null;
  island.point = id;
  island.trial = null;
  island.route = null;
}
export function beginTrial(id) {
  arrive(id);
  island.trial = trialAt(island.map.courses[id]);
  setDestination(null);
}
export function enterIsland() {
  const s = island;
  s.result = null;
  s.boat = s.launching ? launchBoat() : null;
  s.launching = false;
  s.spawn = s.trial
    ? spawnAt(s.map, s.point)
    : s.team
      ? meetTeam(s.map, s.life, s.team)
      : departure(s.map, s.point);
  // A zero-speed drop-in can land on a steep grade. Keep the parked
  // rider's feet down until their first command or an external impact.
  s.spawn.standingStart = !s.trial;
  s.here = s.team ? nearPlace(s.map, s.spawn) : s.point;
  s.position = { ...s.spawn, speed: 0 };
  s.trial = s.trial ? trialAt(s.trial.course) : null;
  if (s.boat) s.position = s.boat;
  else plan(s.position);
  s.nextUpdate = s.splash = s.downTime = 0;
  if (!s.trial && !s.gps && !s.team && s.point === launch) setDestination('bay');
  return s.spawn;
}
export function roadPenalty(p) {
  if (Math.abs(p.x - airpark[0]) < 222 && p.d - airpark[1] > -40 && p.d - airpark[1] < 695) return 0;
  if (Math.abs(p.x - yard[0]) < 145 && Math.abs(p.d - yard[1]) < 135) return 0;
  const near = island.map.nearest(p.x, p.d, 32);
  if (!near) return 2;
  return Math.max(near.r.kind === 'trail' ? 0.68 : 0, near.dist - near.r.width);
}
function plan(p) {
  const { map } = island;
  const near = map.nearest(p.x, p.d, 155);
  island.road =
    island.here && distance(p, map.nodes[island.here]) < 17
      ? places[island.here][0]
      : near && near.dist < near.r.width + 7
        ? near.r.name
        : Math.abs(p.x - airpark[0]) < 230 && p.d - airpark[1] > -80 && p.d - airpark[1] < 710
          ? 'Skyline Airpark'
          : 'Backcountry';
  island.route = guidanceFor(p, island.trial, near);
}
export function guidanceFor(p, trial, near) {
  const route = findRoute(p, trial, near);
  if (route && !route.missed && p.grounded) {
    route.advice = roadAdvice(route.line, Math.hypot(p.speed, p.side || 0), p.build?.grip);
  }
  return route;
}
function findRoute(p, trial, near) {
  const { map, gps } = island;
  if (trial) {
    if (trial.done) return null;
    const { course, index } = trial,
      gate = course.gates[index];
    // Route guidance only advances within the current leg, even where the
    // route crosses itself or reuses the start line.
    let win = gate.at,
      best = Infinity;
    for (let j = trial.index ? course.gates[index - 1].at : 0; j <= gate.at; j++) {
      const dist = distance(p, course.line[j]);
      if (dist < best) {
        win = j;
        best = dist;
      }
    }
    // The radar shows at most 502 m ahead. Keep the live guidance small
    // even on the full tour, while the paused map can show the whole lap.
    let stop = win;
    while (stop < course.line.length && course.stages[stop] - course.stages[win] <= 545) stop++;
    const missed = win === gate.at && best > 20;
    return {
      line: missed ? [[p.x, p.d, p.alt], gate.point] : course.line.slice(win, stop),
      missed,
      gate,
      finish: index + 1 === course.gates.length,
      length: course.length - course.stages[win] + best,
      label: 'Gate ' + (index + 1) + ' / ' + course.gates.length,
      point: gate.point,
    };
  } else if (island.team) {
    return teamGuide(island.team, p, map, near);
  } else if (gps) {
    near ??= map.nearest(p.x, p.d, 155);
    const dest = map.nodes[gps.id],
      gap = distance(p, dest);
    const route = near && near.dist < gap ? map.route(near, gps.tree) : { line: [dest], length: 0 };
    if (route.line[0] === dest) route.length = gap;
    else route.length += near.dist;
    return { ...route, label: places[gps.id][0], point: dest };
  }
  return null;
}
// A shared start, independent checkpoint state and individual reset penalties.
export function advanceTrial(race, trial, p) {
  const waiting = trial.start === null;
  const crossed = tickTrial(trial, p, race.elapsed);
  if (waiting && trial.start !== null && island.players > 1) {
    if (island.trial) island.trial.start = trial.start;
    for (const other of race.rivals) if (other.local && other.trial) other.trial.start = trial.start;
  }
  if (crossed && trial.done && island.players > 1) {
    island.localResults.push({ player: (p.local || 0) + 1, elapsed: trial.elapsed });
    island.localResults.sort((a, b) => a.elapsed - b.elapsed);
  }
  return crossed;
}
export function islandStep(race, dt, notify, reset) {
  if (island.boat) return;
  const p =
      race.foot && !race.driven
        ? { ...race.foot, alt: race.foot.y, heading: race.foot.view, speed: 0 }
        : race.p,
    s = island;
  if (race.wreck) {
    if (s.players > 1 && (s.downTime += dt) > 5) {
      s.downTime = 0;
      reset();
    }
    return;
  }
  s.downTime = 0;
  s.position = p;
  if (p.alt < sea - 0.64) {
    s.splash += dt;
    if (s.splash > 0.38) {
      s.splash = 0;
      reset();
      notify('BACK ON SHORE');
    }
    return;
  }
  s.splash = 0;
  const trial = s.trial;
  if (trial && (!race.foot || race.driven) && advanceTrial(race, trial, p)) {
    s.nextUpdate = 0;
    if (trial.done) {
      const { id } = trial.course;
      const best = s.progress.best[id];
      const faster = !best || trial.elapsed < best;
      if (faster) {
        s.progress.best[id] = trial.elapsed;
        saveProgress(s.progress);
      }
      s.result = {
        id,
        until: race.elapsed + 6,
        elapsed: trial.elapsed,
        faster,
        label: timeLabel(trial.elapsed),
      };
      s.trial = null;
    }
  }
  if ((s.nextUpdate -= dt) > 0) return;
  s.nextUpdate = 0.1;
  const id = (s.here = nearPlace(s.map, p));
  if (id) {
    const visited = s.progress.visited;
    if (!visited[id]) {
      visited[id] = true;
      saveProgress(s.progress);
      if (!trial && race.elapsed > 1)
        notify(places[id][0] + '  ·  ' + Object.keys(visited).length + ' / ' + ids.length);
    }
    if (s.gps?.id === id) setDestination(null);
  }
  plan(p);
}

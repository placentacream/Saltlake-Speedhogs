import { launchBoat } from './boating.js';
import { meetTeam, teamGuide } from './crews.js';
import { roadAdvice } from './advice.js';
import { districts } from './scenery.js';
import { buildIsland, onApron } from './terrain.js';
import { onRamp } from './ramps.js';
import { launch, sea, yard } from './network.js';
import { buildActivities, medalForTime, showdownGuide, stepActivities, stepShowdown } from './activities.js';
import { sectionAt } from './sections.js';
import { freshStunt, stepStunts } from './stunts.js';
import { islandChime } from './audio.js';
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
  showdown: null,
  boat: null,
  route: null,
  event: null,
  edits: [],
  players: 1,
  mood: 0,
  stunt: null,
  customSpawn: null,
};
export function islandCourse(copper) {
  if (!island.map) {
    const map = (island.map = buildIsland(copper));
    map.courses = Object.fromEntries(ids.map((id) => [id, eventCourse(map, id)]));
    map.activities = buildActivities(map);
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
  island.showdown = null;
  if (!id) {
    island.gps = null;
  } else {
    const trap = island.map.activities?.traps.find((t) => t.id === id);
    const ramp = !trap && island.map.activities?.ramps?.find((r) => r.id === id);
    if (trap || ramp) {
      const target = trap || ramp;
      const near = island.map.nearest(target.x, target.d, 260);
      island.gps = { id, trap, ramp, tree: island.map.pathsTo(near ? [near.r.a, near.r.b] : 'pier') };
    } else {
      island.gps = { id, tree: island.map.pathsTo(id) };
    }
  }
  island.route = null;
  island.nextUpdate = 0;
}
export function arrive(id, spawn = null) {
  island.team = null;
  island.showdown = null;
  island.result = null;
  island.point = id;
  island.customSpawn = spawn;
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
  s.showdown = null;
  s.stunt = freshStunt();
  s.boat = s.launching ? launchBoat() : null;
  s.launching = false;
  s.spawn = s.customSpawn
    ? s.customSpawn
    : s.trial
      ? spawnAt(s.map, s.point)
      : s.team
        ? meetTeam(s.map, s.life, s.team)
        : departure(s.map, s.point);
  s.customSpawn = null;
  // A zero-speed drop-in can land on a steep grade. Keep the parked
  // rider's feet down until their first command or an external impact.
  s.spawn.standingStart = !s.trial;
  s.here = s.team ? nearPlace(s.map, s.spawn) : s.point in places ? s.point : nearPlace(s.map, s.spawn);
  s.position = { ...s.spawn, speed: 0 };
  s.trial = s.trial ? trialAt(s.trial.course) : null;
  if (s.boat) s.position = s.boat;
  else plan(s.position);
  s.nextUpdate = s.splash = s.downTime = 0;
  if (!s.trial && !s.gps && !s.team && s.point === launch) setDestination('bay');
  return s.spawn;
}
export function roadPenalty(p) {
  // Rolling resistance from dirt only applies while touching it.
  if (!p.grounded) return 0;
  if (onApron(p.x, p.d)) return 0;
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
        : sectionAt(p.x, p.d);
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
  } else if (island.showdown) {
    return showdownGuide(island.showdown, p, map);
  } else if (island.team) {
    return teamGuide(island.team, p, map, near);
  } else if (gps) {
    near ??= map.nearest(p.x, p.d, 155);
    const dest = gps.trap
        ? [gps.trap.x, gps.trap.d, gps.trap.y]
        : gps.ramp
          ? [gps.ramp.x, gps.ramp.d, map.heightAt(gps.ramp.x, gps.ramp.d)]
          : map.nodes[gps.id],
      gap = distance(p, dest);
    const route = near && near.dist < gap ? map.route(near, gps.tree) : { line: [dest], length: 0 };
    if (route.line[0] === dest) route.length = gap;
    else route.length += near.dist;
    const label = gps.trap ? gps.trap.name + ' trap' : gps.ramp ? gps.ramp.name : places[gps.id][0];
    return { ...route, label, point: dest };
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
  const s = island;
  stepStunts(s, race, dt, (total) => {
    if (total > (s.progress.bestCombo || 0)) {
      s.progress.bestCombo = total;
      saveProgress(s.progress);
      return true;
    }
    return false;
  });
  stepActivities(s, race, dt, notify, saveProgress);
  if (s.boat) return;
  const p =
      race.foot && !race.driven
        ? { ...race.foot, alt: race.foot.y, heading: race.foot.view, speed: 0 }
        : race.p;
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
  stepShowdown(s, race, notify, saveProgress);
  const trial = s.trial;
  if (trial && (!race.foot || race.driven) && advanceTrial(race, trial, p)) {
    s.nextUpdate = 0;
    if (!trial.done) {
      race.p.nitro = Math.min(100, (race.p.nitro || 0) + 18);
      islandChime('gate', trial.index);
    } else {
      const { id } = trial.course;
      const best = s.progress.best[id];
      const faster = !best || trial.elapsed < best;
      if (faster) {
        s.progress.best[id] = trial.elapsed;
        saveProgress(s.progress);
      }
      const medal = medalForTime(trial.course, trial.elapsed);
      islandChime(medal === 'Gold' || faster ? 'win' : 'bank');
      s.result = {
        id,
        until: race.elapsed + 6,
        elapsed: trial.elapsed,
        faster,
        medal,
        label: (medal ? medal.toUpperCase() + '  ·  ' : '') + timeLabel(trial.elapsed),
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
  if (s.gps?.trap && distance(p, [s.gps.trap.x, s.gps.trap.d]) < 34) setDestination(null);
  // A ramp start is already nearby. Clear the route when we reach its face.
  if (s.gps?.ramp && onRamp(s.gps.ramp, p.x, p.d)) setDestination(null);
  plan(p);
}

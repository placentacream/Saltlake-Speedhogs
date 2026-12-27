import { clamp } from '../math.js';
import { moonshot } from '../park/layout.js';
import { sea, airpark } from './network.js';
import { onLane, project, cycle } from './lanes.js';
import { running } from './crews.js';
import { batch } from './geometry.js';
import { islandChime } from './audio.js';
import { awardStunt } from './stunts.js';
import { timeLabel } from './trips.js';
import { stuntRamps, rampLift, rampPoint } from './ramps.js';

export { stuntRamps, rampLift };

const jumpRadius = 4;

const trapDefs = [
  ['trap-bridge', 'Saltwater Bridge', 'pier', 'bay', 0.52, 100, 130, 155],
  ['trap-runway', 'North Runway', 'strip', 'jet', 0.56, 115, 145, 175],
  ['trap-city', 'City Circuit', 'city', 'west', 0.54, 100, 128, 152],
  ['trap-emerald', 'Emerald Pass', 'emerald', 'grove', 0.5, 90, 116, 140],
  ['trap-hills', 'Hill Country', 'hills', 'bluff', 0.52, 90, 116, 140],
  ['trap-coast', 'West Coast Drive', 'port', 'reef', 0.5, 100, 126, 150],
  ['trap-volcano', 'Volcano Run', 'bay', 'summit', 0.42, 75, 98, 120],
  ['trap-lagoon', 'Lagoon Road', 'marsh', 'quarry', 0.5, 95, 122, 146],
  ['trap-ranch', 'Wind Farm Road', 'quay', 'ranch', 0.5, 90, 115, 138],
  ['trap-copper', 'Copper Pass', 'custom', 'mine', 0.5, 82, 105, 128],
];

function sampleRoad(road, fromA, distance) {
  const pts = fromA ? road.points : road.points.slice().reverse();
  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1],
      b = pts[i];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (acc + len >= distance || i === pts.length - 1) {
      const t = len > 0 ? clamp((distance - acc) / len, 0, 1) : 0;
      return {
        x: a[0] + (b[0] - a[0]) * t,
        d: a[1] + (b[1] - a[1]) * t,
        y: a[2] + (b[2] - a[2]) * t,
        heading: Math.atan2(b[0] - a[0], b[1] - a[1]),
      };
    }
    acc += len;
  }
  const p = pts[0];
  return { x: p[0], d: p[1], y: p[2], heading: 0 };
}

export function buildActivities(map) {
  const traps = [];
  for (const [id, name, a, b, frac, bronze, silver, gold] of trapDefs) {
    const road = map.connections[a]?.find((r) => r.a === b || r.b === b);
    if (!road) continue;
    const fromA = road.a === a;
    const at = road.length * frac;
    const spot = sampleRoad(road, fromA, at);
    const runup = sampleRoad(road, fromA, Math.max(20, at - 175));
    traps.push({
      id,
      name,
      x: spot.x,
      d: spot.d,
      y: map.grade(spot.x, spot.d),
      heading: spot.heading,
      width: road.width,
      targets: [bronze, silver, gold],
      approach: { x: runup.x, d: runup.d, alt: map.grade(runup.x, runup.d), heading: runup.heading, pitch: 0 },
      cooldown: 0,
    });
  }

  const rampRing = (id, name, ramp) => {
    const [x, d] = rampPoint(ramp, ramp.length + 9);
    const base = map.heightAt(...rampPoint(ramp, ramp.length));
    return { id, name, x, d, y: base + 2.6, r: jumpRadius, kind: 'jump', heading: ramp.heading };
  };
  const nodeRing = (id, name, nodeId, lift = 2.4) => {
    const [x, d] = map.nodes[nodeId];
    return { id, name, x, d, y: map.grade(x, d) + lift, r: 5.8, kind: 'land' };
  };
  const rings = [
    // 4 Water rings in Salt Lake for the Marina boat.
    { id: 'ring-bridge-n', name: 'North Bridge Arch', x: -600, d: 258, y: sea + 2.4, r: 8.5, kind: 'water' },
    { id: 'ring-bridge-s', name: 'South Bridge Arch', x: -600, d: -258, y: sea + 2.4, r: 8.5, kind: 'water' },
    { id: 'ring-marina', name: 'Palm Cove Channel', x: -768, d: -190, y: sea + 2.4, r: 8.5, kind: 'water' },
    { id: 'ring-lagoon', name: 'East Lagoon Buoy', x: 140, d: 115, y: sea + 2.4, r: 8.5, kind: 'water' },
    // 12 Land, jump and lookout rings.
    {
      id: 'ring-airpark',
      name: 'Skyline Giant Jump',
      x: airpark[0],
      // Close to the lip, before the different garage builds diverge.
      d: airpark[1] + moonshot.lip + 13,
      y: airpark[2] + moonshot.height + 10.5,
      r: jumpRadius,
      kind: 'jump',
      heading: 0,
    },
    { id: 'ring-bridge-top', name: 'Bridge Crest', x: -600, d: 0, y: -69.5, r: 6.2, kind: 'land' },
    rampRing('ring-pad-jump', 'Drift Pad Kicker', stuntRamps[0]),
    rampRing('ring-apron-jump', 'Runway Apron Jump', stuntRamps[1]),
    rampRing('ring-dunes-jump', 'Sunset Dunes Jump', stuntRamps[2]),
    rampRing('ring-beach-jump', 'Sunrise Beach Jump', stuntRamps[3]),
    nodeRing('ring-summit', 'Mount Aurora', 'summit', 2.5),
    nodeRing('ring-light', 'Cape Light', 'light', 2.5),
    nodeRing('ring-reef', 'Coral Reef', 'reef', 2.5),
    nodeRing('ring-ranch', 'Wind Farm', 'ranch', 2.5),
    nodeRing('ring-mine', 'Old Copper Mine', 'mine', 2.5),
    nodeRing('ring-quarry', 'The Quarry', 'quarry', 2.5),
  ];

  return { traps, rings, ramps: stuntRamps };
}

export function trapMedal(trap, kmh) {
  if (!kmh) return '';
  if (kmh >= trap.targets[2]) return 'Gold';
  if (kmh >= trap.targets[1]) return 'Silver';
  if (kmh >= trap.targets[0]) return 'Bronze';
  return '';
}

const trialPace = {
  pier: 47,
  strip: 40,
  bay: 27,
  summit: 33,
  quay: 36,
  dunes: 26,
  port: 37,
  light: 32,
  metro: 34,
};
export function trialMedals(course) {
  if (!course) return null;
  const pace = trialPace[course.id] || 33;
  const gold = Math.max(12, Math.round(course.length / pace));
  return { gold, silver: Math.round(gold * 1.2), bronze: Math.round(gold * 1.48) };
}
export function medalForTime(course, seconds) {
  const m = trialMedals(course);
  if (!m || !Number.isFinite(seconds)) return '';
  if (seconds <= m.gold) return 'Gold';
  if (seconds <= m.silver) return 'Silver';
  if (seconds <= m.bronze) return 'Bronze';
  return '';
}

// Spinning golden Speedhog ring mesh for moving.js.
export function ringMesh(kind) {
  const m = batch();
  const water = kind === 'water';
  const outer = water ? 3.2 : kind === 'jump' ? jumpRadius : 2.55,
    inner = outer - 0.48,
    depth = 0.28;
  const col = water ? '38f8ec' : 'ffd028',
    rim = water ? 'ffffff' : 'ff8c20';
  const segs = 12;
  for (let i = 0; i < segs; i++) {
    const a0 = (i * Math.PI * 2) / segs,
      a1 = ((i + 1) * Math.PI * 2) / segs;
    const c0 = Math.cos(a0),
      s0 = Math.sin(a0),
      c1 = Math.cos(a1),
      s1 = Math.sin(a1);
    const p = (r, c, s, y) => [r * c, y, r * s];
    m.quad(p(inner, c0, s0, -depth), p(outer, c0, s0, -depth), p(outer, c1, s1, -depth), p(inner, c1, s1, -depth), col, 10);
    m.quad(p(outer, c0, s0, depth), p(inner, c0, s0, depth), p(inner, c1, s1, depth), p(outer, c1, s1, depth), col, 10);
    m.quad(p(outer, c0, s0, -depth), p(outer, c0, s0, depth), p(outer, c1, s1, depth), p(outer, c1, s1, -depth), rim, 10);
    m.quad(p(inner, c0, s0, depth), p(inner, c0, s0, -depth), p(inner, c1, s1, -depth), p(inner, c1, s1, depth), rim, 10);
  }
  return m;
}

function sparkleBurst(race, x, d, y, color = 'ffd83b') {
  if (!race?.particles) return;
  for (let i = 0; i < 24; i++) {
    const a = (i * Math.PI * 2) / 24,
      v = 4 + (i % 5) * 2.2;
    race.particles.push({
      x,
      y: y + 0.5,
      z: -d,
      dx: Math.cos(a) * v,
      dy: 3 + (i % 4) * 2.1,
      dz: Math.sin(a) * v,
      life: 0.65 + (i % 3) * 0.2,
      size: 0.22,
      color,
      sparks: true,
    });
  }
}

export function stepActivities(island, race, dt, notify, saveProgress) {
  const act = island.map?.activities;
  if (!act || island.players > 1 || race.wreck) return;
  const p = island.boat || (race.foot && !race.driven ? null : race.p);
  if (!p) return;

  // 1. Speed traps (active in free roam and showdowns, skipped during boats).
  if (!island.boat && !island.trial) {
    const kmh = Math.round(Math.hypot(p.speed || 0, p.side || 0) * 3.6);
    for (const trap of act.traps) {
      if (trap.cooldown > 0) {
        trap.cooldown = Math.max(0, trap.cooldown - dt);
        continue;
      }
      const dx = p.x - trap.x,
        dd = p.d - trap.d;
      if (dx * dx + dd * dd > (trap.width + 6) ** 2 || Math.abs((p.alt ?? trap.y) - trap.y) > 8) continue;
      if (kmh < 45) continue;
      trap.cooldown = 10;
      const prev = island.progress.traps[trap.id] || 0;
      const best = kmh > prev;
      if (best) {
        island.progress.traps[trap.id] = kmh;
        saveProgress(island.progress);
      }
      const medal = trapMedal(trap, kmh);
      const tier = medal === 'Gold' ? 3 : medal === 'Silver' ? 2 : medal === 'Bronze' ? 1 : 0;
      awardStunt(island.stunt, race, trap.name + ' ' + kmh + ' km/h', 220 + kmh * 2 + tier * 140, {
        mult: 1 + (tier >= 3 ? 1 : 0),
        nitro: 22,
        chime: null,
      });
      islandChime('trap', tier);
      sparkleBurst(race, trap.x, trap.d, trap.y + 3, tier >= 3 ? 'ffd83b' : '29f5eb');
      notify(
        trap.name.toUpperCase() +
          '  ·  ' +
          kmh +
          ' KM/H' +
          (medal ? '  ·  ' + medal.toUpperCase() : '') +
          (best && prev ? '  ·  NEW BEST' : '')
      );
    }
  }

  // 2. Collectible Golden Speedhog Rings (land, jump and Salt Lake water!).
  if (island.trial) return;
  for (const ring of act.rings) {
    if (island.progress.rings[ring.id]) continue;
    if ((ring.kind === 'water') !== !!island.boat && Math.abs((p.alt ?? 0) - ring.y) > 8) continue;
    const dx = p.x - ring.x,
      dd = p.d - ring.d,
      dy = (p.alt ?? 0) + 1 - ring.y;
    if (dx * dx + dd * dd > ring.r * ring.r || Math.abs(dy) > Math.max(4.5, ring.r * 0.72)) continue;
    if (ring.kind === 'jump') {
      // Award the ring at its face. Allow one metre for the length of the bike.
      const sn = Math.sin(ring.heading),
        cs = Math.cos(ring.heading);
      if (Math.abs(dx * sn + dd * cs) > 1 || Math.hypot(dx * cs - dd * sn, dy) > ring.r) continue;
    }
    island.progress.rings[ring.id] = true;
    saveProgress(island.progress);
    const collected = Object.keys(island.progress.rings).length;
    awardStunt(island.stunt, race, ring.name + ' ring', 500, { mult: 2, nitro: 100, chime: null });
    islandChime('ring');
    sparkleBurst(race, ring.x, ring.d, ring.y, ring.kind === 'water' ? '38f8ec' : 'ffd83b');
    notify('SPEEDHOG RING  ·  ' + collected + ' / ' + act.rings.length + '  ·  ' + ring.name.toUpperCase());
  }
}

// Live 1-lap street showdown against any roaming racing crew in open-world traffic.
export function startShowdown(island, team, race) {
  const probe = { route: team.route, at: team.riders[0]?.at || 0 };
  const p = island.position || race.p;
  project(probe, p.x, p.d);
  const startAt = probe.at;
  const crewStart = new Map();
  for (const r of team.riders) crewStart.set(r.id, r.at);
  island.team = team;
  island.gps = null;
  island.trial = null;
  island.showdown = {
    team,
    startAt,
    at: startAt,
    lap: team.route.length,
    progress: 0,
    crewStart,
    startTime: race.elapsed,
    elapsed: 0,
    place: 1,
    total: 1 + team.riders.filter(running).length,
    done: false,
  };
  islandChime('start');
  return island.showdown;
}

export function showdownStandings(sd) {
  const entries = [{ name: 'YOU', dist: sd.progress, player: true }];
  for (const r of sd.team.riders) {
    if (!running(r)) continue;
    const base = sd.crewStart.get(r.id) ?? sd.startAt;
    entries.push({ name: r.name, dist: r.at - base, player: false });
  }
  entries.sort((a, b) => b.dist - a.dist);
  sd.place = entries.findIndex((e) => e.player) + 1;
  sd.total = entries.length;
  return entries.map((e, i) => (i + 1) + ' ' + e.name).join('   ');
}

export function stepShowdown(island, race, notify, saveProgress) {
  const sd = island.showdown;
  if (!sd || sd.done) return;
  if (island.boat || island.trial || island.players > 1) {
    island.showdown = null;
    return;
  }
  const p = race.p;
  const probe = { route: sd.team.route, at: sd.at };
  project(probe, p.x, p.d);
  const delta = probe.at - sd.at;
  // Ignore wild jumps across shortcuts, accept forward/backward road travel.
  if (Math.abs(delta) < 120) {
    sd.at = probe.at;
    sd.progress = Math.max(sd.progress, sd.at - sd.startAt);
  }
  sd.elapsed = race.elapsed - sd.startTime;
  showdownStandings(sd);
  if (sd.progress >= sd.lap - 18) {
    sd.done = true;
    const won = sd.place === 1;
    if (won && !island.progress.crews[sd.team.id]) {
      island.progress.crews[sd.team.id] = true;
      saveProgress(island.progress);
    }
    const ord = ['1ST', '2ND', '3RD', '4TH'][sd.place - 1] || sd.place + 'TH';
    awardStunt(island.stunt, race, sd.team.title + ' ' + ord, won ? 1500 : 600, {
      mult: won ? 3 : 1,
      nitro: 100,
      chime: null,
    });
    islandChime(won ? 'win' : 'bank');
    island.result = {
      id: sd.team.id,
      until: race.elapsed + 6.5,
      elapsed: sd.elapsed,
      faster: won,
      label: ord + '  ·  ' + timeLabel(sd.elapsed),
    };
    notify((won ? 'SHOWDOWN WON!  ' : 'SHOWDOWN FINISH  ') + ord + ' VS ' + sd.team.title.toUpperCase());
    island.showdown = null;
  }
}

export function showdownGuide(sd, p, map) {
  const { path, length } = sd.team.route;
  const remaining = Math.max(0, sd.lap - sd.progress);
  const startS = cycle(sd.at, length);
  let i = 0;
  for (let k = 0; k < path.length; k++) {
    if (path[k].at >= startS) {
      i = k;
      break;
    }
  }
  const line = [];
  let span = 0;
  for (let step = 0; span <= Math.min(545, remaining + 20) && step < path.length; step++) {
    const q = path[(i + step) % path.length];
    line.push(q.v);
    span += q.len;
  }
  const fin = onLane(sd.team.route, sd.startAt + sd.lap);
  const gate =
    remaining < 320
      ? { point: [fin.x, fin.d, map.heightAt(fin.x, fin.d)], heading: fin.heading }
      : null;
  return {
    line: line.length ? line : [[p.x, p.d, p.alt], [fin.x, fin.d, fin.alt]],
    gate,
    finish: !!gate,
    length: remaining,
    label: 'Showdown #' + sd.place + '/' + sd.total,
    point: gate ? gate.point : line.at(-1),
  };
}

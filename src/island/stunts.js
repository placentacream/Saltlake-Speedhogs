import { clamp } from '../math.js';
import { observeTricks, startTricks, trickSummary } from '../park/tricks.js';
import { isWheelie } from '../physics/ground.js';
import { vesselAt } from './sea-lanes.js';
import { islandChime } from './audio.js';

export function freshStunt() {
  return {
    points: 0,
    mult: 1,
    timer: 0,
    moves: [],
    live: '',
    banked: null,
    session: 0,
    air: null,
    driftDist: 0,
    driftTime: 0,
    driftAdded: 0,
    wheelieTime: 0,
    wheelieAdded: 0,
    seen: new Map(),
    knockouts: 0,
  };
}

function addNitro(race, amount) {
  if (!race?.p || race.foot && !race.driven) return;
  race.p.nitro = clamp((race.p.nitro || 0) + amount, 0, 100);
}

export function awardStunt(stunt, race, label, pts, { mult = 0, nitro = 0, chime = 'stunt' } = {}) {
  if (!stunt) return;
  stunt.points += Math.round(pts);
  if (mult) stunt.mult = Math.min(10, stunt.mult + mult);
  stunt.timer = 3.4;
  stunt.banked = null;
  if (label && stunt.moves.at(-1) !== label) {
    stunt.moves.push(label);
    if (stunt.moves.length > 3) stunt.moves.shift();
  }
  if (nitro) addNitro(race, nitro);
  if (chime) islandChime(chime, stunt.mult);
}

export function stepStunts(island, race, dt, onBest) {
  const s = (island.stunt ??= freshStunt());
  if (s.banked && race.elapsed >= s.banked.until) s.banked = null;
  if (island.players > 1 || island.trial) {
    s.air = null;
    s.driftDist = s.driftTime = s.wheelieTime = 0;
    s.live = '';
    return;
  }
  if (race.wreck) {
    if (s.points > 0) {
      s.banked = { text: 'Wipeout  ·  combo lost', lost: true, until: race.elapsed + 2.2 };
      s.points = 0;
      s.mult = 1;
      s.timer = 0;
      s.moves.length = 0;
    }
    s.air = null;
    s.driftDist = s.driftTime = s.wheelieTime = 0;
    s.live = '';
    return;
  }

  // Takedown bonus when knocking another rider off their bike on the island.
  if ((race.knockouts || 0) > s.knockouts) {
    const gained = race.knockouts - s.knockouts;
    s.knockouts = race.knockouts;
    awardStunt(s, race, 'Takedown', 500 * gained, { mult: 2, nitro: 35, chime: 'ring' });
  }

  const boat = island.boat;
  if (boat) {
    s.air = null;
    s.driftDist = s.driftTime = s.wheelieTime = 0;
    s.live = '';
    if (boat.speed > 8.5 && island.life?.boats) {
      for (let i = 0; i < island.life.boats.length; i++) {
        const other = island.life.boats[i];
        const q = vesselAt(other, island.life.clock);
        const radius = other.kind === 'cargo' ? 30 : other.kind === 'ferry' ? 14 : 9.5;
        const dist = Math.hypot(boat.x - q.x, boat.d - q.d);
        if (dist < radius && race.elapsed - (s.seen.get('b' + i) ?? -99) > 4.5) {
          s.seen.set('b' + i, race.elapsed);
          awardStunt(s, race, 'Close wake', 180, { mult: 1 });
        }
      }
    }
  } else if (!race.foot || race.driven) {
    const p = race.p;
    const speed = Math.hypot(p.speed || 0, p.side || 0);
    const car = !!race.driven;

    // 1. Near miss past moving traffic and oncoming riders.
    if (speed > 15 && race.crash <= 0 && island.life && !island.life.closed) {
      for (const a of island.life.drivers) {
        if (a.hidden || a.parked || a.body?.dead || a.body === race.driven) continue;
        const u = a.body || a;
        const dx = u.x - p.x,
          dd = u.d - p.d;
        const dist2 = dx * dx + dd * dd;
        const reach = a.kind === 'car' ? 4.8 : 3.7;
        if (dist2 < reach * reach && Math.abs((u.alt ?? p.alt) - p.alt) < 2.8) {
          const key = 'd' + a.id;
          if (race.elapsed - (s.seen.get(key) ?? -99) > 4) {
            s.seen.set(key, race.elapsed);
            const bonus = Math.round(120 + speed * 3);
            awardStunt(s, race, 'Near miss', bonus, { mult: 1, nitro: 12 });
          }
        }
      }
    }

    // 2. Big air & continuous airborne flips / spins across the whole island.
    if (!p.grounded && !(car && race.driven.tumble)) {
      const pose = car ? { pitch: race.driven.pitch, heading: p.heading } : p;
      const air = (s.air ??= {
        startX: p.x,
        startD: p.d,
        time: 0,
        meters: 0,
        tricks: startTricks(pose),
      });
      air.time += dt;
      air.meters = Math.hypot(p.x - air.startX, p.d - air.startD);
      observeTricks(air.tricks, pose);
      if (air.time > 0.35) {
        const summary = trickSummary(air.tricks);
        s.live = 'Air ' + Math.round(air.meters) + ' m' + (summary ? ' · ' + summary : '');
        s.timer = Math.max(s.timer, 2.8);
      }
    } else if (s.air) {
      const air = s.air;
      s.air = null;
      s.live = '';
      if (air.time > 0.45 && air.meters >= 14) {
        const trickCount = air.tricks.count;
        const summary = trickSummary(air.tricks);
        const pts = Math.round(air.meters * 8 + air.time * 120 + trickCount * 420);
        const label =
          (summary ? summary + ' · ' : '') + 'Big air ' + Math.round(air.meters) + ' m';
        awardStunt(s, race, label, pts, {
          mult: 1 + trickCount,
          nitro: Math.min(45, 16 + air.meters * 0.25 + trickCount * 14),
          chime: trickCount ? 'ring' : 'stunt',
        });
      }
    }

    // 3. Power drift on the bike or in the supercar.
    const slip = Math.abs(p.side || 0);
    if (p.grounded && speed > 11 && slip > 2.9) {
      s.driftTime += dt;
      s.driftDist += speed * dt;
      if (s.driftDist >= 10) {
        const target = Math.floor(s.driftDist * 6);
        const delta = target - s.driftAdded;
        if (delta > 0) {
          s.points += delta;
          s.driftAdded = target;
        }
        s.timer = Math.max(s.timer, 2.8);
        s.live = 'Drift ' + Math.round(s.driftDist) + ' m';
        addNitro(race, dt * 11);
      }
    } else if (s.driftDist >= 12) {
      const dist = Math.round(s.driftDist);
      awardStunt(s, race, 'Drift ' + dist + ' m', 60, { mult: dist >= 35 ? 1 : 0, chime: 'stunt' });
      s.driftDist = s.driftTime = s.driftAdded = 0;
      if (!s.air) s.live = '';
    } else {
      s.driftDist = s.driftTime = s.driftAdded = 0;
      if (!s.air && !s.wheelieTime) s.live = '';
    }

    // 4. Wheelie on bikes.
    if (!car && p.speed > 10 && slip < 3.5 && isWheelie(p, island.map.heightAt)) {
      s.wheelieTime += dt;
      if (s.wheelieTime >= 0.65) {
        const target = Math.floor(s.wheelieTime * 110);
        const delta = target - s.wheelieAdded;
        if (delta > 0) {
          s.points += delta;
          s.wheelieAdded = target;
        }
        s.timer = Math.max(s.timer, 2.8);
        if (s.driftDist < 10) s.live = 'Wheelie ' + s.wheelieTime.toFixed(1) + ' s';
        addNitro(race, dt * 8);
      }
    } else if (s.wheelieTime >= 0.9) {
      awardStunt(s, race, 'Wheelie ' + s.wheelieTime.toFixed(1) + ' s', 50, {
        mult: s.wheelieTime >= 2.2 ? 1 : 0,
        chime: 'stunt',
      });
      s.wheelieTime = s.wheelieAdded = 0;
      if (!s.air && !s.driftDist) s.live = '';
    } else {
      s.wheelieTime = s.wheelieAdded = 0;
    }
  }

  // Bank combo when the chain timer runs out.
  if (s.points > 0 && !s.air && s.driftDist < 10 && s.wheelieTime < 0.65) {
    s.timer -= dt;
    if (s.timer <= 0) {
      const total = Math.round(s.points * s.mult);
      s.session += total;
      const best = onBest ? onBest(total) : false;
      s.banked = {
        text: (best ? 'Best combo  +' : 'Banked  +') + total.toLocaleString('en-US'),
        best,
        until: race.elapsed + 2.6,
      };
      s.points = 0;
      s.mult = 1;
      s.moves.length = 0;
      s.live = '';
      islandChime(best ? 'win' : 'bank');
    }
  }
}

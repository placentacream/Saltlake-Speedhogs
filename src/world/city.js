import { plume } from '../render/vapor.js';
import { breachWall } from '../race/throwables.js';
import { elevation, incline } from './profiles.js';
import { gl } from '../render/context.js';
import { blastSites, cleanupDistance, graphics, race, track } from '../state.js';
import { I, PI, clamp, cross, dot, lerp, model, mul, norm } from '../math.js';
import {
  ball,
  box,
  cube,
  cubeMesh,
  cyl,
  draw,
  mesh,
  outside,
  part,
  rod,
  sphere,
  vertex,
} from '../render/mesh.js';
import { center, rand, roadPitch } from './terrain.js';
import { bloodSkids, broken, releaseFixture } from './scenery.js';
import { eject } from '../physics/ejection.js';
import { gloveHit, hit, speak } from '../race/combat.js';
import { emitBlood } from '../physics/injuries.js';
import { stamp } from '../render/marks.js';
import { passedWreck } from '../physics/wrecks.js';
import { carColors, dent, loose, scatter } from '../physics/bodywork.js';
import { carFrame, carHeight, styleOf } from '../render/car.js';
import { noticeText } from '../ui/hud.js';
import { playerDistance, repairCost, results, statsFor } from '../race/results.js';
import { BIKE_MASS, contactHeight, flipPivot, wheelSuspension } from '../physics/suspension.js';
import { initCar, stunCar } from '../physics/car.js';
import { rotateBy } from '../physics/fragments.js';
import { carStopped } from '../race/driving.js';
import { changingSeat, stopped, walkClear } from '../race/walking.js';
import { crashAudio, impactVoice, localImpact, thump } from '../race/sound.js';
import { detonate } from '../race/explosions.js';
import { patrolAim, patrolImpact, patrolShot } from '../race/weapons.js';

// Distances use the race coordinates: x across the road, d towards the finish.
const City = (() => {
  const base = {
    name: 'City Circuit',
    distance: 4000,
    curves: 0,
    hills: 0,
    crowd: true,
    cars: false,
    rails: false,
    items: [],
  };
  const blocks = [],
    heavy = [],
    walkers = [],
    ramps = [];
  let companion = null;
  const facade = 11.35,
    lip = 6.25,
    deck = 4.2;
  // Street furniture stays vertical. Long surfaces follow the road's tangent.
  function streetFrame(x, d) {
    const m = model(x, elevation(d), -d);
    m[9] = -incline(d);
    return m;
  }
  let street;
  function drawStreet() {
    if (!street) {
      const data = [];
      function edge(x, d) {
        const g = incline(d),
          k = 1 / Math.hypot(1, g);
        vertex(data, [x, elevation(d), -d], [0, k, g * k]);
      }
      function strip(a, b) {
        edge(-230, a);
        edge(230, a);
        edge(230, b);
        edge(-230, a);
        edge(230, b);
        edge(-230, b);
      }
      strip(-1500, 2120);
      for (let d = 2120; d < 3360; d += 2) strip(d, d + 2);
      strip(3360, 5500);
      street = mesh(data);
      graphics.bound = null;
    }
    draw(street, I, '818b98');
  }
  const rampByJunction = [];
  const skyRamp = { d: 1440, x: 3.35, run: 40, rise: 10, half: 2.4 };
  // Time penalties belong to the results clock. A reset must not skip
  // a traffic light, a targeting warning or the middle of a dive.
  let cityTime = 0;
  let patrolAt, officer, cruiserAt, helicopter;
  const passes = [],
    wrecks = [],
    lights = new Map();

  // Randomise once per race, independent of frame rate and time spent stopped.
  function planPatrols() {
    passes.length = wrecks.length = 0;
    const slots = [0, 1, 2, 3, 4],
      count = 1 + Math.floor(Math.random() * slots.length);
    for (let i = 0; i < count; i++) {
      const slot = slots.splice(Math.floor(Math.random() * slots.length), 1)[0];
      const start = 235 + 570 * slot + Math.random() * 135;
      passes.push({ start, dive: start + 360 });
    }
    passes.sort((a, b) => a.start - b.start);
    passes.push({ start: track.length - 800, dive: track.length - 180 });
  }

  function reset() {
    cityTime = 0;
    damaged.clear();
    companion = null;
    blocks.length = heavy.length = walkers.length = ramps.length = 0;
    patrolAt = 215;
    cruiserAt = 410;
    helicopter = null;
    planPatrols();
    lights.clear();
    for (let d = 30; d < track.length; d += 30) {
      if (d % 150 === 0) continue;
      for (const side of [-1, 1]) {
        // Keep the pole clear of shop awnings and the skyline ramp.
        if (!canopy(side * 6.6, d) && !(side > 0 && d >= 1380 && d <= 1500)) addLight(side, d);
      }
    }
    ramps.push(skyRamp);
    officer = { ...race.rivals[0], name: 'PATROL', color: '214db5', police: true, flank: 1 };
    // Leave the final straight clear for the helicopter pass.
    for (let i = 1; i * 150 < track.length - 200; i++) {
      const d = i * 150,
        rail = i % 4 === 0;
      const b = { d, rail, offset: (i * 7) % 16 };
      blocks.push(b);
      b.signals = [-1, 1].map((side) => addLight(side, d + 7.6, b));
      if (i !== 10 && (i % 2 === 0 || i === 1))
        ramps.push({ d: d - 19, x: (i % 4 === 0 ? -1 : 1) * 4.35, run: 12, rise: 1.85, half: 1.45 });
      for (const dir of [-1, 1]) {
        if (!rail) {
          const lane = d + dir * 2.25;
          if (dir === 1 && i % 2) {
            heavy.push(vehicle(b, dir, lane, 0));
          } else {
            race.traffic.push({
              cross: { b, dir, lane },
              d: lane,
              x: -dir * 34,
              v: 0,
              style: i % 4,
              color: carColors[(i + dir) % carColors.length],
            });
          }
        }
        walkers.push({ b, dir, x: dir * 8, d: d - 32, sidewalk: true, color: dir > 0 ? 'ec8751' : '46b3b2' });
        if (!rail)
          walkers.push({ b, dir, x: -dir * 8, d: d - dir * 6.5, color: dir > 0 ? 'fac443' : 'ca658e' });
      }
      if (rail) for (let car = 0; car < 3; car++) heavy.push(vehicle(b, i % 8 ? 1 : -1, d, car));
    }
    rampByJunction.length = 0;
    for (const a of ramps) rampByJunction[Math.round(a.d / 150)] = a;
    for (let d = 18; d < track.length - 15; d += 24)
      for (const side of [-1, 1]) {
        if (Math.abs(d - Math.round(d / 150) * 150) < 13) continue;
        addStreetProp(side, d + rand(d + side) * 5, Math.floor(rand(d * 7 + side) * 4));
        if (Math.floor(d / 24) % 9 === 2 && side === 1) addStreetProp(side, d + 10, 4);
      }
    for (const [i, d] of [215, 720, 1130, 1810, 2360, 2810].entries()) {
      const oncoming = i % 2;
      race.traffic.push({
        x: oncoming ? -3.2 : 3.2,
        d,
        v: oncoming ? -14 : 16,
        style: i % 4,
        color: carColors[i % carColors.length],
      });
    }
    for (const list of lights.values())
      for (const f of list) {
        const y = elevation(-f.mid[2]);
        f.mid[1] += y;
        for (const a of f.parts) a.m[13] += y;
        for (const a of f.points) a[1] += y;
      }
    for (const t of race.traffic) {
      initCar(t);
      if (t.cross) t.az = (t.cross.dir * PI) / 2;
    }
    for (const [i, w] of walkers.entries()) {
      w.friendly = Math.random() < 0.15;
      w.look = ['classic', 'glam', 'strong', 'classic', 'strong', 'glam', 'classic'][i % 7];
      w.skin = ['d6a27e', '955e40', 'efbc95', 'b77b58'][i % 4];
      w.hair = ['302532', 'e8b652', '482c20', 'a34832'][i % 4];
      placeWalker(w, 0);
    }
  }

  function vehicle(b, dir, lane, car) {
    const rail = b.rail;
    return {
      b,
      dir,
      lane,
      car,
      d: lane,
      x: -dir * (42 + car * 12),
      half: rail ? 5.9 : 5,
      width: rail ? 1.55 : 1.25,
      mass: rail ? 14500 : 8200,
      vx: rail ? dir * 19 : 0,
      vd: 0,
      yaw: 0,
      spin: 0,
      roll: 0,
      rollV: 0,
      damage: 0,
    };
  }

  // Identify lots by road segment and side, independently of the draw distance.
  const damaged = new Map();
  const lotKey = (i, side) => 2 * i + (side > 0 ? 1 : 0);
  function damageTowers(x, y, d, radius, source) {
    const strike = source?.airstrike;
    for (let i = Math.floor((d - radius) / 30); i <= Math.floor((d + radius) / 30); i++) {
      for (const side of [-1, 1]) {
        const key = lotKey(i, side);
        const prior = damaged.get(key);
        if (prior?.falling) continue;
        const b = originalTower(i, side);
        if (b.plaza) continue;
        const across = clamp(x * side, facade, 30.5) - x * side;
        const along = Math.max(0, Math.abs(d - b.d) - b.depth / 2);
        const base = elevation(b.d);
        const dy = strike ? 0 : y - clamp(y, base, base + b.h);
        const distance = Math.hypot(across, along, dy);
        if (distance >= radius) continue;
        const hit = strike
          ? Math.min(1, (radius - distance) / 18)
          : (source?.dynamite ? 0.62 : source?.grenade ? 0.23 : 0.35) * (1 - distance / radius) ** 1.4;
        if (hit < 0.01) continue;
        const lot = prior ?? { ...b, i, side, key, base, damage: 0 };
        lot.damage += hit;
        damaged.set(key, lot);
        if (lot.damage < 1) continue;
        lot.falling = true;
        lot.age = 0;
        lot.tilt = clamp((d - b.d) / b.depth, -0.5, 0.5);
        lot.floors = Math.max(2, Math.round(b.h / 3.7));
        if (source?.blastOwner) source.blastOwner.damage += Math.round(19 * b.depth * b.h * 220);
      }
    }
  }

  function drop(lot) {
    // The floors closest to street level strike the ground first.
    return Math.min(lot.h, 5.8 * lot.age ** 2);
  }
  function towerBounds(i, side) {
    const lot = damaged.get(lotKey(i, side));
    if (!lot?.falling) return originalTower(i, side);
    const h = lot.h - drop(lot);
    return {
      d: lot.d,
      depth: lot.depth,
      h,
      sky: lot.sky && h > 0,
      awning: false,
      plaza: h <= 0,
      falling: true,
    };
  }
  function collapsingAt(x, d) {
    return damaged.get(lotKey(Math.floor(d / 30), Math.sign(x)))?.falling;
  }
  function stepCollapse(dt) {
    for (const lot of damaged.values()) {
      if (!lot.falling) continue;
      if (lot.settled) {
        lot.age += dt;
        continue;
      }
      const before = drop(lot);
      lot.age += dt;
      const amount = drop(lot);
      if (amount >= lot.h) lot.settled = true;
      // Eject a few physical facade pieces as each floor buckles.
      if (
        Math.floor((before * lot.floors) / lot.h) === Math.floor((amount * lot.floors) / lot.h) ||
        Math.abs(lot.d - playerDistance()) > 95 ||
        loose.debris.length >= 100
      )
        continue;
      const x = lot.side * facade,
        d = lot.d + lot.depth * (rand(lot.key + amount) - 0.5);
      const y = contactHeight(x, d, elevation(d)) + 1.2;
      scatter(
        [{ g: cube, col: '9d9586', m: model(x, y, -d, 1.4, 0.42, 0.87, amount) }],
        null,
        [-lot.side * (3 + rand(amount) * 6), 4 + rand(amount * 3) * 6, 6 * Math.sin(amount)],
        [4, 3, -5],
        42
      );
      loose.debris.at(-1).blastChunk = true;
    }
  }
  function drawCollapse() {
    const focus = playerDistance();
    for (const lot of damaged.values()) {
      if (!lot.falling || Math.abs(lot.d - focus) > 240) continue;
      const { side: s, d, depth, h, age, key, base, floors } = lot;
      const X = 21 * s,
        amount = drop(lot),
        storey = h / floors;
      const glass = towerGlass(lot.i, s);
      // Keep the upper floors together while lower ones break into tilted slabs.
      if (!lot.settled) {
        for (let j = Math.floor(amount / storey); j < floors; j++) {
          const top = (j + 1) * storey - amount;
          const thickness = Math.min(storey, top);
          const crush = 1 - clamp(top / (2.2 * storey), 0, 1);
          const shear = Math.min(1, amount / 8);
          const drift = shear * (0.5 + crush * 2.1);
          const frame = model(
            X - s * drift,
            base + top - thickness / 2,
            -d + lot.tilt * drift,
            1,
            1,
            1,
            crush * 0.09 * Math.sin(key + j),
            -s * (0.018 * shear + crush * 0.17),
            lot.tilt * crush * 0.22
          );
          box(frame, glass, 0, 0, 0, 19, thickness, depth);
          box(frame, '48505a', 0, thickness / 2 - 0.16, 0, 19.3, 0.33, depth + 0.16);
          if (!graphics.shadowPass && Math.abs(d - focus) < 120)
            box(frame, 'aab2b0', -s * 9.53, thickness * 0.31, 0, 0.13, 0.14, depth);
        }
      }
      // Scatter low, permanent slabs following the current crater floor.
      const pieces = Math.floor((24 * amount) / h);
      for (let j = 0; j < pieces; j++) {
        const seed = key * 97 + j * 19;
        const x = X + (rand(seed) - 0.5) * 20,
          z = d + (rand(seed + 1) - 0.5) * depth;
        const y = contactHeight(x, z, elevation(z));
        box(
          I,
          j % 3 ? '77726d' : 'aba395',
          x,
          y + 0.04,
          -z,
          1.3 + rand(seed + 2) * 3,
          0.32,
          1 + rand(seed + 3) * 2,
          seed,
          0.13 * Math.sin(seed),
          0.12
        );
      }
      if (graphics.shadowPass) continue;
      const end = Math.sqrt(h / 5.8);
      for (let j = 0; j < 14; j++) {
        const t = (age - (end * j) / 14) / 2.35;
        if (t <= 0 || t >= 1) continue;
        const x = X - s * (6 + 12 * t + rand(key + j) * 4),
          z = d + (rand(key - j * 5) - 0.5) * (depth + 9);
        plume(x, base + 1 + t * 4, -z, 5 + t * 15, 5 + t * 13, t, 0, 0.86 * (1 - t * t), key + j);
      }
    }
  }

  function originalTower(i, side) {
    const edge = ((i % 5) + 5) % 5;
    const sky = side === 1 && i >= 48 && i <= 64;
    // Leave an open plaza after the stepped roofs to rejoin the avenue.
    if (side === 1 && i >= 65 && i < 70) return { d: i * 30 + 15, depth: 0, h: 0, plaza: true };
    const h = sky ? Math.max(5, 16 - 3 * Math.max(0, i - 60)) : 22 + rand(i * 3 + side) * 64;
    return {
      d: i * 30 + 15,
      depth: edge === 0 || edge === 4 ? 12 : 28,
      h,
      sky,
      awning: !sky && ((i + side + 5) % 4 < 2 || i === 1 || i === 2 || (side === 1 && i >= 6 && i <= 8)),
    };
  }

  function shadeBounds(i, side) {
    const b = towerBounds(i, side);
    if (!b.awning) return;
    const half = b.depth / 2;
    const joins = (neighbor) => half === 14 && neighbor.depth === 28 && neighbor.awning;
    const start = joins(towerBounds(i - 1, side)) ? 15 : half;
    const end = joins(towerBounds(i + 1, side)) ? 15 : half;
    return { d: b.d + (end - start) / 2, depth: start + end };
  }

  // Geometry and collision share the same footprint. No invisible bridges.
  function canopy(x, d) {
    if (Math.abs(x) < lip || Math.abs(x) > facade) return false;
    const b = shadeBounds(Math.floor(d / 30), Math.sign(x));
    return !!b && Math.abs(d - b.d) <= b.depth / 2;
  }

  function platform(x, d) {
    if (Math.abs(x) < facade) return canopy(x, d) ? deck : 0;
    if (Math.abs(x) > 30.5) return 0;
    const b = towerBounds(Math.floor(d / 30), Math.sign(x));
    if (b.plaza) return 0;
    const roof = b.h + elevation(b.d) - elevation(d);
    if (b.sky) return roof;
    return Math.abs(d - b.d) <= b.depth / 2 ? roof : 0;
  }

  function rampAt(x, d) {
    const a = rampByJunction[Math.ceil(d / 150)];
    if (a && d >= a.d - a.run && d <= a.d && Math.abs(x - a.x) <= a.half) return a;
  }

  function height(x, d, y = elevation(d)) {
    const base = elevation(d);
    if (Math.abs(x) < 0.9) return base;
    const top = Math.abs(x) < lip ? 0 : platform(x, d);
    if (top && y >= base + top - 0.46) return base + top;
    const a = rampAt(x, d);
    return base + (a ? a.rise * ((d - a.d + a.run) / a.run) ** 2 : 0);
  }

  function safePace(r, target) {
    if (!r.grounded || r.alt > elevation(r.d) + 2) return target;
    function crossing(q, x, vx, half, width) {
      let gap = q.d - r.d;
      if (gap < 2 || gap > 125) return;
      const eta = gap / Math.max(8, r.speed);
      if (Math.abs(x + vx * eta - r.x) < half + 1.6 || (Math.abs(x - r.x) < half + 1 && Math.abs(vx) < 2)) {
        target = Math.min(target, Math.sqrt(15 * Math.max(0, gap - width - 5)));
      }
    }
    for (const q of heavy) crossing(q, q.x, q.vx, q.half, q.width);
    for (const t of race.traffic) if (t.cross) crossing(t, t.X, t.VX, 2.2, 1);
    return target;
  }
  function rivalLane(r, lane) {
    for (const a of ramps) {
      const gap = a.d - r.d;
      if (gap >= 0 && gap < a.run + 40 && Math.abs(r.offset - a.x) < 1.6) return a.x;
    }
    return lane;
  }

  function rivalJump(r, dt) {
    const a = rampAt(r.x, r.d),
      floor = height(r.x, r.d, r.alt);
    if (r.grounded && floor < r.alt + r.vy * dt - 0.06) {
      r.grounded = false;
      r.airtime = 0;
    }
    if (!r.grounded) {
      r.airtime += dt;
      r.alt += r.vy * dt - 4.905 * dt * dt;
      r.vy -= 9.81 * dt;
      if (r.alt <= floor && r.vy <= incline(r.d) * r.speed) {
        r.grounded = true;
        r.airtime = 0;
      }
    }
    if (r.grounded) {
      r.alt = floor;
      r.vy = r.speed * (incline(r.d) + (a ? (2 * a.rise * (r.d - a.d + a.run)) / (a.run * a.run) : 0));
    }
    const pitch = Math.atan2(r.vy, Math.max(1, r.speed));
    r.pitch = lerp(r.pitch, clamp(pitch, -0.55, 0.55), Math.min(1, dt * 13));
    wheelSuspension(r, dt);
  }

  // Stop a hard landing at the suspension limit before the next wheel
  // sample can switch to the street below. Test the underside separately.
  function bikeSurface(r, oldD, oldY) {
    if (
      oldD < skyRamp.d &&
      r.d >= skyRamp.d &&
      r.alt > 8 &&
      r.vy > 0 &&
      Math.abs(r.x - skyRamp.x) < skyRamp.half
    ) {
      noticeText('SKYLINE');
    }
    const surface = platform(r.x, r.d);
    if (!surface) return;
    const top = elevation(r.d) + surface;
    // Settle an upright landing before the spring bottoms out. Keep the
    // approach speed along the surface and let the suspension take the rest.
    const surfaceV =
      surface === deck ? incline(r.d) * (r.speed * Math.cos(r.heading) - r.side * Math.sin(r.heading)) : 0;
    if (oldY >= top - 0.46 && r.alt <= top + 0.07 && r.vy < surfaceV && Math.abs(r.pitch) < 0.95) {
      if (r.vy < surfaceV - 5) {
        r.vy = surfaceV - 5;
        r.pitchRate *= 0.45;
        for (const w of [r.prevFAxle, r.prevRAxle]) if (w) w.v = Math.max(w.v, surfaceV - 5);
      }
    }
    if (oldY >= top - 0.46 && r.alt < top - 0.32 && r.vy < surfaceV) {
      r.alt = top - 0.32;
      r.vy = Math.max(surfaceV - 2, r.vy);
      for (const w of [r.prevFAxle, r.prevRAxle])
        if (w) {
          w.y = Math.max(w.y, w.road - 0.04);
          w.v = Math.max(w.v, surfaceV - 2);
        }
    }
    const ceiling = elevation(r.d) + deck - 0.38 - 1.9;
    if (surface === deck && oldY <= ceiling && r.alt > ceiling) {
      r.alt = ceiling;
      r.vy = -Math.abs(r.vy) * 0.25;
      r.pitchRate = 0;
      hit(5, 'AWNING', 0.93);
    }
  }

  // Resolve the nearest face of the expanded building footprint, including
  // the ends exposed to the cross streets. The gaps between blocks stay open.
  function wall(x, d, y, radius, bike) {
    return blastSites.length ? breachWall(x, d, y, radius, bike) : solidWall(x, d, y, radius, bike);
  }
  function solidWall(x, d, y, radius, bike) {
    if (Math.abs(x) < lip - radius || Math.abs(x) > 30.5 + radius) return;
    y -= elevation(d);
    const side = Math.sign(x),
      a = Math.abs(x),
      i = Math.floor(d / 30);
    for (let j = i - 1; j <= i + 1; j++) {
      const b = towerBounds(j, side);
      if (b.plaza) continue;
      // The suspension handles contact from above. A compressed tyre can
      // dip below the top without hitting a vertical side of the same slab.
      const roof = b.h + elevation(b.d);
      if (bike && bike.alt >= roof - 0.46) continue;
      const aboveShade = bike && bike.alt >= elevation(bike.d) + deck - 0.46;
      const shade =
        b.awning && !aboveShade && y + radius > deck - 0.38 && y < deck ? shadeBounds(j, side) : null;
      const shape = shade || b;
      const end = shape.depth / 2 + radius - Math.abs(d - shape.d);
      if (end <= 0 || y >= roof - elevation(d)) continue;
      const edge = shade ? lip : facade;
      const front = a - edge + radius,
        back = 30.5 + radius - a;
      if (front <= 0) continue;
      if (end < Math.min(front, back)) return { nx: 0, nd: Math.sign(d - shape.d), depth: end };
      return { nx: front < back ? -side : side, nd: 0, depth: Math.min(front, back) };
    }
  }

  function vehicleWall(q, car) {
    const angle = car ? q.az : q.yaw,
      s = Math.sin(angle),
      c = Math.cos(angle);
    const radius = car ? 1 : q.width,
      half = car ? 2.2 : q.half;
    for (const k of [-1, 0, 1]) {
      const x = k * (half - radius) * (car ? s : c),
        d = k * (half - radius) * (car ? c : s);
      const h = wall(q.x + x, q.d + d, (q.alt ?? elevation(q.d)) + 1, radius);
      if (!h) continue;
      q.x += h.nx * h.depth;
      q.d += h.nd * h.depth;
      const arm = (car ? 1 : -1) * (d * h.nx - x * h.nd);
      const inertia = car ? q.inertia : (q.mass * (half ** 2 + radius ** 2)) / 3;
      const closing = -((car ? q.VX : q.vx) * h.nx + (car ? q.v : q.vd) * h.nd + arm * q.spin);
      const j = (1.1 * Math.max(0, closing)) / (1 / q.mass + (arm * arm) / inertia);
      q.spin += (j * arm) / inertia;
      if (car) {
        q.X = q.x;
        q.VX += (j * h.nx) / q.mass;
        q.v += (j * h.nd) / q.mass;
        stunCar(q, j);
        if (j > 900) dent(q, x - h.nx, d - h.nd, 0.8, h.nx, h.nd, 0, j, closing);
      } else {
        q.vx += (j * h.nx) / q.mass;
        q.vd += (j * h.nd) / q.mass;
      }
    }
  }

  // Cars and pedestrians move parallel to each other while the avenue has a red light.
  const phase = (b) => (cityTime + b.offset) % 16;
  function speed(b, dir, x, half) {
    const gap = -dir * x - 7 - half;
    if (gap < -0.1 || phase(b) < 5) return 13;
    return Math.min(13, Math.sqrt(2 * 6 * Math.max(0, gap)));
  }

  function driveCar(t) {
    const { b, dir, lane } = t.cross;
    if (dir * t.X > 40 && !t.exploded) {
      t.x = t.X = -dir * 40;
      t.d = lane;
      t.v = t.VX = t.spin = 0;
      t.az = (dir * PI) / 2;
      t.wheelAngle = 0;
    }
    const goal = speed(b, dir, t.X, 2.2);
    t.targetV = goal;
    // Braking is limited by tyre grip in carStep.
  }

  function dispatch() {
    if (
      race.wreck ||
      race.p.d < cruiserAt ||
      race.p.d > 2780 ||
      race.p.speed < 15 ||
      race.p.alt > elevation(race.p.d) + 2 ||
      race.traffic.some((t) => t.cruiser && !t.disabled)
    )
      return;
    const flank = race.p.x > 0 ? -1 : 1,
      d = race.p.d - 26,
      x = flank * 3.4;
    if (race.traffic.some((t) => Math.abs(t.d - d) < 7 && Math.abs(t.x - x) < 3)) return;
    const car = {
      cruiser: true,
      flank,
      style: 0,
      x,
      d,
      v: race.p.speed + 9,
      targetV: race.p.speed + 9,
      color: '15263e',
      nextRam: cityTime + 1.2,
    };
    initCar(car);
    race.traffic.push(car);
    cruiserAt = race.p.d + 820 + rand(d) * 310;
    noticeText('POLICE CAR · WATCH YOUR FLANK');
  }

  function pursue(t) {
    if (t.disabled) return;
    if (t.damage >= 0.32 || t.missing || t.punctures || t.shotMarks?.length >= 3 || t.delay > 0.32) {
      t.disabled = true;
      t.targetV = 0;
      t.lane = t.x;
      t.delay = Math.max(t.delay, 1.6);
      if (Math.abs(race.p.d - t.d) < 70) noticeText('PATROL CAR DISABLED');
      return;
    }
    const gap = race.p.d - t.d;
    if (t.airborne) {
      t.ramming = false;
      return;
    }
    const pace = race.wreck
      ? 0
      : race.p.speed * Math.cos(race.p.heading) - race.p.side * Math.sin(race.p.heading);
    t.targetV = clamp(pace + gap * 0.95 - (t.v - pace) * 0.6, 0, 68);
    if (Math.abs(gap) > 8) t.flank = race.p.x > 0 ? -1 : 1;
    const beside = (t.x - race.p.x) * t.flank;
    if (
      !race.wreck &&
      race.p.alt < elevation(race.p.d) + 1.6 &&
      Math.abs(gap) < 2 &&
      beside > 1.6 &&
      beside < 3.8 &&
      cityTime > t.nextRam
    ) {
      t.ramUntil = cityTime + 0.88;
      t.nextRam = cityTime + 3.8;
      noticeText(t.flank > 0 ? 'RAM FROM RIGHT' : 'RAM FROM LEFT');
    }
    t.ramming = cityTime < t.ramUntil;
    t.lane = clamp(race.p.x + t.flank * (t.ramming ? -1.6 : 2.55), -5, 5);
    for (const a of ramps) {
      const ahead = a.d - t.d;
      if (ahead < 0 || ahead > a.run + 42) continue;
      if (t.launchRamp === a || Math.abs(t.x - a.x) < 2 || Math.abs(race.p.x - a.x) < a.half) {
        t.launchRamp = a;
        t.ramming = false;
        t.lane = a.x;
      }
    }
  }

  function lightBar(t, m) {
    const roof = styleOf(t).roof;
    box(m, '142234', 0, roof + 0.07, 0, 1.24, 0.12, 0.34);
    for (const s of [-1, 1]) {
      const on = !t.disabled && Math.sin(cityTime * 23) * s > 0;
      box(m, on ? (s < 0 ? 'ff292f' : '37baff') : '29384b', s * 0.34, roof + 0.18, 0, 0.56, 0.17, 0.31);
      box(m, 'e6eef1', s * 0.983, 0.79, 0.04, 0.035, 0.32, 1.72);
      box(m, 'efb93e', s * 1.008, 0.8, -0.34, 0.03, 0.24, 0.24, 0, 0, 0.785);
    }
  }

  function busInset(q, x, side) {
    const i = clamp(Math.round(x / 1.09), -4, 4) + 4;
    return q.crush?.[i + (side > 0 ? 9 : 0)]?.d || 0;
  }
  function moveVehicle(q, dt) {
    if (q.crush)
      for (const a of q.crush) {
        a.v += dt * (225 * (a.rest - a.d) - 20 * a.v);
        a.d = clamp(a.d + a.v * dt, 0, 0.48);
      }
    if (!q.loose && q.coast > 0) {
      q.coast -= dt;
    } else if (!q.loose) {
      if (q.b.rail) {
        // Keep the carriages coupled until a derailment.
        q.vx = q.dir * 19;
      } else {
        const goal = speed(q.b, q.dir, q.x, q.half);
        q.vx += q.dir * clamp(goal - q.dir * q.vx, -7 * dt, 4 * dt);
      }
      q.vd += ((q.lane - q.d) * 12 - 6 * q.vd) * dt;
      q.spin -= dt * (12 * q.yaw + 5 * q.spin);
    } else {
      const drag = Math.exp(-dt * 0.65);
      q.vx *= drag;
      q.vd *= drag;
      q.spin *= drag;
    }
    q.x += q.vx * dt;
    q.d += q.vd * dt;
    q.yaw += q.spin * dt;
    q.rollV -= dt * (32 * q.roll + 5 * q.rollV);
    q.roll = clamp(q.roll + q.rollV * dt, -0.65, 0.65);
    if (!q.loose && q.x * q.dir > (q.b.rail ? 66 : 42)) {
      q.x -= q.dir * (q.b.rail ? 144 : 84);
      if (!q.b.rail) {
        q.panels = q.crush = null;
        q.damage = 0;
      }
    }
  }

  // Closest face of a rotated bus or carriage against a circular contact patch.
  function contact(q, x, d, r) {
    const dx = x - q.x,
      dd = d - q.d;
    if (Math.abs(dx) > q.half + r + 2 || Math.abs(dd) > q.half + r + 2) return;
    const c = Math.cos(q.yaw),
      s = Math.sin(q.yaw),
      u = c * dx + s * dd,
      v = c * dd - s * dx;
    const a = q.half + r - Math.abs(u),
      b = q.width + r - Math.abs(v) - busInset(q, u, -v);
    if (a <= 0 || b <= 0) return;
    const sign = Math.sign(a < b ? u : v) || 1;
    return {
      nx: sign * (a < b ? c : -s),
      nd: sign * (a < b ? s : c),
      u: clamp(u, -q.half, q.half),
      z: -clamp(v, -q.width, q.width),
      depth: Math.min(a, b),
      arm: sign * (a < b ? -v : u),
    };
  }

  function unmoor(q) {
    q.loose = true;
    if (q.b.rail) {
      for (const car of heavy) if (car.b === q.b) car.loose = true;
      if (Math.abs(q.d - race.p.d) < 55) noticeText('TRAIN DERAILED');
    }
  }

  function blast(wave, source) {
    for (const q of heavy) {
      // Apply the strongest pressure along the vehicle, including at either end.
      const c = Math.cos(q.yaw),
        s = Math.sin(q.yaw);
      let a, arm;
      for (const u of [-0.85, 0, 0.85]) {
        const offset = q.half * u;
        const sample = wave(q.x + offset * c, elevation(q.d + offset * s) + 1.4, -q.d - offset * s, q.width);
        if (sample && (!a || sample.power > a.power)) {
          a = sample;
          arm = offset;
        }
      }
      if (!a) continue;
      const j = a.power * 57000,
        dv = j / q.mass;
      damageBus(q, arm, Math.sign(-a.x * s - a.z * c) * q.width, 0, j * 0.65, true);
      if (!q.loose && j > (q.b.rail ? 36000 : 4200)) unmoor(q);
      q.vx += a.x * dv;
      q.vd -= a.z * dv;
      const across = -a.z * c - a.x * s;
      q.spin += (3 * arm * across * dv) / (q.half * q.half + q.width * q.width);
      q.rollV += across * dv * 0.65;
      repairCost(q, source?.blastOwner, Math.min(1 - q.damage, 0.55 * a.power));
      q.damage = Math.min(1, q.damage + 0.55 * a.power);
    }
    for (const h of wrecks) {
      if (h === source) continue;
      const a = wave(h.x, h.y, -h.d);
      if (!a) continue;
      h.vx += a.x * a.power * 14;
      h.vd -= a.z * a.power * 14;
      h.vy += a.power * 8;
      h.rollV += a.power * 3;
    }
    for (const w of walkers) {
      const a = wave(w.x, (w.alt || 0) + 1, -w.d);
      if (!a) continue;
      const kick = 28 * a.power;
      if (!w.points) knock(w, w.vx + a.x * kick, w.vd - a.z * kick, BIKE_MASS, 0, null, source?.blastOwner);
      else if (kick > 2) {
        w.rising = null;
        w.still = false;
        w.rest = w.fall = 0;
        for (const n of w.points) {
          n.vx += a.x * kick;
          n.vd -= a.z * kick;
          n.vy += kick * 0.55;
        }
      }
    }
    for (const list of lights.values())
      for (const f of list) {
        if (broken.has(f)) continue;
        const a = wave(...f.mid);
        if (!a) continue;
        const j = a.power * 3400;
        if (j > f.strength)
          releaseFixture(f, [f.mid[0], 1, f.mid[2]], [a.x * j, 0.32 * j, a.z * j], source?.blastOwner);
      }
  }

  function impulse(q, h, vx, vd, mass, by) {
    const { nx, nd, arm } = h;
    const closing = (q.vx - vx) * nx + (q.vd - vd) * nd + q.spin * arm;
    if (closing <= 0) return 0;
    const inertia = (q.mass * (q.half ** 2 + q.width ** 2)) / 3;
    const j = (1.12 * closing) / (1 / mass + 1 / q.mass + (arm * arm) / inertia);
    q.vx -= (j * nx) / q.mass;
    q.vd -= (j * nd) / q.mass;
    q.spin -= (j * arm) / inertia;
    q.rollV += (j * nd) / q.mass;
    if (!q.aircraft) repairCost(q, by, Math.min(1 - q.damage, j / 32000));
    q.damage = Math.min(1, q.damage + j / 32000);
    damageBus(q, h.u, h.z, -0.58, j);
    // A rider can nudge a bus without disabling its driver.
    if (!q.loose && mass > BIKE_MASS && j > (q.b.rail ? 16000 : 4200)) unmoor(q);
    if (!q.loose && !q.b.rail && j > 500) q.coast = 0.45;
    return j / mass;
  }

  function collide(q, r) {
    if (r.dead || r.debris || r.alt > elevation(r.d) + 3.5 || !r.body) return;
    const h = contact(q, r.x, r.d, 1);
    if (!h) return;
    const player = r === race.p,
      C = player ? Math.cos(race.p.heading) : 1,
      S = player ? Math.sin(race.p.heading) : 0;
    const dv = impulse(q, h, r.vx, r.speed * C - (r.side || 0) * S, BIKE_MASS, statsFor(r));
    r.d += h.nd * h.depth;
    r.x += h.nx * h.depth;
    if (player) {
      r.worldX = r.x;
      r.side += dv * (h.nx * C - h.nd * S);
      if (dv > 2)
        hit(Math.min(45, dv), q.aircraft ? 'HELICOPTER IMPACT' : q.b.rail ? 'RAIL IMPACT' : 'BUS IMPACT');
    }
    r.vx += dv * h.nx;
    r.speed = Math.max(0, r.speed + dv * (h.nd * C + h.nx * S));
    if (dv > 16) {
      eject(r, Math.sign(h.nx || q.vx) || 1, dv);
      if (!player) r.dead = true;
      else if (q.b.rail && q.loose) noticeText('TRAIN DERAILED');
    }
  }

  function carContact(q, t) {
    if (t.alt > elevation(t.d) + 3.5) return;
    if (Math.abs(t.d - q.d) > 10 || Math.abs(t.X - q.x) > 12) return;
    for (const offset of [-1.15, 1.15]) {
      const x = offset * Math.sin(t.az),
        d = offset * Math.cos(t.az);
      const h = contact(q, t.X + x, t.d + d, 1.05);
      if (!h) continue;
      const dv = impulse(
        q,
        h,
        t.VX + t.spin * d,
        t.v - t.spin * x,
        t.mass,
        t === race.driven ? results.self : null
      );
      t.VX += dv * h.nx;
      t.v += dv * h.nd;
      t.spin += (dv * (d * h.nx - x * h.nd) * t.mass) / t.inertia;
      t.X += h.nx * h.depth;
      t.d += h.nd * h.depth;
      t.x = t.X;
      stunCar(t, dv * t.mass);
      if (dv > 1.2) dent(t, x - h.nx, d - h.nd, 0.86, h.nx, h.nd, 0, dv * t.mass);
    }
  }

  // Arcade mass keeps the reaction on the bike small. Both bodies receive
  // the same horizontal impulse, with a glancing blow transferring less.
  function knock(w, vx, vd, mass, offset = 0, strike = null, by = null) {
    const dx = vx - w.vx,
      dd = vd - w.vd,
      speed = Math.hypot(dx, dd);
    if (speed < 1.2) return;
    w.lastHit = strike ? results.self : by;
    const skew = clamp(offset, -1, 1) * 0.65,
      c = Math.sqrt(1 - skew * skew);
    const nx = (dx * c + dd * skew) / speed,
      nd = (dd * c - dx * skew) / speed;
    const walkerMass = 16,
      j = (1.12 * speed * c) / (1 / mass + 1 / walkerMass);
    const kick = j / walkerMass;
    w.vx += nx * kick;
    w.vd += nd * kick;
    w.vy = kick * 0.37;
    w.fall = 0;
    w.still = false;
    w.points = [];
    w.links = [];
    w.escape = w.ride = null;
    w.health = (w.health ?? 100) - Math.max(10, speed * c * 2.8) * (strike?.bat ? 2.1 : 1);
    w.dead = w.health <= 0;
    if (Math.abs(w.d - playerDistance()) < 125)
      emitBlood([w.x, 1 + (w.alt || 0), -w.d], [w.vx, w.vy, -w.vd], kick, [nx, 0.6, -nd]);
    const sin = Math.sin(w.facing),
      cos = Math.cos(w.facing);
    function node(x, y, z, r) {
      const spin = kick * (1 - y) * 0.47;
      const n = {
        x: w.x + x * cos - z * sin,
        y: y + (w.alt || 0),
        d: w.d - x * sin - z * cos,
        r,
        vx: w.vx + nx * spin,
        vd: w.vd + nd * spin,
        vy: w.vy + kick * x * 0.32,
      };
      if (!w.dead) n.standing = [n.x - w.x, y, n.d - w.d];
      w.points.push(n);
      return n;
    }
    function link(a, b, width, color, broken = false) {
      if (!broken) w.links.push({ a, b, width, color, len: Math.hypot(a.x - b.x, a.y - b.y, a.d - b.d) });
    }
    const hip = node(0, 0.91, 0, 0.19),
      neck = node(0, 1.47, 0, 0.2),
      head = node(0, 1.7, 0, 0.17);
    link(hip, neck, 0);
    link(neck, head, 0.1, w.skin);
    const normalSpeed = speed * c;
    const struck = strike?.side || (skew ? -Math.sign(skew) : w.dir);
    const cutArm = normalSpeed > 55 || strike?.cut === 'arm';
    const cutLeg = normalSpeed > 63 || strike?.cut === 'leg';
    if (strike?.head || w.health < -45) killWalker(w);
    else if (cutArm || cutLeg || w.health <= 25) startBleeding(w, cutLeg ? hip : neck);
    const strong = w.look === 'strong',
      glam = w.look === 'glam';
    for (const side of [-1, 1]) {
      const elbow = node(side * 0.32, 1.23, 0, 0.085),
        hand = node(side * 0.36, 0.92, 0.08, 0.08);
      const knee = node(side * 0.14, 0.5, 0, 0.11),
        foot = node(side * 0.15, 0.11, -0.06, 0.1);
      const arm = strong || glam ? w.skin : w.color,
        pants = glam ? '242138' : '293853';
      link(neck, elbow, strong ? 0.115 : 0.073, arm, side === struck && cutArm);
      link(elbow, hand, strong ? 0.115 : 0.073, arm);
      link(hip, knee, strong ? 0.115 : 0.095, pants, side === struck && cutLeg);
      link(knee, foot, strong ? 0.115 : 0.095, pants);
      if (side === struck) {
        if (cutArm) elbow.loose = hand.loose = true;
        if (cutLeg) knee.loose = foot.loose = true;
      }
      for (const n of [elbow, hand, knee, foot]) {
        n.vx += side * nd * kick * 0.14;
        n.vd -= side * nx * kick * 0.14;
      }
    }
    return { x: (-nx * j) / mass, d: (-nd * j) / mass };
  }

  function killWalker(w) {
    if (!w.counted && w.lastHit) {
      w.lastHit.pedestrians++;
      w.counted = true;
    }
    w.health = 0;
    w.dead = true;
    w.dying = false;
    w.rising = w.crawl = null;
    if (w === companion) companion = null;
  }
  function startBleeding(w, wound) {
    w.dying = true;
    w.dead = false;
    w.rising = null;
    w.wound = wound;
    if (w === companion) companion = null;
  }
  function crawl(w, dt) {
    const [hip, neck] = w.points;
    const r = (w.crawl ??= {
      time: 0,
      duration: 4 + Math.random() * 4,
      bleed: 0,
      angle: Math.atan2(neck.x - hip.x, neck.d - hip.d),
    });
    r.time += dt;
    const x = Math.sin(r.angle),
      d = Math.cos(r.angle);
    const phase = r.time * 6,
      effort = 1 - r.time / r.duration;
    for (const [i, n] of w.points.entries()) {
      if (n.loose) continue;
      const hand = i === 4 || i === 8;
      const pull = hand ? Math.sin(phase) * (i === 4 ? 2 : -2) : 0.6 + 0.45 * Math.cos(phase * 2);
      n.vx += dt * 9 * effort * x * pull;
      n.vd += dt * 9 * effort * d * pull;
      if (hand) n.vy += dt * 14 * effort * Math.max(0, Math.cos(phase) * (i === 4 ? 1 : -1));
    }
    if (r.time >= r.bleed) {
      const n = w.wound;
      if (Math.abs(n.d - playerDistance()) < 125) {
        emitBlood([n.x, n.y, -n.d], [0, 0, 0], 3, [0, 0.3, 0]);
        stamp(bloodSkids, { x: n.x, z: -n.d, a: Math.atan2(x, -d), w: 0.16, l: 0.27 }, 420);
      }
      r.bleed = r.time + 0.19;
    }
    if (effort <= 0) killWalker(w);
  }
  function tumble(w, dt) {
    if (w.rising) return standUp(w, dt);
    if (w.dead && w.still) return;
    w.fall += dt;
    const drag = Math.exp(-0.21 * dt);
    for (const n of w.points) {
      n.ox = n.x;
      n.oy = n.y;
      n.od = n.d;
      n.vy -= 9.81 * dt;
      n.x += n.vx * dt;
      n.y += n.vy * dt;
      n.d += n.vd * dt;
    }
    for (let pass = 0; pass < 5; pass++) {
      for (const { a, b, len } of w.links) {
        const x = b.x - a.x,
          y = b.y - a.y,
          d = b.d - a.d;
        const k = 0.5 * (1 - len / (Math.hypot(x, y, d) || 1));
        a.x += k * x;
        a.y += k * y;
        a.d += k * d;
        b.x -= k * x;
        b.y -= k * y;
        b.d -= k * d;
      }
      for (const n of w.points) {
        if (w.islander) {
          n.y = Math.max(n.y, contactHeight(n.x, n.d, n.y) + n.r);
          continue;
        }
        const h = wall(n.x, n.d, n.y, n.r);
        if (h) {
          n.x += h.nx * h.depth;
          n.d += h.nd * h.depth;
        }
        const base = elevation(n.d),
          top = base + platform(n.x, n.d),
          floor = n.oy >= top ? top : base;
        if (top === base + deck && n.oy + n.r <= top - 0.38) n.y = Math.min(n.y, top - 0.38 - n.r);
        n.y = Math.max(n.y, floor + n.r);
      }
      // Keep the head in line with the torso even when the limbs tumble.
      const [hip, neck, head] = w.points;
      for (const key of ['x', 'y', 'd']) {
        const correction = (hip[key] + (neck[key] - hip[key]) * (0.79 / 0.56) - head[key]) * 0.3;
        head[key] += correction;
        neck[key] -= correction * 0.35;
      }
      head.y = Math.max(
        (w.islander ? contactHeight(head.x, head.d, head.y) : elevation(head.d)) + head.r,
        head.y
      );
    }
    for (const n of w.points) {
      const grounded = n.y <= (w.islander ? contactHeight : height)(n.x, n.d, n.y) + n.r + 0.001;
      const friction = grounded ? Math.exp(-6 * dt) : drag;
      n.vx = ((n.x - n.ox) / dt) * friction;
      n.vd = ((n.d - n.od) / dt) * friction;
      n.vy = grounded && n.vy < -2 ? -0.23 * n.vy : ((n.y - n.oy) / dt) * drag;
    }
    const hip = w.points[0];
    w.x = hip.x;
    w.d = hip.d;
    if (w.dead) {
      if (w.fall > 1.5 && w.points.every((n) => Math.abs(n.vx) + Math.abs(n.vy) + Math.abs(n.vd) < 0.35))
        w.still = true;
      return;
    }
    // Wait for ground contact and the end of the slide before getting up.
    const floor = (w.islander ? contactHeight : height)(hip.x, hip.d, hip.y);
    const settled = hip.y - floor < 0.65 && Math.hypot(hip.vx, hip.vy, hip.vd) < 1.6;
    w.rest = settled ? (w.rest || 0) + dt : 0;
    if (w.dying) {
      if (hip.y - floor < 0.65 && (w.rest > 0.2 || w.crawl || w.fall > 6)) crawl(w, dt);
      return;
    }
    if (w.rest > 0.45 || (w.fall > 5 && hip.y - floor < 1)) {
      w.alt = floor;
      w.vy = 0;
      w.rising = { time: 0, x: hip.x, d: hip.d };
      for (const n of w.points) n.from = [n.x, n.y, n.d];
    }
  }

  function standUp(w, dt) {
    const rise = w.rising;
    rise.time += dt;
    const t = Math.min(1, rise.time / 0.8);
    for (const n of w.points) {
      // The torso lifts first. The hips follow as the feet plant.
      const [x, y, d] = n.standing;
      const u = clamp(t + (y - 1) * t * (1 - t), 0, 1),
        k = u * u * (3 - 2 * u);
      n.x = lerp(n.from[0], rise.x + x, k);
      n.y = lerp(n.from[1], w.alt + y, k);
      n.d = lerp(n.from[2], rise.d + d, k);
    }
    if (t < 1) return;
    w.points = w.links = w.rising = null;
    w.rest = 0;
    if (w !== companion && !w.islander) flee(w);
  }
  function placeWalker(w, clock) {
    const time = clock + w.b.offset;
    if (w.sidewalk) {
      w.d = w.b.d - 70 + 48 * Math.sin(clock * 0.033 + w.dir * 1.3);
      w.vx = 0;
      w.vd = 48 * 0.033 * Math.cos(clock * 0.033 + w.dir * 1.3);
      w.facing = Math.cos(clock * 0.033 + w.dir * 1.3) > 0 ? 0 : PI;
    } else {
      const trip = Math.floor(time / 16) % 2 ? -w.dir : w.dir;
      w.vx = time % 16 < 7.5 ? (trip * 16) / 7.5 : 0;
      w.vd = 0;
      w.x = trip * lerp(-8, 8, clamp((time % 16) / 7.5, 0, 1));
      w.facing = (trip * PI) / 2;
    }
    w.alt = elevation(w.d);
  }
  function lowTarget(f) {
    const s = Math.sin(f.heading),
      c = Math.cos(f.heading);
    return walkers.some((w) => {
      if (w.dead || !w.points) return false;
      const n = w.points[2],
        x = n.x - f.x,
        d = n.d - f.d;
      return Math.abs(n.y - f.y) < 0.75 && Math.hypot(x, d) < 1.55 && x * s + d * c > 0;
    });
  }
  function hitFallen(w, index, damage, dir) {
    w.lastHit = results.self;
    const n = w.points[index];
    emitBlood([n.x, n.y, -n.d], [n.vx, n.vy, -n.vd], 14, dir);
    if (index === 2) {
      killWalker(w);
      return;
    }
    w.health -= damage;
    if (!w.dying && w.health <= 25) startBleeding(w, n);
  }
  function strikeWalker(point, sw) {
    for (const w of walkers) {
      if (w.dead || Math.abs(w.d + point[2]) > 1.5) continue;
      if (w.points) {
        if (!sw.blade) continue;
        const gap = (n) => Math.hypot(point[0] - n.x, point[1] - n.y, point[2] + n.d);
        if (gap(w.points[2]) <= 0.26) hitFallen(w, 2, 0, [0, 1, 0]);
        else {
          // A blade hit on an attached limb also works during a fall or crawl.
          const i = w.points.findIndex((n, i) => i >= 3 && !n.loose && gap(n) < n.r + 0.095);
          if (i < 0) continue;
          w.lastHit = results.self;
          const joint = i % 2 ? i : i - 1,
            root = w.points[joint],
            tip = w.points[joint + 1];
          if (sw.bat) {
            hitFallen(w, i, 94, [0, 1, 0]);
            root.vy += 3;
            tip.vy += 4;
          } else {
            const link = w.links.find((l) => l.b === root);
            if (!link) continue;
            w.links.splice(w.links.indexOf(link), 1);
            root.loose = tip.loose = true;
            root.vy += 2;
            tip.vy += 3;
            tip.vx += sw.side * 2;
            startBleeding(w, link.a);
          }
          emitBlood(point, [root.vx, root.vy, -root.vd], 25, [0, 1, 0], !sw.bat, !!sw.bat);
        }
        impactVoice('body', 0.85, 0);
        return true;
      }
      const y = point[1] - (w.alt || 0);
      if (y < 0.15 || y > 1.9 || Math.hypot(w.x - point[0], w.d + point[2]) > 0.43) continue;
      const dir = Math.atan2(w.x - (race.foot?.x ?? race.p.worldX), w.d - (race.foot?.d ?? race.p.d));
      const kick = (sw.bat ? 16 : sw.blade ? 9 : 6) * (1 + (sw.charge || 0));
      const lateral = (point[0] - w.x) * Math.cos(w.facing) + (point[2] + w.d) * Math.sin(w.facing);
      const head = sw.blade && y >= 1.53 && Math.hypot(w.x - point[0], w.d + point[2]) < 0.28;
      if (sw.blade && y >= 1.53 && !head) continue;
      const cut = sw.blade && !sw.bat && !head ? (y < 0.94 ? 'leg' : 'arm') : null;
      const side = Math.sign(lateral) || sw.side;
      knock(w, w.vx + Math.sin(dir) * kick, w.vd + Math.cos(dir) * kick, BIKE_MASS, 0, {
        cut,
        side,
        head,
        bat: sw.bat,
      });
      if (sw.blade)
        emitBlood(
          point,
          [w.vx, w.vy, -w.vd],
          sw.bat ? 26 : 18,
          [Math.sin(dir), 0.6, -Math.cos(dir)],
          !!cut,
          !!sw.bat
        );
      if (sw.blade) impactVoice('body', 0.85, 0);
      else gloveHit(point, [w.vx, 0, -w.vd], sw, sw.charge ? 60 : 25);
      return true;
    }
    return false;
  }
  function targetWalkers(sphere) {
    for (const w of walkers) {
      // The camera ray starts behind the passenger, but the pistol is in front.
      if (w.dead || w.ride === race.p || Math.abs(w.d - playerDistance()) > 115) continue;
      if (w.points) {
        w.points.forEach((n, i) => {
          if (!n.loose) sphere([n.x, n.y, -n.d], i === 2 ? 0.2 : n.r, 'pedestrian', w, i);
        });
        continue;
      }
      const width = w.look === 'strong' ? 0.36 : 0.28;
      for (const y of [0.2, 0.54, 0.87, 1.15, 1.35, 1.7]) {
        sphere(
          [w.x, y + (w.alt || 0), -w.d],
          y === 1.7 ? 0.2 : y === 1.35 ? 0.19 : y < 0.87 ? 0.22 : width,
          'pedestrian',
          w,
          y === 1.7 ? 2 : 1
        );
      }
    }
  }

  function hitWalker(w, dir, index) {
    if (w.points) return hitFallen(w, index, 50, dir);
    w.health = (w.health ?? 100) - 50;
    if (index === 2 || w.health <= 25) {
      const angle = Math.hypot(dir[0], dir[2]) > 0.1 ? Math.atan2(dir[0], -dir[2]) : w.facing;
      knock(w, w.vx + Math.sin(angle) * 9, w.vd + Math.cos(angle) * 9, BIKE_MASS, 0, { head: index === 2 });
      return;
    }
    emitBlood([w.x, 1.15 + (w.alt || 0), -w.d], [w.vx, 0, -w.vd], 12, dir);
    if (w !== companion) flee(w);
  }

  const cries = ['Arrrgh!', 'Oh no!', 'Jesus save me!', 'Terrorist!'];
  function flee(w) {
    if (Math.abs(w.d - race.p.d) < 70 && !race.wreck) {
      speak({ name: 'PEDESTRIAN', color: w.color }, cries[Math.floor(Math.random() * cries.length)]);
    }
    const side = Math.abs(w.x) > 5.9 ? Math.sign(w.x) : Math.sign(w.x - race.p.worldX) || w.dir;
    w.escape = { x: side * 9.2, forward: Math.sign(w.d - race.p.d) || 1 };
  }

  function runAway(w, dt) {
    // Clear the road first, then follow the footpath away from the rider.
    const dx = w.escape.x - w.x;
    w.vx = clamp(dx * 3, -5.6, 5.6);
    w.vd = w.escape.forward * Math.sqrt(36 - w.vx * w.vx);
    w.x += w.vx * dt;
    w.d += w.vd * dt;
    const floor = height(w.x, w.d, w.alt);
    w.vy = (w.vy || 0) - 9.81 * dt;
    w.alt = Math.max(floor, w.alt + w.vy * dt);
    if (w.alt === floor) w.vy = 0;
    w.facing = Math.atan2(w.vx, w.vd);
  }

  function shotBlocked(x, y, d) {
    if (wall(x, d, y, 0) || (y >= elevation(d) + deck - 0.38 && y <= elevation(d) + deck && canopy(x, d)))
      return true;
    return y < elevation(d) + 3.5 && heavy.some((q) => contact(q, x, d, 0));
  }

  const greetings = [
    'Hey, I like you.',
    'You seem really cool. Can I tag along?',
    'My dentist said I should meet people.',
    'You look like someone from my dream. Fewer feathers.',
    'I like your elbows. Where are we going?',
    'My bus was due last Thursday. I’m coming with you.',
  ];
  function seatFrame(w) {
    const r = w.ride;
    if (w.carSeat) {
      const roof = styleOf(r).roof;
      // The windows are opaque. Lean out of the passenger window.
      return mul(carFrame(r), model(0.71, roof - 0.75, -0.19, 1, 1, 1, 0, -0.32));
    }
    const m = model(r.worldX, r.alt, -r.d, 1, 1, 1, -r.heading, r.lean, r.pitch);
    flipPivot(m, r);
    return mul(m, model(0, 0.98, 0.83, 1, 1, 1, 0, 0, -0.18));
  }
  function seatPassenger(w) {
    const m = seatFrame(w),
      r = w.ride;
    w.x = m[12];
    w.d = -m[14];
    w.alt = m[13] - 0.91;
    w.facing = w.carSeat ? r.az : r.heading;
    w.vx = w.carSeat ? r.VX : r.vx;
    w.vd = w.carSeat ? r.v : r.speed * Math.cos(r.heading) - r.side * Math.sin(r.heading);
  }
  function spillPassenger(vehicle, severity) {
    const w = companion;
    if (!w || w.ride !== vehicle) return;
    seatPassenger(w);
    const angle = w.facing + (Math.random() < 0.5 ? -1 : 1) * 1.15;
    const kick = clamp(Math.max(severity, Math.hypot(w.vx, w.vd)) * 0.62, 6, 32);
    knock(w, w.vx + kick * Math.sin(angle), w.vd + kick * Math.cos(angle), BIKE_MASS);
    if (vehicle.ignite) killWalker(w);
  }
  function dismount(w) {
    const r = w.ride,
      s = Math.sin(w.facing),
      c = Math.cos(w.facing);
    const reach = w.carSeat ? 1.65 : 1.07;
    for (const [side, along] of [
      [reach, 0],
      [-reach, 0],
      [0, -2.9],
      [0, 2.9],
    ]) {
      const x = (w.carSeat ? r.X : r.worldX) + side * c + along * s,
        d = r.d - side * s + along * c;
      const y = height(x, d, r.alt);
      if (!walkClear(x, d, y) || (race.foot && Math.hypot(x - race.foot.x, d - race.foot.d) < 0.65)) continue;
      Object.assign(w, { ride: null, x, d, alt: y, vx: 0, vd: 0, vy: 0 });
      break;
    }
  }
  function follow(w, dt) {
    const vehicle = race.driven || (!race.foot && !race.wreck ? race.p : null);
    if (w.ride) {
      if (w.ride !== vehicle) dismount(w);
      if (w.ride) {
        seatPassenger(w);
        return;
      }
    }
    const onFoot = race.foot && !race.driven;
    const dx = (onFoot ? race.foot.x : race.p.worldX) - w.x,
      dd = playerDistance() - w.d;
    const gap = Math.hypot(dx, dd),
      dy = (onFoot ? race.foot.y : race.p.alt) - (w.alt || 0);
    const stoppedHere = vehicle && (race.driven ? carStopped(race.driven) : stopped());
    const reach = race.driven ? 2.85 : 1.65;
    if (!w.greeted && gap < Math.max(2.2, reach) && Math.abs(dy) < 1) {
      speak({ name: 'PEDESTRIAN', color: w.color }, greetings[Math.floor(Math.random() * greetings.length)]);
      w.greeted = true;
    }
    if (w.greeted && stoppedHere && gap < reach && Math.abs(dy) < 0.85) {
      w.ride = vehicle;
      w.carSeat = !!race.driven;
      seatPassenger(w);
      noticeText(race.driven ? 'PASSENGER IN CAR' : 'PASSENGER ON BIKE');
      return;
    }
    const keepBack = onFoot ? 1.25 : stoppedHere ? 1 : reach + 0.45;
    const speed = clamp((gap - keepBack) * 4, 0, 8.4);
    approach(w, dx, dd, speed, dt);
  }
  function approach(w, dx, dd, speed, dt) {
    w.facing = Math.atan2(dx, dd);
    w.vx = w.vd = 0;
    if (!speed) return;
    // Try a step around parked traffic before waiting for a clear path.
    for (const turn of [0, 0.65, -0.65, 1.4, -1.4]) {
      const angle = w.facing + turn;
      const vx = speed * Math.sin(angle),
        vd = speed * Math.cos(angle);
      const x = w.x + vx * dt,
        d = w.d + vd * dt,
        y = contactHeight(x, d, w.alt || 0);
      if (Math.abs(y - (w.alt || 0)) > 0.4 || !walkClear(x, d, y)) continue;
      Object.assign(w, { x, d, alt: y, vx, vd, facing: angle });
      break;
    }
  }
  function recruit(r) {
    const x = center(r.d) + r.x;
    let w = null,
      nearest = 14;
    if (track.course?.city)
      for (const candidate of walkers) {
        if (
          candidate === companion ||
          candidate.entry ||
          candidate.points ||
          candidate.escape ||
          candidate.ride
        )
          continue;
        const gap = Math.hypot(candidate.x - x, candidate.d - r.d);
        if (gap < nearest && Math.abs((candidate.alt || 0) - r.alt) < 0.65) {
          w = candidate;
          nearest = gap;
        }
      }
    if (!w) {
      // Empty stretches and Hill Country have no regular foot traffic.
      const dir = Math.sign(r.x),
        d = r.d - 2;
      const start = center(d) + dir * (track.course?.city ? 8 : 5.8);
      w = {
        x: start,
        d,
        dir,
        alt: contactHeight(start, d),
        vx: 0,
        vd: 0,
        vy: 0,
        facing: (-dir * PI) / 2,
        sidewalk: true,
        b: { d, offset: 0 },
        look: ['classic', 'glam', 'strong'][Math.floor(Math.random() * 3)],
        skin: dir > 0 ? 'd6a27e' : '955e40',
        hair: dir > 0 ? '302532' : 'a34832',
        color: dir > 0 ? 'ec8751' : '46b3b2',
      };
      if (track.course?.city) walkers.push(w);
    }
    w.entry = r;
    return w;
  }
  function releaseRecruit(w) {
    w.entry = null;
    const index = walkers.indexOf(w);
    if (index >= 0) walkers.splice(index, 1);
  }
  function walk(w, dt, bikes) {
    if (w.points) return tumble(w, dt);
    if (
      !w.entry &&
      !companion &&
      w.friendly &&
      !w.escape &&
      !race.wreck &&
      !changingSeat() &&
      Math.hypot(w.x - (race.foot && !race.driven ? race.foot.x : race.p.worldX), w.d - playerDistance()) <
        12 &&
      ((race.foot && !race.driven) || Math.abs(race.p.speed) < 4)
    )
      companion = w;
    if (w === companion) {
      follow(w, dt);
      if (w.ride) return;
    } else if (w.escape) runAway(w, dt);
    else if (!w.entry && !w.islander) placeWalker(w, cityTime);
    for (const r of bikes) {
      if (
        r.dead ||
        r.debris ||
        Math.abs(r.alt - (w.alt || 0)) > 1.8 ||
        Math.abs(w.d - r.d) > 1.6 ||
        Math.abs(w.x - r.x) > 1.6
      )
        continue;
      const s = r === race.p || w.islander ? Math.sin(r.heading) : 0,
        c = r === race.p || w.islander ? Math.cos(r.heading) : 1;
      const dx = w.x - r.x,
        dd = w.d - r.d,
        offset = dx * c - dd * s;
      if (Math.abs(offset) > 0.74 || Math.abs(dx * s + dd * c) > 1.3) continue;
      const kick = knock(
        w,
        r.vx,
        r.speed * c - (r.side || 0) * s,
        BIKE_MASS,
        offset / 0.74,
        null,
        statsFor(r)
      );
      if (!kick) continue;
      r.speed = Math.max(0, r.speed + kick.x * s + kick.d * c);
      r.vx += kick.x;
      if (w.islander && r !== race.p) r.side += kick.x * c - kick.d * s;
      if (r === race.p) {
        race.p.side += kick.x * c - kick.d * s;
        race.crash = Math.max(race.crash, 0.055);
        thump(0.32, 0.1, 320);
      }
      return;
    }
    if (!w.islander && w.alt > elevation(w.d) + 3.5) return;
    if (!w.islander)
      for (const q of heavy)
        if (Math.abs(q.d - w.d) < q.half + 3 && contact(q, w.x, w.d, 0.28)) {
          knock(w, q.vx, q.vd, q.mass);
          return;
        }
    for (const t of race.traffic) {
      const dx = w.x - t.X,
        dd = w.d - t.d;
      if (Math.abs(dx) > 2.8 || Math.abs(dd) > 2.8 || Math.abs(carHeight(t) - (w.alt || 0)) > 1.8) continue;
      const c = Math.cos(t.az),
        s = Math.sin(t.az);
      if (Math.abs(dx * c - dd * s) < 1.3 && Math.abs(dx * s + dd * c) < 2.45) {
        knock(w, t.VX, t.v, t.mass, 0, null, t === race.driven ? results.self : null);
        return;
      }
    }
  }

  function patrol() {
    const cop = race.rivals.find((r) => r.police);
    if (cop) {
      if (!passedWreck(cop)) return;
      race.rivals.splice(race.rivals.indexOf(cop), 1);
    }
    if (race.wreck || race.p.speed < 10 || race.p.d < patrolAt || race.p.d > 2800) return;
    const flank = race.p.x > 0 ? -1 : 1;
    const r = {
      ...officer,
      d: race.p.d - 14,
      alt: elevation(race.p.d - 14),
      pitch: roadPitch(race.p.d - 14),
      x: flank * 3.8,
      flank,
      speed: race.p.speed + 6,
      nextSwing: race.elapsed + 1,
      frontOmega: race.p.frontOmega,
      rearOmega: race.p.rearOmega,
      base: 35,
    };
    race.rivals.push(r);
    patrolAt = race.p.d + 650 + Math.random() * 350;
    noticeText('POLICE IN PURSUIT');
  }

  function aircraftFrame(h) {
    return model(h.x, h.y, -h.d, 1, 1, 1, h.yaw + PI / 2, h.roll, h.pitch);
  }

  function targetHelicopter(sphere) {
    const h = helicopter;
    if (!h || h.phase === 'down') return;
    const m = aircraftFrame(h);
    function zone(y, z, r, part) {
      const a = mul(m, model(0, y, z));
      sphere([a[12], a[13], a[14]], r, 'helicopter', h, part);
    }
    for (const z of [-1.55, 0, 1.35]) zone(0, z, 1.3, 'body');
    zone(1.87, 0, 0.55, 'rotor');
    zone(1.2, 6.2, 0.85, 'tail');
  }

  function downHelicopter(h, by = null) {
    if (h.phase === 'down') return;
    if (by) {
      by.helicopters++;
      by.damage += 850000;
      h.blastOwner = by;
    }
    h.phase = 'down';
    h.aim = h.target = null;
    h.flash = 0;
    wrecks.push(h);
    helicopter = null;
    h.spin = (Math.sign(h.vx) || 1) * 2.6;
    h.rollV = h.spin * 0.65;
    const m = aircraftFrame(h);
    function detach(shape, side, mass) {
      scatter(
        [{ g: cube, col: '425265', m: mul(m, shape) }],
        h,
        [h.vx + side * 8, h.vy + 3, -h.vd],
        [3, side * 6, 2],
        mass
      );
    }
    for (const s of [-1, 1]) {
      detach(model(s * 2.65, 1.9, 0, 5.3, 0.08, 0.24), s, 18);
      detach(model(0, 1.9, s * 2.65, 0.24, 0.08, 5.3), -s, 18);
    }
    detach(model(0, 0.65, 4.15, 0.45, 0.52, 4.8), 0, 85);
    crashAudio(1);
    noticeText('HELICOPTER DOWN');
  }

  function hitHelicopter(h, part, dir) {
    h.kx += dir[0] * 8;
    h.ky -= 4;
    h.kd -= dir[2] * 5;
    h.rollV += dir[0] * 3;
    h.hp -= part === 'rotor' ? 4 : part === 'tail' ? 2 : 1;
    if (h.hp <= 0) {
      h.vx += dir[0] * 8;
      h.vy -= 4;
      h.vd -= dir[2] * 5;
      downHelicopter(h, results.self);
    } else noticeText('HELICOPTER HIT · ' + h.hp * 25 + '%');
  }

  function strikeHelicopter(point, sw) {
    const h = helicopter;
    if (!h || h.phase !== 'dive' || Math.abs(point[2] + h.d) > 2.8) return false;
    if (Math.hypot((point[0] - h.x) / 1.45, (point[1] - h.y) / 1.35, (point[2] + h.d) / 2.8) > 1)
      return false;
    h.vx += sw.side * (9 + sw.charge * 6);
    downHelicopter(h, results.self);
    return true;
  }

  function fallingHelicopter(h, dt) {
    h.vy -= 18 * dt;
    h.x += h.vx * dt;
    h.d += h.vd * dt;
    h.y += h.vy * dt;
    h.yaw += h.spin * dt;
    h.roll += h.rollV * dt;
    h.pitch += h.spin * 0.35 * dt;
    const barrier = wall(h.x, h.d, h.y, 1.6);
    if (barrier) {
      const { nx, nd, depth } = barrier;
      h.x += nx * depth;
      h.d += nd * depth;
      const speed = Math.min(0, h.vx * nx + h.vd * nd);
      h.vx -= 1.35 * nx * speed;
      h.vd -= 1.35 * nd * speed;
      h.spin += speed * 0.09 * nx;
      detonate(h);
    }
    // Detect the roof of a bus or train before falling through to the road.
    if (!h.exploded && h.y <= elevation(h.d) + 4.8 && heavy.some((q) => contact(q, h.x, h.d, 1.3)))
      detonate(h);
    const floor = height(h.x, h.d, h.y - 1.4) + 1.4;
    if (h.y <= floor) {
      detonate(h);
      h.y = floor;
      h.vy = h.vy < -2 ? -h.vy * 0.28 : 0;
      const drag = Math.exp(-1.55 * dt);
      h.vx *= drag;
      h.vd *= drag;
      h.spin *= drag;
      h.rollV *= drag;
    }
    for (const r of [race.p, ...race.rivals]) {
      if ((r !== race.p || (!race.wreck && !race.foot)) && Math.abs(h.y - r.alt - 1) < 2) collide(h, r);
    }
    for (const t of race.traffic) if (Math.abs(h.y - carHeight(t) - 0.8) < 2) carContact(h, t);
  }

  function airPatrol(dt) {
    const d = playerDistance();
    // A downed helicopter can still hit traffic after a later patrol arrives.
    for (let i = wrecks.length - 1; i >= 0; i--) {
      const body = wrecks[i];
      if (body.d < d - cleanupDistance) wrecks.splice(i, 1);
      else if (Math.abs(body.d - d) < 180 || body.y > elevation(body.d) + 1.5) fallingHelicopter(body, dt);
    }
    if (helicopter?.phase === 'leave' && helicopter.y > elevation(helicopter.d) + 45) helicopter = null;
    if (!helicopter) {
      if (race.wreck || d >= track.length - 100) return;
      while (passes.length > 1 && d >= passes[1].start) passes.shift();
      if (!passes.length || d < passes[0].start) return;
      const pass = passes.shift();
      helicopter = {
        x: Math.random() < 0.5 ? -4 : 4,
        y: elevation(d - 18) + 12,
        d: d - 18,
        phase: 'chase',
        nextShot: cityTime + 2.8,
        hp: 4,
        diveAt: Math.max(d + 150, pass.dive),
        walkTime: 0,
        aircraft: true,
        b: {},
        mass: 1450,
        half: 2.55,
        width: 1.4,
        loose: true,
        damage: 0,
        vx: 0,
        vy: 0,
        vd: 0,
        kx: 0,
        ky: 0,
        kd: 0,
        yaw: PI / 2,
        spin: 0,
        roll: 0,
        rollV: 0,
        pitch: 0,
      };
      noticeText('POLICE HELICOPTER');
    }
    const h = helicopter;
    const oldX = h.x,
      oldD = h.d,
      oldY = h.y;
    fly(h, dt);
    if (h.phase === 'down') return;
    const damp = Math.exp(-3 * dt);
    h.x += h.kx * dt;
    h.y += h.ky * dt;
    h.d += h.kd * dt;
    h.kx *= damp;
    h.ky *= damp;
    h.kd *= damp;
    // Keep the actual flight velocity for the transition to free fall.
    h.vx = clamp((h.x - oldX) / dt, -25, 25);
    h.vd = clamp((h.d - oldD) / dt, -60, 90);
    h.vy = clamp((h.y - oldY) / dt, -25, 25);
    h.roll = 0.09 * Math.sin(cityTime * 2) + h.rollV * 0.18;
    h.rollV *= damp;
    h.pitch = h.phase === 'dive' ? 0.22 : -0.06;
    if (wall(h.x, h.d, h.y, 1.4) || h.y <= height(h.x, h.d, h.y) + 1.4) {
      downHelicopter(h);
      detonate(h);
      return;
    }
    if (h.phase === 'dive') {
      for (const r of race.rivals)
        if (r.body && !r.dead && Math.abs(h.y - r.alt - 1) < 2 && contact(h, r.x, r.d, 1)) {
          downHelicopter(h, statsFor(r));
          collide(h, r);
          return;
        }
      for (const t of race.traffic)
        if (Math.abs(h.y - carHeight(t) - 0.8) < 2 && contact(h, t.X, t.d, 1)) {
          downHelicopter(h, t === race.driven ? results.self : null);
          carContact(h, t);
          return;
        }
    }
  }

  function fly(h, dt) {
    h.flash = Math.max(0, (h.flash || 0) - dt);
    if (race.wreck) {
      h.aim = null;
      h.y = lerp(h.y, elevation(h.d) + 14, dt * 2);
      h.nextShot = cityTime + 2;
      if (h.phase === 'dive') h.phase = 'leave';
      return;
    }
    const walking = race.foot && !race.driven,
      d = playerDistance(),
      x = walking ? race.foot.x : race.p.x,
      y = walking ? race.foot.y : race.p.alt;
    if (walking) h.walkTime += dt;
    if (h.phase === 'chase' && (d >= h.diveAt || h.walkTime >= 10)) {
      h.phase = 'dive';
      h.start = cityTime;
      h.aim = null;
      h.startY = h.y - elevation(h.d);
      h.lead = h.d - d;
      h.lane = walking ? x : clamp(x, -4.5, 4.5);
      h.diveHeight = walking ? Math.max(0, y - elevation(d)) : 0;
      noticeText('HELICOPTER DIVING · CHANGE LANES');
    }
    if (h.phase === 'leave') {
      h.y += dt * 12;
      h.d += dt * 12;
      return;
    }
    if (h.phase === 'dive') {
      // Commit to one lane. The player has time to steer clear.
      const u = clamp((cityTime - h.start) / 1.85, 0, 1);
      h.x = lerp(h.x, h.lane, 1 - Math.exp(-dt * 5));
      h.d = d + lerp(h.lead, -3, u);
      h.y = elevation(h.d) + lerp(h.startY, h.diveHeight + 1.55, u * u);
      if (Math.abs(h.d - d) < 3 && Math.abs(h.x - x) < 1.85 && Math.abs(h.y - y - 1) < 1.9) {
        const side = Math.sign(x - h.x) || 1;
        if (walking) patrolImpact(race.foot, side);
        else {
          hit(42, 'HELICOPTER IMPACT', 0.42, side * 6);
          if (!race.driven && race.p.body && race.p.speed > 10) eject(race.p, side, 24);
        }
        h.vx -= side * 5;
        downHelicopter(h, results.self);
      } else if (u === 1) {
        h.phase = 'leave';
        h.aim = h.target = null;
      }
      return;
    }
    const pace = walking
      ? race.foot.walkD || 0
      : race.driven
        ? race.driven.v
        : race.p.speed * Math.cos(race.p.heading) - race.p.side * Math.sin(race.p.heading);
    const oldBase = elevation(h.d);
    h.d = lerp(h.d + pace * dt, d + 27, 1 - Math.exp(-dt * 1.6));
    h.x = lerp(h.x, clamp(x * 0.48 + 3 * Math.sin(cityTime * 1.5), -4.5, 4.5), dt * 3);
    h.y =
      elevation(h.d) +
      lerp(
        h.y - oldBase,
        9.4 + Math.sin(cityTime * 2) + (walking ? Math.max(0, y - elevation(d)) : 0),
        dt * 2
      );
    if (!h.aim && cityTime >= h.nextShot) {
      const lead = walking ? race.foot.walkX || 0 : 0;
      const spread = race.driven ? (Math.random() - 0.5) * 1.8 : 0;
      h.aim = {
        x: x + lead * 0.65 + spread,
        d: d + pace * 0.65,
        fire: cityTime + 0.65,
        lift: walking ? Math.max(0, y - elevation(d)) : 0,
      };
    }
    if (h.aim && cityTime >= h.aim.fire) {
      const a = h.aim;
      h.aim = null;
      h.nextShot = cityTime + 1.35;
      h.flash = 0.14;
      h.target = a;
      thump(0.45, 0.11, 720);
      if (canopy(a.x, a.d) && a.lift < 1.8) return;
      if (walking) {
        if (
          !race.foot.fall &&
          Math.abs(x - a.x) < 1.15 &&
          Math.abs(d - a.d) < 3.2 &&
          Math.abs(y - elevation(d) - a.lift) < 1.8
        ) {
          race.foot.vx += (Math.sign(x - h.x) || 1) * 3;
          race.foot.vd -= 5;
          race.foot.vy = 2.5;
          race.crash = 0.24;
          crashAudio(0.5);
          noticeText('HELICOPTER FIRE');
        }
      } else if (Math.abs(d - a.d) < 5) {
        patrolShot(h, a);
      }
    }
  }

  function drawHelicopter(h) {
    if (!h || h.y > elevation(h.d) + 60 || Math.abs(playerDistance() - h.d) > 180) return;
    const navy = h.exploded ? '241f20' : '16283d',
      white = h.exploded ? '55453a' : 'e4e9ef',
      steel = '425265';
    const m = aircraftFrame(h);
    ball(m, navy, 0, 0, 0, 1.4, 1.28, 2.65);
    ball(m, h.exploded ? '312d2a' : '416f88', 0, 0.25, -1.16, 1.27, 0.93, 1.72);
    box(m, white, 0, -0.2, 0.38, 2.76, 0.5, 2.86);
    if (h.phase !== 'down') {
      box(m, steel, 0, 0.47, 3.91, 0.45, 0.52, 5.2, 0, 0, -0.12);
      box(m, navy, 0, 1.42, 6.1, 0.22, 2.1, 0.95);
      rod(m, steel, [0, 1, 0], [0, 1.9, 0], 0.17);
      ball(m, 'ce4727', 0, 1.87, 0, 0.48, 0.34, 0.48);
    }
    for (const s of [-1, 1]) {
      box(m, navy, s * 1.36, 0.38, 0.28, 0.08, 0.58, 1.46);
      box(
        m,
        !h.exploded && Math.sin(cityTime * 22) * s > 0 ? (s > 0 ? 'ff212b' : '37cfff') : steel,
        s * 0.68,
        1.2,
        0,
        0.47,
        0.25,
        0.52
      );
      rod(m, steel, [s * 0.85, -0.65, 0.45], [s * 1.27, -1.52, 0.45], 0.085);
      rod(m, steel, [s * 1.27, -1.52, -1.83], [s * 1.27, -1.52, 1.97], 0.085);
    }
    if (h.phase === 'down') return;
    for (let i = 0; i < 2; i++) {
      box(m, '202432', 0, 1.9, 0, 10.6, 0.08, 0.24, cityTime * 32 + (i * PI) / 2);
      box(m, steel, 0.21, 1.17, 6.25, 0.08, 1.78, 0.16, 0, 0, cityTime * 42 + (i * PI) / 2);
    }
    if (graphics.shadowPass || race.wreck) return;
    if (h.phase === 'dive') {
      for (const s of [-1, 1])
        box(
          I,
          'ff3925',
          h.lane + 1.85 * s,
          elevation(playerDistance()) + h.diveHeight + 0.08,
          -playerDistance() - 12,
          0.16,
          0.04,
          32
        );
    }
    const a = h.aim || h.target;
    if (!a || (!h.aim && !h.flash)) return;
    const muzzle = [h.x, h.y - 0.6, -h.d + 2],
      target = a.impact || patrolAim(a);
    rod(I, h.aim ? 'ff3624' : 'ffdf83', muzzle, target, h.aim ? 0.025 : 0.095);
    for (const s of [-1, 1])
      box(
        I,
        'ff3624',
        a.x + s * 1.12,
        elevation(a.d) + a.lift + 0.08,
        -a.d,
        0.15,
        0.05,
        6,
        0,
        0,
        roadPitch(a.d)
      );
  }

  function step(dt) {
    return cityStepInner(dt);
  }
  function cityStepInner(dt) {
    cityTime += dt;
    stepCollapse(dt);
    airPatrol(dt);
    patrol();
    dispatch();

    const bikes = race.wreck || race.foot ? race.rivals : [race.p, ...race.rivals];
    // Activate junctions beyond the draw distance and in front of AI riders.
    // Through traffic keeps travelling even between active junctions.
    const focus = playerDistance();
    function active(d) {
      if (Math.abs(d - focus) < 360) return true;
      for (const r of race.rivals) if (!r.dead && Math.abs(r.d - d) < 150) return true;
      return false;
    }
    const behind = race.p.d - cleanupDistance;
    for (let i = race.traffic.length - 1; i >= 0; i--) {
      const t = race.traffic[i];
      if (t.parked || t === race.driven || t.d >= behind || (!t.disabled && !t.cross && t.targetV > 0))
        continue;
      if (t.shell) for (const panel of t.shell.panels) if (panel) gl.deleteBuffer(panel.b);
      race.traffic.splice(i, 1);
    }
    for (let i = heavy.length - 1; i >= 0; i--) if (heavy[i].d < behind) heavy.splice(i, 1);
    for (let i = walkers.length - 1; i >= 0; i--) {
      const w = walkers[i];
      if (w === companion || w.entry) continue;
      if (w.d < behind && (w.points ? w.points.every((n) => n.d < behind) : w.b.d < behind))
        walkers.splice(i, 1);
    }
    for (const t of race.traffic) {
      t.sleepCrossing = !!(t.cross && !t.delay && !t.exploded && !t.tumble && !active(t.d));
      if (t.sleepCrossing) continue;
      if (t.cross && !t.exploded && !t.tumble) driveCar(t);
      if (t.cruiser && t !== race.driven && !t.parked && !t.tumble) pursue(t);
      if (Math.abs(t.X) > 7.5 || t.alt > elevation(t.d) + 1.5) vehicleWall(t, true);
    }
    for (const q of heavy) {
      if (!q.loose && !active(q.d)) continue;
      moveVehicle(q, dt);
      if (q.loose) vehicleWall(q, false);
      for (const r of bikes) collide(q, r);
      for (const t of race.traffic) if (Math.abs(q.d - t.d) <= 10) carContact(q, t);
    }
    for (const w of walkers) {
      // Ordinary walkers are positioned from the race clock, so they can skip
      // distant frames. Keep companions, recruits and active injuries continuous.
      if (w !== companion && !w.entry && !w.escape && !w.points && w.b && !active(w.b.d)) continue;
      walk(w, dt, bikes);
    }
  }

  function drawOfficer(m, r) {
    box(m, 'ebf1f4', 0, 0.91, 0.84, 0.85, 0.43, 0.42);
    for (const side of [-1, 1]) {
      const lit = Math.sin(cityTime * 19) * side > 0;
      box(m, lit ? (side > 0 ? 'ff273b' : '33caff') : '263861', side * 0.32, 1.2, 0.84, 0.24, 0.18, 0.28);
    }
    if (!r.body) return;
    const n = r.body.doll.points,
      i = r.swing?.side < 0 ? 5 : 11;
    const hand = n[i].pos,
      dir = norm(hand.map((v, j) => v - n[i - 1].pos[j]));
    rod(
      I,
      '151923',
      hand,
      hand.map((v, j) => v + 0.55 * dir[j]),
      0.048
    );
    rod(
      I,
      'edc960',
      hand,
      hand.map((v, j) => v + 0.09 * dir[j]),
      0.058
    );
  }

  function drawWalker(w, pose, bone) {
    let m;
    if (pose) {
      // Keep the pedestrian's clothes and face on the rider's articulated skeleton.
      const hip = pose[0],
        up = norm(pose[2].map((v, i) => v - hip[i]));
      const across = pose[9].map((v, i) => v - pose[3][i]);
      const back = norm(cross(across, up));
      m = new Float32Array([...cross(up, back), 0, ...up, 0, ...back, 0, ...hip, 1]);
    } else if (w.points) {
      const pos = (n) => [n.x, n.y, -n.d];
      for (const { a, b, color, width } of w.links) if (width) rod(I, color, pos(a), pos(b), width);
      const hip = pos(w.points[0]),
        head = pos(w.points[2]);
      const up = norm(head.map((v, i) => v - hip[i]));
      const axis = [Math.cos(w.facing), 0, Math.sin(w.facing)];
      const back = norm(cross(Math.abs(dot(axis, up)) > 0.99 ? [0, 1, 0] : axis, up));
      m = new Float32Array([...cross(up, back), 0, ...up, 0, ...back, 0, ...hip, 1]);
    } else m = w.ride ? seatFrame(w) : model(w.x, 0.9 + (w.alt || 0), -w.d, 1, 1, 1, -w.facing);
    const stride = w.islander
      ? w.stride
      : w === companion || w.entry
        ? Math.min(0.85, Math.hypot(w.vx, w.vd) * 0.16) * Math.sin(cityTime * 15)
        : w.escape
          ? 0.93 * Math.sin(cityTime * 16)
          : !w.sidewalk && phase(w.b) >= 7.5
            ? 0
            : 0.55 * Math.sin(cityTime * 8 + w.d);
    const glam = w.look === 'glam',
      strong = w.look === 'strong';
    const shirt = glam ? 'd82f63' : strong ? '203144' : w.color;
    if (glam) {
      ball(m, shirt, 0, 0.42, 0, 0.23, 0.21, 0.175);
      box(m, shirt, 0, 0.24, 0, 0.34, 0.31, 0.28);
      ball(m, '22243e', 0, 0.03, 0, 0.255, 0.19, 0.18);
      box(m, 'ffcf70', 0, 0.14, 0, 0.39, 0.046, 0.31);
      ball(m, w.hair, 0, 0.69, 0.14, 0.21, 0.32, 0.105);
      ball(m, w.hair, 0, 0.94, 0.19, 0.11, 0.13, 0.14);
      box(m, '231e32', 0, 0.8, -0.168, 0.32, 0.072, 0.035);
    } else if (strong) {
      box(m, shirt, 0, 0.3, 0, 0.56, 0.64, 0.36);
      box(m, w.color, 0, 0.37, -0.19, 0.42, 0.08, 0.03);
      ball(m, w.hair, 0, 0.685, -0.07, 0.174, 0.135, 0.154);
      for (const s of [-1, 1]) ball(m, w.skin, s * 0.33, 0.48, 0, 0.15, 0.18, 0.15);
    } else box(m, shirt, 0, 0.28, 0, 0.45, 0.65, 0.29);
    ball(m, w.skin, 0, 0.78, 0, 0.175, 0.205, 0.18);
    ball(m, w.hair, 0, 0.89, 0.025, 0.18, 0.12, 0.18);
    for (const s of [-1, 1]) {
      if (glam) ball(m, 'ffe075', s * 0.178, 0.73, 0, 0.027, 0.048, 0.027);
      if (w.points) continue;
      if (pose) {
        const i = s < 0 ? 3 : 9,
          arm = strong || glam ? w.skin : shirt,
          pants = glam ? '242138' : '293853';
        bone(i, i + 1, strong ? 0.115 : 0.073, arm);
        bone(i + 1, i + 2, strong ? 0.115 : 0.073, arm);
        bone(i + 3, i + 4, strong ? 0.115 : 0.095, pants);
        bone(i + 4, i + 5, strong ? 0.115 : 0.095, pants);
        continue;
      }
      if (w.entry?.mount) {
        const t = w.entry.mount,
          arc = Math.sin(PI * t);
        const knee = [s * (0.14 + 0.14 * t + 0.15 * arc), -0.43 + 0.17 * t + 0.35 * arc, -0.27 * t];
        const shoe = [s * (0.14 + 0.11 * t + 0.34 * arc), -0.85 + 0.31 * t + 0.58 * arc, 0.13 * t];
        const pants = glam ? '242138' : '293853';
        rod(m, pants, [s * 0.12, 0, 0], knee, 0.095);
        rod(m, pants, knee, shoe, 0.09);
        rod(m, strong || glam ? w.skin : shirt, [s * 0.25, 0.54, 0], [s * 0.34, 0.05, -0.72 * t], 0.08);
        continue;
      }
      if (w.ride) {
        const pants = glam ? '242138' : '293853',
          arm = strong || glam ? w.skin : shirt;
        const knee = [s * 0.29, -0.24, -0.34],
          elbow = [s * 0.34, 0.22, -0.22];
        rod(m, pants, [s * 0.13, 0, 0], knee, 0.105);
        rod(m, pants, knee, [s * 0.32, -0.58, -0.17], 0.09);
        rod(m, arm, [s * 0.25, 0.54, 0], elbow, 0.085);
        rod(m, arm, elbow, [s * 0.2, 0.2, -0.57], 0.075);
        continue;
      }
      const k = s * stride;
      rod(
        m,
        glam ? '242138' : '293853',
        [s * 0.12, 0, 0],
        [s * 0.14, -0.85 * Math.cos(k), 0.82 * Math.sin(k)],
        strong ? 0.115 : 0.095
      );
      if (w.wave && s === 1) {
        const col = strong || glam ? w.skin : shirt;
        const elbow = [0.5, 0.74, 0.02],
          hand = [0.58 + Math.sin(w.wave * 4) * 0.19, 1.02, -0.06];
        rod(m, col, [0.25, 0.54, 0], elbow, 0.08);
        rod(m, w.skin, elbow, hand, 0.064);
        ball(m, w.skin, ...hand, 0.084, 0.09, 0.073);
        continue;
      }
      rod(
        m,
        strong || glam ? w.skin : shirt,
        [s * (strong ? 0.34 : 0.25), 0.54, 0],
        [s * (strong ? 0.42 : 0.34), -0.05, -0.54 * Math.sin(k)],
        strong ? 0.115 : 0.073
      );
    }
  }

  // Local X follows the vehicle. The bogies and bus wheels sit on the same
  // ground plane, but the train's steel wheels run on the two rails.
  function drawVehicle(q) {
    const m = mul(streetFrame(q.x, q.d), model(0, 1.65, 0, 1, 1, 1, q.yaw, 0, q.roll));
    const close = !graphics.shadowPass && Math.abs(q.d - race.p.d) < 85 && Math.abs(q.x) < 35;
    if (q.b.rail) drawTrain(m, q, close);
    else drawBus(m, q, close);
    if (q.b.rail && q.damage > 0.15)
      box(m, '474856', 0, -0.55, Math.sign(q.vd || 1) * -q.width, q.half * q.damage, 0.55, 0.19);
  }

  function drawTrain(m, q, close) {
    const shell = 'd5e0e6',
      teal = '009aa8',
      glass = '17354a',
      trim = '243347';
    const cab = q.car === 0 ? q.dir : q.car === 2 ? -q.dir : 0;
    box(m, shell, 0, 0.25, 0, 11.76, 2.69, 3.04);
    box(m, '9baebf', 0, 1.63, 0, 11.64, 0.21, 2.68);
    box(m, trim, 0, -1.11, 0, 11.55, 0.45, 2.48);
    box(m, glass, 0, 0.52, 0, 11.8, 1.14, 3.08);
    box(m, teal, 0, -0.32, 0, 11.8, 0.34, 3.09);
    for (const end of [-1, 1]) {
      box(m, '677c90', 3.5 * end, 1.85, 0, 2.2, 0.32, 1.86);
      box(m, '162331', 3.85 * end, -1.22, 0, 2.36, 0.47, 2.48);
      if (end !== cab) {
        box(m, '172331', 5.84 * end, 0.18, 0, 0.32, 2.89, 3.13);
        if (close) for (const u of [5.74, 5.86, 5.98]) box(m, '45505d', u * end, 0.18, 0, 0.046, 2.92, 3.17);
      }
      for (const side of [-1, 1]) {
        const z = side * 1.56;
        box(m, teal, 2.68 * end, 0.15, z, 1.52, 2.55, 0.055);
        box(m, trim, 2.68 * end, 0.15, z + side * 0.04, 0.056, 2.55, 0.035);
        for (const u of [2.33, 3.03]) box(m, glass, u * end, 0.53, z + side * 0.038, 0.49, 1.08, 0.035);
        if (!close) continue;
        for (const u of [1.72, 3.62, 5.27]) {
          box(m, shell, u * end, 0.52, z, 0.15, 1.23, 0.06);
        }
        for (const u of [3.18, 4.52]) {
          part(cyl, m, '465665', u * end, -1.17, 0.93 * side, 0.36, 0.23, 0.36, 0, 0, PI / 2);
          box(m, '788592', u * end, -1.21, side * 1.26, 0.43, 0.24, 0.12);
        }
        for (const u of [1.65, 3.13]) box(m, '9cabb7', u * end, -0.76, z, 2.95, 0.04, 0.04);
      }
    }
    for (const side of [-1, 1]) {
      box(m, shell, 0, 0.52, side * 1.55, 0.14, 1.15, 0.05);
      if (close) box(m, '7caabb', 0, 0.96, side * 1.56, 3.24, 0.065, 0.04);
    }
    if (cab) {
      box(m, teal, cab * 5.62, 0.1, 0, 0.59, 2.72, 3.14);
      box(m, trim, cab * 5.9, 0.59, 0, 0.12, 1.63, 2.82);
      box(m, '40657c', cab * 5.99, 0.48, 0, 0.07, 1.04, 2.54, 0, 0.1 * cab);
      box(m, 'ffc448', cab * 5.97, 1.22, 0, 0.04, 0.12, 1.06);
      box(m, trim, cab * 5.98, -0.98, 0, 0.36, 0.25, 1);
      for (const side of [-1, 1]) {
        box(m, q.car === 0 ? 'fffacf' : 'fe392e', cab * 5.94, -0.56, side * 1.02, 0.09, 0.19, 0.53);
        box(m, 'ffbd31', cab * 5.53, 0.14, side * 1.585, 0.15, 2.47, 0.04);
      }
    } else {
      // Pantograph and contact shoe above the middle carriage.
      for (const side of [-0.49, 0.49]) {
        rod(m, trim, [-0.95, 1.77, side], [0.6, 2.5, side], 0.068);
        rod(m, trim, [0.6, 2.5, side], [-0.44, 3.18, side], 0.06);
      }
      box(m, trim, -0.44, 3.19, 0, 0.27, 0.1, 2.04);
    }
  }

  // Bus-local bays share geometry between the renderer and debris solver.
  function busParts(q) {
    if (q.panels) return q.panels;
    const list = (q.panels = []),
      dir = q.dir;
    function add(type, col, x, y, z, w, h, d, strength) {
      list.push({ type, col, x, y, z, w, h, d, strength, wear: 0 });
    }
    for (const s of [-1, 1]) {
      for (let i = -4; i <= 4; i++) {
        const x = i * 1.09 * dir;
        if (i === 4 || i === -1) {
          add('door', '202d37', x, -0.02, s * 1.27, 1.05, 2.52, 0.09, 4900);
          continue;
        }
        add('glass', '23445b', x, 0.49, s * 1.25, 1.01, 1.32, 0.045, 1250);
        add('skin', 'f4a523', x, -0.7, s * 1.24, 1.075, 0.94, 0.07, 4100);
      }
      add('mirror', '212833', dir * 4.86, 0.65, s * 1.48, 0.19, 0.48, 0.16, 850);
      add('glass', '17354a', s * 4.99, 0.49, 0, 0.06, 1.32, 2.36, 1550);
      add('bumper', '313e47', s * 5.04, -1.08, 0, 0.18, 0.28, 2.48, 5400);
      for (const k of [-1, 1])
        add('lamp', s === dir ? 'ffedb5' : 'fc372a', s * 5.045, -0.81, k * 0.93, 0.09, 0.22, 0.42, 1050);
    }
    add('cooler', '929fab', -dir * 1.6, 1.7, 0, 3.1, 0.32, 1.84, 8500);
    return list;
  }
  function busPanel(m, a) {
    const shift = Math.min(0.08, a.wear * 0.1) + (a.inset || 0);
    const x = a.x - (Math.abs(a.x) > 4.95 ? Math.sign(a.x) * shift : 0);
    const z = a.z - Math.sign(a.z) * shift;
    box(m, a.col, x, a.y, z, a.w, a.h, a.d, Math.sign(a.z || a.x) * shift * 0.55);
    if (a.type === 'door')
      for (const k of [-1, 1])
        box(m, '476379', x + k * 0.24, 0.12, z + Math.sign(z) * 0.06, 0.38, 2.05, 0.04);
    if (a.type === 'skin') box(m, 'ffda68', x, -0.3, z + Math.sign(z) * 0.045, a.w - 0.03, 0.12, 0.04);
  }
  function damageBus(q, u, z, y, j, blast = false) {
    if (q.b.rail || j < 160 || Math.abs(q.d - race.p.d) > 185) return;
    const m = mul(streetFrame(q.x, q.d), model(0, 1.65, 0, 1, 1, 1, q.yaw, 0, q.roll));
    if (j > 1850) {
      q.crush ??= Array.from({ length: 18 }, () => ({ rest: 0, d: 0, v: 0 }));
      for (let i = 0; i < 18; i++) {
        const bay = q.crush[i],
          dx = ((i % 9) - 4) * 1.09 - u,
          dz = (i < 9 ? -1 : 1) * 1.25 - z;
        const strain =
          Math.min(0.42, (j - 1850) / 34000) * Math.exp(-(dx * dx + dz * dz) / (blast ? 4 : 1.65));
        bay.rest = Math.min(0.42, bay.rest + strain);
        bay.v += strain * 4;
      }
    }
    let glass = false,
      metalHit = false;
    for (const a of busParts(q)) {
      if (a.gone) continue;
      const gap = Math.hypot(
        Math.max(0, Math.abs(u - a.x) - a.w / 2),
        Math.max(0, Math.abs(z - a.z) - a.d / 2),
        Math.max(0, Math.abs(y - a.y) - a.h / 2)
      );
      const force = j * Math.exp((-gap * gap) / (blast ? 6 : 1.05));
      if (force < 100) continue;
      a.wear += Math.min(1.5, force / a.strength);
      if (a.wear < 1) continue;
      a.gone = true;
      const pane = a.type === 'glass',
        n = pane ? 4 : 1;
      glass ||= pane;
      metalHit ||= !pane;
      const kick = clamp(force / 1600, 1.7, 8);
      for (let i = 0; i < n; i++) {
        if (loose.debris.length > 145) break;
        const old = graphics.capture,
          g = graphics.group;
        graphics.capture = { bus: [] };
        graphics.group = 'bus';
        let pieces;
        try {
          if (pane)
            box(
              m,
              '75a5bb',
              a.x + ((i % 2) - 0.5) * a.w * 0.45,
              a.y + (Math.floor(i / 2) - 0.5) * 0.55,
              a.z + ((i % 2) - 0.5) * a.d * 0.45,
              Math.max(0.06, a.w * 0.32),
              0.31,
              Math.max(0.06, a.d * 0.32)
            );
          else busPanel(m, { ...a, wear: 0 });
          pieces = graphics.capture.bus;
        } finally {
          graphics.capture = old;
          graphics.group = g;
        }
        const outward = rotateBy(m, [Math.abs(a.x) > 4.95 ? Math.sign(a.x) : 0, 0, Math.sign(a.z)]);
        const v = [
          q.vx + kick * outward[0] + ((i % 2) - 0.5) * 2,
          1.3 + kick * 0.38 + i * 0.3,
          -q.vd + kick * outward[2],
        ];
        scatter(
          pieces,
          null,
          v,
          [kick * 0.75, (i - 1.4) * 2, kick * Math.sign(a.z || a.x)],
          pane ? 0.65 : a.type === 'door' ? 34 : a.type === 'cooler' ? 58 : 9
        );
      }
    }
    if (glass) localImpact('glass', q.x, q.d, 0.8);
    if (metalHit) localImpact('metal', q.x, q.d, 0.72);
  }
  function shootBus(x, y, d) {
    for (const q of heavy)
      if (!q.b.rail && y < elevation(d) + 3.5 && contact(q, x, d, 0)) {
        const c = Math.cos(q.yaw),
          s = Math.sin(q.yaw);
        repairCost(q, results.self, 0.025);
        damageBus(
          q,
          (x - q.x) * c + (d - q.d) * s,
          (x - q.x) * s - (d - q.d) * c,
          y - elevation(d) - 1.65,
          1650
        );
        return;
      }
  }
  function drawBus(m, q, close) {
    const l = q.half,
      dir = q.dir,
      paint = 'f4a523',
      glass = '1b3345';
    if (!q.crush) box(m, '292e36', 0, -0.74, 0, 9.86, 1.2, 2.27);
    else
      for (let i = -4; i <= 4; i++) {
        const x = i * 1.09,
          left = busInset(q, x, -1),
          right = busInset(q, x, 1);
        box(m, '292e36', x, -0.74, (left - right) / 2, 1.1, 1.2, 2.27 - left - right);
      }
    box(m, 'ece9d9', 0, 1.49, 0, 2 * l, 0.15, 2.51);
    for (const a of busParts(q))
      if (!a.gone) {
        a.inset = a.z ? busInset(q, a.x, a.z) : 0;
        busPanel(m, a);
      }
    for (const s of [-1, 1]) {
      const z = s * 1.27;
      for (let i = -4; i <= 4; i++)
        box(m, '26313d', i * 1.09, 0.47, z - s * (0.07 + busInset(q, i * 1.09, s)), 0.065, 1.94, 0.06);
      for (let i = -3; i <= 3; i++) box(m, '414a59', i * 1.1, 0.03, s * 0.79, 0.17, 0.78, 0.62);
      for (const u of [3.35, -3.21]) {
        part(cyl, m, '141d25', u * dir, -1.12, z, 0.53, 0.29, 0.53, 0, 0, PI / 2);
        part(cyl, m, 'a9b5c0', u * dir, -1.12, z + s * 0.15, 0.27, 0.045, 0.27, 0, 0, PI / 2);
        if (close) part(cyl, m, '364550', u * dir, -1.12, z + s * 0.18, 0.13, 0.046, 0.13, 0, 0, PI / 2);
      }
    }
    box(m, '101d27', dir * (l + 0.032), 1, 0, 0.04, 0.36, 2.15);
    box(m, 'ffd13b', dir * (l + 0.06), 1, 0, 0.04, 0.12, 1.46);
    box(m, '233342', dir * (l + 0.04), -0.83, 0, 0.05, 0.35, 1.15);
  }

  // The same assembly supplies the visible parts, impact points and released debris.
  // Index by distance so each physics query visits only nearby lights.
  function addLight(side, d, block = null) {
    const x = side * 6.6,
      z = -d,
      signal = !!block;
    const f = {
      parts: [],
      points: [],
      mid: [x, 2.85, z],
      len: 5.7,
      mass: signal ? 112 : 78,
      strength: signal ? 1500 : 1150,
      kind: signal ? 'TRAFFIC LIGHT' : 'STREET LIGHT',
      lenses: [],
    };
    const bin = Math.floor(d / 20);
    if (!lights.has(bin)) lights.set(bin, []);
    lights.get(bin).push(f);
    function piece(col, u, y, w, h, depth, angle = 0) {
      const m = model(x - side * u, y, z, w, h, depth, 0, angle);
      f.parts.push({ g: cube, col, m });
      const span = Math.max(w, h),
        r = Math.min(w, h) * 0.55,
        n = Math.ceil(span / (r * 1.35));
      for (let i = 0; i <= n; i++) {
        const k = (i / n - 0.5) * (1 - (2 * r) / span),
          axis = w > h ? 0 : 4;
        f.points.push([m[12] + m[axis] * k, y + m[axis + 1] * k, z, r, f]);
      }
    }
    piece('354152', 0, 3.05, 0.23, 5.3, 0.23);
    piece('273240', 0, 0.27, 0.34, 0.54, 0.34);
    if (signal) {
      piece('354152', 1.65, 5.65, 3.4, 0.17, 0.2);
      piece('171e29', 3.3, 5.08, 0.74, 1.95, 0.42);
      for (let j = 0; j < 3; j++) {
        const lens = {
          g: sphere,
          col: '353942',
          m: model(x - side * 3.3, 5.69 - j * 0.61, z + 0.24, 0.25, 0.25, 0.1),
        };
        f.parts.push(lens);
        f.lenses.push(lens);
      }
      if (block.rail) for (const a of [-1, 1]) piece('ffe594', 0, 3.8, 2, 0.23, 0.23, a * 0.78);
    } else {
      piece('354152', 1.1, 5.64, 2.4, 0.16, 0.19);
      piece('273240', 2.2, 5.55, 1.1, 0.23, 0.58);
      piece('ffe7a1', 2.2, 5.41, 0.93, 0.07, 0.48);
    }
    return f;
  }

  function addStreetProp(side, d, type) {
    const x = side * (7.15 + rand(d) * 0.65),
      z = -d;
    const f = {
      parts: [],
      points: [],
      mid: [x, 0.48, z],
      len: 1.1,
      mass: [24, 13, 32, 18, 42][type],
      strength: [145, 85, 190, 100, 115][type],
      kind: ['BIN', 'CRATE', 'DUMPSTER', 'BARRIER', 'FLOWER STALL'][type],
    };
    const bin = Math.floor(d / 20);
    if (!lights.has(bin)) lights.set(bin, []);
    lights.get(bin).push(f);
    function piece(col, u, y, v, w, h, l, g = cube) {
      f.parts.push({ g, col, m: model(x + u, y, z + v, w, h, l) });
    }
    if (type === 0) {
      piece('354b40', 0, 0.48, 0, 0.65, 0.88, 0.65);
      piece('202e29', 0, 0.96, 0, 0.73, 0.1, 0.73);
      piece('111a20', 0, 1.04, 0, 0.25, 0.06, 0.12);
      for (const a of [-1, 1]) piece('171b20', a * 0.25, 0.12, 0.31, 0.15, 0.23, 0.15);
    }
    if (type === 1) {
      piece('967044', 0, 0.34, 0, 0.74, 0.68, 0.72);
      for (const a of [-1, 1]) {
        piece('59432c', a * 0.28, 0.34, 0.37, 0.09, 0.68, 0.05);
        piece('c29a63', 0, 0.12 + a * 0.18, 0.38, 0.73, 0.09, 0.05);
      }
    }
    if (type === 2) {
      piece('385c59', 0, 0.53, 0, 1.12, 0.96, 0.86);
      piece('253a3b', 0, 1.04, 0, 1.2, 0.12, 0.94);
      for (const a of [-1, 1]) piece('172329', a * 0.43, 0.12, 0, 0.19, 0.24, 0.65);
    }
    if (type === 3) {
      piece('cf7833', 0, 0.55, 0, 0.2, 0.86, 1.12);
      for (const a of [-1, 1]) {
        piece('e8d5a0', 0, 0.68, a * 0.3, 0.22, 0.16, 0.23);
        piece('393b40', 0, 0.09, a * 0.43, 0.65, 0.18, 0.19);
      }
    }
    if (type === 4) {
      piece('806044', 0, 0.48, 0, 0.85, 0.88, 2.0);
      piece('c3a477', 0, 0.96, 0, 1.04, 0.12, 2.15);
      for (const a of [-1, 1]) {
        piece('76563b', 0, 1.58, a * 0.91, 0.1, 1.32, 0.1);
        piece('a43f48', 0, 2.23, a * 0.52, 1.32, 0.13, 1.02);
      }
      piece('eee0ba', 0, 2.23, 0, 1.34, 0.14, 0.32);
      for (let j = 0; j < 5; j++) {
        const v = (j - 2) * 0.38;
        piece('a66d46', 0, 1.1, v, 0.28, 0.22, 0.28);
        piece('427744', 0, 1.32, v, 0.22, 0.32, 0.22);
        piece(['e5b94b', 'd95d76', 'e8e1ce', 'a86cb5', 'e68b43'][j], 0, 1.48, v, 0.3, 0.15, 0.3);
      }
      for (const v of [-0.8, 0, 0.8]) for (const y of [0.3, 0.8, 1.4]) f.points.push([x, y, z + v, 0.38, f]);
    }
    for (const v of type === 2 || type === 3 ? [-0.32, 0.32] : [0])
      for (const y of [0.25, 0.72]) f.points.push([x, y, z + v, type === 2 ? 0.46 : 0.36, f]);
  }
  function roadside(x, d, visit, radius = 3) {
    if (Math.abs(x) + radius < 2.5 || Math.abs(x) - radius > 8) return;
    for (let bin = Math.floor((d - radius - 1) / 20); bin <= Math.floor((d + radius + 1) / 20); bin++) {
      const list = lights.get(bin);
      if (!list) continue;
      for (const f of list) {
        if (broken.has(f) || Math.abs(d + f.mid[2]) > radius + 0.5 || Math.abs(x - f.mid[0]) > radius + 4)
          continue;
        for (const a of f.points) if (Math.abs(a[0] - x) < radius + a[3]) visit(a);
      }
    }
  }

  function junction(b) {
    const d = b.d,
      t = phase(b);

    if (b.rail) {
      for (const s of [-1, 1])
        box(I, 'afb9c3', 0, elevation(d - s * 0.93) + 0.065, -d + s * 0.93, 180, 0.09, 0.16);
      for (let x = -14; x <= 14; x += 0.85)
        box(I, '58473e', x, elevation(d) + 0.045, -d, 0.28, 0.05, 3.2, 0, 0, roadPitch(d));
    }
    const warning = heavy.some((q) => q.b === b && Math.abs(q.x) < q.half + 21);
    const light = b.rail ? (warning ? 0 : 2) : t < 7.5 ? 0 : t > 14.5 ? 1 : 2;
    for (const f of b.signals) {
      if (broken.has(f)) continue;
      for (let j = 0; j < 3; j++)
        f.lenses[j].col = j === light ? ['ff3026', 'ffbb15', '22ff98'][j] : '353942';
    }
  }

  function towerGlass(i, s) {
    return ['687c83', '9a7964', '777e72', '566b85', 'a49a83', '77646b'][
      Math.floor(rand(i * 17 + s * 43) * 6)
    ];
  }
  function tower(i, s) {
    const lot = damaged.get(lotKey(i, s));
    if (lot?.falling) return;
    const { d, h, depth, awning, sky, plaza } = towerBounds(i, s);
    const m = streetFrame(s * 21, d);
    // Level upper storeys, with stepped foundations below the sloping shopfronts.
    const towerFrame = model(s * 21, m[13], -d);
    const apron = Math.max(0, m[13] - Math.min(elevation(d - depth / 2), elevation(d + depth / 2)));
    if (plaza) {
      // Plaza paving shares the city ground shader.
      for (const sign of [-1, 1]) box(m, 'ffe383', sign * 0.9, 0.03, 0, 0.38, 0.04, 2.8, -0.9 - sign * 0.7);
      return;
    }
    if (graphics.clipPlanes && outside(model(s * 21, m[13] + h / 2, -d, 10, h / 2 + 2, depth / 2 + 1)))
      return;
    const style = Math.floor(rand(i * 17 + s * 43) * 6);
    const glass = lot?.damage > 0.5 ? '484549' : towerGlass(i, s);
    box(towerFrame, glass, 0, (h - 0.28 - apron) / 2, 0, 19, h - 0.28 + apron, depth);
    if (awning) {
      const shade = shadeBounds(i, s);
      const mid = s * ((lip + facade) / 2 - 21);
      box(m, '39485b', mid, deck - 0.19, d - shade.d, facade - lip, 0.38, shade.depth);
      box(
        m,
        i % 2 ? 'ffbd46' : '53cfc3',
        s * (lip - 21),
        deck - 0.18,
        d - shade.d,
        0.15,
        0.29,
        shade.depth - 0.06
      );
    }
    box(
      towerFrame,
      ['384758', '584638', '444e43', '35465c', '665e4e', '51434b'][style],
      0,
      h - 0.22,
      0,
      19.3,
      0.44,
      sky ? 30 : depth + 0.14
    );
    if (graphics.shadowPass) return;
    if (sky) {
      for (const edge of [-1, 1]) box(m, '69f3eb', edge * 8.9, h + 0.025, 0, 0.19, 0.05, 30);
      for (const sign of [-1, 1]) box(m, 'faf4cd', sign * 0.88, h + 0.035, 0, 0.38, 0.04, 2.6, -sign * 0.8);
    }
    box(m, '1b2c3b', -s * 9.55, 2.02, 0, 0.2, 3.98, depth - 0.6);
    // Reuse the two trim meshes for each floor count and building depth.
    const count = Math.max(0, Math.ceil((h - 0.7 - 6) / 3.7));
    if (Math.abs(d - playerDistance()) < 95 && style % 3 === 0 && count)
      draw(trimMesh('floor', depth, count), towerFrame, '93abba');
    if (Math.abs(d - playerDistance()) < 110) {
      const face = -s * 9.66;
      draw(
        detailMesh(style, depth, count, s),
        m,
        ['a69b86', '805643', 'a0a391', '8295a8', 'b7a58a', '8f777b'][style]
      );
      box(m, '303c43', face, 2.05, 0, 0.13, 3.5, 2.25);
      box(m, '829a9e', face - s * 0.09, 2.12, 0, 0.09, 2.95, 1.85);
      box(m, 'c3b69a', face - s * 0.16, 3.78, 0, 0.22, 0.38, 3.1);
      if (style % 2 === 0) box(m, '6d776e', 0, h + 0.55, 0, 4.5, 1.1, 3.8);
    }
  }
  const detailCache = new Map();
  function detailMesh(style, depth, count, s) {
    const key = [style, depth, count, s].join(':');
    if (detailCache.has(key)) return detailCache.get(key);
    const data = [],
      unit = cubeMesh(true);
    function add(x, y, z, w, h, l) {
      for (let j = 0; j < unit.length; j += 6)
        data.push(
          x + unit[j] * w,
          y + unit[j + 1] * h,
          z + unit[j + 2] * l,
          unit[j + 3],
          unit[j + 4],
          unit[j + 5]
        );
    }
    const face = -s * 9.59,
      step = style % 2 ? 3.6 : 4.6;
    for (let z = -depth / 2 + 0.55; z < depth / 2 - 0.3; z += step) {
      add(face, (count * 3.7 + 4) / 2, z, 0.22, count * 3.7 + 4, 0.23 + (style % 3) * 0.12);
      for (let j = 0; j < count; j++)
        if (style !== 3)
          add(
            face - s * 0.07,
            5.1 + j * 3.7,
            z + step * 0.4,
            0.34,
            0.16,
            Math.min(step * 0.72, depth / 2 - z)
          );
    }
    if (style === 0 || style === 2 || style === 4) {
      for (let z = -depth / 2 + 1.1; z < depth / 2 - 0.5; z += 4.2) {
        add(face - s * 0.27, 1.98, z, 0.72, 3.75, 0.64);
        add(face - s * 0.27, 0.18, z, 0.95, 0.36, 0.88);
        add(face - s * 0.27, 3.82, z, 0.95, 0.32, 0.88);
      }
    }
    add(face, 4.25, 0, 0.42, 0.38, depth);
    add(face, 0.42, 0, 0.28, 0.65, depth);
    const g = mesh(data);
    graphics.bound = null;
    g.stoneTrim = true;
    detailCache.set(key, g);
    return g;
  }
  const trimCache = new Map();
  function trimMesh(type, depth, count) {
    const key = type + ':' + depth + ':' + count;
    if (trimCache.has(key)) return trimCache.get(key);
    const data = [],
      unit = cubeMesh(true);
    function add(y, z, w, h, l) {
      for (let j = 0; j < unit.length; j += 6)
        data.push(
          unit[j] * w,
          y + unit[j + 1] * h,
          z + unit[j + 2] * l,
          unit[j + 3],
          unit[j + 4],
          unit[j + 5]
        );
    }
    if (type === 'floor') {
      for (let j = 0; j < count; j++) add(6 + 3.7 * j, 0, 19.24, 0.46, depth + 0.25);
    } else for (let z = -depth / 2 + 1; z < depth / 2; z += 4) add(0, z, 0.26, 1, 0.27);
    const g = mesh(data);
    graphics.bound = null;
    trimCache.set(key, g);
    return g;
  }
  function drawCity(d, reverse) {
    return drawCityMeasured(d, reverse);
  }
  function drawCityMeasured(d, reverse) {
    const pass = graphics.activePass;
    let phaseTime = pass ? performance.now() : 0;
    function measureCity(key) {
      if (!pass) return;
      const now = performance.now();
      pass[key] = (pass[key] || 0) + now - phaseTime;
      phaseTime = now;
    }
    const range = graphics.shadowPass ? 85 : 260;
    // Shorten only the part behind the camera. The shadow pass needs nearby casters.
    const rear = graphics.shadowPass ? 85 : Math.max(35, Math.min(115, race.trailingLimit));
    const behind = reverse ? range : rear,
      ahead = reverse ? rear : range;
    for (let i = Math.floor((d - behind) / 30); i < (d + ahead) / 30; i++)
      for (const s of [-1, 1]) {
        tower(i, s);
      }
    if (graphics.shadowPass) drawCollapse();
    measureCity('towersMs');
    for (const b of blocks) if (b.d > d - behind && b.d < d + ahead) junction(b);
    for (let bin = Math.floor((d - behind) / 20); bin <= Math.floor((d + ahead) / 20); bin++) {
      const list = lights.get(bin);
      if (list) for (const f of list) if (!broken.has(f)) for (const a of f.parts) draw(a.g, a.m, a.col);
    }
    for (const a of ramps)
      if (Math.abs(a.d - d) < range) {
        for (let i = 0; i < a.run; i++) {
          const at = a.d - a.run + i,
            h = height(a.x, at),
            next = height(a.x, at + 1);
          const paint = a === skyRamp ? (i % 5 ? '087baf' : '68ffee') : i % 2 ? '262f39' : 'ffb326';
          box(
            I,
            paint,
            a.x,
            (h + next) / 2 - 0.07,
            -at - 0.5,
            a.half * 2,
            0.16,
            Math.hypot(1, next - h),
            0,
            0,
            Math.atan(next - h)
          );
          if (a === skyRamp && h > 0.1)
            for (const s of [-1, 1]) box(I, '263a52', a.x + s * (a.half - 0.1), h / 2, -at - 0.5, 0.2, h, 1);
        }
        box(I, 'd78723', a.x, elevation(a.d) + a.rise / 2, -a.d, a.half * 2, a.rise, 0.12);
      }
    measureCity('streetPropsMs');
    for (const q of heavy)
      if (
        Math.abs(q.d - d) < range &&
        Math.abs(q.x) < 65 &&
        (!graphics.clipPlanes || !outside(model(q.x, elevation(q.d) + 1.6, -q.d, q.half + 1, 2, q.width + 1)))
      )
        drawVehicle(q);
    measureCity('heavyVehiclesMs');
    for (const w of walkers)
      if (
        !w.entry &&
        Math.abs(w.d - d) < Math.min(90, range) &&
        (w.points ||
          w.ride ||
          !graphics.clipPlanes ||
          !outside(model(w.x, (w.alt || 0) + 1, -w.d, 1, 1.3, 1)))
      )
        drawWalker(w);
    measureCity('walkersMs');
    drawHelicopter(helicopter);
    for (const body of wrecks) drawHelicopter(body);
    measureCity('helicoptersMs');
  }

  function pushWalker(f, push) {
    if (f.y >= elevation(f.d) + 3.5) return;
    for (const q of heavy) {
      const h = contact(q, f.x, f.d, 0.32);
      if (h) push(h.nx, h.nd, h.depth, q.vx, q.vd);
    }
  }
  function walkBlocked(x, d, y) {
    if (wall(x, d, y + 0.24, 0.31) || wall(x, d, y + 1.59, 0.28)) return true;
    if (y < elevation(d) + 3.5 && heavy.some((q) => contact(q, x, d, 0.32))) return true;
    return wrecks.some((h) => Math.abs(h.y - y - 0.9) < 2 && contact(h, x, d, 0.32));
  }

  return {
    elevation,
    incline,
    drawStreet,
    recruit,
    releaseRecruit,
    approach,
    drawWalker,
    stepResident: walk,
    passengers: (vehicle) =>
      walkers
        .filter((w) => w.ride === vehicle && !w.dead && !w.dying)
        .map(({ look, color, skin, hair }) => ({ look, color, skin, hair, sidewalk: true })),
    strikeWalker,
    lowTarget,
    spillPassenger,
    pushWalker,
    walkBlocked,
    crossingBlocked: (test) => heavy.some(test),
    base,
    reset,
    damageTowers,
    drawCollapse,
    collapsingAt,
    blast,
    shootBus,
    height,
    platform,
    deck,
    wall,
    solidWall,
    roadside,
    bikeSurface,
    rivalJump,
    safePace,
    rivalLane,
    rampAt,
    lightBar,
    step,
    draw: drawCity,
    drawOfficer,
    targetWalkers,
    hitWalker,
    targetHelicopter,
    hitHelicopter,
    strikeHelicopter,
    shotBlocked,
  };
})();

export { City };

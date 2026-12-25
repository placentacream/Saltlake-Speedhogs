import { sea, airpark, yard } from './network.js';
import { stuntRamps } from './ramps.js';

const white = 'fff4d8',
  ink = '22314d',
  red = 'ed4933',
  teal = '04cabd',
  gold = 'ffcb2e',
  pink = 'ff4e8a',
  sandstone = 'c96e46',
  terracotta = 'a84c31',
  basalt = '464d5c',
  wood = 'ad6137';

const random = (n) => {
  const x = Math.sin(n * 17.317 + 91.7) * 43758.5453;
  return x - Math.floor(x);
};

function clearOfZones(x, d) {
  if (Math.abs(x - airpark[0]) < 245 && d > airpark[1] - 55 && d < airpark[1] + 720) return false;
  if (Math.abs(x - yard[0]) < 155 && Math.abs(d - yard[1]) < 145) return false;
  if (Math.abs(x - 1350) < 118 && d > 560 && d < 1825) return false;
  if (stuntRamps.some((r) => Math.hypot(x - r.x, d - r.d) < r.length + 40)) return false;
  return true;
}

// Place a landmark safely away from any road edge (and above sea level unless coastal).
function findClearSpot(map, cx, cd, minRoadGap = 24, radius = 48, minAlt = sea + 1.5) {
  for (let i = 0; i < 24; i++) {
    const a = (i * Math.PI * 2) / 12 + (i >= 12 ? 0.26 : 0);
    const r = i < 12 ? radius : radius * 1.55;
    const x = cx + Math.cos(a) * r,
      d = cd + Math.sin(a) * r;
    if (!clearOfZones(x, d)) continue;
    if (map.nearest(x, d, minRoadGap)) continue;
    const y = map.grade(x, d);
    if (y < minAlt) continue;
    return [x, d, y];
  }
  return null;
}

export function addLandmarks(map, prop, solid) {
  // 1. RED ROCK NATURAL ARCH spanning cleanly over Dune Road (pillars well outside road edge).
  const duneRoad = map.roads.find((r) => r.name === 'Dune Road' && (r.a === 'dunes' || r.b === 'dunes'));
  if (duneRoad && duneRoad.points.length > 10) {
    const mid = Math.floor(duneRoad.points.length * 0.45);
    const p = duneRoad.points[mid],
      q = duneRoad.points[mid + 1];
    const h = Math.atan2(q[0] - p[0], q[1] - p[1]);
    const rx = Math.cos(h),
      rd = -Math.sin(h);
    const span = duneRoad.width + 12.5;
    const y = map.grade(p[0], p[1]);
    prop(
      p[0],
      p[1],
      (m) => {
        for (const s of [-1, 1]) {
          const px = p[0] + rx * span * s,
            pd = p[1] + rd * span * s;
          const py = map.grade(px, pd) - 4;
          m.box(px, pd, py, 9.5, 11, 21, sandstone);
          m.box(px - rx * 1.8 * s, pd - rd * 1.8 * s, py + 15, 7.5, 9, 9, terracotta);
        }
        // Sculpted arch lintel 17 m above the road.
        m.beam(
          [p[0] - rx * span, p[1] - rd * span, y + 16.5],
          [p[0] + rx * span, p[1] + rd * span, y + 16.5],
          2.6,
          sandstone
        );
        m.beam(
          [p[0] - rx * (span * 0.72), p[1] - rd * (span * 0.72), y + 19.2],
          [p[0] + rx * (span * 0.72), p[1] + rd * (span * 0.72), y + 19.2],
          2.1,
          terracotta
        );
      },
      1650
    );
    for (const s of [-1, 1]) {
      const px = p[0] + rx * span * s,
        pd = p[1] + rd * span * s;
      if (!map.nearest(px, pd, duneRoad.width + 5)) solid(px, pd, map.grade(px, pd) - 4, 9, 10, 22);
    }
  }

  // Towering Red Rock Desert Mesas across the southern dunes & canyon country.
  for (const [x, d, w, l, h] of [
    [-260, -2520, 44, 34, 38],
    [-820, -2710, 52, 36, 44],
    [220, -2380, 46, 38, 36],
    [660, -2220, 42, 30, 34],
    [-1240, -2480, 48, 36, 40],
    [1380, -2340, 40, 32, 32],
  ]) {
    if (!clearOfZones(x, d) || map.nearest(x, d, 38)) continue;
    const y = map.grade(x, d) - 5;
    if (y < sea + 2) continue;
    prop(
      x,
      d,
      ({ box }) => {
        box(x, d, y, w, l, h * 0.45, terracotta);
        box(x, d, y + h * 0.45, w * 0.82, l * 0.82, h * 0.35, sandstone);
        box(x, d, y + h * 0.8, w * 0.68, l * 0.68, h * 0.2, 'e08f56');
      },
      1920
    );
    solid(x, d, y, w * 0.85, l * 0.85, h);
  }

  // 2. MOUNT AURORA OBSERVATORY & VOLCANIC CALDERA VENTS.
  const obs = findClearSpot(map, map.nodes.summit[0], map.nodes.summit[1], 24, 38);
  if (obs) {
    const [x, d, y] = obs;
    prop(
      x,
      d,
      ({ box, mast }) => {
        box(x, d, y - 3, 22, 22, 5, basalt);
        mast(x, d, y + 2, 8.6, 8.2, 8.5, white, 12);
        mast(x, d, y + 10.5, 8.3, 6.2, 4.2, 'e8eff4', 12);
        mast(x, d, y + 14.7, 6.2, 1.5, 3.2, white, 12);
        box(x, d + 4.4, y + 11.2, 2.2, 5.2, 5.4, ink);
        mast(x, d, y + 17.8, 0.5, 0.2, 4.5, red, 6);
        box(x, d, y + 22.1, 0.9, 0.9, 0.9, gold, 10);
      },
      1950
    );
    solid(x, d, y - 3, 18, 18, 19);
  }
  // Volcanic glowing vents high on Mount Aurora flanks.
  for (let i = 0; i < 6; i++) {
    const a = i * 1.05 + 0.4;
    const x = map.nodes.summit[0] + Math.cos(a) * (95 + (i % 2) * 55);
    const d = map.nodes.summit[1] + Math.sin(a) * (85 + (i % 3) * 35);
    if (map.nearest(x, d, 24)) continue;
    const y = map.grade(x, d);
    if (y < 5) continue;
    prop(
      x,
      d,
      ({ mast }) => {
        mast(x, d, y - 2, 6.5, 2.6, 7.5, basalt, 7);
        mast(x, d, y + 5.2, 2.1, 1.5, 0.8, 'ff6a1f', 7);
        mast(x, d, y + 5.8, 1.4, 0.4, 1.1, gold, 6);
      },
      1200
    );
    solid(x, d, y - 2, 8, 8, 7);
  }

  // 3. OLD COPPER MINE HEADFRAME & ORE CONVEYOR.
  const mineSpot = findClearSpot(map, map.nodes.mine[0], map.nodes.mine[1], 24, 42);
  if (mineSpot) {
    const [x, d, y] = mineSpot;
    prop(
      x,
      d,
      ({ box, beam, mast }) => {
        box(x, d, y - 2, 15, 11, 7, terracotta);
        box(x + 12, d, y - 2, 8, 8, 11, '6c7988');
        mast(x + 12, d, y + 9, 4.4, 0.4, 3.5, '8794a2', 8);
        for (const s of [-1, 1]) {
          beam([x - 4 * s, d - 4, y + 4], [x - 1.5 * s, d, y + 26], 0.48, ink);
          beam([x - 4 * s, d + 4, y + 4], [x - 1.5 * s, d, y + 26], 0.48, ink);
        }
        box(x, d, y + 24.5, 5.5, 4.5, 3, red);
        beam([x, d, y + 18], [x + 12, d, y + 10], 0.65, gold);
      },
      1550
    );
    solid(x, d, y - 2, 15, 11, 14);
  }

  // 4. SUNRISE BEACH LIFEGUARD TOWER, TIKI CABANAS & SURFBOARDS.
  const beachSpot = findClearSpot(map, map.nodes.beach[0] - 40, map.nodes.beach[1] + 45, 22, 34);
  if (beachSpot) {
    const [x, d, y] = beachSpot;
    prop(
      x,
      d,
      ({ box, beam }) => {
        for (const s of [-1, 1])
          for (const t of [-1, 1]) beam([x + s * 2.2, d + t * 2.2, y - 1], [x + s * 1.8, d + t * 1.8, y + 4.4], 0.16, wood);
        box(x, d, y + 4.3, 4.8, 4.8, 0.4, wood);
        box(x, d, y + 4.7, 3.6, 3.6, 3.1, white);
        box(x, d, y + 5.7, 3.8, 3.8, 0.65, red);
        box(x, d, y + 7.8, 5.2, 5.2, 0.5, teal);
      },
      950
    );
    solid(x, d, y - 1, 4.6, 4.6, 8);
  }
  for (let i = 0; i < 6; i++) {
    const x = 1480 + i * 75,
      d = 2335 + (i % 2) * 32;
    if (!clearOfZones(x, d) || map.nearest(x, d, 20)) continue;
    const y = map.grade(x, d);
    if (y < sea + 0.8) continue;
    const col = [red, teal, gold, pink][i % 4];
    prop(
      x,
      d,
      ({ box, mast }) => {
        for (const s of [-1, 1])
          for (const t of [-1, 1]) box(x + s * 1.9, d + t * 1.9, y - 0.5, 0.24, 0.24, 3.2, wood);
        mast(x, d, y + 2.6, 3.5, 0.2, 1.8, col, 6);
        box(x + 3.4, d, y, 0.55, 0.18, 2.5, i % 2 ? teal : gold);
        box(x + 4.2, d + 0.4, y, 0.55, 0.18, 2.3, i % 2 ? pink : white);
      },
      750
    );
    solid(x, d, y - 0.5, 3.8, 3.8, 3.4);
  }

  // 5. MIDTOWN NEON SKYLINE SIGNS & PORT SALT CONTAINER STACKS.
  for (let i = 0; i < 24; i++) {
    const d = -1680 + i * 145;
    const side = i % 2 ? 1 : -1;
    const x = -1760 + side * 34;
    if (map.nearest(x, d, 22)) continue;
    const y = map.grade(x, d) + 34 + (i % 4) * 14;
    const col = [teal, pink, gold, '52d1ff'][i % 4];
    prop(
      x,
      d,
      ({ box }) => {
        box(x, d, y, 1.4, 12, 4.4, col, 10);
        box(x, d, y - 0.5, 1.6, 12.6, 0.5, ink);
      },
      1350
    );
  }
  // Port Salt & North Harbour colorful shipping containers + fuel tanks.
  for (const [cx, cd] of [
    [-2330, -355],
    [-2295, -455],
    [-1680, 1980],
  ]) {
    const spot = findClearSpot(map, cx, cd, 22, 34);
    if (!spot) continue;
    const [x, d, y] = spot;
    prop(
      x,
      d,
      ({ box, mast }) => {
        for (let row = 0; row < 3; row++)
          for (let tier = 0; tier < (row === 1 ? 2 : 1); tier++) {
            box(
              x + (row - 1) * 4.4,
              d,
              y - 0.5 + tier * 3.1,
              3.2,
              11.5,
              3.0,
              [red, teal, gold, '3769a6', 'e67e30'][(row + tier * 2) % 5]
            );
          }
        mast(x + 12, d, y - 0.5, 4.8, 4.8, 10, white, 10);
        mast(x + 12, d, y + 9.5, 5.0, 4.6, 1.2, teal, 10);
      },
      1150
    );
    solid(x, d, y - 0.5, 14, 12, 7);
  }

  // 6. SALTLAKE AIRPORT RUNWAY STROBES, PARKED PLANES & AIRPARK GRANDSTANDS.
  for (let d = 640; d <= 1180; d += 45) {
    for (const s of [-1, 1]) {
      const x = 1350 + s * 23.5;
      const y = map.grade(x, d);
      prop(
        x,
        d,
        ({ box }) => {
          box(x, d, y, 0.55, 0.55, 0.9, ink);
          box(x, d, y + 0.9, 0.72, 0.72, 0.55, d % 90 === 0 ? gold : teal, 10);
        },
        950
      );
    }
  }
  for (const [x, d, h] of [
    [1305, 815, 0.5],
    [1398, 995, -0.4],
    [1308, 1110, 0.2],
  ]) {
    if (map.nearest(x, d, 24)) continue;
    const y = map.grade(x, d);
    prop(
      x,
      d,
      ({ box }) => {
        box(x, d, y + 1.1, 2.1, 9.2, 1.8, white);
        box(x, d + 1.2, y + 2.6, 14.5, 2.2, 0.32, red);
        box(x, d - 3.9, y + 2.1, 5.4, 1.2, 0.25, white);
        box(x, d - 4.0, y + 2.4, 0.35, 1.6, 2.3, red);
        box(x, d + 4.7, y + 1.6, 2.6, 0.25, 0.35, ink);
      },
      1050
    );
    solid(x, d, y, 9, 9, 3.2);
  }
  // Skyline Airpark stunt grandstands safely flanking the launch apron.
  for (const s of [-1, 1]) {
    const x = airpark[0] + s * 46,
      d = airpark[1] + 75,
      y = airpark[2];
    if (!map.nearest(x, d, 18)) {
      prop(
        x,
        d,
        ({ box }) => {
          for (let step = 0; step < 4; step++) {
            box(x + s * step * 2.4, d, y + step * 1.4, 2.5, 34, 1.5, step % 2 ? red : white);
          }
          box(x + s * 8.5, d, y, 2, 34, 9.5, ink);
          box(x + s * 4.5, d, y + 9.4, 11, 35, 0.6, gold);
        },
        1100
      );
      solid(x + s * 4, d, y, 10, 34, 9.5);
    }
  }

  // 7. CAPE LIGHT KEEPER'S COTTAGE & THE QUARRY SILOS.
  const cottage = findClearSpot(map, 2707, 933, 22, 36);
  if (cottage) {
    const [x, d, y] = cottage;
    prop(
      x,
      d,
      ({ box }) => {
        box(x, d, y - 1.5, 11, 8.5, 6.2, white, 7);
        box(x, d, y + 4.7, 12.2, 9.6, 1.6, red);
        box(x + 3.2, d, y + 5.8, 1.3, 1.3, 2.4, terracotta);
      },
      1150
    );
    solid(x, d, y - 1.5, 11, 8.5, 7);
  }
  const quarrySpot = findClearSpot(map, map.nodes.quarry[0], map.nodes.quarry[1], 24, 42);
  if (quarrySpot) {
    const [x, d, y] = quarrySpot;
    prop(
      x,
      d,
      ({ box, beam, mast }) => {
        mast(x, d, y - 2, 4.2, 4.2, 16, '89949f', 10);
        mast(x + 9.5, d, y - 2, 4.2, 4.2, 13, '778390', 10);
        box(x + 4.8, d, y + 13.5, 15, 5, 3.2, gold);
        beam([x - 10, d, y + 1], [x, d, y + 14], 0.72, ink);
      },
      1350
    );
    solid(x + 4, d, y - 2, 16, 9, 15);
  }

  // 8. BACKCOUNTRY MICRO-DETAIL: rocks, desert crags, mossy boulders & coastal sea stacks.
  for (let i = 1; i <= 620; i++) {
    const x = 6000 * (random(i * 19.1) - 0.5),
      d = 5800 * (random(i * 23.7) - 0.5);
    const r = Math.hypot(x, d);
    if (r > 3220 || !clearOfZones(x, d) || map.nearest(x, d, 24)) continue;
    const y = map.grade(x, d);
    // Coastal sea stacks just off beaches/cliffs.
    if (y < sea + 0.5) {
      if (y > sea - 6.5 && r > 2250 && random(i * 7.3) > 0.72) {
        const w = 4 + random(i * 5) * 7,
          h = 5 + random(i * 9) * 11;
        prop(
          x,
          d,
          ({ mast }) => {
            mast(x, d, sea - 3, w * 0.72, w * 0.34, h, '7e868f', 6);
          },
          1100
        );
      }
      continue;
    }
    const dry = d < -900,
      alpine = y > -5,
      jungle = d > 950;
    const col = dry ? sandstone : alpine ? basalt : jungle ? '68806f' : '8d897b';
    const w = 1.6 + random(i * 3.1) * 4.2;
    const h = 1.1 + random(i * 5.7) * (dry || alpine ? 3.8 : 2.1);
    const bush = !dry && !alpine && random(i * 11.3) > 0.58;
    prop(
      x,
      d,
      ({ mast }) => {
        if (bush) {
          mast(x, d, y - 0.2, w * 0.62, w * 0.15, h * 0.9, jungle ? '2d8a5b' : '5d9c48', 6);
        } else {
          mast(x, d, y - 0.4, w * 0.68, w * 0.36, h, col, 5);
          if (w > 3.6) mast(x + w * 0.55, d + w * 0.3, y - 0.4, w * 0.42, w * 0.18, h * 0.65, col, 5);
        }
      },
      640
    );
    if (!bush && w > 2.8) solid(x, d, y - 0.4, w * 1.05, w * 1.05, h);
  }
}

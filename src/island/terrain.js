import { clamp, lerp } from '../math.js';
import { cell, edge, parkFloor } from '../park/layout.js';
import { roadNetwork, sea, airpark, strip, yard } from './network.js';
import { rampLift, rampPoint, stuntRamps } from './ramps.js';

export const step = 4,
  size = 96;
export function smooth(t) {
  t = clamp(t, 0, 1);
  return t * t * (3 - 2 * t);
}
const hill = (u, v) => Math.exp(-u * u - v * v);
export function coastline(x, d) {
  const a = Math.atan2(d, x);
  return (
    3130 +
    134 * Math.sin(3 * a - 0.5) +
    130 * Math.cos(a * 7) +
    56 * Math.sin(a * 15) +
    30 * Math.cos(a * 31) -
    470 * hill((x - 550) / 1150, (d - 2450) / 480)
  );
}
export function lake(x, d) {
  return 680 - Math.hypot((x + 55) * 0.73, d) + 36 * Math.sin(x / 118) + 18 * Math.cos(d / 57);
}

export function natural(x, d) {
  const rim = coastline(x, d) - Math.hypot(x, d);
  const lagoon = lake(x, d);
  const shore = Math.min(rim, -lagoon);
  if (shore < 0) return sea + Math.max(-30, shore * 0.22);
  const highlands =
    125 * hill((x - 1640) / 420, (d + 80) / 840) +
    200 * hill((x + 70) / 700, (d - 1570) / 370) +
    105 * hill((x - 490) / 1100, (d + 1680) / 340) +
    80 * hill((x + 1370) / 490, (d + 1700) / 660);
  const ribs = Math.sin(x / 90 + Math.sin(d / 130)) * Math.cos(d / 116) + Math.sin(x / 183 + d / 210);
  const plateau = sea + 44 + highlands + 18 * ribs + 6 * Math.sin(x / 42 + d / 64) * Math.cos(d / 38);
  const slope = smooth(shore / 470);
  return lerp(sea + Math.min(shore * 0.12, 12), plateau, slope);
}

// The bridge is a second surface. Boats and the visible shoreline share
// the same lake floor, while ground traffic follows the deck above it.
export function landHeight(x, d, surface) {
  const blend = Math.min((168 - Math.abs(x + 600)) / 60, (676 - Math.abs(d)) / 102);
  return blend > 0 ? lerp(surface, natural(x, d), smooth(blend)) : surface;
}

function platform(y, x, d, [cx, cd, height], w, l, margin) {
  return lerp(
    y,
    height,
    smooth((Math.max(Math.abs(x - cx) - w, Math.abs(d - cd) - l) * -1 + margin) / margin)
  );
}
const stride = size / step;
const key = (i, j) => 128 * i + j;
// The park floor already runs out to zero at its borders. Only blend the
// underlying landscape so even the outermost jumps retain their full shape.
const parkEdge = (x, d) => Math.max(edge.left - x, x - edge.right, -d - 40, d - edge.far);
export const onApron = (x, d, margin = 0) => parkEdge(x - airpark[0], d - airpark[1]) < margin;
function parkSurface(x, d) {
  return parkEdge(x, d) < 0 ? parkFloor(x, d) : 0;
}

// Split only the blocks that contain the park. Subdivide the existing island
// triangles first so their edges still meet the coarser surrounding blocks.
// Then add the original park vertices, including crests between island samples.
function withPark(base, x, d) {
  if (parkEdge(x + size / 2, d + size / 2) >= size / 2) return base;
  const n = size / cell;
  const grid = new Float32Array((n + 1) ** 2);
  for (let b = 0, k = 0; b <= n; b++)
    for (let a = 0; a <= n; a++) {
      const y = gridHeight(base, stride, (a * cell) / step, (b * cell) / step);
      grid[k++] = y + parkSurface(x + a * cell, d + b * cell);
    }
  return grid;
}

function gridHeight(grid, n, a, b) {
  const u = Math.min(n - 1, a | 0),
    v = Math.min(n - 1, b | 0),
    s = a - u,
    t = b - v,
    k = u + v * (n + 1);
  return (
    grid[k] * (1 - Math.max(s, t)) +
    grid[k + n + 2] * Math.min(s, t) +
    (s > t ? grid[k + 1] * (s - t) : grid[k + n + 1] * (t - s))
  );
}

// The renderer, both wheels, cars, debris and walking use the same triangles.
// Keep a small LRU of resident blocks; keys are deterministic across unloads.
export function buildIsland(copper) {
  const map = roadNetwork(copper);
  const nearby = [];
  function landscape(x, d) {
    let y = natural(x, d);
    const dx = x - airpark[0],
      dd = d - airpark[1];
    const border = parkEdge(dx, dd);
    if (border < 104) y = lerp(y, airpark[2], smooth(1 - border / 104));
    y = platform(y, x, d, [strip[0], 1250, strip[2]], 108, 556, 128);
    y = platform(y, x, d, yard, 145, 135, 92);
    if (!map.nearest(x, d, 164, nearby)) return y;
    let sum = 0,
      total = 0,
      amount = 0,
      avenueDistance = 24 * 24,
      deck,
      deckBlend;
    for (const { r, dist, y: height } of nearby) {
      const bridge = r.kind === 'bridge';
      if (r.name === 'City Circuit' && dist < avenueDistance) {
        // Keep cross streets from banking the four lanes. At a junction
        // either adjacent section can provide the nearest height sample.
        avenueDistance = dist;
        deck = height;
        deckBlend = smooth((24 - Math.sqrt(dist)) / 12);
      } else if (bridge) {
        // A rigid bridge has no road camber. Blend at its outer edges,
        // not across its running surface, even where an approach crosses.
        const width = 4 + 8 * smooth((870 - Math.abs(d)) / 22);
        deck = height;
        deckBlend = smooth((width + 5 - Math.sqrt(dist)) / 5);
      }
      const width = r.name === 'City Circuit' ? 62 : r.width + (bridge ? 2 : 6);
      const span =
        r.kind === 'dock'
          ? 9 + 78 * smooth((-960 - x) / 84)
          : bridge
            ? 16 + 125 * smooth((Math.abs(d) - 440) / 210)
            : 146;
      const blend = 1 - smooth((Math.sqrt(dist) - width) / Math.min(span, 164 - width));
      const w = blend / (0.25 + dist);
      sum += height * w;
      total += w;
      amount = Math.max(amount, blend);
    }
    const surface = total ? lerp(y, sum / total, amount) : y;
    // The boardwalk meets the descent at grade and ends just above water.
    if (x >= -960 && x <= -900 && Math.abs(d - 16) <= 20) {
      const edge = Math.max(Math.abs(d - 16) - 16, x + 904, -952 - x);
      return lerp(sea + 1.8, x < -952 ? surface : y, smooth(edge / 4));
    }
    if (deckBlend) return lerp(surface, deck, deckBlend);
    // Level the common run-up. The sloping connector from City Circuit
    // used to bank the jump face enough to divert a straight launch.
    const apron = smooth((87 - Math.abs(dx)) / 42) * smooth((dd + 16) / 12) * smooth((600 - dd) / 90);
    return lerp(surface, airpark[2], apron);
  }
  // Grade each kicker's footprint before laying the ramp on it. Otherwise
  // the underlying beach slope steers the front wheel away from the ring.
  const pads = stuntRamps.map((r) => {
    const sn = Math.sin(r.heading),
      cs = Math.cos(r.heading);
    const [x, d] = rampPoint(r, (r.length - r.runup) / 2);
    const half = (r.length + r.runup) / 2 + step;
    return { x, d, sn, cs, half, width: r.width / 2 + step, origin: [0, 0, landscape(x, d)] };
  });
  function baseGrade(x, d) {
    const y = landscape(x, d);
    for (const pad of pads) {
      const dx = x - pad.x,
        dd = d - pad.d;
      if (Math.max(Math.abs(dx), Math.abs(dd)) > pad.half + 32) continue;
      const along = dx * pad.sn + dd * pad.cs,
        across = dx * pad.cs - dd * pad.sn;
      return platform(y, along, across, pad.origin, pad.half, pad.width, 24) + rampLift(x, d);
    }
    return y;
  }
  function grade(x, d) {
    return baseGrade(x, d) + parkSurface(x - airpark[0], d - airpark[1]);
  }
  const blocks = new Map();
  function warm(i, j, data) {
    const k = key(i, j);
    if (blocks.has(k)) return;
    if (blocks.size >= 256) blocks.delete(blocks.keys().next().value);
    blocks.set(k, data);
  }
  function block(i, j) {
    const k = key(i, j);
    let data = blocks.get(k);
    if (data) {
      blocks.delete(k);
      blocks.set(k, data);
      return data;
    }
    data = new Float32Array((stride + 1) ** 2);
    for (let b = 0, n = 0; b <= stride; b++)
      for (let a = 0; a <= stride; a++) data[n++] = baseGrade(i * size + a * step, j * size + b * step);
    data = withPark(data, i * size - airpark[0], j * size - airpark[1]);
    warm(i, j, data);
    return data;
  }
  let I, J, grid, n, spacing;
  function heightAt(x, d) {
    const i = Math.floor(x / size),
      j = Math.floor(d / size);
    if (i !== I || j !== J) {
      grid = block(i, j);
      n = Math.sqrt(grid.length) - 1;
      spacing = size / n;
      I = i;
      J = j;
    }
    return gridHeight(grid, n, (x - i * size) / spacing, (d - j * size) / spacing);
  }
  const course = {
    name: 'Saltlake Island',
    island: true,
    openGround: true,
    // Keep walking in world coordinates too, including the outlying coasts.
    bounds: { left: -3600, right: 3600, near: -3600, far: 3600 },
    distance: 3900,
    curves: 0,
    hills: 0,
    cars: false,
    crowd: false,
    rails: false,
    items: [],
    heightAt,
  };
  return Object.assign(map, { course, grade, heightAt, block, blocks, warm });
}

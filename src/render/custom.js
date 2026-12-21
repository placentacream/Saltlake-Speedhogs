import { I, PI, lerp } from '../math.js';
import { ball, box, cyl, part, rod } from './mesh.js';
import { drawLabBoot, fit57, hands03 } from './rider.js';
import { bottomCuts, fabrics, kit, leatherColours, topCuts, trouserColours } from './gear.js';
import { skyePanels } from './skye.js';
import { race, workshop } from '../state.js';

function bareChestDetails(groups, rings, mid, spacing) {
  // Sample the same triangles as the torso so the details follow the sliders
  // and share the spine transform in every pose.
  const n = rings[0].length - 1;
  function surface(y, angle, lift) {
    const i = rings.findIndex((row) => row[0][1] >= y);
    const a = rings[i - 1],
      b = rings[i],
      u = (angle * n) / (2 * PI),
      j = Math.floor(u);
    const s = u - j,
      t = (y - a[j][1]) / (b[j][1] - a[j][1]);
    const v = a[j].map((x, k) =>
      s + t <= 1
        ? x * (1 - s - t) + a[j + 1][k] * s + b[j][k] * t
        : b[j + 1][k] * (s + t - 1) + a[j + 1][k] * (1 - t) + b[j][k] * (1 - s)
    );
    v[2] -= lift;
    return v;
  }
  const tint = ['994c37', 'bc7663', '83412f', '602f26', '391c19'][kit.skin];
  const data = [];
  for (const side of [-1, 1]) {
    const angle = PI + side * Math.asin(spacing),
      centre = surface(mid, angle, 0.007);
    const radius = 0.016 / Math.max(0.18, kit.chest * 0.00225);
    const edge = (a) => surface(mid + 0.03 * Math.sin(a), angle + radius * Math.cos(a), 0.002);
    for (let j = 0; j < 16; j++) {
      data.push(...centre, ...edge((j * PI) / 8), ...edge(((j + 1) * PI) / 8));
    }
  }
  groups.set(tint, data);
}
function buildRiderPanels(skin) {
  const top = topCuts[kit.shirt],
    bottom = bottomCuts[kit.bottom];
  const jacket = top === 'Racing jacket',
    tee = top === 'T-shirt',
    jersey = top === 'Jersey';
  const shirt = fabrics[kit.top],
    outer = jacket ? leatherColours[kit.jacket] : shirt;
  const pants = trouserColours[kit.denim],
    trim = 'f4ede0';
  const hips = (0.225 * kit.hips) / 100,
    waist = (0.19 * kit.waist) / 100,
    shoulder = (0.245 * kit.shoulder) / 100;
  const chest = (0.225 * kit.chest) / 100,
    depth = (0.158 * kit.depth) / 100;
  const bust = 0.00085 * kit.bust,
    mid = 0.73 + (kit.bustHeight - 100) * 0.0018;
  const front = (0.15 * kit.belly) / 100,
    rear = (0.18 * kit.seat) / 100,
    neck = (0.078 * kit.neck) / 100;
  // Each row is height along the spine, width, front depth and rear depth.
  const rows = [
    [-0.27, 0.035, 0.05, 0.05],
    [-0.21, hips * 0.68, 0.12, rear * 0.72],
    [-0.12, hips * 0.96, 0.15, rear * 0.97],
    [-0.03, hips, 0.16, rear],
    [0.05, hips, 0.16, rear * 0.96],
    [0.1, hips * 0.98, 0.16, rear * 0.91],
    [0.16, lerp(hips, waist, 0.35), lerp(0.16, front, 0.55), lerp(rear, 0.145, 0.55)],
    [0.2, lerp(hips, waist, 0.6), front * 0.98, lerp(rear, 0.14, 0.78)],
    [0.29, waist, front, 0.14],
    [0.38, waist, front * 0.96, 0.136],
    [0.46, lerp(waist, chest, 0.38), lerp(front, depth, 0.55), 0.14],
    [0.52, lerp(waist, chest, 0.68), depth, depth * 0.91],
    [0.56, chest * 0.96, depth, depth * 0.94],
    [0.6, chest * 0.98, depth, depth * 0.97],
    [0.66, chest, depth, depth],
    [0.72, chest, depth, depth],
    [0.78, chest, depth, depth],
    [0.84, chest, depth, depth * 0.97],
    [0.9, lerp(chest, shoulder, 0.48), depth * 0.91, depth * 0.9],
    [0.95, shoulder, 0.139, 0.132],
    [1, shoulder, 0.12, 0.119],
    [1.055, shoulder * 0.74, 0.099, 0.095],
    [1.11, neck, 0.079, 0.077],
  ];
  const spacing = kit.bustSpacing * 0.0041;
  const torso = skyePanels(
    rows.map(([y, w, a, b]) => {
      const curve = y >= 0.52 && y <= 0.95 ? bust * Math.exp(-(((y - mid) / 0.112) ** 2)) : 0;
      return [y, w, (a + b) / 2, (b - a) / 2, curve];
    }),
    (y, side, back) => {
      if (y < 0.16) {
        if (bottom === 'None') return skin;
        if (bottom === 'Bikini bottoms')
          return y > 0.1 || side < (back > 0 ? 0.69 : 0.53) + y * 1.65 ? pants : skin;
        if (bottom === 'Briefs' && side > 0.95 + y * 1.6) return skin;
        return y > 0.1 && bottom !== 'Jeans' ? trim : pants;
      }
      if (top === 'None') return skin;
      if (top === 'Bikini top') {
        if (y >= 0.52 && y < 0.56) return shirt;
        if (y < 0.56) return skin;
        const strap = Math.abs(side - (back < 0 ? 0.47 : 0.56)) < 0.105;
        return strap || (back < 0 && y < 0.95 && Math.abs(side - 0.49) < 0.56 - (y - 0.56) * 0.94)
          ? shirt
          : skin;
      }
      if ((top === 'Sports bra' && y < 0.52) || (top === 'Crop top' && y < 0.38)) return skin;
      if (top === 'Sports bra' && y < 0.56) return trim;
      if (top === 'Tank top' || top === 'Sports bra') {
        if (y > 0.84 && (side > 0.84 || side < (back < 0 ? 0.37 : 0.26))) return skin;
        if (y > 0.78 && side > 0.95) return skin;
      }
      if (y > 1.055) return skin;
      if (jacket && back < 0 && side < 0.13 + (y > 0.84 ? (y - 0.84) * 1.5 : 0)) return shirt;
      if ((jersey || jacket) && ((y > 0.9 && y < 0.95) || side > 0.965)) return trim;
      return outer;
    },
    (angle) => {
      const front = Math.max(0, -Math.cos(angle)),
        offset = Math.abs(Math.sin(angle)) - spacing;
      return front * (0.34 + 0.72 * Math.exp(-((offset / 0.37) ** 2)));
    },
    top === 'None' ? (groups, rings) => bareChestDetails(groups, rings, mid, spacing) : null
  );
  const longSleeve = jacket || jersey,
    shortSleeve = tee || top === 'Crop top';
  const longLeg = bottom === 'Jeans' || bottom === 'Leggings';
  const hem = longLeg
    ? 2
    : bottom === 'Shorts'
      ? 0.72
      : bottom === 'Gym shorts'
        ? 0.48
        : bottom === 'Boxers'
          ? 0.32
          : -1;
  function limb(rows, size, colour) {
    return skyePanels(
      rows.map(([y, r]) => [y, (r * size) / 100, (r * size) / 100]),
      colour
    );
  }
  const arm = limb(
    [
      [-0.27, 0.012],
      [-0.15, 0.075],
      [0, 0.102],
      [0.22, 0.101],
      [0.41, 0.094],
      [0.46, 0.092],
      [0.7, 0.082],
      [1, 0.068],
      [1.15, 0.022],
    ],
    kit.arms,
    (y) => {
      if (longSleeve) return y > 0.41 && y < 0.46 ? trim : outer;
      return shortSleeve && y < 0.46 ? shirt : skin;
    }
  );
  const forearm = limb(
    [
      [-0.15, 0.025],
      [0, 0.069],
      [0.28, 0.074],
      [0.8, 0.054],
      [1, 0.047],
    ],
    kit.arms,
    (y) => (longSleeve ? (y > 0.8 ? trim : outer) : skin)
  );
  const thigh = limb(
    [
      [-0.27, 0.02],
      [-0.12, 0.105],
      [0.06, 0.14],
      [0.2, 0.141],
      [0.32, 0.136],
      [0.48, 0.124],
      [0.68, 0.11],
      [0.72, 0.105],
      [1, 0.086],
      [1.15, 0.023],
    ],
    kit.legs,
    (y, side) => {
      if (y >= hem) return skin;
      if ((bottom === 'Gym shorts' || bottom === 'Leggings') && side > 0.96) return trim;
      return pants;
    }
  );
  const calf = limb(
    [
      [-0.16, 0.025],
      [0, 0.083],
      [0.31, 0.096],
      [0.62, 0.077],
      [1, 0.055],
    ],
    kit.calves,
    (y, side) => (longLeg ? (bottom === 'Leggings' && side > 0.96 ? trim : pants) : skin)
  );
  return { torso, arm, forearm, thigh, calf };
}
// Cut garments into the surface itself. A changing waist or chest then
// moves the fabric and skin together, without a second shell clipping through.
function drawCustomBody(q, P, head, skin) {
  const parts = (workshop.riderPanels ??= buildRiderPanels(skin));
  const fit = (panels, a, b) => {
    for (const [g, col] of panels) fit57(g, a, b, head, col);
  };
  fit(parts.torso, P[0], P[1]);
  rod(I, skin, P[1], P[2], (0.078 * kit.neck) / 100);
  const hands = P.slice();
  const shift = (i, offset) => P[i].map((v, j) => v + head[j] * offset);
  for (const s of [-1, 1]) {
    const arm = s < 0 ? 3 : 9,
      leg = arm + 3;
    const shoulder = s * 0.24 * (kit.shoulder / 100 - 1),
      hip = s * 0.14 * (kit.hips / 100 - 1);
    // Let relaxed arms clear the torso without moving the controls or weapon grip.
    const free =
      q.preview ||
      (race.foot?.body === q &&
        !race.foot.fall &&
        !race.p.swing &&
        !race.p.chargeSide &&
        !race.p.gun &&
        !race.p.bat &&
        !race.p.machete);
    const halfWidth = Math.max(0.19 * kit.waist, 0.225 * kit.hips, 0.225 * kit.chest) / 100;
    const space = free ? Math.max(0, halfWidth + 0.0009 * kit.arms - 0.31) : 0;
    const elbow = shift(arm + 1, s * Math.max(s * shoulder * 0.55, space)),
      knee = shift(leg + 1, hip * 0.48);
    hands[arm + 1] = elbow;
    if (space) hands[arm + 2] = shift(arm + 2, s * space);
    const root = (i, point) => (q.separated?.[i] != null ? P[q.separated[i]] : point);
    fit(parts.arm, root(arm, shift(arm, shoulder)), elbow);
    fit(parts.forearm, root(arm + 1, elbow), hands[arm + 2]);
    fit(parts.thigh, root(leg, shift(leg, hip)), knee);
    fit(parts.calf, root(leg + 1, knee), P[leg + 2]);
    if (kit.shoes === 0) drawLabBoot(q, P, leg + 2, head);
    else {
      const footFrame = head.slice();
      footFrame.set(P[leg + 2], 12);
      ball(footFrame, kit.shoes === 1 ? 'ecf1ec' : skin, 0, -0.015, -0.055, 0.091, 0.076, 0.163);
      if (kit.shoes === 1) box(footFrame, fabrics[kit.top], 0, -0.055, -0.049, 0.169, 0.035, 0.268);
    }
  }
  hands03(hands, skin, !q.preview && !race.foot && !q.separated, kit.shirt === 0);
  if (kit.shirt <= 1) {
    const back = head.slice(),
      depth = (0.158 * kit.depth) / 100;
    back.set(P[1], 12);
    box(back, 'f5eacf', 0, -0.155, depth + 0.008, 0.26, 0.16, 0.021);
    const segments = [
      'abcdef',
      'bc',
      'abdeg',
      'abcdg',
      'bcfg',
      'acdfg',
      'acdefg',
      'abc',
      'abcdefg',
      'abcdfg',
    ];
    for (const [i, n] of [...kit.number].entries()) {
      const x = (i - (kit.number.length - 1) * 0.5) * 0.102;
      for (const [bar, u, v] of [
        ['a', 0, 2],
        ['b', 1, 1],
        ['c', 1, -1],
        ['d', 0, -2],
        ['e', -1, -1],
        ['f', -1, 1],
        ['g', 0, 0],
      ]) {
        if (segments[n].includes(bar))
          box(
            back,
            '18212e',
            x + u * 0.032,
            -0.155 + v * 0.028,
            depth + 0.022,
            u ? 0.014 : 0.073,
            u ? 0.066 : 0.014,
            0.008
          );
      }
    }
  }
}

function drawRiderAccessories(head, cloth) {
  const brim = '1e2533',
    lens = ['263142', '138db5', 'ff6e48', '9864cd', 'd29839'][kit.lens];
  if (kit.hat) {
    ball(head, cloth, 0, 0.151, 0, 0.214, 0.14, 0.211);
    if (kit.hat <= 2) {
      ball(head, brim, 0, 0.092, kit.hat === 1 ? -0.207 : 0.207, 0.178, 0.021, 0.15);
      ball(head, brim, 0, 0.291, 0, 0.026, 0.018, 0.026);
    } else if (kit.hat === 3) {
      part(cyl, head, cloth, 0, 0.113, 0, 0.222, 0.085, 0.218);
      ball(head, cloth, 0, 0.292, 0, 0.065, 0.062, 0.065);
    } else {
      ball(head, cloth, 0, 0.102, 0, 0.346, 0.026, 0.339);
      part(cyl, head, cloth, 0, 0.195, 0, 0.203, 0.183, 0.194);
      part(cyl, head, brim, 0, 0.142, 0, 0.207, 0.049, 0.199);
    }
  }
  if (!kit.shades) return;
  const style = kit.shades;
  if (style >= 80) {
    box(head, brim, 0, 0.005, -0.174, (0.3 * style) / 100, 0.075, 0.037);
    box(head, lens, 0, 0.005, -0.194, (0.284 * style) / 100, 0.054, 0.009);
  } else {
    box(head, brim, 0, 0.016, -0.181, 0.113, 0.016, 0.022);
    for (const s of [-1, 1]) {
      const x = s * 0.083;
      if (style === 1 || style === 2) {
        const h = style === 1 ? 0.069 : 0.057;
        ball(head, brim, x, 0.001, -0.172, 0.07, h, 0.025);
        ball(head, lens, x, 0.001, -0.185, 0.062, h - 0.008, 0.019);
        if (style === 2) rod(head, brim, [0, 0.042, -0.184], [x, 0.05, -0.178], 0.007);
      } else {
        const tilt = style === 3 ? s * 0.29 : 0;
        box(head, brim, x, 0.006, -0.171, 0.15, 0.085, 0.036, 0, tilt);
        box(head, lens, x, 0.006, -0.192, 0.132, 0.067, 0.01, 0, tilt);
      }
    }
  }
  for (const s of [-1, 1]) rod(head, brim, [s * 0.142, 0.021, -0.17], [s * 0.184, 0.019, 0.01], 0.011);
}

export { drawCustomBody, drawRiderAccessories };

import { clamp } from '../math.js';

// Masses are game tuning values in kg. Every slot is independent.
export const parts = {
  frame: [
    'Frame',
    [
      { name: 'Alloy trellis', kg: 26 },
      { name: 'Box beam', kg: 39 },
      { name: 'Hardtail', kg: 33 },
      { name: 'Carbon spine', kg: 19 },
    ],
  ],
  fork: [
    'Front fork',
    [
      { name: 'Street', kg: 12, reach: 0 },
      { name: 'Short track', kg: 10, reach: -0.11 },
      { name: 'Raked', kg: 18, reach: 0.3 },
      { name: 'Chopper', kg: 25, reach: 0.62 },
    ],
  ],
  arm: [
    'Swingarm',
    [
      { name: 'Standard', kg: 10, reach: 0 },
      { name: 'Stubby', kg: 8, reach: -0.1 },
      { name: 'Extended', kg: 15, reach: 0.28 },
      { name: 'Drag rail', kg: 24, reach: 0.66 },
    ],
  ],
  engine: [
    'Engine',
    [
      { name: '450 single', kg: 30, kw: 58 },
      { name: '900 twin', kg: 55, kw: 105 },
      { name: '1200 inline four', kg: 72, kw: 164 },
      { name: '2200 supercharged V8', kg: 118, kw: 265 },
    ],
  ],
  brakes: [
    'Brakes',
    [
      { name: 'Single disc', kg: 5, power: 0.82 },
      { name: 'Twin disc', kg: 8, power: 1 },
      { name: 'Race ceramic', kg: 7, power: 1.22 },
    ],
  ],
  tank: [
    'Tank cover',
    [
      { name: 'Bare', kg: 0 },
      { name: 'Teardrop', kg: 6 },
      { name: 'Wedge', kg: 8 },
      { name: 'Bulldog', kg: 12 },
    ],
  ],
  nose: [
    'Front end',
    [
      { name: 'Bare', kg: 0 },
      { name: 'Round lamp', kg: 3 },
      { name: 'Race fairing', kg: 8 },
      { name: 'Twin lights', kg: 5 },
    ],
  ],
  seat: [
    'Seat & tail',
    [
      { name: 'Bare rails', kg: 0 },
      { name: 'Flat tracker', kg: 6 },
      { name: 'Race hump', kg: 8 },
      { name: 'King seat', kg: 12 },
    ],
  ],
  exhaust: [
    'Exhaust',
    [
      { name: 'Open ports', kg: 0 },
      { name: 'Short pipe', kg: 5 },
      { name: 'Twin stacks', kg: 12 },
      { name: 'Underseat', kg: 8 },
    ],
  ],
  guards: [
    'Mudguards',
    [
      { name: 'None', kg: 0 },
      { name: 'Huggers', kg: 4 },
      { name: 'High dirt', kg: 6 },
    ],
  ],
};
const wheels = [
  { name: 'Skinny wire', kg: 11, r: 0.37, w: 0.135, grip: 0.89 },
  { name: 'Street star', kg: 15, r: 0.43, w: 0.22, grip: 1 },
  { name: 'Fat slick', kg: 22, r: 0.46, w: 0.35, grip: 1.14 },
  { name: 'Knobby', kg: 20, r: 0.51, w: 0.24, grip: 0.96 },
  { name: 'Solid disc', kg: 18, r: 0.42, w: 0.245, grip: 1.05 },
];
parts.front = ['Front wheel', wheels];
parts.rear = ['Rear wheel', wheels];
export const paints = { paint: 'Body', trim: 'Stripe', metal: 'Frame', rim: 'Rims' };
const base = {
  frame: 0,
  fork: 0,
  arm: 0,
  engine: 1,
  front: 1,
  rear: 1,
  brakes: 1,
  tank: 1,
  nose: 1,
  seat: 1,
  exhaust: 1,
  guards: 1,
  size: 100,
  length: 100,
  paint: 'f64623',
  trim: 'ffcc39',
  metal: 'e14629',
  rim: 'd5e0e5',
};
export const presets = [
  [
    'Redline',
    {
      ...base,
      engine: 2,
      tank: 2,
      nose: 2,
      seat: 2,
      exhaust: 3,
      brakes: 2,
      rear: 2,
      trim: 'fff0cb',
      rim: 'ffb528',
    },
  ],
  [
    'Night Shift',
    {
      ...base,
      frame: 3,
      fork: 1,
      arm: 1,
      nose: 3,
      guards: 0,
      paint: '263356',
      trim: '40ffe0',
      metal: 'ae73ff',
      rim: '40ffe0',
    },
  ],
  [
    'Salt King',
    {
      ...base,
      frame: 2,
      fork: 3,
      arm: 2,
      front: 0,
      rear: 2,
      seat: 3,
      guards: 0,
      exhaust: 2,
      engine: 3,
      paint: 'ffac17',
      trim: 'fff2db',
      metal: 'b5bec9',
      rim: 'ff8a20',
    },
  ],
  [
    'Dust Devil',
    {
      ...base,
      engine: 0,
      front: 3,
      rear: 3,
      guards: 2,
      nose: 3,
      arm: 1,
      paint: 'a2ef3d',
      trim: '112433',
      metal: 'f1efcb',
      rim: 'c5fb44',
    },
  ],
  [
    'Afterburner',
    {
      ...base,
      engine: 3,
      frame: 1,
      arm: 3,
      length: 118,
      front: 4,
      rear: 2,
      tank: 3,
      nose: 2,
      seat: 2,
      exhaust: 2,
      brakes: 2,
      paint: '7326dc',
      trim: 'ff6598',
      metal: 'ff4976',
      rim: 'f1d6ff',
    },
  ],
];
export function cleanBuild(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const b = { ...base };
  for (const [key, [, options]] of Object.entries(parts))
    if (Number.isInteger(raw[key]) && options[raw[key]]) b[key] = raw[key];
  for (const key of Object.keys(paints))
    if (typeof raw[key] === 'string' && /^[a-f\d]{6}$/i.test(raw[key])) b[key] = raw[key];
  for (const key of ['size', 'length'])
    if (Number.isFinite(raw[key])) b[key] = clamp(Math.round(raw[key]), 85, key === 'size' ? 135 : 145);
  return b;
}
export function buildName(b) {
  if (!b) return 'Stock';
  return presets.find(([, p]) => Object.keys(base).every((k) => p[k] === b[k]))?.[0] || 'Custom';
}
export function tune(raw) {
  const b = cleanBuild(raw);
  if (!b) return null;
  const item = (k) => parts[k][1][b[k]];
  const scale = b.size / 100;
  const stretch = (b.length / 100) * (1 + 0.55 * (scale - 1));
  const frontArm = 0.83 * stretch + item('fork').reach;
  const rearArm = 0.77 * stretch + item('arm').reach;
  const wheelbase = frontArm + rearArm;
  const mass = Math.round(
    80 +
      Object.keys(parts).reduce((kg, k) => kg + item(k).kg, 0) * (1 + 0.75 * (scale - 1)) +
      28 * (stretch - 1)
  );
  const kw = item('engine').kw;
  const grip = (item('front').grip + item('rear').grip) / 2;
  // The original bike is the reference for all handling multipliers.
  const power = kw / 105,
    weight = mass / 245;
  const drive = clamp(power ** 0.86 / weight, 0.48, 1.95);
  const agility = clamp(
    (1.6 / wheelbase) ** 0.75 / (weight ** 0.45 * power ** 0.14 * scale ** 0.3),
    0.36,
    1.33
  );
  const brake = clamp(item('brakes').power / weight, 0.42, 1.45);
  return {
    b,
    scale,
    mass,
    kw,
    frontArm,
    rearArm,
    wheelbase,
    drive,
    agility,
    brake,
    grip,
    gearing: clamp(power ** 0.22 / scale ** 0.18, 0.81, 1.23),
    front: item('front'),
    rear: item('rear'),
  };
}
const storageKey = 'speedhogs.bike.1';
let equipped = null;
try {
  equipped = tune(JSON.parse(localStorage.getItem(storageKey)));
} catch {}
export function selectedBike() {
  return equipped;
}
export function equip(raw) {
  equipped = tune(raw);
  try {
    if (equipped) localStorage.setItem(storageKey, JSON.stringify(equipped.b));
    else localStorage.removeItem(storageKey);
    return true;
  } catch {
    return false;
  }
}

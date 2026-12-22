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
      { name: 'Electric motor', kg: 93, kw: 192, electric: true },
      { name: '3000 turbo six', kg: 147, kw: 360 },
    ],
  ],
  gearing: [
    'Final drive',
    [
      { name: 'Street · balanced', kg: 0, ratio: 1 },
      { name: 'Short · more torque', kg: 0, ratio: 0.84 },
      { name: 'Tall · top speed', kg: 0, ratio: 1.15 },
    ],
  ],
  wing: [
    'Rear wing',
    [
      { name: 'None', kg: 0 },
      { name: 'Ducktail', kg: 2 },
      { name: 'Race aerofoil', kg: 5 },
      { name: 'Double deck', kg: 9 },
    ],
  ],
  screen: [
    'Windscreen',
    [
      { name: 'None', kg: 0 },
      { name: 'Smoked flyscreen', kg: 1 },
      { name: 'Rally shield', kg: 4 },
      { name: 'Armoured visor', kg: 7 },
    ],
  ],
  luggage: [
    'Luggage',
    [
      { name: 'None', kg: 0 },
      { name: 'Leather bags', kg: 7 },
      { name: 'Alloy panniers', kg: 15 },
      { name: 'Bedroll', kg: 4 },
    ],
  ],
  lights: [
    'Aux lights',
    [
      { name: 'None', kg: 0 },
      { name: 'Twin spots', kg: 2 },
      { name: 'LED light bar', kg: 3 },
      { name: 'Four rally lamps', kg: 5 },
    ],
  ],
  protection: [
    'Protection',
    [
      { name: 'None', kg: 0 },
      { name: 'Crash bars', kg: 6 },
      { name: 'Bash plate', kg: 4 },
      { name: 'Full cage', kg: 12 },
    ],
  ],
  graphic: [
    'Graphics',
    [
      { name: 'None', kg: 0 },
      { name: 'Chequered', kg: 0 },
      { name: 'Speed stripes', kg: 0 },
      { name: 'Lightning', kg: 0 },
      { name: 'Hot-rod flames', kg: 0 },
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
      { name: 'LED mask', kg: 4 },
      { name: 'Hog snout', kg: 7 },
      { name: 'Salt needle', kg: 17 },
    ],
  ],
  seat: [
    'Seat & tail',
    [
      { name: 'Bare rails', kg: 0 },
      { name: 'Flat tracker', kg: 6 },
      { name: 'Race hump', kg: 8 },
      { name: 'King seat', kg: 12 },
      { name: 'Curly tail', kg: 7 },
    ],
  ],
  exhaust: [
    'Exhaust',
    [
      { name: 'Open ports', kg: 0 },
      { name: 'Short pipe', kg: 5 },
      { name: 'Twin stacks', kg: 12 },
      { name: 'Underseat', kg: 8 },
      { name: 'Twin low pipes', kg: 11 },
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
  { name: 'Whitewall', kg: 17, r: 0.445, w: 0.215, grip: 0.98 },
  { name: 'Balloon', kg: 28, r: 0.55, w: 0.405, grip: 1.09 },
];
parts.front = ['Front wheel', wheels];
parts.rear = ['Rear wheel', wheels];
export const paints = {
  paint: 'Body',
  trim: 'Stripe',
  metal: 'Frame',
  rim: 'Rims',
  saddle: 'Seat',
  pipes: 'Pipes',
  lamp: 'Lights',
  forkPaint: 'Forks',
};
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
  wing: 0,
  screen: 0,
  luggage: 0,
  lights: 0,
  protection: 0,
  graphic: 0,
  gearing: 0,
  number: 0,
  saddle: '111523',
  pipes: '727e8a',
  lamp: 'fff0a2',
  forkPaint: 'f3a032',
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
  [
    'Boardwalk',
    {
      ...base,
      frame: 2,
      fork: 2,
      front: 5,
      rear: 5,
      guards: 1,
      luggage: 1,
      seat: 3,
      exhaust: 4,
      paint: '13898b',
      trim: 'fff1cd',
      rim: 'fff1cd',
      metal: '294049',
      saddle: '913f20',
      pipes: 'd8e2eb',
      forkPaint: 'dee6ed',
      graphic: 1,
    },
  ],
  [
    'Grid Runner',
    {
      ...base,
      frame: 3,
      engine: 4,
      front: 4,
      rear: 4,
      arm: 2,
      guards: 0,
      nose: 4,
      seat: 2,
      tank: 2,
      exhaust: 0,
      brakes: 2,
      screen: 1,
      wing: 1,
      graphic: 3,
      paint: '242045',
      metal: '742ee8',
      trim: '32ffe9',
      lamp: '4ef8ff',
      rim: 'b849ff',
      forkPaint: '23dbfa',
      number: 7,
    },
  ],
  [
    'Bush Ranger',
    {
      ...base,
      engine: 2,
      front: 3,
      rear: 6,
      size: 100,
      guards: 2,
      nose: 3,
      screen: 2,
      lights: 3,
      protection: 3,
      luggage: 2,
      brakes: 2,
      gearing: 1,
      paint: 'ed6519',
      trim: 'ffd438',
      metal: '182c37',
      rim: 'f9a82a',
      saddle: '402823',
      pipes: '252834',
      lamp: 'ffb62e',
      number: 46,
    },
  ],
  [
    'Slipstream',
    {
      ...base,
      engine: 5,
      tank: 2,
      nose: 2,
      seat: 2,
      brakes: 2,
      arm: 3,
      fork: 2,
      rear: 2,
      exhaust: 4,
      front: 4,
      wing: 3,
      screen: 1,
      gearing: 2,
      graphic: 2,
      paint: 'f5f0db',
      metal: 'e72b49',
      trim: 'ec2044',
      lamp: '92f6ff',
      saddle: '243049',
      pipes: '344355',
      rim: 'f12742',
      number: 89,
    },
  ],
  [
    'Road Hog',
    {
      ...base,
      frame: 2,
      engine: 3,
      fork: 2,
      arm: 2,
      front: 5,
      rear: 6,
      tank: 3,
      nose: 5,
      seat: 4,
      exhaust: 4,
      brakes: 2,
      paint: 'ff8fae',
      trim: 'ffd2dc',
      metal: '3a2f45',
      rim: 'ffc336',
      saddle: '6d3322',
      pipes: 'dfe6ee',
      lamp: 'ffb62e',
      forkPaint: 'ffc336',
    },
  ],
  [
    'Salt Rocket',
    {
      ...base,
      frame: 3,
      engine: 5,
      arm: 3,
      length: 112,
      front: 4,
      rear: 4,
      tank: 2,
      nose: 6,
      seat: 2,
      exhaust: 4,
      brakes: 1,
      guards: 0,
      gearing: 2,
      paint: '12c2b0',
      trim: 'fff1dc',
      metal: 'e9e4ea',
      rim: 'ff5a2a',
      saddle: '20223a',
      pipes: '3a4358',
      lamp: 'fff0a2',
      forkPaint: 'ff5a2a',
      number: 1,
    },
  ],
  [
    'Magma',
    {
      ...base,
      frame: 1,
      engine: 3,
      fork: 1,
      arm: 2,
      front: 2,
      rear: 2,
      tank: 3,
      nose: 3,
      seat: 2,
      exhaust: 2,
      brakes: 2,
      guards: 1,
      graphic: 4,
      paint: '1d1822',
      trim: 'ff5a1c',
      metal: 'ff8a1f',
      rim: 'ff5a1c',
      saddle: '2a1a1c',
      pipes: 'ff9a3c',
      lamp: 'ff8c24',
      forkPaint: 'ffb528',
    },
  ],
  [
    'Snow Plough',
    {
      ...base,
      frame: 1,
      engine: 1,
      front: 3,
      rear: 3,
      tank: 1,
      nose: 1,
      seat: 1,
      exhaust: 3,
      guards: 2,
      screen: 2,
      luggage: 3,
      lights: 1,
      protection: 2,
      gearing: 1,
      paint: 'eef5ff',
      trim: '3a86d8',
      metal: '2c4a78',
      rim: '8fd0ff',
      saddle: '7a4a30',
      pipes: '9fb2c6',
      lamp: 'fff0a2',
      forkPaint: 'ff5a3a',
      number: 40,
    },
  ],
];
// One line for each bike in the showroom.
export const taglines = {
  Stock: 'The club bike. Good at everything, scared of nothing.',
  Redline: 'Race fairing, fat rear slick, no patience.',
  'Night Shift': 'Light, short and happiest after dark.',
  'Salt King': 'A supercharged chopper with a throne on it.',
  'Dust Devil': 'A flyweight dirt bike that turns on a coin.',
  Afterburner: 'A long, low drag bike. Point it straight.',
  Boardwalk: 'Whitewalls, leather bags and nowhere to be.',
  'Grid Runner': 'Silent, electric, gone.',
  'Bush Ranger': 'Balloon tyres and lamps. Roads are optional.',
  Slipstream: 'Turbo six and a double wing for flat-out runs.',
  'Road Hog': "Salty's own ride. It has a snout. And a tail.",
  'Salt Rocket': 'A land-speed needle with 360 kW behind it.',
  Magma: 'Black iron, hot pipes and flames down the sides.',
  'Snow Plough': 'Knobbly tyres, a tall screen and a warm bedroll.',
};
export function cleanBuild(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const b = { ...base };
  for (const [key, [, options]] of Object.entries(parts))
    if (Number.isInteger(raw[key]) && options[raw[key]]) b[key] = raw[key];
  for (const key of Object.keys(paints))
    if (typeof raw[key] === 'string' && /^[a-f\d]{6}$/i.test(raw[key])) b[key] = raw[key];
  for (const key of ['size', 'length'])
    if (Number.isFinite(raw[key])) b[key] = clamp(Math.round(raw[key]), 85, key === 'size' ? 135 : 145);
  if (Number.isInteger(raw.number)) b.number = clamp(raw.number, 0, 99);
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
  // A taller final drive trades wheel torque for speed at the same rpm.
  const ratio = item('gearing').ratio;
  const drive = clamp(power ** 0.86 / weight / ratio, 0.38, 1.99);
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
    electric: !!item('engine').electric,
    frontArm,
    rearArm,
    wheelbase,
    drive,
    agility,
    brake,
    grip,
    gearing: clamp(power ** 0.22 / scale ** 0.18, 0.81, 1.23) * ratio,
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

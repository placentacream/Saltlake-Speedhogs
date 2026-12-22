import { gl, program, signs } from './context.js';
import { graphics, race, track } from '../state.js';
import { norm } from '../math.js';
import { pathAt } from '../world/path.js';

// Every course has one description of its light. The sky, fog, reflections,
// shadows, weather and colour grade all read from it, so they always agree.
//
// light: direction towards the lamp that lights the scene (casts the shadows)
// glow:  direction of the visible sun or moon, usually ahead of the riders
const day = {
  light: [-0.62, 0.7, 0.36],
  glow: [-0.42, 0.26, -0.87],
  sun: [0.68, 0.6, 0.47],
  sky: [0.47, 0.54, 0.65],
  ground: [0.34, 0.32, 0.3],
  zenith: [0.14, 0.38, 0.71],
  horizon: [0.75, 0.84, 0.88],
  glowColor: [0.5, 0.4, 0.24],
  disc: [1.5, 1.35, 1.05],
  cloud: [1, 0.98, 0.95],
  cloudShade: [0.62, 0.69, 0.79],
  clouds: 0.42,
  stars: 0,
  aurora: 0,
  peaks: [0.45, 0.54, 0.65],
  peakHeight: 0.1,
  snowline: 0.5,
  volcano: 0,
  fog: [90, 370],
  wet: 0,
  night: 0,
  emit: 1.05,
  weather: null,
  dust: 'c9b48f',
  grade: { contrast: 1.07, saturation: 1.13, bloom: 0.36, warmth: 0.012 },
};
const make = (o, from = day) => ({ ...from, ...o, grade: { ...from.grade, ...o.grade } });

export const themes = {
  city: make({
    light: [-0.55, 0.72, -0.12],
    glow: [-0.05, 0.2, -0.97],
    zenith: [0.15, 0.36, 0.66],
    horizon: [0.93, 0.83, 0.71],
    sun: [0.75, 0.6, 0.41],
    sky: [0.58, 0.63, 0.74],
    ground: [0.42, 0.4, 0.4],
    glowColor: [0.7, 0.43, 0.18],
    peaks: [0.55, 0.58, 0.67],
    peakHeight: 0.14,
    fog: [80, 330],
    dust: 'b9b2a6',
  }),
  hills: make({
    light: [-0.66, 0.6, 0.34],
    horizon: [0.93, 0.85, 0.74],
    zenith: [0.13, 0.36, 0.66],
    sun: [0.8, 0.62, 0.39],
    sky: [0.43, 0.5, 0.63],
    ground: [0.4, 0.34, 0.27],
    glowColor: [0.62, 0.4, 0.19],
    peaks: [0.56, 0.53, 0.62],
    peakHeight: 0.13,
    clouds: 0.44,
  }),
  emerald: make({
    light: [-0.58, 0.8, 0.4],
    glow: [-0.48, 0.14, -0.86],
    zenith: [0.24, 0.31, 0.58],
    horizon: [1, 0.66, 0.42],
    sun: [0.76, 0.58, 0.36],
    sky: [0.46, 0.48, 0.58],
    ground: [0.36, 0.33, 0.25],
    glowColor: [0.62, 0.32, 0.1],
    cloud: [1, 0.72, 0.52],
    cloudShade: [0.67, 0.38, 0.45],
    clouds: 0.62,
    peaks: [0.39, 0.42, 0.42],
    peakHeight: 0.13,
    snowline: 2,
    fog: [115, 350],
    dust: 'dcc38f',
    grade: { saturation: 1.12 },
  }),
  salt: make({
    light: [-0.6, 0.5, -0.45],
    glow: [-0.34, 0.1, -0.93],
    zenith: [0.2, 0.37, 0.7],
    horizon: [1, 0.79, 0.72],
    sun: [0.66, 0.46, 0.31],
    sky: [0.52, 0.54, 0.69],
    ground: [0.5, 0.46, 0.5],
    glowColor: [0.72, 0.38, 0.17],
    disc: [1.6, 1.25, 0.86],
    cloud: [1, 0.82, 0.77],
    cloudShade: [0.67, 0.58, 0.75],
    clouds: 0.53,
    peaks: [0.4, 0.4, 0.6],
    peakHeight: 0.085,
    snowline: 0.62,
    fog: [150, 440],
    dust: 'f2ecec',
    grade: { bloom: 0.42 },
  }),
  arches: make({
    light: [-0.72, 0.5, 0.22],
    glow: [0.36, 0.13, -0.92],
    zenith: [0.22, 0.25, 0.55],
    horizon: [1, 0.61, 0.33],
    sun: [0.95, 0.56, 0.28],
    sky: [0.43, 0.38, 0.53],
    ground: [0.45, 0.29, 0.22],
    glowColor: [0.76, 0.36, 0.08],
    cloud: [1, 0.66, 0.42],
    cloudShade: [0.62, 0.31, 0.42],
    clouds: 0.6,
    peaks: [0.55, 0.3, 0.31],
    peakHeight: 0.12,
    snowline: 2,
    fog: [110, 390],
    dust: 'd98a55',
    grade: { saturation: 1.14, contrast: 1.1, warmth: 0.025 },
  }),
  frost: make({
    light: [-0.45, 0.62, 0.5],
    glow: [0.3, 0.24, -0.92],
    zenith: [0.07, 0.12, 0.31],
    horizon: [0.44, 0.52, 0.74],
    sun: [0.42, 0.48, 0.64],
    sky: [0.42, 0.5, 0.72],
    ground: [0.33, 0.37, 0.5],
    glowColor: [0.2, 0.25, 0.36],
    disc: [1.2, 1.25, 1.4],
    cloud: [0.55, 0.62, 0.82],
    cloudShade: [0.25, 0.3, 0.5],
    clouds: 0.4,
    stars: 0.75,
    aurora: 1,
    peaks: [0.33, 0.4, 0.6],
    peakHeight: 0.21,
    snowline: 0.18,
    fog: [45, 330],
    night: 0.55,
    emit: 1.5,
    weather: { kind: 'snow', count: 2600, color: [0.92, 0.96, 1], fall: 2.2, size: 0.035 },
    dust: 'e8f1fb',
    grade: { bloom: 0.5, saturation: 1.12, warmth: -0.012 },
  }),
  inferno: make({
    light: [0.42, 0.72, 0.36],
    glow: [0.02, 0.17, -0.98],
    zenith: [0.045, 0.03, 0.07],
    horizon: [0.47, 0.15, 0.09],
    sun: [0.6, 0.32, 0.23],
    sky: [0.31, 0.25, 0.33],
    ground: [0.72, 0.29, 0.13],
    glowColor: [0.55, 0.17, 0.02],
    disc: [0, 0, 0],
    cloud: [0.46, 0.17, 0.13],
    cloudShade: [0.1, 0.06, 0.09],
    clouds: 0.72,
    stars: 0.25,
    peaks: [0.16, 0.07, 0.09],
    peakHeight: 0.12,
    snowline: 2,
    volcano: 1,
    fog: [55, 340],
    night: 0.8,
    emit: 1.7,
    weather: { kind: 'ember', count: 900, color: [1.6, 0.55, 0.12], fall: -1.7, size: 0.03 },
    dust: '4d3f42',
    grade: { bloom: 0.62, contrast: 1.12, saturation: 1.1, warmth: 0.015 },
  }),
  neon: make({
    light: [-0.42, 0.8, 0.42],
    glow: [0.24, 0.42, -0.87],
    zenith: [0.025, 0.025, 0.09],
    horizon: [0.24, 0.1, 0.33],
    sun: [0.17, 0.21, 0.36],
    sky: [0.29, 0.27, 0.45],
    ground: [0.24, 0.17, 0.31],
    glowColor: [0.16, 0.12, 0.26],
    disc: [1.1, 1.15, 1.35],
    cloud: [0.3, 0.16, 0.4],
    cloudShade: [0.07, 0.05, 0.14],
    clouds: 0.55,
    stars: 0.5,
    peaks: [0.12, 0.08, 0.2],
    peakHeight: 0.12,
    snowline: 2,
    fog: [50, 330],
    wet: 1,
    night: 1,
    emit: 1.75,
    weather: { kind: 'rain', count: 2200, color: [0.62, 0.7, 0.95], fall: 24, size: 0.012 },
    dust: '8e93ad',
    grade: { bloom: 0.66, contrast: 1.1, saturation: 1.17, warmth: -0.006 },
  }),
};

for (const t of Object.values(themes)) {
  t.light = norm(t.light);
  t.glow = norm(t.glow);
}

// The podium and the rider workshop are lit like a studio, whatever the course.
const studio = make({ horizon: [0.05, 0.1, 0.16], zenith: [0.1, 0.17, 0.26], fog: [900, 1000] });
studio.light = norm([-0.5, 0.72, 0.65]);
studio.glow = norm(studio.glow);

export function currentTheme() {
  const c = track.course;
  return (
    themes[c?.look] ??
    (c?.city ? themes.city : c?.emerald ? themes.emerald : c?.jungle ? themes.emerald : themes.hills)
  );
}

// Uniforms used by both the main shader and the sky.
const locations = new Map();
export function setUniforms(p, values) {
  let list = locations.get(p);
  if (!list) locations.set(p, (list = {}));
  for (const [name, v] of Object.entries(values)) {
    const at = (list[name] ??= gl.getUniformLocation(p, name));
    if (at === null) continue;
    if (typeof v === 'number') gl.uniform1f(at, v);
    else gl['uniform' + v.length + 'fv'](at, v);
  }
}
export function skyUniforms(t) {
  return {
    uZenith: t.zenith,
    uHorizon: t.horizon,
    uGlow: t.glow,
    uGlowColor: t.glowColor,
  };
}
const dark = [0, 0, 0, 0];
let clock = 0;
export function sceneTime() {
  return clock;
}
export function tickTheme(dt) {
  clock += dt;
}
export function applyTheme(t = currentTheme(), { lamp = null, city = false, ground = 0 } = {}) {
  setUniforms(program, {
    ...skyUniforms(t),
    uSun: t.light,
    uSunColor: t.sun,
    uSkyLight: t.sky,
    uGroundLight: t.ground,
    uFog: t.fog,
    uWet: t.wet,
    uNight: t.night,
    uEmit: t.emit,
    uTime: clock,
    uCity: city ? 1 : 0,
    uGroundY: ground,
    uLamp: lamp ? [...lamp.at, lamp.power] : dark,
    uLampAim: lamp ? lamp.aim : [0, 0, -1],
    uShadowSize: graphics.shadow?.size || 768,
  });
  gl.activeTexture(gl.TEXTURE4);
  gl.bindTexture(gl.TEXTURE_2D, signs.texture);
  gl.activeTexture(gl.TEXTURE0);
}
export function applyStudio() {
  applyTheme(studio);
}

// Drawn courses turn with the route, but the sun stays put. Return the light
// direction in the straightened coordinates used to place the shadow camera.
export function localLight(t, d) {
  const [x, y, z] = t.light;
  if (!track.path3) return t.light;
  const h = pathAt(d).h,
    c = Math.cos(h),
    s = Math.sin(h);
  return [c * x + s * z, y, -s * x + c * z];
}

// The player's headlight after dark. Wrecks and walking turn it off.
export function headlight(at, aim, power) {
  return race.foot && !race.driven ? null : race.wreck ? null : { at, aim, power };
}

import { gl, program, signs } from './context.js';
import { graphics, race, track } from '../state.js';
import { studio, themes } from './theme-data.js';
import { pathAt } from '../world/path.js';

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

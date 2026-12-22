// Shader materials for baked scenery; the numbers match scene-shader.js.
export const materials = {
  matte: 0,
  gloss: 19,
  salt: 20,
  snow: 21,
  stone: 22,
  lava: 23,
  basalt: 24,
  water: 25,
  leaf: 26,
  neon: 27,
};
export const paint = (col, mat = 'matte') => ({ col, mat: materials[mat] });

// Ground colour and material beside the road on each open-country course.
export const soil = {
  salt: ['f3eef0', 'salt'],
  arches: ['cf7748', 'stone'],
  frost: ['e6effa', 'snow'],
  inferno: ['50444b', 'basalt'],
};

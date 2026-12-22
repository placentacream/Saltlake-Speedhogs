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

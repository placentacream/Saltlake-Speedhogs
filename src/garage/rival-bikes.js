import { presets, tune } from './builds.js';

// Each rival turns up on their own machine. Looks only: the frame and wheels
// keep the stock dimensions, so every rival still rides exactly the same.
const garage = {
  VIPER: 'Night Shift',
  GHOST: 'Grid Runner',
  DIESEL: 'Bush Ranger',
  WASP: 'Redline',
  ROOK: 'Slipstream',
};
const looks = new Map();
export function rivalLook(name, color) {
  const key = name + color;
  if (!looks.has(key)) {
    const preset = presets.find(([title]) => title === garage[name])?.[1];
    looks.set(
      key,
      preset
        ? tune({
            ...preset,
            fork: 0,
            arm: 0,
            size: 100,
            length: 100,
            front: 1,
            rear: 1,
            luggage: 0,
            paint: color,
          })
        : null
    );
  }
  return looks.get(key);
}

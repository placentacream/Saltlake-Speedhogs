import { audio, audioInit, noiseBuffer } from '../race/sound.js';
import { race } from '../state.js';

let bus;
function ready() {
  if (!race.sound || race.mode !== 'race') return false;
  if (!audio) audioInit();
  if (!audio) return false;
  if (!bus || bus.context !== audio) {
    bus = audio.createGain();
    bus.gain.value = 0.5;
    const limiter = audio.createDynamicsCompressor();
    limiter.threshold.value = -9;
    limiter.ratio.value = 10;
    bus.connect(limiter).connect(audio.destination);
  }
  return true;
}
// One plucked note, optionally sliding to another pitch.
export function note(freq, length = 0.18, level = 0.3, type = 'square', to = freq, when = 0) {
  if (!ready()) return;
  const t = Math.max(audio.currentTime, when),
    o = audio.createOscillator(),
    g = audio.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (to !== freq) o.frequency.exponentialRampToValueAtTime(to, t + length);
  g.gain.setValueAtTime(level, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + length);
  o.connect(g).connect(bus);
  o.start(t);
  o.stop(t + length + 0.02);
  o.onended = () => g.disconnect();
}
// Filtered noise: hats, crashes and explosions.
export function hiss(length = 0.2, level = 0.3, freq = 1200, type = 'lowpass', to = freq, when = 0) {
  if (!ready() || !noiseBuffer) return;
  const t = Math.max(audio.currentTime, when),
    s = audio.createBufferSource(),
    f = audio.createBiquadFilter(),
    g = audio.createGain();
  s.buffer = noiseBuffer;
  s.loop = true;
  f.type = type;
  f.frequency.setValueAtTime(freq, t);
  if (to !== freq) f.frequency.exponentialRampToValueAtTime(to, t + length);
  g.gain.setValueAtTime(level, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + length);
  s.connect(f).connect(g).connect(bus);
  s.start(t, Math.random());
  s.stop(t + length + 0.02);
  s.onended = () => g.disconnect();
}
export function boom(size = 1) {
  hiss(0.5 + size * 0.8, Math.min(1.2, 0.5 + size * 0.4), 900, 'lowpass', 60);
  note(110, 0.4 + size * 0.4, 0.7, 'sine', 28);
}
const scale = [0, 2, 4, 7, 9];
export const step = (n) => 2 ** ((scale[((n % 5) + 5) % 5] + 12 * Math.floor(n / 5)) / 12);
// A pickup chime that climbs with n.
export function chime(n = 0, level = 0.22) {
  const f = 392 * step(Math.min(n, 17));
  note(f, 0.16, level, 'triangle');
  note(f * 2, 0.24, level * 0.45, 'sine');
}
export function fanfare() {
  [0, 2, 4, 5, 7].forEach((n, i) => {
    if (ready()) note(392 * step(n), 0.42, 0.26, 'sawtooth', undefined, audio.currentTime + i * 0.11);
  });
}
export function trombone() {
  [330, 311, 294].forEach((f, i) => {
    if (ready()) note(f, i === 2 ? 0.9 : 0.26, 0.24, 'sawtooth', i === 2 ? 180 : f, audio.currentTime + i * 0.28);
  });
}
export function moo() {
  note(170, 0.75, 0.3, 'sawtooth', 105);
  note(340, 0.7, 0.08, 'square', 200);
}

export function meow() {
  note(430, 0.22, 0.24, 'sawtooth', 780);
  if (ready()) note(780, 0.6, 0.24, 'sawtooth', 330, audio.currentTime + 0.2);
}
// Something very large and not pleased.
export function roar(size = 1) {
  note(150 / size, 1.1, 0.4, 'sawtooth', 62 / size);
  note(97 / size, 1.3, 0.35, 'square', 40 / size);
  hiss(1.1, 0.35, 700 / size, 'bandpass', 240 / size);
}
export function splash(size = 1) {
  hiss(0.4 + size * 0.5, 0.25 + size * 0.2, 2600, 'lowpass', 300);
}
export function thunder() {
  hiss(0.12, 0.7, 5000, 'highpass', 1500);
  hiss(1.8, 0.8, 500, 'lowpass', 50);
}

// Four on the floor at 128 beats a minute. Parts join as the heat rises.
const tick = 60 / 128 / 4;
const bass = [0, 0, 12, 0, 0, 12, 0, 12, -4, -4, 8, -4, -2, 10, -2, 10];
const stabs = [[0, 3, 7], [0, 3, 7], [-4, 0, 3], [-2, 2, 5]];
let next = 0,
  at = 0;
export function startDisco() {
  next = at = 0;
}
export function disco(heat) {
  if (!ready()) return;
  if (next < audio.currentTime - 0.3) next = audio.currentTime + 0.05;
  for (; next < audio.currentTime + 0.14; next += tick, at++) {
    const s = at % 16,
      bar = Math.floor(at / 16) % 4;
    if (s % 4 === 0) note(150, 0.22, 0.75, 'sine', 42, next);
    if (s % 4 === 2) hiss(0.09, 0.16, 7500, 'highpass', 7500, next);
    if (heat > 0.15 && s % 8 === 4) hiss(0.17, 0.32, 1900, 'bandpass', 1500, next);
    const root = 55 * 2 ** ([0, 0, -4, -2][bar] / 12);
    if (s % 2 === 0) note(root * (s % 4 === 2 ? 2 : 1), 0.14, 0.24, 'sawtooth', undefined, next);
    if (heat > 0.3 && [2, 5, 8, 11, 14].includes(s))
      for (const n of stabs[bar]) note(440 * 2 ** (n / 12), 0.13, 0.055, 'square', undefined, next);
    if (heat > 0.6) note(880 * 2 ** ((bass[s] + [0, 7, 3, 12][at % 4]) / 12), 0.07, 0.05, 'square', undefined, next);
  }
}

// Rushing air, from 0 to 1. Call it as often as the speed changes.
let air = null;
export function wind(level) {
  if (!air && level < 0.02) return;
  if (!ready() || !noiseBuffer) return;
  if (!air || air.g.context !== audio) {
    const s = audio.createBufferSource(),
      f = audio.createBiquadFilter(),
      g = audio.createGain();
    s.buffer = noiseBuffer;
    s.loop = true;
    f.type = 'bandpass';
    g.gain.value = 0;
    s.connect(f).connect(g).connect(bus);
    s.start();
    air = { s, f, g, level: -1 };
  }
  if (Math.abs(level - air.level) < 0.015) return;
  air.level = level;
  air.g.gain.setTargetAtTime(level * 0.9, audio.currentTime, 0.12);
  air.f.frequency.setTargetAtTime(300 + level * 900, audio.currentTime, 0.12);
}

// The air is a loop. Release its source on pause, restart and exit.
export function stopWind() {
  if (!air) return;
  air.s.stop();
  air.g.disconnect();
  air = null;
}

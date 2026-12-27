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
    air = { f, g, level: -1 };
  }
  if (Math.abs(level - air.level) < 0.015) return;
  air.level = level;
  air.g.gain.setTargetAtTime(level * 0.9, audio.currentTime, 0.12);
  air.f.frequency.setTargetAtTime(300 + level * 900, audio.currentTime, 0.12);
}

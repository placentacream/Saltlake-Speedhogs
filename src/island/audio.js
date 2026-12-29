import { race } from '../state.js';
import { soundContext } from '../audio.js';

let ctx, bus;
function ready() {
  if (typeof window === 'undefined' || !race.sound || race.mode !== 'race') return false;
  try {
    ctx ??= soundContext();
    if (!bus && ctx) {
      bus = ctx.createGain();
      bus.gain.value = 0.55;
      bus.connect(ctx.destination);
    }
    return !!ctx && !!bus;
  } catch {
    return false;
  }
}

// Short synthesized arcade chimes using the game's shared WebAudio context.
function tone(hz, start, dur, level, type = 'triangle', slide = 1) {
  const o = ctx.createOscillator(),
    g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(hz, start);
  if (slide !== 1) o.frequency.exponentialRampToValueAtTime(hz * slide, start + dur);
  g.gain.setValueAtTime(0.0001, start);
  g.gain.linearRampToValueAtTime(level, start + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  o.connect(g).connect(bus);
  o.start(start);
  o.stop(start + dur + 0.02);
}

let lastChime = 0;
export function islandChime(kind, step = 0) {
  if (!ready()) return;
  const t = ctx.currentTime;
  if (kind === 'stunt' && t - lastChime < 0.14) return;
  lastChime = t;
  if (kind === 'gate') {
    const base = 523.25 * Math.pow(1.03, Math.min(12, step));
    tone(base, t, 0.11, 0.18, 'triangle');
    tone(base * 1.5, t + 0.045, 0.14, 0.14, 'sine');
  } else if (kind === 'ring') {
    [587.33, 739.99, 880, 1174.66].forEach((f, i) => tone(f, t + i * 0.048, 0.24, 0.18, 'triangle'));
  } else if (kind === 'trap') {
    const gold = step >= 3;
    tone(gold ? 880 : 660, t, 0.09, 0.19, 'sawtooth', 1.15);
    tone(gold ? 1318.5 : 987.77, t + 0.075, 0.22, 0.18, 'triangle');
    if (gold) tone(1760, t + 0.14, 0.28, 0.15, 'sine');
  } else if (kind === 'stunt') {
    const pitch = 392 * Math.pow(1.06, Math.min(10, step));
    tone(pitch, t, 0.11, 0.11, 'sine', 1.08);
  } else if (kind === 'bank') {
    tone(523.25, t, 0.12, 0.13, 'triangle');
    tone(659.25, t + 0.055, 0.18, 0.14, 'triangle');
  } else if (kind === 'start') {
    tone(440, t, 0.1, 0.18, 'sawtooth');
    tone(880, t + 0.11, 0.22, 0.19, 'triangle');
  } else if (kind === 'win') {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(f, t + i * 0.075, 0.34, 0.19, 'triangle'));
  }
}

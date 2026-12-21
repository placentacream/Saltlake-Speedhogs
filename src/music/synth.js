import { needsFallback } from './player.js';
import { race } from '../state.js';
import { audio, mix, noiseBuffer } from '../race/sound.js';

let arcadeBus = null,
  arcadeNext = 0,
  arcadeStep = 0;
const arcadeTempo = 132,
  arcadeRoots = [38, 38, 34, 36, 38, 38, 41, 36];
const arcadeBass = [0, 0, 12, 0, 7, 0, 10, 7, 0, 12, 0, 7, 0, 10, 7, 3];
const arcadeLead = [74, 77, 81, 77, 72, 74, 69, 72, 74, 77, 84, 81, 79, 77, 72, 69];
function arcadeVoice(t, n, d, amp, type, cut) {
  const o = audio.createOscillator(),
    g = audio.createGain(),
    f = audio.createBiquadFilter();
  o.type = type;
  o.frequency.value = 440 * Math.pow(2, (n - 69) / 12);
  f.type = 'lowpass';
  f.frequency.setValueAtTime(cut, t);
  f.frequency.exponentialRampToValueAtTime(Math.max(100, cut * 0.25), t + d);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(amp, t + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  o.connect(f).connect(g).connect(arcadeBus);
  o.start(t);
  o.stop(t + d + 0.01);
}
function arcadeDrum(t, kind) {
  const g = audio.createGain();
  g.connect(arcadeBus);
  if (kind === 0) {
    const o = audio.createOscillator();
    o.frequency.setValueAtTime(145, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.09);
    g.gain.setValueAtTime(0.48, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.17);
    o.connect(g);
    o.start(t);
    o.stop(t + 0.18);
  } else {
    const o = audio.createBufferSource(),
      f = audio.createBiquadFilter();
    o.buffer = noiseBuffer;
    f.type = 'highpass';
    f.frequency.value = kind === 1 ? 1500 : 7200;
    const d = kind === 1 ? 0.13 : 0.045;
    g.gain.setValueAtTime(kind === 1 ? 0.22 : 0.1, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(f).connect(g);
    o.start(t);
    o.stop(t + d);
  }
}
function arcadeTick() {
  if (!audio || !mix || audio.state !== 'running') return;
  if (!arcadeBus) {
    arcadeBus = audio.createGain();
    arcadeBus.gain.value = 0;
    arcadeBus.connect(mix);
  }
  const now = audio.currentTime,
    active = needsFallback() && race.sound && race.mode === 'race' && !document.hidden;
  arcadeBus.gain.setTargetAtTime(active ? 0.38 : 0, now, 0.045);
  if (!active) {
    arcadeNext = 0;
    return;
  }
  const beat = 60 / arcadeTempo / 4;
  if (arcadeNext < now) arcadeNext = now + 0.025;
  while (arcadeNext < now + 0.12) {
    const t = arcadeNext,
      i = arcadeStep % 16,
      bar = Math.floor(arcadeStep / 16) % 8,
      root = arcadeRoots[bar];
    if (i % 4 === 0) arcadeDrum(t, 0);
    if (i === 4 || i === 12) arcadeDrum(t, 1);
    if (i % 2 === 0 || i === 15) arcadeDrum(t, 2);
    arcadeVoice(t, root + arcadeBass[i], beat * 0.82, 0.22, 'sawtooth', i % 4 === 0 ? 1600 : 750);
    if (i % 4 === 2) {
      for (const n of [0, 3, 7, 10]) arcadeVoice(t, root + 24 + n, beat * 1.5, 0.055, 'square', 2400);
    }
    if (bar >= 2 && [0, 3, 6, 8, 11, 14].includes(i))
      arcadeVoice(t, arcadeLead[(i + bar * 2) % 16], beat * 1.4, 0.075, 'triangle', 4200);
    arcadeStep++;
    arcadeNext += beat;
  }
}
function resetBeat() {
  arcadeNext = 0;
}
export { resetBeat, arcadeTick };

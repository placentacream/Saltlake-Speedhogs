import { soundContext } from '../audio.js';
import { race } from '../state.js';

// Two grunts and a squeal, made from a buzzing throat and two mouth resonances.
let last = -1;
export function oink(level = 0.5) {
  if (!race.sound || !navigator.userActivation?.hasBeenActive) return;
  try {
    const audio = soundContext(),
      start = audio.currentTime;
    if (start - last < 0.35) return;
    last = start;
    const out = audio.createGain();
    out.gain.value = level;
    out.connect(audio.destination);
    for (const [at, from, to, length, loud] of [
      [0, 128, 92, 0.13, 0.8],
      [0.19, 150, 330, 0.2, 1],
    ]) {
      const t = start + at,
        voice = audio.createOscillator(),
        rasp = audio.createOscillator(),
        depth = audio.createGain(),
        body = audio.createGain();
      voice.type = 'sawtooth';
      voice.frequency.setValueAtTime(from, t);
      voice.frequency.exponentialRampToValueAtTime(to, t + length);
      rasp.type = 'square';
      rasp.frequency.value = 31;
      depth.gain.value = 0.42 * loud;
      body.gain.setValueAtTime(0, t);
      body.gain.linearRampToValueAtTime(loud * 0.6, t + 0.018);
      body.gain.exponentialRampToValueAtTime(0.001, t + length);
      rasp.connect(depth).connect(body.gain);
      for (const [hz, q, gain] of [
        [620, 5, 1],
        [1350, 7, 0.7],
      ]) {
        const mouth = audio.createBiquadFilter(),
          mix = audio.createGain();
        mouth.type = 'bandpass';
        mouth.frequency.setValueAtTime(hz * 0.8, t);
        mouth.frequency.linearRampToValueAtTime(hz * 1.25, t + length);
        mouth.Q.value = q;
        mix.gain.value = gain;
        voice.connect(mouth).connect(mix).connect(body);
      }
      body.connect(out);
      for (const v of [voice, rasp]) {
        v.start(t);
        v.stop(t + length + 0.02);
      }
      voice.onended = () => body.disconnect();
    }
    setTimeout(() => out.disconnect(), 700);
  } catch {
    // Audio may be blocked. A silent pig is still a pig.
  }
}

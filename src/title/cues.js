import { soundContext } from '../audio.js';
import { race } from '../state.js';

const cues = {
  move: [660],
  back: [440, 330],
  select: [554, 831],
  start: [415, 554, 831],
};

// Short, dry notes make navigation audible on keyboard and touch. The
// background race never starts an audio context or enables engine noise.
export function cue(name) {
  if (!race.sound || !navigator.userActivation?.hasBeenActive) return;
  try {
    const audio = soundContext();
    const duration = name === 'move' ? 0.055 : 0.105;
    cues[name].forEach((pitch, i) => {
      const t = audio.currentTime + i * 0.055;
      const voice = audio.createOscillator(),
        gain = audio.createGain();
      voice.type = 'triangle';
      voice.frequency.setValueAtTime(pitch, t);
      voice.frequency.exponentialRampToValueAtTime(pitch * 1.016, t + duration);
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(0.075, t + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
      voice.connect(gain).connect(audio.destination);
      voice.start(t);
      voice.stop(t + duration + 0.005);
    });
  } catch {
    // Audio may be disabled in an embedded or privacy-restricted browser.
  }
}

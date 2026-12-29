import { soundContext } from '../audio.js';
import { clamp } from '../math.js';
import { race, telemetry, track } from '../state.js';
import { makeGloveSound } from './combat.js';
import { diag, physicsBreakdown } from '../physics/metrics.js';
import { island, roadPenalty } from '../island/runtime.js';

import { playerDistance } from './results.js';
let audio, osc, gain;

let squeal,
  squealGain,
  lastMetal = -1;
function metal(level, snap) {
  if (!race.sound || !wind || race.mode !== 'race' || (!snap && audio.currentTime - lastMetal < 0.115))
    return;
  let t = (lastMetal = audio.currentTime);
  thump(level, snap ? 0.32 : 0.11, snap ? 2800 : 5100);
  for (let freq of snap ? [410, 917, 1682] : [1270, 2130]) {
    let o = audio.createOscillator(),
      g = audio.createGain();
    o.frequency.value = freq;
    g.gain.setValueAtTime(0.065 * level, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + (snap ? 0.54 : 0.13));
    o.connect(g).connect(mix);
    o.start(t);
    o.stop(t + 0.56);
  }
}

let grindGain, grindFilter, grindToneGain;
let rumble,
  rumbleLevel,
  wind,
  engineFilter,
  noiseBuffer,
  subMotor,
  mix,
  gravelGain,
  gravelFilter,
  gravelCrunch,
  gravelCrunchGain;
function audioInit() {
  try {
    if (!audio) {
      audio = soundContext();
      mix = audio.createGain();
      mix.gain.value = 0.7;
      let limiter = audio.createDynamicsCompressor();
      limiter.threshold.value = -5;
      limiter.knee.value = 4;
      limiter.ratio.value = 12;
      limiter.attack.value = 0.002;
      limiter.release.value = 0.12;
      mix.connect(limiter).connect(audio.destination);
      gain = audio.createGain();
      gain.gain.value = 0;
      gain.connect(mix);
      engineFilter = audio.createBiquadFilter();
      engineFilter.frequency.value = 320;
      engineFilter.connect(gain);
      osc = audio.createOscillator();
      osc.type = 'sawtooth';
      osc.connect(engineFilter);
      osc.start();
      subMotor = audio.createOscillator();
      subMotor.type = 'triangle';
      subMotor.connect(engineFilter);
      subMotor.start();
      // Uneven exhaust pulses with audible bass harmonics for small speakers.
      rumble = audio.createOscillator();
      rumbleLevel = audio.createGain();
      rumble.setPeriodicWave(
        audio.createPeriodicWave(
          new Float32Array(8),
          new Float32Array([0, 0.4, 0.68, 0.28, 0.45, 0.13, 0.19, 0.09])
        )
      );
      rumbleLevel.gain.value = 0;
      rumble.connect(rumbleLevel).connect(engineFilter);
      rumble.start();
      impactBuffers.glove = makeGloveSound(audio);
      noiseBuffer = audio.createBuffer(1, audio.sampleRate * 2, audio.sampleRate);
      let data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      let source = audio.createBufferSource();
      source.buffer = noiseBuffer;
      source.loop = true;
      let filter = audio.createBiquadFilter();
      filter.frequency.value = 1450;
      wind = audio.createGain();
      wind.gain.value = 0;
      source.connect(filter).connect(wind).connect(mix);
      source.start();
      gravelFilter = audio.createBiquadFilter();
      gravelFilter.type = 'bandpass';
      gravelFilter.frequency.value = 65;
      gravelFilter.Q.value = 0.55;
      gravelGain = audio.createGain();
      gravelGain.gain.value = 0;
      source.connect(gravelFilter).connect(gravelGain).connect(mix);
      gravelCrunch = audio.createBiquadFilter();
      gravelCrunch.type = 'lowpass';
      gravelCrunch.frequency.value = 160;
      gravelCrunch.Q.value = 0.55;
      gravelCrunchGain = audio.createGain();
      gravelCrunchGain.gain.value = 0;
      let grit = audio.createBufferSource();
      let gb = audio.createBuffer(1, audio.sampleRate * 2, audio.sampleRate),
        gd = gb.getChannelData(0),
        env = 0;
      for (let i = 0; i < gd.length; i++) {
        if (Math.random() < 0.004) env = Math.random() * 0.9 + 0.1;
        env *= 0.975;
        gd[i] = (Math.random() * 2 - 1) * env;
      }
      grit.buffer = gb;
      grit.loop = true;
      grit.playbackRate.value = 0.36;
      grit.connect(gravelCrunch).connect(gravelCrunchGain).connect(mix);
      grit.start();
      squeal = audio.createBiquadFilter();
      squeal.type = 'bandpass';
      squeal.Q.value = 12;
      squealGain = audio.createGain();
      squealGain.gain.value = 0;
      source.connect(squeal).connect(squealGain).connect(mix);
      grindFilter = audio.createBiquadFilter();
      grindFilter.type = 'bandpass';
      grindFilter.frequency.value = 2200;
      grindFilter.Q.value = 2.2;
      grindGain = audio.createGain();
      grindGain.gain.value = 0;
      source.connect(grindFilter).connect(grindGain).connect(mix);
      const grindTone = audio.createOscillator();
      grindTone.type = 'triangle';
      grindTone.frequency.value = 1370;
      grindToneGain = audio.createGain();
      grindToneGain.gain.value = 0;
      grindTone.connect(grindToneGain).connect(mix);
      grindTone.start();
    }
    audio.resume().catch((e) => console.warn('Audio resume', e));
  } catch (e) {
    race.sound = false;
  }
}
// Separate procedural impact voices, with their own headroom and cooldowns.
const impactClock = {},
  impactBuffers = {};
let activeImpactVoices = 0;
function prepareSounds() {
  const sr = 24000;
  for (const kind of ['car', 'blast', 'road', 'tumble', 'body', 'metal', 'scrape', 'rubber', 'glass']) {
    const dur =
      {
        car: 0.85,
        scrape: 0.26,
        tumble: 0.28,
        body: 0.24,
        metal: 0.23,
        glass: 0.48,
        road: 0.12,
        rubber: 0.14,
      }[kind] || 0.2;
    const v = new Float32Array(Math.ceil(sr * (kind === 'blast' ? 1.4 : dur)));
    let low = 0,
      slow = 0,
      prev = 0;
    if (kind === 'blast') {
      const a = v;
      for (let i = 0; i < a.length; i++) {
        let t = i / sr,
          n = Math.random() * 2 - 1;
        low += 0.035 * (n - low);
        let crack = n - prev;
        prev = n;
        a[i] =
          Math.tanh(
            4 * crack * Math.exp(-t * 65) +
              9 * low * Math.exp(-t * 5) +
              3 * Math.sin(2 * Math.PI * (65 * t - 17 * t * t)) * Math.exp(-t * 7)
          ) * Math.min(1, i / 5);
      }
    } else {
      let hits = Array.from({ length: kind === 'car' ? 9 : kind === 'glass' ? 24 : 0 }, () => [
        Math.random() * dur * 0.65,
        0.2 + Math.random() * 0.8,
        400 + Math.random() * 5200,
      ]);
      for (let i = 0; i < v.length; i++) {
        let t = i / sr,
          n = Math.random() * 2 - 1;
        low += 0.075 * (n - low);
        slow += 0.012 * (n - slow);
        let high = n - prev;
        prev = n;
        let x = 0;
        if (kind === 'car') {
          x =
            (low * 2.8 + slow * 3 + high * 0.24) * Math.exp(-t * 11) +
            Math.sin(2 * Math.PI * (76 * t - 30 * t * t)) * Math.exp(-t * 19) * 0.75;
          for (let [at, amp, f] of hits) {
            let u = t - at;
            if (u >= 0) x += amp * (n * 0.65 + Math.sin(6.283 * f * u) * 0.32) * Math.exp(-u * 48);
          }
        } else if (kind === 'glass') {
          for (let [at, amp, f] of hits) {
            let u = t - at;
            if (u >= 0) x += amp * (high * 0.32 + Math.sin(6.283 * f * u) * 0.4) * Math.exp(-u * 65);
          }
        } else if (kind === 'metal')
          x =
            high * 0.5 * Math.exp(-t * 95) +
            (0.48 * Math.sin(6.283 * 1430 * t) + 0.25 * Math.sin(6.283 * 2317 * t)) * Math.exp(-t * 24);
        else if (kind === 'scrape')
          x =
            (high * 0.3 + low * 1.6) * (0.5 + 0.5 * Math.sin(6.283 * 83 * t)) * Math.sin((Math.PI * t) / dur);
        else if (kind === 'body')
          x = (slow * 4 + low * 1.2 + Math.sin(6.283 * (85 * t - 90 * t * t)) * 0.7) * Math.exp(-t * 26);
        else if (kind === 'tumble')
          x = (low * 2 + high * 0.3 + Math.sin(6.283 * 340 * t) * 0.45) * Math.exp(-t * 22);
        else x = (high * 0.55 + low * 1.8) * Math.exp(-t * 48);
        v[i] = Math.tanh(x) * Math.min(1, i / 12) * Math.min(1, (v.length - i) / 80);
      }
    }
    postMessage({ kind, sr, v }, [v.buffer]);
  }
  close();
}
try {
  const url = URL.createObjectURL(
    new Blob(['(' + prepareSounds.toString() + ')()'], { type: 'text/javascript' })
  );
  const worker = new Worker(url);
  worker.onmessage = ({ data: { kind, sr, v } }) => {
    const b = new AudioBuffer({ numberOfChannels: 1, length: v.length, sampleRate: sr });
    b.copyToChannel(v, 0);
    impactBuffers[kind] = b;
    if (kind === 'glass') URL.revokeObjectURL(url);
  };
} catch (err) {
  console.warn('Using short impact fallback', err);
}
function impactVoice(...a) {
  if (!diag.active) return impactVoiceRaw(...a);
  const t = performance.now();
  try {
    return impactVoiceRaw(...a);
  } finally {
    physicsBreakdown.impactVoice = (physicsBreakdown.impactVoice || 0) + performance.now() - t;
    diag.calls.impactVoice = (diag.calls.impactVoice || 0) + 1;
  }
}
function impactVoiceRaw(kind, level = 1, delay = 0) {
  if (!race.sound || race.mode !== 'race') return;
  if (!audio || audio.state !== 'running') audioInit();
  if (!audio) return;
  let now = audio.currentTime;
  if (now - (impactClock[kind] ?? -10) < (kind === 'scrape' ? 0.12 : 0.055)) return;
  impactClock[kind] = now;
  if (activeImpactVoices >= 10) return;
  const b = impactBuffers[kind] || impactBuffers.road || noiseBuffer;
  if (!b) return;
  activeImpactVoices++;
  let src = audio.createBufferSource(),
    g = audio.createGain();
  src.buffer = b;
  src.playbackRate.value = 0.94 + Math.random() * 0.12;
  g.gain.value = clamp(level, 0.04, 1.5) * (kind === 'car' ? 1.15 : 0.8);
  src.connect(g).connect(mix);
  src.onended = () => {
    activeImpactVoices = Math.max(0, activeImpactVoices - 1);
    src.disconnect();
    g.disconnect();
  };
  src.start(now + delay);
  if (b === noiseBuffer) src.stop(now + delay + 0.1);
}
function crashAudio(level) {
  impactVoice('car', level);
}
function impactGain(x, d, range = 44) {
  const dx = x - (race.foot && !race.driven ? race.foot.x : race.p.worldX),
    dd = d - playerDistance();
  const distance = Math.hypot(dx, dd);
  return clamp((range - distance) / (range * 0.8), 0, 1) ** 2;
}
function localImpact(kind, x, d, level) {
  const gain = impactGain(x, d);
  if (gain * level > 0.04) impactVoice(kind, level * gain);
}
function thump(level, duration, hz) {
  if (!race.sound || !noiseBuffer || race.mode !== 'race') return;
  let t = audio.currentTime,
    g = audio.createGain(),
    src = audio.createBufferSource(),
    filter = audio.createBiquadFilter();
  src.buffer = noiseBuffer;
  filter.frequency.value = hz;
  src.connect(filter).connect(g);
  let tone = audio.createOscillator();
  tone.frequency.setValueAtTime(125, t);
  tone.frequency.exponentialRampToValueAtTime(38, t + duration);
  tone.connect(g);
  g.connect(mix);
  g.gain.setValueAtTime(level * 0.44, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
  for (let v of [src, tone]) {
    v.start(t);
    v.stop(t + duration);
  }
}
function updateAudio() {
  if (!mix || !wind) return;
  if (!Number.isFinite(race.p.speed) || !Number.isFinite(race.p.x)) {
    mix.gain.setTargetAtTime(0, audio.currentTime, 0.016);
    return;
  }
  let t = audio.currentTime,
    boat = track.course?.island && island.boat,
    run = race.sound && race.mode === 'race' && !race.wreck && (!race.foot || race.driven || !!boat);
  mix.gain.setTargetAtTime(race.sound && race.mode === 'race' ? 0.7 : 0, t, 0.016);
  const grinding = run && !boat && race.elapsed - telemetry.grindLast <= 0.1;
  if (grindGain) {
    grindGain.gain.setTargetAtTime(grinding ? clamp(telemetry.grindSpeed / 45, 0.15, 0.85) : 0, t, 0.035);
    grindToneGain.gain.setTargetAtTime(grinding ? 0.055 : 0, t, 0.035);
    grindFilter.frequency.setTargetAtTime(
      1700 + Math.min(1800, telemetry.grindSpeed * 30) + 180 * Math.sin(t * 47),
      t,
      0.025
    );
  }
  const offRoad =
    run && !boat && race.p.grounded
      ? track.course?.island
        ? clamp(roadPenalty(race.p) * 0.9, 0, 1)
        : !track.course?.openGround
          ? clamp((Math.abs(race.p.x) - 5.65) / 0.65, 0, 1)
          : 0
      : 0;
  let skid = run && !boat ? race.p.skid || 0 : 0,
    dirt = offRoad > 0.25;
  let gravel = offRoad * clamp(Math.abs(race.p.speed) / 18, 0, 1);
  gravelGain.gain.setTargetAtTime(gravel * 2.1, t, 0.045);
  gravelCrunchGain.gain.setTargetAtTime(gravel * 2.2, t, 0.06);
  gravelFilter.frequency.setTargetAtTime(38 + Math.min(65, Math.abs(race.p.speed) * 1.1), t, 0.08);
  squeal.frequency.setTargetAtTime((dirt ? 380 : 1050) + skid * 340 + 50 * Math.sin(37 * t), t, 0.023);
  squeal.Q.setTargetAtTime(dirt ? 1.1 : 18, t, 0.035);
  squealGain.gain.setTargetAtTime(skid * (dirt ? 0.035 : 0.84), t, 0.04);
  if (!run) {
    gain.gain.setTargetAtTime(0, t, 0.04);
    wind.gain.setTargetAtTime(0, t, 0.06);
    return;
  }
  if (boat) {
    const sp = Math.abs(boat.speed || 0),
      hz = 34 + Math.min(112, sp * 3.6);
    if (osc.type !== 'sawtooth') osc.type = 'sawtooth';
    rumble.frequency.setTargetAtTime(22 + sp * 1.15, t, 0.04);
    rumbleLevel.gain.setTargetAtTime(0.32 + Math.min(0.28, sp * 0.015), t, 0.05);
    osc.frequency.setTargetAtTime(hz, t, 0.06);
    subMotor.frequency.setTargetAtTime(hz * 0.5, t, 0.06);
    engineFilter.frequency.setTargetAtTime(160 + sp * 14, t, 0.08);
    gain.gain.setTargetAtTime(0.055 + Math.min(0.08, sp * 0.004), t, 0.05);
    wind.gain.setTargetAtTime(Math.min(0.22, sp * 0.0085), t, 0.08);
    return;
  }
  let throttle = Math.abs(race.p.throttle || 0),
    hz = 36 + Math.min(150, Math.abs(race.p.rearOmega || 0) * 1.16) + throttle * 13;
  if (race.driven) {
    const speed = Math.abs(race.p.speed),
      gears = race.driven.style === 4 ? [0, 16, 29, 44, 60, 77] : [0, 11, 20, 30, 42, 55];
    let gear = race.driven.gear || 1;
    if (gear < 5 && speed > gears[gear]) gear++;
    else if (gear > 1 && speed < gears[gear - 1] - 2) gear--;
    race.driven.gear = gear;
    hz = 27 + Math.min(104, (94 * speed) / gears[gear]) + throttle * 7;
  }
  const electric = !race.driven && race.p.build?.electric;
  const wave = electric ? 'sine' : 'sawtooth';
  if (osc.type !== wave) osc.type = wave;
  if (electric) hz = 86 + Math.abs(race.p.rearOmega || 0) * 4.4;
  const idle = clamp(1 - Math.abs(race.p.speed) / 14, 0, 1);
  const pulse = 1 + idle * (0.024 * Math.sin(t * 16) + 0.018 * Math.sin(t * 28.7));
  rumble.frequency.setTargetAtTime((24 + 0.33 * (hz - 36)) * pulse, t, 0.025);
  rumbleLevel.gain.setTargetAtTime(electric ? 0 : 0.24 + 0.24 * idle + 0.16 * throttle, t, 0.04);
  osc.frequency.setTargetAtTime(hz * pulse, t, 0.055);
  subMotor.frequency.setTargetAtTime(hz * 0.501, t, 0.055);
  engineFilter.frequency.setTargetAtTime(140 + hz * 2 + throttle * 430, t, 0.08);
  gain.gain.setTargetAtTime(
    electric ? 0.075 * throttle + 0.024 * (1 - idle) : 0.068 + 0.085 * throttle,
    t,
    0.045
  );
  wind.gain.setTargetAtTime(
    Math.min(
      0.18,
      Math.hypot(race.p.speed, race.p.side) * 0.0016 +
        (race.p.grounded ? Math.abs(race.p.tireSlip || 0) * 0.002 : 0)
    ),
    t,
    0.1
  );
}

window.addEventListener('pointerdown', () => {
  if (race.mode === 'race' && race.sound && (!audio || audio.state !== 'running')) audioInit();
});
window.addEventListener('keydown', () => {
  if (race.mode === 'race' && race.sound && (!audio || audio.state !== 'running')) audioInit();
});

export {
  audio,
  audioInit,
  crashAudio,
  impactBuffers,
  impactGain,
  impactVoice,
  localImpact,
  metal,
  mix,
  noiseBuffer,
  thump,
  updateAudio,
};

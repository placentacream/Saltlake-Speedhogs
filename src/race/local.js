import { selectedBike } from '../garage/builds.js';
import { City } from '../world/city.js';
import { hairStep } from '../render/rider.js';
import { race, track, graphics } from '../state.js';
import { initSuspension, entries } from './rivals.js';
import { mounted, combatControl } from './combat.js';
import { resetHeading, WHEEL_RADIUS } from '../physics/suspension.js';
import { modeDStepGame, modeDPhysics, tyreEffects } from '../physics/chassis.js';
import { debrisStep } from '../physics/wrecks.js';
import { terrain, center, hill } from '../world/terrain.js';
import { clamp, lerp } from '../math.js';
import { gl } from '../render/context.js';
import { render, trackBikeYaw, jumpCameraDelta } from '../render/scene.js';
export let couch = null;
export { startLocal, localFrame };
const lanes = [-3.6, -1.2, 1.2, 3.6],
  paints = ['ff563c', '48caff', 'ffd23c', '66eb99'];
function spawnLocal(slot, at = 0) {
  let p = {
    localRacer: true,
    build: selectedBike(),
    d: at,
    x: lanes[slot.id],
    speed: 0,
    health: 100,
    nitro: 100,
    color: paints[slot.id],
    lean: 0,
    attackTimer: 0,
    attackSide: 0,
  };
  slot.prevBike = null;
  slot.cam = {};
  race.p = slot.p = p;
  initSuspension(p);
  resetHeading();
  p.alt = terrain(at, p.x);
  slot.wreck = race.wreck = null;
  mounted(p, 0);
}
function startLocal() {
  race.physicsVariant = 7;
  race.leanMode = true;
  race.legacyPhysics = false;
  race.physicsCarry = 0;
  race.elapsed = 0;
  race.rivals = [];
  race.traffic = [];
  entries.length = 0;
  const panel = document.getElementById('quad');
  couch = {
    tiles: new Map(),
    slots: [],
    keys: new Set(),
    clock: -3,
    rank: 0,
    frames: [],
    last: 0,
    paused: false,
    meters: Math.min(1500, track.length - 10),
  };
  for (let id = 0; id < 4; id++) {
    const s = { id, view: panel.children[id], input: {}, cam: {}, pad: null };
    couch.slots.push(s);
    spawnLocal(s);
  }
  race.p = couch.slots[0].p;
  document.body.classList.add('local4');
  panel.hidden = false;
}
const localKeys = [
  ['KeyA', 'KeyD', 'ShiftLeft', 'Space', 'KeyS'],
  ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ShiftRight', 'ArrowDown'],
  ['KeyJ', 'KeyL', 'KeyI', 'KeyU', 'KeyK'],
  ['Numpad4', 'Numpad6', 'Numpad8', 'Numpad0', 'Numpad5'],
];
function localKey(ev) {
  if (!couch) return;
  ev.stopImmediatePropagation();
  ev.preventDefault();
  if (ev.type === 'keyup') {
    couch.keys.delete(ev.code);
    return;
  }
  if (ev.repeat) return;
  if (ev.code === 'Escape') {
    location.reload();
    return;
  }
  if (ev.code === 'KeyP') couch.paused = !couch.paused;
  if (ev.code === 'KeyR') {
    startLocal();
    return;
  }
  couch.keys.add(ev.code);
}
window.addEventListener('keydown', localKey, true);
window.addEventListener('keyup', localKey, true);
window.addEventListener('blur', () => {
  if (couch) {
    couch.keys.clear();
    couch.paused = true;
  }
});
function localInput() {
  const pads = Array.from(navigator.getGamepads?.() || []).filter((p) => p?.connected),
    slots = couch.slots;
  for (const s of slots) if (!pads.some((p) => p.index === s.pad)) s.pad = null;
  for (const pad of pads)
    if (!slots.some((s) => s.pad === pad.index)) {
      const s = (pads.length >= 4 ? slots : [slots[1], slots[2], slots[3], slots[0]]).find(
        (x) => x.pad === null
      );
      if (s) s.pad = pad.index;
    }
  for (const s of slots) {
    const p = pads.find((x) => x.index === s.pad),
      k = localKeys[s.id],
      held = (i) => +couch.keys.has(k[i]),
      button = (i) => p?.buttons[i]?.value || 0;
    const axis = (i) => {
      let x = p?.axes[i] || 0;
      return (Math.sign(x) * Math.max(0, Math.abs(x) - 0.1)) / 0.9;
    };
    s.input.turn = clamp(held(1) - held(0) + axis(0) + button(15) - button(14), -1, 1);
    s.input.gas = Math.max(held(2), button(7));
    s.input.brake = Math.max(held(3), button(6));
    s.input.back = held(4) || axis(1);
  }
}
function stepLocal(dt) {
  const c = couch;
  c.clock += dt;
  if (c.clock < 0) return;
  race.elapsed += dt;
  for (const particle of race.particles) {
    particle.life -= dt;
    particle.x += particle.dx * dt;
    particle.y += particle.dy * dt;
    particle.z += particle.dz * dt;
    particle.dy += 0.25 * dt;
  }
  race.particles = race.particles.filter((p) => p.life > 0);
  for (const s of c.slots) {
    const p = (race.p = s.p),
      k = s.input;
    race.wreck = s.wreck;
    if (s.place) continue;
    if (s.wreck) {
      debrisStep(p, dt);
      p.worldX = center(p.d) + p.x;
      if (s.wreck.time > 1.65) spawnLocal(s, s.reset);
      continue;
    }
    let off =
      track.course?.openGround ||
      (track.course?.city && p.alt > hill(p.d) + City.deck - 0.46 && City.platform(p.x, p.d))
        ? 0
        : Math.max(0, Math.abs(p.x) - 5.45);
    const build = p.build,
      air = !p.grounded,
      brake = air ? 0 : k.brake,
      gas = p.wipeout > 0 ? 0 : k.gas,
      turn = k.turn * (build?.agility ?? 1) * (p.wipeout > 0 ? 0.55 : 1);
    p.lifting = k.back > 0.35 && !brake && p.speed > 3;
    p.airPitch = k.back * (build?.agility ?? 1);
    p.weightShift = lerp(
      p.weightShift || 0,
      air ? 0.62 * p.airPitch : p.lifting ? 1 : 0,
      1 - Math.exp(-dt * (air ? 10 : p.lifting ? 23 : 8))
    );
    p.throttle = lerp(p.throttle, gas, 1 - Math.exp(-dt * (gas ? 11 : 24)));
    p.brakePressure = lerp(p.brakePressure, brake, 1 - Math.exp(-dt * (brake ? 16 : 28)));
    let drive =
      gas && !brake
        ? 13.5 *
          p.throttle *
          Math.max(0, 1 - ((p.rearOmega * WHEEL_RADIUS) / (68 * (build?.gearing ?? 1))) ** 2) *
          (build?.drive ?? 1)
        : 0;
    const before = p.d;
    s.reset = Math.max(0, p.d - 4);
    modeDStepGame(
      p,
      dt,
      drive,
      air || p.brakePressure <= 0.02 ? 0 : p.brakePressure * (build?.brake ?? 1),
      Math.max(0.72, 1 - off * 0.15) * (build?.grip ?? 1),
      0.6 +
        0.00205 * p.speed * p.speed +
        Math.min(1, off) * (0.45 + p.speed * 0.065 + 0.0015 * p.speed * p.speed) +
        (p.wipeout > 0 ? 14 : 0),
      turn * combatControl(p, turn)
    );
    s.wreck = race.wreck;
    tyreEffects(dt);
    if (s.wreck) continue;
    if (!Number.isFinite(p.d) || p.d < -10 || Math.abs(p.x) > 28 || p.alt < terrain(p.d, p.x) - 4) {
      spawnLocal(s, s.reset);
      continue;
    }
    if (p.d >= c.meters) {
      s.time = c.clock - dt * clamp((p.d - c.meters) / Math.max(0.0001, p.d - before), 0, 1);
      (c.crossed ??= []).push(s);
      p.speed = 0;
    }
  }
  if (c.crossed?.length) {
    for (const s of c.crossed.sort((a, b) => a.time - b.time)) s.place = ++c.rank;
    c.crossed.length = 0;
  }
  // Equal mass normal impulses between bikes in the shared world.
  for (let i = 0; i < 4; i++)
    for (let j = i + 1; j < 4; j++) {
      const a = c.slots[i],
        b = c.slots[j];
      if (a.wreck || b.wreck || a.place || b.place) continue;
      const x = a.p,
        y = b.p,
        dx = y.worldX - x.worldX,
        dz = y.d - x.d,
        len = Math.hypot(dx, dz);
      if (len >= 1.2 || len < 0.0001 || Math.abs(x.alt - y.alt) > 1) continue;
      const nx = dx / len,
        nz = dz / len,
        along = (p) =>
          p.speed * (nx * Math.sin(p.heading) + nz * Math.cos(p.heading)) +
          p.side * (nx * Math.cos(p.heading) - nz * Math.sin(p.heading));
      const impulse = 0.54 * Math.max(0, along(x) - along(y));
      for (const p of [x, y]) {
        const sign = p === x ? -1 : 1,
          si = Math.sin(p.heading),
          co = Math.cos(p.heading);
        p.speed += sign * impulse * (nx * si + nz * co);
        p.side += sign * impulse * (nx * co - nz * si);
        p.worldX += sign * nx * (1.2 - len) * 0.5;
        p.d += sign * nz * (1.2 - len) * 0.5;
        p.x = p.worldX - center(p.d);
      }
    }
}
const localFields = ['worldX', 'd', 'alt', 'lean', 'pitch', 'heading', 'frontTravel', 'rearTravel', 'steer'];
function stepSplitRider(bike, dt) {
  mounted(bike, dt);
  if (bike.body) hairStep(bike.body, dt);
}
// Interpolate the hair with the rider and restore its simulation state after rendering.
function splitHair(slot, phase, alpha) {
  const hair = slot.p.body?.hair;
  if (!hair) return;
  for (const strand of hair) {
    const root = strand[0];
    if (phase === 0) {
      root.last ??= [0, 0, 0];
      for (let k = 0; k < 3; k++) root.last[k] = root.pos[k];
      continue;
    }
    for (const point of strand) {
      if (!point.last) continue;
      if (phase === 1) {
        point.splitLive ??= [0, 0, 0];
        for (let k = 0; k < 3; k++) {
          point.splitLive[k] = point.pos[k];
          point.pos[k] = lerp(point.last[k], point.pos[k], alpha);
        }
      } else if (point.splitLive) {
        for (let k = 0; k < 3; k++) point.pos[k] = point.splitLive[k];
      }
    }
  }
}
function rememberLocal(s) {
  const p = s.p;
  if (s.wreck || s.place) {
    s.prevBike = null;
    return;
  }
  splitHair(s, 0);
  s.prevBike = p;
  s.old ??= {};
  s.live ??= {};
  for (const k of localFields) s.old[k] = p[k];
  const points = p.body?.doll?.points || [];
  s.prevPos ??= [];
  s.realPos ??= [];
  for (let i = 0; i < points.length; i++) {
    const v = (s.prevPos[i] ??= []);
    s.realPos[i] ??= [];
    for (let j = 0; j < 3; j++) v[j] = points[i].pos[j];
  }
}
function blendLocal(s, t) {
  const p = s.p;
  if (s.prevBike !== p || s.wreck || s.place) return;
  s.blended = true;
  splitHair(s, 1, t);
  for (const k of localFields) {
    s.live[k] = p[k];
    let delta = p[k] - s.old[k];
    if (k === 'heading' || k === 'pitch' || k === 'lean') delta = modeDPhysics.wrap(delta);
    if (Number.isFinite(delta)) p[k] = s.old[k] + t * delta;
  }
  s.live.x = p.x;
  p.x = p.worldX - center(p.d);
  const points = p.body?.doll?.points || [];
  s.blendedCount = Math.min(points.length, s.prevPos.length);
  for (let i = 0; i < s.blendedCount; i++)
    for (let j = 0; j < 3; j++) {
      const v = points[i].pos;
      s.realPos[i][j] = v[j];
      v[j] = lerp(s.prevPos[i][j], v[j], t);
    }
}
function restoreLocal(s) {
  if (!s.blended) return;
  s.blended = false;
  splitHair(s, 2);
  Object.assign(s.p, s.live);
  for (let i = 0; i < s.blendedCount; i++)
    for (let j = 0; j < 3; j++) s.p.body.doll.points[i].pos[j] = s.realPos[i][j];
}
function localFrame(now) {
  const c = couch,
    delta = c.last ? now - c.last : 0;
  c.last = now;
  localInput();
  if (!c.paused) {
    race.physicsCarry += Math.min(0.05, delta / 1000);
    while (race.physicsCarry + 1e-9 >= 1 / 120) {
      for (const slot of c.slots) rememberLocal(slot);
      stepLocal(1 / 120);
      if (c.clock >= 0)
        for (const slot of c.slots) {
          race.p = slot.p;
          race.wreck = slot.wreck;
          if (!slot.wreck && !slot.place) stepSplitRider(slot.p, 1 / 120);
        }
      race.physicsCarry -= 1 / 120;
    }
  }
  const first = c.slots[0],
    shadow = graphics.shadow;
  graphics.splitViews = c.slots;
  graphics.roadSwept = false;
  try {
    for (const s of c.slots) blendLocal(s, Math.max(0, race.physicsCarry * 120));
    for (const s of c.slots) {
      const p = (race.p = s.p);
      race.wreck = s.wreck;
      const dt = c.paused ? 0 : Math.min(0.05, delta / 1000);
      if (dt && !s.wreck) trackBikeYaw(p, dt);
      const x = p.worldX,
        z = p.d,
        si = Math.sin(p.camera),
        co = Math.cos(p.camera);
      const y = (s.cam.y = lerp(
        (s.cam.y ?? p.alt) + jumpCameraDelta(s.cam, p, !s.wreck),
        p.alt,
        1 - Math.exp(-dt * 10)
      ));
      const view = {
        slot: s.id,
        d: z,
        x,
        baseY: y,
        reverseView: false,
        dir: si,
        forward: co,
        eye: [
          x - 7 * si,
          Math.max(y + 3.1, terrain(z - 7 * co, x - 7 * si - center(z - 7 * co)) + 1.2),
          -z + 7 * co,
        ],
        target: [x + 5 * si, y + 1, -z - 5 * co],
        fov: 65,
      };
      view.riders = c.slots;
      render(dt, view);
    }
  } finally {
    graphics.splitViews = null;
    for (const slot of c.slots) restoreLocal(slot);
    gl.disable(gl.SCISSOR_TEST);
    graphics.shadow = shadow;
    race.p = first.p;
    race.wreck = first.wreck;
  }
  race.frame++;
  if (delta > 0 && !c.paused) {
    c.frames.push(delta);
    if (c.frames.length > 120) c.frames.shift();
  }
  if (race.frame % 6 === 1 || !c.stats) {
    const sorted = c.frames.slice().sort((a, b) => a - b);
    c.stats =
      Math.round((1000 * sorted.length) / (sorted.reduce((a, b) => a + b, 0) || 1)) +
      ' FPS · P95 ' +
      Math.round(sorted[Math.floor(sorted.length * 0.95)] || 0) +
      ' ms';
  }
  for (const s of c.slots) {
    const status = c.paused
      ? 'PAUSED · P TO RESUME'
      : s.place
        ? '#' + s.place + ' FINISH · ' + s.time.toFixed(2) + ' s'
        : c.clock < 0
          ? 'READY  ' + Math.ceil(-c.clock)
          : s.wreck
            ? 'REMOUNTING'
            : Math.round(Math.hypot(s.p.speed, s.p.side) * 3.6) +
              ' km/h   ·   ' +
              Math.max(0, Math.ceil(c.meters - s.p.d)) +
              ' m left';
    const msg =
      'P' +
      (s.id + 1) +
      '   ' +
      status +
      '\n' +
      (s.pad !== null
        ? 'PAD ' + (s.pad + 1) + ' · RT / LT · LEFT STICK'
        : ['A D · L SHIFT · SPACE', '← → · ↑ · R SHIFT', 'J L · I · U', 'NUM 4 6 · 8 · 0'][s.id]);
    if (s.msg !== msg) s.view.textContent = s.msg = msg;
  }
  if (c.lastStats !== c.stats) {
    document.getElementById('quadBar').textContent = c.stats + '    P Pause   R Restart   Esc Menu';
    c.lastStats = c.stats;
  }
}

import { cross, dot, lerp, model, mul, norm } from '../math.js';
import { controller, race } from '../state.js';
import { held, steering } from './core.js';

// Some events fly, float or ride upside down. They work out where the bike is
// and which way it points, and these put it there.
export const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
export const ease = (rate, dt) => 1 - Math.exp(-dt * rate);
export const mix = (a, b, u) => a.map((v, i) => lerp(v, b[i], u));
export const along = (p, d, k) => p.map((v, i) => v + d[i] * k);
export const facing = (yaw, pitch = 0) => [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];
// Up for something pointing along f, tipped over to its right by bank.
export function upFor(f, bank = 0, up = [0, 1, 0]) {
  const r = norm(cross(f, up)),
    u = cross(r, f);
  return u.map((v, i) => v * Math.cos(bank) + r[i] * Math.sin(bank));
}
export function frame(at, f, up, size = 1) {
  const r = norm(cross(f, up)),
    u = cross(r, f);
  return new Float32Array([
    r[0] * size, r[1] * size, r[2] * size, 0,
    u[0] * size, u[1] * size, u[2] * size, 0,
    -f[0] * size, -f[1] * size, -f[2] * size, 0,
    at[0], at[1], at[2], 1,
  ]);
}
export const pitching = () =>
  (__TEST__ && window.wildPitch) ||
  controller.padPitch || Number(held('s', 'arrowdown')) - Number(held('w', 'arrowup'));
export const firing = (w) => held('j', 'k') || w.pointer;
export { steering };

// at is in world coordinates, where forward along the road is -z.
export function carry(at, f, up, speed) {
  const p = race.p;
  race.wild.pose = { at, f, up };
  Object.assign(p, {
    worldX: at[0],
    x: at[0],
    alt: at[1],
    d: -at[2],
    heading: 0,
    camera: 0,
    speed,
    side: 0,
    vy: 0,
    pitch: 0,
    pitchRate: 0,
    lean: 0,
    leanV: 0,
    spinRate: 0,
    grounded: false,
    airtime: 0,
    health: 100,
    frontOmega: speed / 0.43,
    rearOmega: speed / 0.43,
    chase: null,
  });
}
// Turn the drawn bike and rider to match, about the point where the tyres meet
// the ground. Call this from the event's camera.
export function settle(size = 1) {
  const p = race.p,
    { at, f, up } = race.wild.pose;
  race.wild.giant = mul(frame(at, f, up, size), model(-p.worldX, -p.alt, p.d));
}
export const bikeFrame = () => {
  const { at, f, up } = race.wild.pose;
  return frame(at, f, up);
};
// Follow behind. The view turns after the bike does, and quickly enough that a
// turn is seen the moment it starts.
export function follow(shot, dt, { back = 8, high = 3, ahead = 8, look = 1.6, rate = 9, fov = 68, up = null }) {
  const w = race.wild,
    { at, f, up: top } = w.pose,
    want = up || top;
  const v = (w.view ??= { f: f.slice(), up: want.slice() });
  v.f = norm(mix(v.f, f, ease(rate, dt)));
  v.up = norm(mix(v.up, want, ease(rate, dt)));
  const u = norm(v.up.map((x, i) => x - v.f[i] * dot(v.up, v.f)));
  settle(w.size || 1);
  return {
    ...shot,
    x: at[0],
    d: -at[2],
    baseY: at[1],
    eye: along(along(at, v.f, -back), u, high),
    target: along(along(at, v.f, ahead), u, look),
    up: u,
    fov,
  };
}
// The same numbers every time, so a place looks the same on every visit.
export function dice(seed) {
  let s = seed;
  return (from = 0, to = 1) => {
    s = (s * 16807) % 2147483647;
    return from + ((s - 1) / 2147483646) * (to - from);
  };
}

// A bike on a course that runs away from the start. It goes by itself; gas,
// nitro and the brake change how fast. ground(x, d) is the height underneath.
export function drive(s, dt, { cruise, half, turn = 0.62, ground = () => 0, gravity = 27 }) {
  const p = race.p,
    want = held(' ') ? cruise * 0.5 : cruise * ((held('shift') ? 1.18 : 1) + (race.boosting ? 0.42 : 0));
  s.v += (want - s.v) * ease(s.v > want ? 1.6 : 1.1, dt);
  s.yaw += (steering() * turn - s.yaw) * ease(13, dt);
  const before = ground(s.x, s.d);
  s.x += Math.sin(s.yaw) * s.v * dt + (s.push || 0) * dt;
  s.push = (s.push || 0) * Math.exp(-dt * 5);
  s.d += Math.cos(s.yaw) * s.v * dt;
  if (Math.abs(s.x) > half) {
    s.x = Math.sign(s.x) * half;
    s.push = 0;
  }
  const under = ground(s.x, s.d);
  s.vy -= gravity * dt;
  s.y += s.vy * dt;
  s.air = s.y > under + 0.05;
  if (!s.air) {
    // Leaving the top of a ramp keeps the climb.
    const climb = (under - before) / dt;
    s.landed = s.vy < -9;
    s.y = under;
    s.vy = Math.min(19, Math.max(-2, Math.abs(climb) < 60 ? climb : 0));
  } else s.landed = false;
  const pitch = Math.atan2(s.vy, Math.max(12, s.v)) * (s.air ? 0.6 : 1);
  s.tilt = (s.tilt || 0) + (pitch - (s.tilt || 0)) * ease(14, dt);
  s.spin = (s.spin || 0) * Math.exp(-dt * 2.4);
  const f = facing(s.yaw, s.tilt);
  carry([s.x, s.y, -s.d], f, upFor(f, s.yaw * 0.95 + s.spin), s.v);
  p.steer = s.yaw * 0.3;
}
export const near = (s, o, r, high = 3) => Math.hypot(s.x - o.x, s.d - o.d) < r && s.y < (o.y || 0) + high;

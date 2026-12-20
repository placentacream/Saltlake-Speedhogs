import { race } from '../state.js';
import { clamp, lerp } from '../math.js';
import { center, hill, yaw } from '../world/terrain.js';
import { initSuspension } from '../race/rivals.js';
import { dynamics, resetHeading, WHEEL_RADIUS } from '../physics/suspension.js';
import { selectCourse } from '../race/courses.js';
import { fresh } from '../race/session.js';
import { followLane } from '../race/simulation.js';
import { mounted } from '../race/combat.js';
import { hairStep } from '../render/rider.js';
import { render } from '../render/scene.js';

// Rolling starts leave room on both sides of the pack for the camera.
// Each cut runs on a closed stretch of a stock course, using the actual
// rider AI, tyre forces, suspension, rider poses and game renderer.
const shots = [
  { name: 'chase', route: 'city', start: 22, speed: 31, seconds: 5, rate: 0.54 },
  { name: 'bend', route: 'hills', start: 336, speed: 31, seconds: 5.6, rate: 0.7 },
  { name: 'front', route: 'city', start: 182, speed: 30, seconds: 4.5, rate: 0.55 },
  // This crest bends left under the jump. Leave landing room for bikes
  // on the outside, which keep travelling straight while airborne.
  {
    name: 'jump',
    route: 'hills',
    start: 214,
    speed: 36,
    seconds: 5,
    rate: 0.36,
    lanes: [0, -2.1, 1.65, -0.25, -3.75, 2],
  },
  { name: 'aerial', route: 'city', start: 316, speed: 33, seconds: 4.6, rate: 0.66 },
  { name: 'pass', route: 'hills', start: 640, speed: 28, seconds: 5.2, rate: 0.65 },
];
const defaultLanes = [0, -2.1, 2.3, -0.25, -3.75, 3.86];
const gaps = [0, 3.9, 7.3, 11.5, 15, 19];
let scene,
  lanes,
  cast,
  index = 0,
  age = 0,
  simTime = 0;

function roll(id) {
  index = id % shots.length;
  scene = shots[index];
  lanes = scene.lanes ?? defaultLanes;
  age = simTime = 0;
  race.mode = 'demo';
  selectCourse(scene.route);
  fresh({ demo: true });
  // No civilian encounters or weapons during the title sequence.
  race.traffic = [];
  cast = [race.p, ...race.rivals];
  const reverse = scene.name === 'front' || scene.name === 'pass';
  for (let i = 0; i < cast.length; i++) {
    const rider = cast[i];
    rider.d = scene.start + gaps[i] * (reverse ? -1 : 1);
    rider.x = lanes[i];
    initSuspension(rider);
    if (!i) resetHeading();
    rider.heading = -yaw(rider.d);
    rider.speed = scene.speed;
    rider.frontOmega = rider.rearOmega = rider.speed / WHEEL_RADIUS;
    rider.worldX = center(rider.d) + rider.x;
    mounted(rider, 0);
  }
}

function advance(dt) {
  simTime += dt;
  race.elapsed = simTime;
  for (let i = 0; i < cast.length; i++) {
    const r = cast[i],
      d = r.d,
      v = r.speed;
    const lane = lanes[i] + 0.62 * Math.sin(1.64 * simTime + i * 0.93);
    const pace = scene.speed + Math.sin(i * 3.5 + simTime) * 1.44;
    followLane(r, lane, pace, dt);
    dynamics(r, dt, d, v);
    mounted(r, dt);
    if (i < 2 && r.body) hairStep(r.body, dt);
  }
}

function camera() {
  const r = race.p,
    d = r.d,
    x = center(d) + r.x,
    baseY = hill(d);
  const u = clamp(age / scene.seconds, 0, 1),
    ease = u * u * (3 - 2 * u);
  const theta = -yaw(d),
    dir = Math.sin(theta),
    forward = Math.cos(theta);
  const point = (dx, dy, ahead) => [
    x + forward * dx + dir * ahead,
    r.alt + dy,
    -d + dir * dx - forward * ahead,
  ];
  let eye, target, fov;
  switch (scene.name) {
    case 'chase':
      eye = point(lerp(-1.68, 0.7, ease), lerp(0.72, 1.88, ease), -4.15 - ease * 1.1);
      target = point(0, 1.04, 1.4);
      fov = 47;
      break;
    case 'bend':
      eye = point(lerp(1.4, 3.7, ease), lerp(3.76, 1.36, ease), -5.6 + ease * 4.7);
      target = point(0, 1.16, 0.25);
      fov = 42;
      break;
    case 'front':
      eye = point(-1.48 + ease * 2.23, 0.91 + ease * 0.48, 4.33);
      target = point(0, 1.03, -0.42);
      fov = 37;
      break;
    case 'jump':
      eye = point(-4.45, 0.77 + ease * 0.47, lerp(2.98, -2.92, ease));
      target = point(0, 1.04, 0);
      fov = 42;
      break;
    case 'aerial':
      eye = point(-3.6 + ease * 6.3, 10.7 - ease * 6.8, -9);
      target = point(0, 1.18, 5.1);
      fov = 45;
      break;
    case 'pass':
      eye = point(4.95, lerp(1.05, 2.5, ease), lerp(10, -4, ease));
      target = point(0, 1.0, 0);
      fov = lerp(22, 41, ease);
      break;
  }
  eye[1] = Math.max(eye[1], hill(-eye[2]) + 0.38);
  const portrait = innerHeight >= innerWidth;
  return {
    d,
    x,
    baseY,
    eye,
    target,
    dir,
    forward,
    reverseView: eye[2] < target[2],
    fov: portrait ? Math.max(fov, 65) : fov,
    offset: portrait ? 0 : 0.39,
    heightOffset: portrait ? 0.1 : -0.035,
  };
}
function step(dt) {
  if (!scene || race.mode !== 'demo') roll(0);
  if (age + dt >= scene.seconds) {
    dt = age + dt - scene.seconds;
    roll(index + 1);
  }
  age += dt;
  while (simTime + 1 / 120 <= age * scene.rate) advance(1 / 120);
  return camera();
}
export function playDemo(dt, scale = 1) {
  render(dt, { ...step(dt), scale });
  return scene.name;
}
export const demoTest = __TEST__ ? { shots, roll, step } : null;

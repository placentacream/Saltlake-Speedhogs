import { race, track } from '../state.js';
import { diag, physicsBreakdown } from '../physics/metrics.js';
import { passedPart, passedWreck } from '../physics/wrecks.js';
import { loose } from '../physics/bodywork.js';
import { stepHaulage } from './haulage.js';
import { solidCar } from '../physics/contact.js';
import { carStep } from '../physics/car.js';
import { bikeCar, bodyCar, carPair } from '../physics/collisions.js';
import { fragmentStep, wakePile } from '../physics/fragments.js';
import { replaceRacers } from './rivals.js';
import { originalCourse } from '../world/terrain.js';

// Sort a scratch list rather than reordering traffic (used for AI lane choice).
const contactCars = [];
function trafficStep(...args) {
  const t = performance.now();
  try {
    return trafficStepProfiled(...args);
  } finally {
    physicsBreakdown.trafficStep = (physicsBreakdown.trafficStep || 0) + performance.now() - t;
    diag.calls.trafficStep = (diag.calls.trafficStep || 0) + 1;
  }
}
// A broad phase before allocating tyre and frame samples. Empty roads
// need no chassis collision work, regardless of total island size.
function islandContacts() {
  if (!track.course?.island) return false;
  const bikes = [race.p, ...race.rivals];
  for (let i = 0; i < bikes.length; i++) {
    const a = bikes[i];
    if (a.debris || track.course.roadside(a.x, a.d, null, 2)) return true;
    for (let j = 0; j < i; j++) {
      const b = bikes[j];
      if (Math.abs(a.d - b.d) < 3.4 && Math.abs(a.x - b.x) < 3.4) return true;
    }
  }
  return false;
}
function trafficStepProfiled(dt) {
  if (loose.debris.length) {
    let n = 0;
    for (const q of loose.debris) {
      if (!passedPart(q)) loose.debris[n++] = q;
      else wakePile(q);
    }
    loose.debris.length = n;
  }
  replaceRacers(dt);
  for (let i = race.rivals.length - 1; i >= 0; i--) if (passedWreck(race.rivals[i])) race.rivals.splice(i, 1);
  contactCars.length = 0;
  for (const car of race.traffic) {
    if (car.sleepCrossing) continue;
    // Sleeping parked cars are still collision targets, including for explosions.
    if (!car.parked || car.VX || car.v || car.spin || car.tumble || car.shell?.time > 0 || car.mounts) {
      carStep(car, dt);
      solidCar(car);
    }
    contactCars.push(car);
  }
  if (track.course === originalCourse) stepHaulage(dt);
  contactCars.sort((a, b) => a.d - b.d);
  if (
    loose.debris.length ||
    islandContacts() ||
    track.course?.city ||
    track.course?.physicsTest ||
    (!track.course?.emerald && !track.course?.jungle && race.p.alt > 2.5 && Math.abs(race.p.x - 8) < 4)
  )
    fragmentStep(dt);
  for (let i = 0; i < contactCars.length; i++) {
    const car = contactCars[i];
    for (let j = i + 1; j < contactCars.length; j++) {
      const other = contactCars[j];
      if (other.d - car.d > 5) break;
      if (Math.abs(other.X - car.X) < 4.6) carPair(car, other);
    }
    if (!race.foot && Math.abs(race.p.d - car.d) < 6) {
      bikeCar(car);
      if (!race.wreck && race.p.body && race.p.vaulted !== car) bodyCar(race.p.body, car, race.p);
    }
    for (let r of race.rivals) if (!r.dead && r.body && Math.abs(r.d - car.d) < 5) bodyCar(r.body, car, r);
  }
}

export { contactCars, trafficStep };

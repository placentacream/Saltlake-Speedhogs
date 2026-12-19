import { race } from '../state.js';
import { cleanupDistance, passedWreck } from '../physics/wrecks.js';
import { loose } from '../physics/bodywork.js';
import { solidCar } from '../physics/contact.js';
import { carStep } from '../physics/car.js';
import { bikeCar, bodyCar, carPair } from '../physics/collisions.js';
import { fragmentStep, wakePile } from '../physics/fragments.js';
import { replaceRacers } from './rivals.js';

function trafficStep(dt) {
  if (loose.debris.length) {
    let n = 0;
    for (const q of loose.debris) {
      if (q.z + race.p.d <= cleanupDistance) loose.debris[n++] = q;
      else wakePile(q);
    }
    loose.debris.length = n;
  }
  replaceRacers(dt);
  for (let i = race.rivals.length - 1; i >= 0; i--) if (passedWreck(race.rivals[i])) race.rivals.splice(i, 1);
  for (let t of race.traffic) {
    carStep(t, dt);
    solidCar(t);
  }
  fragmentStep(dt);
  for (let i = 0; i < race.traffic.length; i++) {
    for (let j = i + 1; j < race.traffic.length; j++) carPair(race.traffic[i], race.traffic[j]);
    let car = race.traffic[i];
    if (!race.foot) bikeCar(car);
    if (!race.wreck && race.p.body && race.p.vaulted !== car) bodyCar(race.p.body, car, race.p);
    for (let r of race.rivals) if (!r.dead && r.body && Math.abs(r.d - car.d) < 5) bodyCar(r.body, car, r);
  }
}
// The car stays in traffic, so it retains its wheels, dents and collision body.
// Keep the parked bike separate from the active race and camera coordinates.

export { trafficStep };

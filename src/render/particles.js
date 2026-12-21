import { center, hill } from '../world/terrain.js';
import { race } from '../state.js';

function emitParticles(r, count, sparks) {
  for (let i = 0; i < count; i++) {
    if (race.particles.length > 110) race.particles.shift();
    let life = sparks ? 0.2 + Math.random() * 0.32 : 0.32 + Math.random() * 0.45;
    race.particles.push({
      x: center(r.d) + r.x + (Math.random() - 0.5) * 0.42,
      y: hill(r.d) + 0.18,
      z: -r.d + 0.9,
      dx: (Math.random() - 0.5) * (sparks ? 10 : 4) + (r.vx || 0) * 0.5,
      dy: (sparks ? 2.5 : 1.0) + Math.random() * 2.8,
      dz: 2 + Math.random() * (sparks ? 13 : 5) - r.speed * 0.22,
      life,
      max: life,
      sparks,
      size: sparks ? 0.045 + Math.random() * 0.035 : 0.1 + Math.random() * 0.11,
    });
  }
}

export { emitParticles };

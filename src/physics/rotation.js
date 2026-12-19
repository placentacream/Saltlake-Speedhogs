import { clamp } from '../math.js';

export const wrapAngle = (angle) => Math.atan2(Math.sin(angle), Math.cos(angle));

// These are the original race controls. Both modes apply rider torque and
// damping to angular velocity, then integrate that velocity every physics step.
export function airYawRate(rate, command, contact, dt) {
  return rate + dt * (1 - contact) * clamp(command * 34 - 5.2 * rate, -34, 34);
}

export function pitchStep(bike, dt, torque, free) {
  const command = bike.airPitch || 0;
  torque += 134 * (free * command * 34 - (0.45 + free * 4.8) * bike.pitchRate);
  bike.pitchRate += (torque / 134) * dt + (bike.rotorKick || 0) * free;
  bike.pitch = wrapAngle(bike.pitch + bike.pitchRate * dt);
}

import { wrapAngle } from '../physics/rotation.js';

const fullTurn = 2 * Math.PI;
function axis(angle) {
  return { previous: angle, degrees: 0, remainder: 0, positive: 0, negative: 0 };
}

export function startTricks(bike) {
  return {
    pitch: axis(bike.pitch),
    yaw: axis(bike.heading),
    hands: 0,
    extended: false,
    count: 0,
  };
}

// Read angles, never inputs. Signed travel unwinds partial turns on reversal.
// Commit each full revolution once, even across the +/- pi discontinuity.
function observe(axis, angle) {
  const delta = wrapAngle(angle - axis.previous);
  axis.previous = angle;
  axis.remainder += delta;
  axis.degrees += delta * (180 / Math.PI);
  if (Math.abs(axis.remainder) < fullTurn - 1e-8) return;
  const direction = Math.sign(axis.remainder);
  axis.remainder -= direction * fullTurn;
  if (direction > 0) axis.positive++;
  else axis.negative++;
}

export function observeTricks(tricks, bike) {
  observe(tricks.pitch, bike.pitch);
  observe(tricks.yaw, bike.heading);
  if (!tricks.extended && bike.noHands > 0.92) {
    tricks.extended = true;
    tricks.hands++;
  }
  if (bike.noHands < 0.08) tricks.extended = false;
  const { pitch, yaw, hands } = tricks;
  tricks.count = pitch.positive + pitch.negative + yaw.positive + yaw.negative + hands;
}

export function trickReadout(tricks) {
  // Use the same numerical tolerance as the revolution counter at 360°.
  const degrees = (angle) => Math.sign(angle) * Math.floor(Math.abs(angle) + (1e-8 * 180) / Math.PI);
  const pitch = degrees(tricks.pitch.degrees);
  const yaw = degrees(tricks.yaw.degrees);
  const moves = [];
  if (Math.abs(pitch) > 3) moves.push((pitch > 0 ? 'Back ' : 'Front ') + Math.abs(pitch) + '°');
  if (Math.abs(yaw) > 3) moves.push((yaw > 0 ? 'Right ' : 'Left ') + Math.abs(yaw) + '°');
  if (tricks.extended) moves.push('No-hander');
  return moves.join(' + ') || 'Airborne';
}

export function trickSummary({ pitch, yaw, hands }) {
  const counts = [
    [pitch.positive, 'backflip'],
    [pitch.negative, 'front flip'],
    [yaw.positive, 'right spin'],
    [yaw.negative, 'left spin'],
    [hands, 'no-hander'],
  ];
  return counts
    .filter(([n]) => n)
    .map(([n, name]) => n + ' ' + name + (n === 1 ? '' : 's'))
    .join(' · ');
}

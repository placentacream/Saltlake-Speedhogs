const wrapAngle = (value) => Math.atan2(Math.sin(value), Math.cos(value));

const fullTurn = 2 * Math.PI;
function axis(angle) {
  return { previous: angle, degrees: 0, remainder: 0, positive: 0, negative: 0 };
}

export function startTricks(bike) {
  return {
    pitch: axis(bike.pitch),
    yaw: axis(bike.heading),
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
  const { pitch, yaw } = tricks;
  tricks.count = pitch.positive + pitch.negative + yaw.positive + yaw.negative;
}

export function trickReadout(tricks) {
  // Use the same numerical tolerance as the revolution counter at 360°.
  const degrees = (angle) => Math.sign(angle) * Math.floor(Math.abs(angle) + (1e-8 * 180) / Math.PI);
  const pitch = degrees(tricks.pitch.degrees);
  const yaw = degrees(tricks.yaw.degrees);
  const moves = [];
  if (Math.abs(pitch) > 10) moves.push((pitch > 0 ? 'Back ' : 'Front ') + Math.abs(pitch) + '°');
  if (Math.abs(yaw) > 10) moves.push((yaw > 0 ? 'Right ' : 'Left ') + Math.abs(yaw) + '°');
  return moves.join(' + ') || 'Airborne';
}

export function trickSummary({ pitch, yaw }) {
  const counts = [
    [pitch.positive, 'backflip'],
    [pitch.negative, 'front flip'],
    [yaw.positive, 'right spin'],
    [yaw.negative, 'left spin'],
  ];
  return counts
    .filter(([n]) => n)
    .map(([n, name]) => n + ' ' + name + (n === 1 ? '' : 's'))
    .join(' · ');
}

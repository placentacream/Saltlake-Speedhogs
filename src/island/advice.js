// Predict one upcoming hazard from the surveyed road. Tight bends
// and jump crests share the same estimate, v² = acceleration / curvature.
// The rider still chooses whether to slow down, turn or take the jump.
export function roadAdvice(line, speed, grip = 1) {
  if (speed < 14) return null;
  const deceleration = 8.5 * grip;
  const reaction = 0.65 * speed;
  const range = Math.min(180, (speed * speed) / (2 * deceleration) + reaction);
  let distance = 0;
  for (let i = 1; i + 1 < line.length; i++) {
    const a = line[i - 1],
      b = line[i],
      c = line[i + 1];
    const x1 = b[0] - a[0],
      d1 = b[1] - a[1];
    const x2 = c[0] - b[0],
      d2 = c[1] - b[1];
    const l1 = Math.hypot(x1, d1),
      l2 = Math.hypot(x2, d2);
    distance += l1;
    if (distance > range) break;
    if (l1 < 1 || l2 < 1 || distance < 5) continue;
    const bend = Math.atan2(d1 * x2 - x1 * d2, x1 * x2 + d1 * d2);
    const fall = Math.atan2(b[2] - a[2], l1) - Math.atan2(c[2] - b[2], l2);
    const span = (l1 + l2) / 2;
    const turn = Math.abs(bend) / span;
    const crest = fall / span;
    if (turn < 0.012 && crest < 0.016) continue;
    const target = Math.max(11, Math.sqrt(Math.min(deceleration / turn, 12 / Math.max(0, crest))));
    if (speed < target + 2.5 || distance > reaction + (speed * speed - target * target) / (2 * deceleration))
      continue;
    const hazard = crest / 12 > turn / deceleration ? 'Crest' : bend < 0 ? 'Left' : 'Right';
    return { hazard, distance: Math.round(distance / 5) * 5 };
  }
  return null;
}

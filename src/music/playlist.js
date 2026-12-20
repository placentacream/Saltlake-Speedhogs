// Deal every track once, excluding the previous song only for the first draw.
// Choosing from the remaining tracks avoids retries, even with a constant RNG.
export function shuffled(tracks, previous, random = Math.random) {
  const remaining = tracks.slice();
  const order = [];
  if (remaining.length > 1 && remaining.includes(previous)) {
    remaining.splice(remaining.indexOf(previous), 1);
    order.push(remaining.splice(Math.floor(random() * remaining.length), 1)[0]);
    remaining.push(previous);
  }
  while (remaining.length) {
    order.push(remaining.splice(Math.floor(random() * remaining.length), 1)[0]);
  }
  return order;
}

// Sample the slope along the bike's heading over a one-metre baseline.
export function gradeAlong(p, heightAt) {
  const a = Math.sin(p.heading) * 0.5,
    b = Math.cos(p.heading) * 0.5;
  return heightAt(p.worldX + a, p.d + b) - heightAt(p.worldX - a, p.d - b);
}

// A steep road can point both wheels uphill. Only count a raised front
// wheel while the rear is carrying the bike and the nose clears the slope.
export function isWheelie(p, heightAt) {
  return (
    p.grounded &&
    p.rearLoad > 0 &&
    p.frontLoad < 10 &&
    p.pitch - Math.atan(gradeAlong(p, heightAt)) > 0.14
  );
}

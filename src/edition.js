// Injected by the bundler. Both original courses keep their own colours.
export const edition = __EDITION__;

// Generate the highlight and shadow tones for the rider's clothing atlas.
export function shade(hex, factor) {
  return hex
    .match(/../g)
    .map((pair) =>
      Math.min(255, Math.round(parseInt(pair, 16) * factor))
        .toString(16)
        .padStart(2, '0')
    )
    .join('');
}
export function fabric(hex, fallback) {
  return hex ? [1.32, 1, 0.64].map((factor) => '#' + shade(hex, factor)) : fallback;
}

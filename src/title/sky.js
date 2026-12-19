// Paint a wide Wasatch skyline once. The camera samples a moving window
// across it, with the horizon matched to the perspective of the road.
export function skyline() {
  const w = 4096,
    h = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const c = canvas.getContext('2d');
  let seed = 743;
  const rand = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  function polygon(points, fill) {
    c.beginPath();
    for (const [x, y] of points) c.lineTo(x, y);
    c.closePath();
    c.fillStyle = fill;
    c.fill();
  }
  function gradient(top, bottom, colors) {
    const g = c.createLinearGradient(0, top, 0, bottom);
    colors.forEach(([a, v]) => g.addColorStop(a, v));
    return g;
  }
  const sunX = w * 0.5,
    sunY = 748;
  c.fillStyle = gradient(0, h, [
    [0, '#181931'],
    [0.23, '#353067'],
    [0.45, '#96507c'],
    [0.59, '#ed6055'],
    [0.77, '#ffa145'],
    [1, '#fff3a0'],
  ]);
  c.fillRect(0, 0, w, h);
  function glow(r, colors, x = sunX, y = sunY) {
    let g = c.createRadialGradient(x, y, 0, x, y, r);
    colors.forEach(([a, v]) => g.addColorStop(a, v));
    c.fillStyle = g;
    c.fillRect(x - r, y - r, r * 2, r * 2);
  }
  glow(1150, [
    [0, '#fffb99'],
    [0.21, '#ffb333'],
    [0.49, '#ff8031bb'],
    [0.83, '#ff555240'],
    [1, '#ff3e3000'],
  ]);
  // Windswept cloud edges. Nearer streaks catch sunlight on their lower rims.
  for (let k = 0; k < 130; k++) {
    let x = rand() * w,
      y = 240 + rand() * 516;
    if (Math.abs(x - sunX) < 225 && y > 550) continue;
    const length = 65 + rand() ** 3 * 680,
      rise = (x - sunX) * 0.00006 * (950 - y) * 0.012;
    const thick = ((1 + rand() ** 2 * 37) * (980 - y)) / 600;
    const taper = x < sunX ? -1 : 1;
    for (let j = 0; j < 5; j++) {
      const a = x + rand() * length * 0.52 * taper,
        b = a + (0.2 + rand()) * length * taper;
      const yy = y - rand() * thick;
      const end = yy - rise * (b - a);
      polygon(
        [
          [a, yy],
          [b, end - thick * rand()],
          [b - 7, end + 4],
          [a - length * 0.12 * taper, yy + 2],
        ],
        j === 0 ? '#ffd69066' : k % 3 ? '#69225825' : '#ffb89747'
      );
    }
  }
  // Solar disc and bands of high-altitude haze.
  glow(380, [
    [0, '#fff5a4'],
    [0.45, '#ffdf5299'],
    [1, '#ffaf3b00'],
  ]);
  c.fillStyle = gradient(sunY - 164, sunY + 164, [
    [0, '#ffffee'],
    [0.63, '#fffccb'],
    [1, '#ffee7a'],
  ]);
  c.beginPath();
  c.arc(sunX, sunY, 158, 0, Math.PI * 2);
  c.fill();
  for (let i = 0; i < 13; i++) {
    const x = sunX - 370 + rand() * 535,
      y = 687 + rand() * 165;
    polygon(
      [
        [x, y],
        [x + rand() * 250 + 180, y - 2],
        [x + 135, y + rand() * 6],
      ],
      '#ffb33c66'
    );
  }
  function mountains(layer, top, bottom, light) {
    const profile = [];
    function ridge(x, y, u, v, noise) {
      if (u - x < 5) {
        profile.push([x, y]);
        return;
      }
      const mid = (x + u) * 0.5,
        m = (y + v) / 2 + (rand() - 0.5) * noise;
      ridge(x, y, mid, m, noise * 0.62);
      ridge(mid, m, u, v, noise * 0.62);
    }
    const heightAt = (x) => Math.min(1, Math.abs(x - sunX) / 760);
    for (let x = 0, y = 750; x < w;) {
      const u = x + 52 + rand() * 146;
      const v = 915 + layer * 44 - (0.21 + heightAt(u)) * (45 + rand() ** 1.6 * (265 - layer * 42));
      ridge(x, y, u, v, (u - x) * 0.44);
      x = u;
      y = v;
    }
    polygon(
      [...profile, [w, h], [0, h]],
      gradient(545, h, [
        [0, top],
        [1, bottom],
      ])
    );
    for (let j = 1; j < profile.length; j++) {
      const [a, y] = profile[j - 1],
        [b, v] = profile[j];
      const sign = a < sunX ? 1 : -1;
      if ((v - y) * sign > 0) {
        const length = (h - y) * rand() * 0.29;
        polygon(
          [
            [a, y],
            [b, v],
            [a + sign * length * 0.59, y + length],
          ],
          light
        );
      }
    }
  }
  mountains(0, '#a13b5a', '#ffb747', '#ffd89340');
  mountains(1, '#67285a', '#ff7844', '#ffb5633d');
  mountains(2, '#40214d', '#c3403b', '#ff725734');
  glow(610, [
    [0, '#ffe65700'],
    [0.32, '#ff9c3130'],
    [1, '#ff812300'],
  ]);
  // Buildings gather in clusters, with aerials, water tanks and lit windows.
  for (let layer = 0; layer < 2; layer++) {
    let color = layer ? '#371e40' : '#98394c';
    for (let x = 0; x < w;) {
      const width = 6 + rand() * 29,
        k = 0.52 + 0.48 * Math.cos((x - sunX + 419) / 164);
      const y = Math.round(1001 - 17 * rand() - Math.pow(rand(), 2) * k * (layer === 1 ? 140 : 207));
      c.fillStyle = color;
      c.fillRect(x, y, width, h - y);
      c.fillRect(x + 0.25 * width, y - 4, width * 0.5, 7);
      if (rand() < 0.19) {
        c.fillRect(x + width * 0.48, y - 25, 1.7, 26);
        c.fillStyle = '#ff9b59';
        c.fillRect(x + width * 0.48, y - 26, 2.3, 2.3);
      }
      c.fillStyle = '#ffbb7659';
      for (let i = x + 3; i < x + width - 2; i += 4)
        for (let j = y + 4; j < h; j += 6) if (rand() < 0.16) c.fillRect(i, j, 2, 2);
      c.fillStyle = '#ff904244';
      c.fillRect(x + (x < sunX ? width - 2 : 0), y, 2, h - y);
      x += width + rand() * 6;
    }
  }
  glow(
    700,
    [
      [0, '#ffda6466'],
      [0.4, '#ff773e33'],
      [1, '#ff6a3c00'],
    ],
    sunX,
    950
  );
  c.fillStyle = '#563047';
  c.fillRect(0, h - 13, w, 13);
  return canvas;
}

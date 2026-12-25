// No chart dependency is needed to compare runs. Preserve units and the same
// scale across modes. World travel is unwrapped separately from the frame.
export function handlingPlot(runs) {
  const mint = '#00d1ba',
    gold = '#ffbd49',
    ink = '#eef6f7',
    muted = '#9eb6c6';
  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1120 792" width="1120" height="792" font-family="system-ui, sans-serif">
<title>Saltlake Speedhogs handling tests</title>
<rect width="1120" height="792" rx="15" fill="#0d1e31"/>`,
  ];
  const text = (x, y, label, size = 14, color = ink, weight = 500, align = 'start') =>
    svg.push(
      `<text x="${x}" y="${y}" fill="${color}" text-anchor="${align}" font-weight="${weight}" font-size="${size}">${label}</text>`
    );
  text(46, 50, 'Saltlake Speedhogs', 26, ink, 800);
  text(46, 77, 'Same bike and inputs at 120 Hz   /   Flat test pad   /   One dot every second', 16, muted);
  text(805, 52, '●  Flow', 20, mint, 750);
  text(936, 52, '●  Carve', 20, gold, 750);
  const line = (x, y, X, Y) => svg.push(`<path d="M${x},${y}L${X},${Y}" stroke="#294054"/>`);
  function panel(index, label, legend, xMin, xMax, yMin, yMax, xStep, yStep) {
    // Equal scales on the spatial plot preserve the turning circle.
    const left = 82 + 535 * (index % 2),
      y = 168 + Math.floor(index / 2) * 327,
      h = 200,
      w = index === 3 ? (h * (xMax - xMin)) / (yMax - yMin) : 432,
      x = left + (432 - w) / 2;
    text(left - 36, y - 44, label, 20, ink, 700);
    text(left - 36, y - 20, legend, 14, muted);
    const X = (u) => x + ((u - xMin) * w) / (xMax - xMin),
      Y = (v) => y + h - ((v - yMin) * h) / (yMax - yMin);
    for (let i = xMin; i <= xMax; i += xStep) {
      line(X(i), y, X(i), y + h);
      text(X(i), y + h + 23, i, 13, muted, 500, 'middle');
    }
    for (let i = yMin; i <= yMax; i += yStep) {
      line(x, Y(i), x + w, Y(i));
      text(x - 10, Y(i) + 5, i, 13, muted, 500, 'end');
    }
    return (data, fx, fy, colour, dash = false, dots = true) => {
      const points = data.map((q) => [X(fx(q)), Y(fy(q))].map((n) => +n.toFixed(1)).join(','));
      svg.push(
        `<polyline points="${points.filter((_, i) => i % 3 === 0 || i === points.length - 1).join(' ')}" fill="none" stroke="${colour}" stroke-width="${dash ? 2 : 3}" stroke-linejoin="round" ${dash ? 'stroke-dasharray="5 5"' : ''}/>`
      );
      if (dots)
        points.forEach((p, i) => {
          if (data[i].time % 1) return;
          const [x, y] = p.split(',');
          svg.push(`<circle cx="${x}" cy="${y}" r="4" fill="${colour}" stroke="#0d1e31" />`);
        });
    };
  }
  const speed = panel(0, 'Standing start', 'Speed in m/s over time in seconds', 0, 8, 0, 50, 1, 10);
  const yaw = panel(
    1,
    'Heading and direction of travel',
    'Degrees over seconds at full steering   /   Dashed line shows travel',
    0,
    8,
    0,
    720,
    1,
    120
  );
  const slip = panel(
    2,
    'Steering released after 1.5 s',
    'Sideways speed in m/s over time in seconds',
    0,
    4,
    -4,
    12,
    1,
    4
  );
  const path = panel(
    3,
    'Tyre tracks under sustained steering',
    'East and north in metres   /   Front and rear wheel paths',
    -40,
    240,
    -60,
    140,
    40,
    40
  );
  for (const mode of ['Carve', 'Flow']) {
    const colour = mode === 'Flow' ? mint : gold;
    const test = (name) => runs.find((r) => r.test === name && r.mode === mode).frames;
    const sec = (q) => q.time,
      deg = 180 / Math.PI;
    speed(test('launch'), sec, (q) => q.speed, colour);
    let last = 0;
    const turning = test('turn').map((q) => {
      last += Math.atan2(Math.sin(q.travel - last), Math.cos(q.travel - last));
      return { ...q, bearing: last };
    });
    yaw(turning, sec, (q) => q.heading * deg, colour);
    yaw(turning, sec, (q) => q.bearing * deg, colour, true, false);
    slip(
      test('release').filter((q) => q.time <= 4),
      sec,
      (q) => -q.side,
      colour
    );
    for (const edge of ['front', 'rear']) {
      const arm = edge === 'front' ? 0.83 : -0.77;
      path(
        turning,
        (q) => q.worldX + (q[edge]?.ax ?? Math.sin(q.heading) * arm),
        (q) => q.d + (q[edge]?.ad ?? Math.cos(q.heading) * arm),
        colour,
        edge === 'rear',
        edge === 'front'
      );
    }
  }
  text(
    46,
    760,
    'Turn tests begin at 36 m/s. Throttle stays open. The vehicle starts facing north.',
    16,
    muted
  );
  svg.push('</svg>');
  return svg.join('\n');
}

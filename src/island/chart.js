import { vesselAt } from './sea-lanes.js';
import { running, teamGuide } from './crews.js';
import { coastline, lake } from './terrain.js';
import { colors, distance, ids, places, typeFor } from './trips.js';
import { trapMedal } from './activities.js';
import { sections } from './sections.js';

const size = 7110,
  ink = '#11243a',
  sea = '#155371',
  cream = '#fff3cb',
  aqua = '#69fff4',
  orange = '#ff6a32',
  pink = '#ff528f';
let base, mini;
function polygon(c, points, closed) {
  c.beginPath();
  for (const [x, d] of points) c.lineTo(x, -d);
  if (closed) c.closePath();
}
function line(c, points, col, width) {
  polygon(c, points);
  c.strokeStyle = col;
  c.lineWidth = width;
  c.stroke();
}
function circle(c, x, y, r, fill, stroke, width = 1) {
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  if (fill) {
    c.fillStyle = fill;
    c.fill();
  }
  if (stroke) {
    c.strokeStyle = stroke;
    c.lineWidth = width;
    c.stroke();
  }
}
function shore(inner) {
  const line = [];
  for (let i = 0; i < 512; i++) {
    const a = (i * Math.PI) / 256,
      x = Math.cos(a),
      d = Math.sin(a);
    let r = coastline(x * 3200, d * 3200);
    if (inner) {
      r = 760;
      for (let j = 0; j < 9; j++) r += lake(r * x, r * d);
    } else for (let j = 0; j < 4; j++) r = coastline(x * r, d * r);
    line.push([x * r, d * r]);
  }
  return line;
}
function atlas(map, local) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = local ? 2048 : 1400;
  const c = canvas.getContext('2d'),
    unit = canvas.width / size;
  c.fillStyle = sea;
  c.fillRect(0, 0, canvas.width, canvas.height);
  c.translate(canvas.width / 2, canvas.height / 2);
  c.scale(unit, unit);
  c.lineJoin = 'round';
  c.lineCap = 'round';
  for (let x = -4000; x <= 4000; x += 500) {
    line(
      c,
      [
        [x, -4000],
        [x, 4000],
      ],
      '#77e9eb19',
      5
    );
    line(
      c,
      [
        [-4000, x],
        [4000, x],
      ],
      '#77e9eb19',
      5
    );
  }
  const outer = shore(false),
    inner = shore(true);
  for (const [points, fill] of [
    [outer, '#4f9177'],
    [inner, sea],
  ]) {
    polygon(c, points, true);
    for (const [width, col] of [
      [185, '#2986a655'],
      [76, '#3bbcc9'],
      [28, '#f7dca2'],
    ]) {
      c.lineWidth = width;
      c.strokeStyle = col;
      c.stroke();
    }
    c.fillStyle = fill;
    c.fill();
    c.save();
    c.clip();
    if (points === outer) {
      for (const sec of sections) {
        for (let n = 0; n < 4; n++) {
          const path = [];
          for (let i = 0; i < 96; i++) {
            const t = (i * Math.PI) / 48,
              r = (1 + 0.06 * Math.sin(t * 7) + 0.04 * Math.cos(t * 11)) * (1 - n * 0.19);
            path.push([sec.mapX + Math.cos(t) * sec.rx * r, sec.mapD + Math.sin(t) * sec.rd * r]);
          }
          polygon(c, path, true);
          c.fillStyle = sec.color + '72';
          c.fill();
          c.strokeStyle = n === 3 ? '#fff3cb36' : '#f7dc9d24';
          c.lineWidth = n === 3 ? 10 : 7;
          c.stroke();
        }
      }
      // Subtle topographic contours for Mount Aurora & Wind Highlands.
      for (const [cx, cd, rx, rd] of [
        [-40, 1560, 560, 320],
        [1640, -100, 440, 740],
        [480, -1680, 620, 280],
      ]) {
        for (let k = 1; k <= 3; k++) {
          c.beginPath();
          c.ellipse(cx, -cd, rx * (1 - k * 0.23), rd * (1 - k * 0.23), 0, 0, Math.PI * 2);
          c.strokeStyle = '#fff3cb26';
          c.lineWidth = 8;
          c.stroke();
        }
      }
      c.fillStyle = '#192e4480';
      for (let u = 0; u < 6; u++)
        for (let v = 0; v < 23; v++) c.fillRect(-2190 + u * 132, -1760 + v * 147, 109, 117);
      for (const [x, d, w, h] of [
        [-1220, 1230, 424, 698],
        [-1070, -1450, 282, 262],
        [1350, 1200, 213, 1120],
      ]) {
        c.fillRect(x - w / 2, -d - h / 2, w, h);
      }
      // Runway centerline ticks and Palm Cove boardwalk silhouette.
      c.strokeStyle = '#fff3cb66';
      c.lineWidth = 14;
      c.setLineDash([45, 45]);
      line(
        c,
        [
          [1350, 650],
          [1350, 1170],
        ],
        '#fff3cb77',
        12
      );
      c.setLineDash([]);
      c.fillStyle = '#ad6137';
      c.fillRect(-956, -34, 54, 36);
      // Soft cartographic district names on the full map.
      if (!local) {
        c.textAlign = 'center';
        c.font = 'italic 800 92px system-ui';
        c.fillStyle = '#fff7e144';
        for (const [label, x, d] of [
          ['RED ROCK DUNES', 60, -2340],
          ['EMERALD COAST', 480, 2500],
          ['WIND HIGHLANDS', 1760, -640],
          ['PALM COVE', -1170, -340],
          ['VOLCANO RIDGE', -80, 1360],
          ['MIDTOWN', -1840, -1040],
        ]) {
          c.fillText(label, x, -d);
        }
      }
    } else if (!local) {
      c.fillStyle = '#a8d6dc';
      c.textAlign = 'center';
      c.font = 'italic 850 117px system-ui';
      c.fillText('SALT', 130, -25);
      c.fillText('LAKE', 130, 112);
    }
    c.restore();
  }
  for (const r of map.roads) line(c, r.points, ink, local ? 32 : 52);
  for (const r of map.roads) {
    if (r.kind === 'trail') c.setLineDash([46, 29]);
    line(c, r.points, r.kind === 'race' ? orange : r.kind === 'trail' ? '#fbc06e' : cream, local ? 15 : 24);
    c.setLineDash([]);
  }
  return canvas;
}
function player(c, x, y, a, r, col = '#ffd02c') {
  c.save();
  c.translate(x, y);
  c.rotate(a);
  c.beginPath();
  c.moveTo(0, -r);
  c.lineTo(0.7 * r, 0.77 * r);
  c.lineTo(0, 0.48 * r);
  c.lineTo(-0.7 * r, 0.77 * r);
  c.closePath();
  c.lineJoin = 'round';
  c.lineWidth = 0.32 * r;
  c.strokeStyle = ink;
  c.stroke();
  c.fillStyle = col;
  c.fill();
  c.restore();
}
function mark(c, x, y, col, kind, r, visited) {
  c.save();
  c.translate(x, y);
  circle(c, 0, 0, r, col, ink, r * 0.18);
  if (kind === 'race') {
    c.fillStyle = ink;
    c.fillRect(-0.39 * r, -0.46 * r, 0.12 * r, 1.05 * r);
    for (let i = 0; i < 3; i++)
      for (let j = 0; j < 2; j++) {
        c.fillStyle = (i + j) % 2 ? cream : ink;
        c.fillRect((i * 0.29 - 0.3) * r, (j * 0.31 - 0.46) * r, 0.3 * r, 0.31 * r);
      }
  } else if (kind === 'trial') {
    circle(c, 0, 0, r * 0.45, null, ink, r * 0.138);
    c.lineWidth = 0.131 * r;
    c.beginPath();
    c.moveTo(0, -r * 0.3);
    c.lineTo(0, 0);
    c.lineTo(0.23 * r, 0.12 * r);
    c.stroke();
  } else if (kind === 'park') {
    c.fillStyle = ink;
    c.beginPath();
    c.moveTo(-0.62 * r, 0.4 * r);
    c.quadraticCurveTo(0.24 * r, 0.35 * r, 0.38 * r, -0.58 * r);
    c.lineTo(0.38 * r, 0.4 * r);
    c.fill();
  } else circle(c, 0, 0, r * 0.48, ink);
  if (visited) circle(c, r * 0.66, -r * 0.71, Math.max(2, r * 0.23), cream, ink, r * 0.1);
  c.restore();
}

function diamond(c, x, y, r, fill, stroke, width = 1.5) {
  c.beginPath();
  c.moveTo(x, y - r);
  c.lineTo(x + r, y);
  c.lineTo(x, y + r);
  c.lineTo(x - r, y);
  c.closePath();
  if (fill) {
    c.fillStyle = fill;
    c.fill();
  }
  if (stroke) {
    c.strokeStyle = stroke;
    c.lineWidth = width;
    c.stroke();
  }
}

function rampGlyph(c, x, y, r, selected) {
  c.save();
  c.translate(x, y);
  c.beginPath();
  c.moveTo(-r, r * 0.62);
  c.lineTo(r, r * 0.62);
  c.lineTo(r, -r * 0.72);
  c.closePath();
  c.fillStyle = selected ? '#ffffff' : '#b7ff42';
  c.fill();
  c.strokeStyle = ink;
  c.lineWidth = 1.6;
  c.stroke();
  c.restore();
}

export function drawRadar(canvas, s, p, riders = []) {
  const c = canvas.getContext('2d'),
    w = canvas.width,
    r = w / 2;
  const zoom = w / (644 + Math.min(360, Math.abs(p.speed || 0) * 7));
  const angle = p.camera ?? p.heading;
  c.save();
  c.fillStyle = sea;
  c.fillRect(0, 0, w, w);
  c.translate(r, r);
  c.rotate(-angle);
  c.scale(zoom, zoom);
  c.translate(-p.x, p.d);
  c.drawImage((mini ??= atlas(s.map, true)), -size * 0.5, -size * 0.5, size, size);
  if (s.route) {
    c.lineJoin = 'round';
    line(c, s.route.line, '#0064a2', 9 / zoom);
    line(c, s.route.line, aqua, 5 / zoom);
    if (s.trial) {
      const q = s.route.point;
      circle(c, q[0], -q[1], 14 / zoom, aqua, ink, 3 / zoom);
    }
  }
  if (s.boat) {
    for (const vessel of s.life.boats) {
      const u = vesselAt(vessel, s.life.clock);
      if ((p.x - u.x) ** 2 + (p.d - u.d) ** 2 > 530 ** 2) continue;
      player(c, u.x, -u.d, u.heading, (vessel.kind === 'ferry' ? 12 : 8) / zoom, cream);
    }
    circle(c, -896, -16, 11 / zoom, orange, cream, 2 / zoom);
  } else if (s.life && !s.life.closed) {
    for (const a of s.life.drivers) {
      if (a.hidden || a.parked || a.body?.dead) continue;
      const u = a.body || a;
      if ((p.x - u.x) ** 2 + (p.d - u.d) ** 2 > 525 ** 2) continue;
      if (a.kind === 'racer') player(c, u.x, -u.d, u.heading, 12 / zoom, pink);
      else circle(c, u.x, -u.d, (a.kind === 'car' ? 4 : 3) / zoom, '#fcf5d6', ink, 1.9 / zoom);
    }
  }
  for (const id of ids) {
    const pt = s.map.nodes[id];
    if (distance(p, pt) > 620 || distance(p, pt) < 21) continue;
    const type = typeFor(id);
    circle(c, pt[0], -pt[1], 9 / zoom, colors[type], ink, 3 / zoom);
  }
  if (s.map.activities && !s.trial) {
    for (const ring of s.map.activities.rings) {
      if (s.progress?.rings?.[ring.id]) continue;
      if ((ring.kind === 'water') !== !!s.boat && distance(p, [ring.x, ring.d]) > 350) continue;
      if (distance(p, [ring.x, ring.d]) > 620) continue;
      circle(c, ring.x, -ring.d, 7.5 / zoom, null, ring.kind === 'water' ? aqua : '#ffd838', 3.2 / zoom);
    }
    if (!s.boat) {
      for (const trap of s.map.activities.traps) {
        if (distance(p, [trap.x, trap.d]) > 620) continue;
        const gold = trapMedal(trap, s.progress?.traps?.[trap.id]) === 'Gold';
        diamond(c, trap.x, -trap.d, 8.5 / zoom, gold ? '#ffd838' : '#ff9a2e', ink, 2.4 / zoom);
      }
      for (const ramp of s.map.activities.ramps || []) {
        if (distance(p, [ramp.x, ramp.d]) > 620) continue;
        rampGlyph(c, ramp.x, -ramp.d, 8.5 / zoom, false);
      }
    }
  }
  for (const rider of riders) player(c, rider.x, -rider.d, rider.heading, 13 / zoom, '#fa6940');
  c.restore();
  player(c, r, r, 0, 20);
}

let layout = {};
export function drawAtlas(canvas, s, id, p, riders, crew, trap, ramp) {
  const { map, progress } = s;
  const frame = canvas.getBoundingClientRect();
  const css = Math.min(frame.width, frame.height);
  if (!css) return;
  const w = (canvas.width = canvas.height = Math.round(css * Math.min(2, devicePixelRatio || 1)));
  const scale = css / size;
  const c = canvas.getContext('2d');
  c.scale(w / css, w / css);
  c.drawImage((base ??= atlas(map, false)), 0, 0, css, css);
  c.lineJoin = 'round';
  c.lineCap = 'round';
  c.translate(css / 2, css / 2);
  const trial = s.trial?.course.id === id ? s.trial : null;
  const course = map.courses[id];
  // During a time trial show completed gates and the next target. A
  // shortest path back to the start would point the rider the wrong way.
  const last = trial?.index ? course.gates[trial.index - 1].at : 0;
  const targetPoint = trap || ramp;
  const targetNear = targetPoint ? map.nearest(targetPoint.x, targetPoint.d, 260) : null;
  const route = crew
    ? { line: [...crew.route.path.map((q) => q.v), crew.route.path[0].v], length: crew.route.length }
    : targetPoint
      ? map.route(
          map.nearest(p.x, p.d, 1900) ?? map.nearest(-600, -870),
          map.pathsTo(targetNear ? [targetNear.r.a, targetNear.r.b] : 'pier')
        )
      : trial
        ? { line: course.line.slice(0, last + 1), length: course.length - course.stages[last] }
        : map.route(map.nearest(p.x, p.d, 1900) ?? map.nearest(-600, -870), map.pathsTo(id));
  c.save();
  c.scale(scale, scale);
  line(c, route.line, '#08243e', 6 / scale);
  line(c, route.line, crew ? pink : aqua, 3 / scale);
  if (crew) {
    const approach = teamGuide(crew, p, map);
    if (approach.joining) line(c, approach.line, aqua, 3 / scale);
  }
  if (course) {
    c.setLineDash([7 / scale, 5 / scale]);
    line(c, course.line.slice(last), '#ffdc31', 3.2 / scale);
    c.setLineDash([]);
  }
  if (trial) {
    const [x, d] = course.gates[trial.index].point;
    circle(c, x, -d, 6 / scale, ink, aqua, 2.5 / scale);
  }
  c.restore();
  const r = Math.max(7, Math.min(13, css * 0.022));
  const font = Math.max(9, Math.min(13.5, css * 0.019));
  layout = {};
  const labeled = [];
  for (const place of crew || targetPoint ? ids : [...ids.filter((k) => k !== id), id]) {
    const [x, d] = map.nodes[place],
      u = x * scale,
      v = -d * scale,
      kind = typeFor(place);
    const radius = place === id ? r * 1.25 : kind === 'view' ? r * 0.55 : r;
    layout[place] = [u + css / 2, v + css / 2];
    if (place === id) circle(c, u, v, radius + 3, '#ffffff42', '#fff', 2);
    mark(c, u, v, colors[kind], kind, radius, progress.visited[place]);
    if (
      place === id ||
      ([
        'metro',
        'hills',
        'emerald',
        'city',
        'custom',
        'free',
        'summit',
        'strip',
        'light',
        'pad',
        'port',
        'dunes',
        'pier',
      ].includes(place) &&
        css > 400)
    ) {
      labeled.push({ place, u, v, radius, selected: place === id });
    }
  }
  // Uncollected Golden Rings (land and water), clickable Speed Traps and Stunt Ramps.
  if (map.activities) {
    for (const ring of map.activities.rings) {
      if (progress.rings?.[ring.id]) continue;
      circle(
        c,
        ring.x * scale,
        -ring.d * scale,
        Math.max(3.5, r * 0.44),
        null,
        ring.kind === 'water' ? aqua : '#ffd838',
        2.1
      );
    }
    for (const t of map.activities.traps) {
      const selected = t === trap;
      const u = t.x * scale,
        v = -t.d * scale;
      layout[t.id] = [u + css / 2, v + css / 2];
      const gold = trapMedal(t, progress.traps?.[t.id]) === 'Gold';
      if (selected) circle(c, u, v, r * 1.35, '#ffffff42', '#fff', 2);
      diamond(c, u, v, r * (selected ? 1.05 : 0.72), gold ? '#ffd838' : '#ff9a2e', ink, 1.8);
      if (progress.traps?.[t.id]) circle(c, u + r * 0.55, v - r * 0.55, Math.max(2, r * 0.2), cream, ink, 1);
    }
    for (const rm of map.activities.ramps || []) {
      const selected = rm === ramp;
      const u = rm.x * scale,
        v = -rm.d * scale;
      layout[rm.id] = [u + css / 2, v + css / 2];
      if (selected) circle(c, u, v, r * 1.35, '#ffffff42', '#fff', 2);
      rampGlyph(c, u, v, r * (selected ? 1.05 : 0.74), selected);
    }
  }
  // Place text labels last with greedy bounding-box collision avoidance so labels never overlap.
  c.font = 'italic 900 ' + font + 'px system-ui';
  c.textAlign = 'center';
  const placedBoxes = [];
  const pinBoxes = labeled.map(({ u, v, radius }) => [u - radius - 2, v - radius - 2, u + radius + 2, v + radius + 2]);
  const overlaps = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
  const pref = {
    emerald: 'top',
    summit: 'top',
    hills: 'right',
    strip: 'left',
    pad: 'left',
    pier: 'right',
    free: 'left',
    metro: 'left',
    port: 'left',
    light: 'bottom',
    dunes: 'bottom',
    city: 'bottom',
    custom: 'bottom',
  };
  labeled.sort((a, b) => Number(b.selected) - Number(a.selected));
  for (const item of labeled) {
    const name = places[item.place][0].toUpperCase();
    const tw = c.measureText(name).width;
    const th = font + 3;
    const pad = item.radius + 5;
    const order = [pref[item.place] || 'bottom', 'top', 'bottom', 'right', 'left'];
    let best = null,
      bestScore = Infinity;
    for (const dir of order) {
      let cx = item.u,
        by = item.v + pad + font;
      if (dir === 'top') by = item.v - pad;
      else if (dir === 'right') {
        cx = item.u + pad + tw * 0.5;
        by = item.v + font * 0.35;
      } else if (dir === 'left') {
        cx = item.u - pad - tw * 0.5;
        by = item.v + font * 0.35;
      }
      cx = clampLabel(cx, css, tw);
      by = Math.max(-css / 2 + th + 4, Math.min(css / 2 - 4, by));
      const box = [cx - tw * 0.5 - 3, by - font - 2, cx + tw * 0.5 + 3, by + 3];
      let score = 0;
      for (const b of placedBoxes) if (overlaps(box, b)) score += 100;
      for (const b of pinBoxes) if (overlaps(box, b)) score += 8;
      if (score < bestScore) {
        bestScore = score;
        best = { cx, by, box };
        if (score === 0) break;
      }
    }
    placedBoxes.push(best.box);
    c.lineWidth = 3.2;
    c.strokeStyle = ink;
    c.strokeText(name, best.cx, best.by);
    c.fillStyle = item.selected ? '#ffdf43' : '#fff7e1';
    c.fillText(name, best.cx, best.by);
  }
  // One arrow per group until selected. Offset crowded pins just far
  // enough for each destination to remain tappable on a phone.
  if (!s.life.closed)
    for (const team of s.life.teams) {
      const live = team.riders.filter(running);
      if (!live.length) continue;
      const selected = team === crew;
      const leader = live[0].body || live[0];
      const x = leader.x * scale,
        y = -leader.d * scale;
      let u = x,
        v = y;
      const gap = r * 2.15;
      for (let n = 0; n < 18; n++) {
        if (
          !Object.values(layout).some(([a, b]) => (a - css / 2 - u) ** 2 + (b - css / 2 - v) ** 2 < gap ** 2)
        )
          break;
        const d = gap * (1 + n * 0.054);
        u = x + Math.sin(n * 2.4) * d;
        v = y + Math.cos(n * 2.4) * d;
      }
      if (x !== u || y !== v)
        line(
          c,
          [
            [x, -y],
            [u, -v],
          ],
          pink,
          1.6
        );
      layout[team.id] = [u + css / 2, v + css / 2];
      if (selected) {
        for (const a of live) circle(c, a.x * scale, -a.d * scale, 3, pink, ink, 1.2);
        circle(c, u, v, r * 1.55, ink, cream, 1.6);
      }
      player(c, u, v, leader.heading, r * (selected ? 1.12 : 0.91), pink);
      if (progress.crews?.[team.id])
        circle(c, u + r * 0.65, v - r * 0.65, Math.max(2.2, r * 0.23), '#ffd838', ink, 1.2);
    }
  for (const rider of riders) player(c, rider.x * scale, -rider.d * scale, rider.heading, r, '#ff7733');
  player(c, p.x * scale, -p.d * scale, p.heading, r * 1.22);
  return route.length;
}
function clampLabel(x, w, l) {
  return Math.max((-w + l) / 2 + 6, Math.min((w - l) / 2 - 6, x));
}
export function locate(canvas, ev) {
  const rect = canvas.getBoundingClientRect();
  const x = ev.clientX - rect.left,
    y = ev.clientY - rect.top;
  return Object.keys(layout).sort((a, b) => {
    const gap = (k) => Math.hypot(x - layout[k][0], y - layout[k][1]);
    return gap(a) - gap(b);
  })[0];
}

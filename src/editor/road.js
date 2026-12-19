import { $ } from '../render/context.js';
import { clamp } from '../math.js';
import { studioState } from '../state.js';
import { makePath } from '../world/path.js';
import { draft, drawEd, rememberEd, syncEd } from './studio.js';

const mapEd = $('routePlan'),
  routePen = $('penEd');
let drawingRoad = false;
function paintRoute() {
  let points = draft.path || [],
    ctx = mapEd.getContext('2d');
  ctx.fillStyle = '#101e26';
  ctx.fillRect(0, 0, 640, 400);
  for (let i = 0; i < 640; i += 20)
    for (let j = 0; j < 400; j += 20) {
      ctx.fillStyle = '#38505a';
      ctx.fillRect(i, j, 2, 2);
    }
  let route = makePath(points, draft.distance);
  function dotAt(x, y, r, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, 2 * Math.PI);
    ctx.fill();
  }
  if (route) {
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let [x, y] of route.pts) ctx.lineTo(x, y);
    ctx.strokeStyle = '#55717b';
    ctx.lineWidth = 15;
    ctx.stroke();
    ctx.strokeStyle = '#f4dfae';
    ctx.lineWidth = 2;
    ctx.stroke();
    let a = route.table[Math.round(clamp(studioState.edFocus, 0, draft.distance))],
      scale = route.pts.at(-1)[2] / route.L;
    dotAt(points[0][0] + a.x * scale, points[0][1] + a.z * scale, 10, '#f55e44');
  }
  points.forEach(([x, y], i) => {
    dotAt(x, y, 8, i === 0 ? '#72e5bc' : i === points.length - 1 ? '#ffb443' : '#faf0d5');
    ctx.fillStyle = '#132029';
    ctx.font = 'bold 11px system-ui';
    ctx.textAlign = 'center';
    ctx.fillText(i + 1, x, y + 4);
  });
  $('routeInfo').textContent = points.length
    ? points.length + ' points · ' + draft.distance + ' m · Green start / gold finish'
    : 'Click to set the start, then add points in any direction.';
  $('curves').disabled = points.length >= 2;
}
function mapXY(e) {
  let b = mapEd.getBoundingClientRect();
  return [
    clamp(((e.clientX - b.left) * 640) / b.width, 10, 630),
    clamp(((e.clientY - b.top) * 400) / b.height, 10, 390),
  ];
}
function routeClick(e) {
  let q = mapXY(e),
    arr = draft.path || [],
    i = arr.findIndex((p) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 13);
  if (e.button === 2) {
    if (i >= 0) {
      rememberEd();
      arr.splice(i, 1);
      syncEd();
    }
    return;
  }
  if (i < 0) {
    if (arr.length >= 64) return;
    let path = makePath(arr, draft.distance),
      idx = arr.length;
    if (path && !e.shiftKey) {
      let best = 11;
      path.pts.forEach(([x, y], j) => {
        let n = Math.hypot(x - q[0], y - q[1]);
        if (n < best) {
          best = n;
          idx = Math.floor(j / 100) + 1;
        }
      });
    }
    rememberEd();
    draft.path = arr;
    arr.splice(idx, 0, q);
    i = idx;
  } else rememberEd();
  studioState.routeDrag = i;
  mapEd.setPointerCapture(e.pointerId);
  studioState.edSide = 0;
  studioState.selected = null;
  let line = makePath(arr, draft.distance);
  studioState.edYaw = 0;
  studioState.edFocus = studioState.cursor = line
    ? Math.max(0, Math.round((draft.distance * line.pts[i * 100][2]) / line.pts.at(-1)[2]) - 15)
    : 0;
  syncEd();
}
mapEd.onpointerdown = routeClick;
mapEd.oncontextmenu = (e) => e.preventDefault();
mapEd.onpointermove = (e) => {
  if (studioState.routeDrag === null) return;
  let q = mapXY(e);
  if (!draft.path?.[studioState.routeDrag]) return;
  if (draft.path.some((p, i) => i !== studioState.routeDrag && Math.hypot(p[0] - q[0], p[1] - q[1]) < 12))
    return;
  draft.path[studioState.routeDrag] = q;
  let line = makePath(draft.path, draft.distance);
  if (line)
    studioState.edFocus = studioState.cursor = Math.max(
      0,
      Math.round((draft.distance * line.pts[studioState.routeDrag * 100][2]) / line.pts.at(-1)[2]) - 15
    );
  drawEd();
};
mapEd.onlostpointercapture = () => {
  studioState.routeDrag = null;
};
routePen.onclick = () => {
  drawingRoad = !drawingRoad;
  $('mapPanel').hidden = !drawingRoad;
  routePen.classList.toggle('active', drawingRoad);
  drawEd();
};
$('clearRoad').onclick = () => {
  rememberEd();
  delete draft.path;
  syncEd();
};

export { drawingRoad, paintRoute };

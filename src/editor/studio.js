import { City } from '../world/city.js';
import { $, an, bikeAO, canvas, gl, program, uAO, ue, ul, useShadow, uvp } from '../render/context.js';
import { I, PI, clamp, dot, model, mul, norm, perspective, view } from '../math.js';
import { ball, box, cube, rock } from '../render/mesh.js';
import { graphics, race, studioState, track } from '../state.js';
import { localPoint, makePath, pathAt, pathPoint, routeView, unbend } from '../world/path.js';
import { drawingRoad, paintRoute } from './road.js';
import { center, hill, jumpCrests, originalCourse, roadPitch } from '../world/terrain.js';
import { markingGeometry, road, scenery, stones, surfaceCache } from '../world/scenery.js';
import { carColors } from '../physics/bodywork.js';
import { car } from '../render/car.js';
import { noticeText, updateHud } from '../ui/hud.js';
import { contactHeight, contactRows, resetHeading } from '../physics/suspension.js';
import { sceneryBodies } from '../physics/contact.js';
import { updateAudio } from '../race/sound.js';
import { startRace } from '../race/session.js';
import { aimMark } from '../race/weapons.js';
import { clearInputs } from '../race/input.js';
import { validateEd } from './validate.js';

let draft,
  priorMode,
  offset = 0,
  tool = 'move',
  drag = null,
  historyEd = [],
  futureEd = [],
  testAt = 0;
const copyEd = (o) => JSON.parse(JSON.stringify(o));
function sayEd(msg) {
  $('statusEd').textContent = msg;
}

function openEditor() {
  if (race.mode === 'editor') return;
  priorMode = race.mode;
  race.mode = 'editor';
  clearInputs();
  updateAudio();
  draft = copyEd(track.course?.city ? City.base : track.course || originalCourse);
  studioState.cursor = clamp(studioState.lastMarker ?? Math.round(race.p.d), 0, draft.distance);
  historyEd = [];
  futureEd = [];
  studioState.selected = draft.items.find((a) => a.d === studioState.cursor) || null;
  drag = null;
  offset = studioState.cursor - 100;
  $('studio').hidden = false;
  enter3();
  setTool('move');
  syncEd();
}
function closeEditor() {
  leave3();
  drag = null;
  $('studio').hidden = true;
  race.mode = priorMode;
  clearInputs();
  race.lastTime = performance.now();
  if (race.mode === 'race') canvas.focus();
  if (race.mode === 'menu') window.dispatchEvent(new Event('titlemenu'));
}
$('editRace').onclick = openEditor;
$('cancelEdit').onclick = closeEditor;
function rememberEd() {
  historyEd.push(copyEd(draft));
  if (historyEd.length > 80) historyEd.shift();
  futureEd = [];
}
function restoreEd(stack, other) {
  if (!stack.length) return;
  other.push(draft);
  draft = stack.pop();
  studioState.selected = null;
  syncEd();
}
$('undoEd').onclick = () => restoreEd(historyEd, futureEd);
$('redoEd').onclick = () => restoreEd(futureEd, historyEd);
function replaceEd(o) {
  validateEd(o);
  rememberEd();
  draft = o;
  studioState.selected = null;
  studioState.cursor = offset = studioState.edSide = 0;
  studioState.edFocus = 25;
  syncEd();
}
$('stockEd').onclick = () => replaceEd(copyEd(originalCourse));
$('blankEd').onclick = () =>
  replaceEd({
    ...originalCourse,
    name: 'New course',
    curves: 0,
    hills: 0,
    cars: false,
    crowd: false,
    items: [],
  });
function editorKeys(e, k) {
  if (k === 'escape') {
    closeEditor();
    return;
  }
  if (['text', 'number', 'select-one'].includes(e.target.type) || e.ctrlKey || e.metaKey || e.altKey) return;
  if (['w', 'a', 's', 'd', 'shift'].includes(k)) {
    edKeys.add(k);
    e.preventDefault();
    return;
  }
  if (k === 'f') {
    $('focusEd').click();
    e.preventDefault();
    return;
  }
  if (!['+', '=', '-', '_', 'arrowup', 'arrowdown'].includes(k)) return;
  e.preventDefault();
  if (studioState.selected?.kind !== 'jump') {
    sayEd('Select a jump first.');
    return;
  }
  let dir = k === '+' || k === '=' || k === 'arrowup' ? 1 : -1;
  let h = clamp(Math.round(studioState.selected.height * 10 + dir * (e.shiftKey ? 5 : 1)) / 10, 0.5, 7);
  if (h === studioState.selected.height) return;
  if (!e.repeat) rememberEd();
  studioState.selected.height = h;
  studioState.cursor = studioState.selected.d;
  syncEd();
}
function setTool(t) {
  edDirty = true;
  edHover = null;
  tool = t;
  for (let b of document.querySelectorAll('[data-tool]')) b.classList.toggle('active', b.dataset.tool === t);
}
for (let b of document.querySelectorAll('[data-tool]')) b.onclick = () => setTool(b.dataset.tool);
const settingsEd = {
  courseTitle: 'name',
  distanceSet: 'distance',
  curves: 'curves',
  hills: 'hills',
  cars: 'cars',
  crowd: 'crowd',
  rails: 'rails',
};
for (let [id, k] of Object.entries(settingsEd))
  $(id).onchange = () => {
    let el = $(id),
      val =
        el.type === 'checkbox'
          ? el.checked
          : id === 'courseTitle'
            ? el.value.trim() || 'Untitled'
            : Number(el.value);
    if (
      k === 'distance' &&
      draft.items.some((a) => a.d > val - 5) &&
      !confirm('Remove markers beyond the new finish? Undo will restore them.')
    )
      return syncEd();
    rememberEd();
    draft[k] = val;
    if (k === 'distance') {
      draft.items = draft.items.filter((a) => a.d <= val - 5);
      studioState.selected = null;
    }
    syncEd();
  };
function spanEd() {
  return 0;
}
function syncEd() {
  for (let [id, k] of Object.entries(settingsEd)) {
    let el = $(id);
    if (el.type === 'checkbox') el.checked = draft[k];
    else el.value = draft[k];
  }
  let box = $('props');
  box.replaceChildren();
  let a = studioState.selected;
  if (a) {
    let title = document.createElement('b');
    title.textContent = a.kind.toUpperCase();
    box.append(title);
    function fieldEd(label, k, min, max, step = 1) {
      let l = document.createElement('label'),
        i = document.createElement('input');
      l.textContent = label;
      i.type = 'number';
      Object.assign(i, { min, max, step, value: a[k] });
      i.onchange = () => {
        if (!i.value || !Number.isFinite(+i.value)) return syncEd();
        rememberEd();
        a[k] = clamp(Math.round(+i.value / step) * step, min, max);
        studioState.cursor = a.d;
        if (k === 'd') studioState.edFocus = studioState.cursor;
        syncEd();
      };
      l.append(i);
      box.append(l);
    }
    fieldEd('Distance (m)', 'd', 10, draft.distance - 5);
    if (a.kind === 'jump') {
      fieldEd('Height (m)', 'height', 0.5, 7, 0.1);
      fieldEd('Spread (m)', 'width', 5, 24, 0.5);
    } else if (a.kind !== 'car') {
      fieldEd('Across (m)', 'x', -20, 20, 0.1);
      fieldEd('Rotation (°)', 'angle', -180, 180);
    } else {
      fieldEd('Across (m)', 'x', -5, 5, 0.1);
      fieldEd('Speed (m/s)', 'speed', -25, 35);
      fieldEd('Model', 'style', 0, 3);
    }
    let duplicate = document.createElement('button');
    duplicate.textContent = 'Duplicate';
    duplicate.onclick = () => {
      if (draft.items.length >= 64) return sayEd('64 markers maximum.');
      rememberEd();
      let gap = a.kind === 'jump' ? Math.ceil(a.width * 4) : a.kind === 'car' ? 7 : 3;
      studioState.selected = { ...a, d: a.d + gap <= draft.distance - 5 ? a.d + gap : a.d - gap };
      draft.items.push(studioState.selected);
      studioState.edFocus = studioState.cursor = studioState.selected.d;
      syncEd();
    };
    box.append(duplicate);
    let del = document.createElement('button');
    del.textContent = 'Delete';
    del.onclick = () => {
      rememberEd();
      draft.items.splice(draft.items.indexOf(a), 1);
      studioState.selected = null;
      syncEd();
    };
    box.append(del);
  } else box.textContent = 'Select a marker to adjust it. Negative car speeds create oncoming traffic.';
  drawEd();
}
let props3 = [],
  edTilt = 0.59,
  edRange = 28,
  edEye,
  edView,
  edDirty = false,
  edHover = null;
const edKeys = new Set(),
  homeNode = canvas.parentNode,
  homeNext = canvas.nextSibling;
let oldWorld,
  edSignature = '',
  edFrame = 0;
function prop3(a) {
  const barrier = a.kind === 'barrier',
    x = center(a.d) + a.x,
    y = contactHeight(x, a.d),
    z = -a.d,
    angle = (a.angle * PI) / 180;
  if (a.kind === 'boulder') {
    let b = {
      stone: true,
      parts: [{ g: rock, m: model(x, y + 0.84, z, 1.4, 0.9, 1.1, angle), col: 'b28d65' }],
      points: [],
      mid: [x, y + 0.84, z],
      mass: 1350,
      len: 2.8,
      strength: 680,
    };
    for (let k of [-0.48, 0, 0.48])
      b.points.push([x + k * Math.cos(angle), y + 0.84, z - k * Math.sin(angle), 0.89, b]);
    return b;
  }
  let f = {
    parts: [],
    points: [],
    mid: [x, y + 0.52, z],
    mass: barrier ? 48 : 22,
    strength: barrier ? 820 : 320,
    len: barrier ? 3 : 1.1,
  };
  function block(dx, dy, dz, w, h, l, col) {
    let m = mul(model(x, y, z, 1, 1, 1, angle), model(dx, dy, dz, w, h, l));
    f.parts.push({ g: cube, m, col });
  }
  if (barrier) {
    block(0, 0.52, 0, 3, 0.82, 0.49, 'e45227');
    block(0, 0.51, 0, 3.01, 0.21, 0.51, 'ffefd2');
    for (let u of [-1, 1]) block(u, 0.1, 0, 0.55, 0.2, 0.85, '323941');
  } else {
    block(0, 0.55, 0, 1.05, 1.08, 1.05, 'ba7842');
    for (let u of [-0.44, 0.44]) {
      block(0, 0.55 + u, 0, 1.12, 0.115, 1.12, 'e4ab68');
      block(u, 0.55, 0, 0.095, 1.1, 1.1, '623f2a');
    }
  }
  for (let i = barrier ? -5 : -1; i <= (barrier ? 5 : 1); i++)
    for (let h of [0.27, 0.74]) {
      let u = i * (barrier ? 0.25 : 0.27);
      for (let v of barrier ? [0] : [-0.24, 0.24])
        f.points.push([
          x + u * Math.cos(angle) + v * Math.sin(angle),
          y + h,
          z - u * Math.sin(angle) + v * Math.cos(angle),
          0.29,
          f,
        ]);
    }
  return f;
}
function resetProps() {
  props3 = (track.course?.items || [])
    .filter((a) => ['crate', 'barrier', 'boulder'].includes(a.kind))
    .map(prop3);
}
function clearGeometry() {
  for (let g of surfaceCache.values()) gl.deleteBuffer(g.b);
  surfaceCache.clear();
  contactRows.fill(undefined);
  if (markingGeometry) markingGeometry.start = null;
  graphics.bound = null;
}
function enter3() {
  oldWorld = {
    path3: track.path3,
    stones: new Map(stones),
    course: track.course,
    length: track.length,
    curveScale: track.curveScale,
    hillScale: track.hillScale,
    jumps: jumpCrests.slice(),
    fixtures: track.fixtures,
    props3,
  };
  track.fixtures = new Map();
  edSignature = '';
  studioState.edFocus = Math.max(25, studioState.cursor);
  studioState.edSide = 0;
  studioState.edYaw = 0;
  edTilt = 0.59;
  edRange = 28;
  edHover = null;
  $('viewport3').append(canvas);
  aimMark.style.display = 'none';
  edFrame = performance.now();
}
function leave3() {
  homeNode.insertBefore(canvas, homeNext);
  edKeys.clear();
  drag = null;
  edDirty = false;
  stones.clear();
  for (let [k, v] of oldWorld.stones) stones.set(k, v);
  ({
    path3: track.path3,
    course: track.course,
    length: track.length,
    curveScale: track.curveScale,
    hillScale: track.hillScale,
    fixtures: track.fixtures,
    props3,
  } = oldWorld);
  jumpCrests.splice(0, jumpCrests.length, ...oldWorld.jumps);
  clearGeometry();
}
function previewWorld() {
  track.course = draft;
  track.length = draft.distance;
  track.curveScale = draft.curves;
  track.hillScale = draft.hills;
  let jumps = draft.items.filter((a) => a.kind === 'jump').map((a) => [a.d, a.height, a.width]);
  let sig = JSON.stringify([track.curveScale, track.hillScale, jumps, draft.path, track.length]);
  if (sig !== edSignature) {
    edSignature = sig;
    stones.clear();
    track.path3 = makePath(draft.path, track.length);
    jumpCrests.splice(0, jumpCrests.length, ...jumps);
    clearGeometry();
    track.fixtures.clear();
  }
  resetProps();
}
function edLabel(a) {
  if (a.kind === 'boulder') return 2;
  return a.kind === 'car' ? 1.8 : a.kind === 'jump' ? 0.5 : 1.3;
}
function edPos(a) {
  let x = center(a.d) + (a.x || 0);
  return [x, contactHeight(x, a.d) + edLabel(a), -a.d];
}
function render3(t) {
  let dt = clamp((t - edFrame) / 1000, 0, 0.05);
  edFrame = t;
  let f = Number(edKeys.has('w')) - Number(edKeys.has('s')),
    s = Number(edKeys.has('d')) - Number(edKeys.has('a'));
  if (f || s) {
    let step = (dt * clamp(edRange * 0.64, 4, 40) * (edKeys.has('shift') ? 3 : 1)) / Math.hypot(f, s);
    let c = Math.cos(studioState.edYaw),
      sn = Math.sin(studioState.edYaw);
    let next = clamp(studioState.edFocus + step * (f * c + s * sn), 0, draft.distance);
    studioState.edSide = clamp(
      studioState.edSide + step * (s * c - f * sn) + center(studioState.edFocus) - center(next),
      -24,
      24
    );
    if (track.path3) studioState.edYaw += pathAt(next).h - pathAt(studioState.edFocus).h;
    studioState.edFocus = next;
    if (!studioState.selected) studioState.cursor = Math.round(studioState.edFocus);
    edDirty = true;
  }
  if (drawingRoad && edDirty) paintRoute();
  if (!edDirty && canvas.clientWidth === canvas.width && canvas.clientHeight === canvas.height) return;
  edDirty = false;
  previewWorld();
  studioState.edFocus = clamp(studioState.edFocus, 0, track.length);
  $('scrub').max = track.length;
  $('scrub').value = studioState.edFocus;
  $('readout').textContent =
    Math.round(studioState.cursor) +
    ' m / ' +
    track.length +
    ' m' +
    (studioState.selected?.kind === 'jump'
      ? '  ·  Height ' + studioState.selected.height.toFixed(1) + ' m'
      : '');
  let w = canvas.clientWidth,
    h = canvas.clientHeight;
  if (!w || !h) return;
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  let x = center(studioState.edFocus) + studioState.edSide,
    target = [x, contactHeight(x, studioState.edFocus) + 0.55, -studioState.edFocus];
  edEye = [
    x + Math.sin(studioState.edYaw) * edRange * Math.cos(edTilt),
    target[1] + edRange * Math.sin(edTilt),
    -studioState.edFocus + Math.cos(studioState.edYaw) * edRange * Math.cos(edTilt),
  ];
  edEye[1] = Math.max(edEye[1], contactHeight(edEye[0], -edEye[2]) + 1.5);
  edView = mul(perspective((55 * PI) / 180, w / h, 0.1, 480), view(edEye, target));
  gl.viewport(0, 0, w, h);
  gl.clearColor(0.62, 0.77, 0.81, 1);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.useProgram(program);
  gl.enableVertexAttribArray(an);
  graphics.bound = null;
  graphics.clipPlanes = null;
  gl.uniform4f(uAO, 0, 0, 0, 0);
  for (const u of bikeAO) gl.uniform4f(u, 0, 0, 0, 100);
  gl.uniform1f(useShadow, 0);
  gl.uniformMatrix4fv(ul, false, I);
  gl.uniformMatrix4fv(uvp, false, routeView(edView, studioState.edFocus));
  gl.uniform3fv(ue, pathPoint(edEye));
  road(studioState.edFocus);
  scenery(studioState.edFocus);
  for (let a of draft.items) {
    if (Math.abs(a.d - studioState.edFocus) > 160) continue;
    if (a.kind === 'car')
      car({ ...a, v: a.speed, targetV: a.speed, color: carColors[a.style % carColors.length] });
    let [u, v, z] = edPos(a),
      color = a === studioState.selected ? 'ffba26' : '2cddec';
    ball(I, color, u, v, z, 0.24, 0.24, 0.24);
    if (a.kind === 'jump')
      for (let side of [-1, 1]) {
        let b = u + side * 5.4;
        box(I, color, b, v + 0.45, z, 0.1, 1.9, 0.1);
        box(I, color, b - side * 0.46, v + 1.25, z, 1, 0.38, 0.12);
      }
    if (a === studioState.selected)
      for (let j = 0; j < 32; j++) {
        let r = a.kind === 'car' ? 2.6 : a.kind === 'barrier' ? 1.85 : 1.1,
          ang = (j * PI) / 16;
        let px = u + Math.sin(ang) * r,
          d = a.d + Math.cos(ang) * r;
        ball(I, 'ffb426', px, contactHeight(px, d) + 0.07, -d, 0.105, 0.075, 0.105);
      }
  }
  if (edHover && tool !== 'move') {
    let [d, side] = edHover,
      u = center(d) + (tool === 'jump' ? 0 : side),
      v = contactHeight(u, d);
    box(I, 'ffb426', u, v + 0.09, -d, tool === 'jump' ? 10 : 1.4, 0.06, 0.12);
    box(I, 'ffb426', u, v + 0.09, -d, 0.12, 0.06, 1.4);
  }
}
function rayEd(e) {
  let b = canvas.getBoundingClientRect(),
    m = edView,
    x = ((e.clientX - b.left) * 2) / b.width - 1,
    y = 1 - ((e.clientY - b.top) * 2) / b.height;
  return norm(
    [0, 1, 2].map(
      (i) =>
        m[i * 4 + 3] +
        (m[i * 4] * x) / (m[0] ** 2 + m[4] ** 2 + m[8] ** 2) +
        (m[i * 4 + 1] * y) / (m[1] ** 2 + m[5] ** 2 + m[9] ** 2)
    )
  );
}
function hitEd(e) {
  if (!edView) return null;
  let dir = rayEd(e),
    at = (t) =>
      unbend(
        edEye.map((v, i) => v + t * dir[i]),
        studioState.edFocus
      );
  function gap(t) {
    let [x, y, z] = at(t);
    return y - contactHeight(x, -z);
  }
  for (let t = 0.4; t < 160; t += 0.4)
    if (gap(t) <= 0) {
      let lo = t - 0.4,
        hi = t;
      for (let i = 0; i < 12; i++) {
        let m = (lo + hi) / 2;
        if (gap(m) > 0) lo = m;
        else hi = m;
      }
      let [x, y, z] = at(hi);
      if (-z < 0 || -z > draft.distance) return null;
      return [clamp(Math.round(-z), 10, draft.distance - 5), Math.round((x - center(-z)) * 10) / 10];
    }
  return null;
}
function pickEd(e) {
  let dir = rayEd(e),
    best = null,
    near = Infinity;
  for (let a of draft.items) {
    let v = localPoint(pathPoint(edPos(a)), studioState.edFocus).map((x, i) => x - edEye[i]);
    if (a.kind !== 'jump') v[1] -= 0.6;
    let t = dot(v, dir);
    if (t <= 0 || t >= near) continue;
    let delta = v.map((x, i) => x - dir[i] * t);
    if (a.kind === 'jump') delta[0] = Math.max(0, Math.abs(delta[0]) - 5.5);
    let r = a.kind === 'car' ? 2 : a.kind === 'barrier' || a.kind === 'boulder' ? 1.6 : 1;
    if (Math.hypot(...delta) < Math.max(r, t * 0.021)) {
      best = a;
      near = t;
    }
  }
  return best;
}
function sideLimit(k) {
  return k === 'car' ? 5 : 20;
}
function drawEd() {
  if (!drawingRoad) $('curves').disabled = !!draft.path?.[1];
  studioState.cursor = clamp(studioState.cursor, 0, draft.distance);
  edDirty = true;
  $('undoEd').disabled = !historyEd.length;
  $('redoEd').disabled = !futureEd.length;
}
$('scrub').oninput = () => {
  studioState.cursor = studioState.edFocus = +$('scrub').value;
  studioState.edSide = 0;
  drawEd();
};
$('focusEd').onclick = () => {
  studioState.edFocus = studioState.cursor = studioState.selected?.d ?? studioState.cursor;
  studioState.edSide = studioState.selected?.x || 0;
  edRange = 22;
  studioState.edYaw = 0;
  edTilt = 0.64;
  drawEd();
};
window.addEventListener('resize', () => {
  if (race.mode === 'editor') drawEd();
});
window.addEventListener('keyup', (e) => edKeys.delete(e.key.toLowerCase()));
window.addEventListener('blur', () => edKeys.clear());
$('studio').addEventListener('focusin', (e) => {
  if (['text', 'number', 'select-one'].includes(e.target.type)) edKeys.clear();
});
canvas.addEventListener(
  'wheel',
  (e) => {
    if (race.mode !== 'editor') return;
    e.preventDefault();
    edRange = clamp(edRange * Math.exp(clamp(e.deltaY * 0.00085, -0.22, 0.22)), 5, 95);
    drawEd();
  },
  { passive: false }
);
canvas.onpointerdown = (e) => {
  if (race.mode !== 'editor' || !edView) return;
  canvas.focus();
  canvas.setPointerCapture(e.pointerId);
  if (e.button !== 0 || e.altKey) {
    drag = { id: e.pointerId, orbit: true, x: e.clientX, y: e.clientY, yaw: studioState.edYaw, tilt: edTilt };
    return;
  }
  let hit = hitEd(e);
  if (tool === 'move') {
    studioState.selected = pickEd(e);
    if (hit) studioState.cursor = hit[0];
    if (studioState.selected) {
      studioState.cursor = studioState.selected.d;
      if (hit)
        drag = {
          id: e.pointerId,
          start: hit[0],
          across: hit[1],
          d: studioState.selected.d,
          x: studioState.selected.x,
          changed: false,
        };
    }
  } else {
    if (!hit) return sayEd('Click on the road or dirt between the start and finish.');
    if (draft.items.length >= 64) return sayEd('64 markers maximum.');
    let [d, x] = hit;
    if (tool !== 'jump' && Math.abs(x) > sideLimit(tool))
      return sayEd('Place cars on the road and props within 20 m of its centre.');
    rememberEd();
    studioState.selected =
      tool === 'jump'
        ? { kind: 'jump', d, height: 3, width: 9 }
        : tool === 'car'
          ? { kind: 'car', d, x, speed: 0, style: 0 }
          : { kind: tool, d, x, angle: 0 };
    draft.items.push(studioState.selected);
    studioState.cursor = d;
    setTool('move');
  }
  syncEd();
};
canvas.onpointermove = (e) => {
  if (race.mode !== 'editor' || !edView) return;
  if (!drag) {
    if (tool !== 'move') {
      edHover = hitEd(e);
      drawEd();
    }
    return;
  }
  if (drag.id !== e.pointerId) return;
  if (drag.orbit) {
    studioState.edYaw = drag.yaw - (e.clientX - drag.x) * 0.005;
    edTilt = clamp(drag.tilt + (e.clientY - drag.y) * 0.004, 0.13, 1.53);
    drawEd();
    return;
  }
  let hit = hitEd(e);
  if (!hit || !studioState.selected) return;
  if (!drag.changed) {
    rememberEd();
    drag.changed = true;
  }
  studioState.selected.d = studioState.cursor = clamp(drag.d + hit[0] - drag.start, 10, draft.distance - 5);
  if (studioState.selected.kind !== 'jump') {
    let l = sideLimit(studioState.selected.kind);
    studioState.selected.x = clamp(Math.round(10 * (drag.x + hit[1] - drag.across)) / 10, -l, l);
  }
  drawEd();
};
canvas.onlostpointercapture = () => {
  if (race.mode === 'editor') {
    drag = null;
    syncEd();
  }
};
const slotEd = 'speedhogs.course.1';
$('saveEd').onclick = () => {
  try {
    localStorage.setItem(slotEd, JSON.stringify(draft));
    sayEd('Saved locally · ' + draft.name);
  } catch {
    sayEd('Browser storage unavailable. Use Export JSON.');
  }
};
$('loadEd').onclick = () => {
  try {
    replaceEd(JSON.parse(localStorage.getItem(slotEd)));
    sayEd('Loaded · ' + draft.name);
  } catch {
    sayEd('No valid local save found.');
  }
};
$('exportEd').onclick = () => {
  let a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(draft, null, 2)], { type: 'application/json' }));
  a.download = draft.name.replace(/[^a-z0-9_-]/gi, '_') + '.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
};
$('importEd').onclick = () => $('fileEd').click();
$('fileEd').onchange = async (e) => {
  let f = e.target.files[0];
  if (!f) return;
  try {
    if (f.size > 65536) throw Error();
    replaceEd(JSON.parse(await f.text()));
    sayEd('Imported · ' + draft.name);
  } catch {
    sayEd('Invalid course file. Current edits kept.');
  }
  e.target.value = '';
};
function raceEd(section) {
  leave3();
  studioState.lastMarker = section ? studioState.cursor : null;
  track.course = validateEd(copyEd(draft));
  track.length = track.course.distance;
  track.path3 = makePath(track.course.path, track.length);
  track.curveScale = track.course.curves;
  track.hillScale = track.course.hills;
  jumpCrests.splice(
    0,
    jumpCrests.length,
    ...track.course.items.filter((a) => a.kind === 'jump').map((a) => [a.d, a.height, a.width])
  );
  for (let g of surfaceCache.values()) gl.deleteBuffer(g.b);
  surfaceCache.clear();
  contactRows.fill(undefined);
  track.fixtures.clear();
  sceneryBodies.clear();
  if (markingGeometry) markingGeometry.start = null;
  graphics.bound = null;
  $('finishDist').textContent = track.length.toLocaleString() + ' m';
  $('courseMeta').textContent = track.course.name + ' · ' + track.length / 1000 + ' KM';
  $('studio').hidden = true;
  drag = null;
  startRace();
  if (section) {
    testAt = Math.max(0, studioState.cursor - 100);
    race.p.d = testAt;
    race.p.alt = hill(race.p.d);
    race.p.pitch = roadPitch(race.p.d);
    resetHeading();
    graphics.camY = hill(race.p.d - 8) + 3;
    graphics.lookY = hill(race.p.d + 13) + 1;
    race.rivals = [];
    $('placeCount').textContent = 'SOLO TEST';
    noticeText('TEST RUN · E TO EDIT');
    updateHud();
  }
}
$('trySection').onclick = () => raceEd(true);
$('playCourse').onclick = () => raceEd(false);

export {
  clearGeometry,
  draft,
  drawEd,
  editorKeys,
  openEditor,
  props3,
  rememberEd,
  render3,
  resetProps,
  sayEd,
  syncEd,
};

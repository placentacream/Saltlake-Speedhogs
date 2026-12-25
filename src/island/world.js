import { gl, shader, program, an, ap, riderUV } from '../render/context.js';
import { graphics, race } from '../state.js';
import { model } from '../math.js';
import { blastSites } from '../race/throwables.js';
import { moving } from './moving.js';
import { drawMarks } from '../render/tracks.js';
import { island } from './runtime.js';
import { idFor, stream } from './stream.js';
import { vertexSource, fragmentSource } from './shaders.js';
import { backdrop, batch, ocean, tileLand } from './geometry.js';
import { treeMesh, sector } from './scenery.js';

let world;
function upload(m, buffer = null) {
  const data = m.data instanceof Float32Array ? m.data : new Float32Array(m.data);
  const b = buffer || gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, b);
  gl.bufferData(gl.ARRAY_BUFFER, data, buffer ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW);
  return { b, x: m.x, d: m.d, n: data.length / 10, bytes: data.byteLength, pose: model(m.x, 0, -m.d) };
}
function init() {
  const p = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertexSource],
    [gl.FRAGMENT_SHADER, fragmentSource],
  ]) {
    const stage = shader(type, source);
    gl.attachShader(p, stage);
    gl.deleteShader(stage);
  }
  for (const [at, name] of [
    [ap, 'position'],
    [an, 'normal'],
    [riderUV, 'paint'],
  ])
    gl.bindAttribLocation(p, at, name);
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p));
  const u = {};
  for (const name of [
    'vp',
    'light',
    'offset',
    'eye',
    'time',
    'enabled',
    'mood',
    'shadowTex',
    'rider',
    'count',
    'cuts[0]',
  ])
    u[name] = gl.getUniformLocation(p, name);
  const types = [0, 1, 2].map((kind) => ({
    mesh: upload(treeMesh(kind)),
    coords: [],
    buffer: gl.createBuffer(),
  }));
  const cache = new Map();
  return {
    p,
    u,
    types,
    stream: stream(island.map, cache),
    ext: gl.getExtension('ANGLE_instanced_arrays'),
    instance: gl.getAttribLocation(p, 'instance'),
    sky: upload(backdrop()),
    water: upload(ocean()),
    cache,
    bytes: 0,
    stats: {},
  };
}
function cached(w, id, create) {
  const cache = w.cache;
  let part = cache.get(id);
  if (part) {
    cache.delete(id);
  } else {
    part = upload(create());
    w.bytes += part.bytes;
    w.stats.uploads++;
    while (cache.size >= 540 || (w.bytes > 44 * 1024 * 1024 && cache.size)) {
      const key = cache.keys().next().value;
      const old = cache.get(key);
      gl.deleteBuffer(old.b);
      w.bytes -= old.bytes;
      cache.delete(key);
    }
  }
  cache.set(id, part);
  return part;
}
function clipped(x, d, y, r) {
  for (const a of graphics.clipPlanes) if (a[0] * x + a[1] * y - a[2] * d + a[3] < -r) return true;
  return false;
}

function guidance(route) {
  const map = island.map;
  const m = batch();
  if (!route) return m;
  const line = route.line;
  let total = 0,
    previous = 0;
  for (let i = 1; i < line.length && total < 190; i++) {
    const [x, d] = line[i],
      dx = x - line[i - 1][0],
      dd = d - line[i - 1][1],
      len = Math.hypot(dx, dd);
    total += len;
    if (total - previous < 22 || len < 0.1) continue;
    previous = total;
    const s = dx / len,
      c = dd / len;
    const v = (a, b) => {
      const X = x + c * a + s * b,
        D = d - s * a + c * b;
      return [X, D, map.heightAt(X, D) + 0.105];
    };
    const warning = route.advice && total <= route.advice.distance + 5;
    for (const side of [-1, 1]) {
      const a = v(0, 1.3),
        b = v(1.55 * side, -0.55);
      m.quad(a, b, [b[0], b[1], b[2] + 0.25], [a[0], a[1], a[2] + 0.25], warning ? 'ffc52e' : '21dfe5');
      m.quad(v(0, 0.12), v(1.55 * side, -1.72), b, a, warning ? 'ffb20a' : '13efee', 10);
    }
  }
  const gate = route.gate;
  if (gate) {
    const [x, d, y] = gate.point,
      dx = Math.cos(gate.heading),
      dd = -Math.sin(gate.heading);
    const finish = route.finish;
    const color = finish ? 'ffd132' : '0dedd9';
    for (const s of [-1, 1]) {
      m.box(x + dx * 11 * s, d + dd * 11 * s, y - 1, 1, 1, 11, color, 10);
      for (let i = 0; i < 3; i++) {
        m.beam(
          [x + dx * 11 * s, d + dd * 11 * s, y + 5 + i],
          [x + dx * 9 * s, d + dd * 9 * s, y + 3 + i],
          0.28,
          color,
          10
        );
      }
    }
    m.beam([x - dx * 11, d - dd * 11, y + 9], [x + dx * 11, d + dd * 11, y + 9], 0.39, color, 10);
  }
  return m;
}
export function drawIsland(vp, eye, p) {
  const w = (world ??= init()),
    { u, instance, ext } = w,
    map = island.map;
  const depth = graphics.shadowPass;
  if (!depth || !w.stats.draws) w.stats = { draws: 0, triangles: 0, uploads: 0, trees: 0 };
  if (!depth) {
    gl.useProgram(w.p);
    gl.enableVertexAttribArray(riderUV);
    gl.disableVertexAttribArray(instance);
    gl.vertexAttrib4f(instance, 0, 0, 0, 1);
    gl.uniformMatrix4fv(u.vp, false, vp);
    gl.uniformMatrix4fv(u.light, false, graphics.lightVP || vp);
    gl.uniform3fv(u.eye, eye);
    gl.uniform3f(u.rider, p.x, p.alt, -p.d);
    gl.uniform1f(u.time, race.elapsed);
    gl.uniform1f(u.enabled, graphics.shadow ? 1 : 0);
    gl.uniform1f(u.mood, island.mood || 0);
    gl.uniform1i(u.shadowTex, 0);
    const cuts = [];
    for (const b of blastSites)
      if (b.radius && Math.hypot(b.x - p.x, b.d - p.d) < 260 && cuts.length < 48)
        cuts.push(b.x, -b.d, b.radius, b.base);
    gl.uniform1i(u.count, cuts.length / 4);
    if (cuts.length) gl.uniform4fv(u['cuts[0]'], new Float32Array(cuts));
  }
  function bind(part, x = part.x, d = part.d, y = 0) {
    gl.bindBuffer(gl.ARRAY_BUFFER, part.b);
    gl.vertexAttribPointer(ap, 3, gl.FLOAT, false, 40, 0);
    if (depth) gl.uniformMatrix4fv(graphics.shadow.sm, false, part.pose);
    else {
      gl.vertexAttribPointer(an, 3, gl.FLOAT, false, 40, 12);
      gl.vertexAttribPointer(riderUV, 4, gl.FLOAT, false, 40, 24);
      gl.uniform3f(u.offset, x - eye[0], y - eye[1], -d - eye[2]);
    }
  }
  function draw(part, x, d, y) {
    if (!part.n) return;
    bind(part, x, d, y);
    gl.drawArrays(gl.TRIANGLES, 0, part.n);
    w.stats.draws++;
    w.stats.triangles += part.n / 3;
  }
  const ex = eye[0],
    ed = -eye[2];
  function tile(i, j, span) {
    const x = (i + 0.5) * span,
      d = (j + 0.5) * span;
    const dist = Math.hypot(
      Math.max(0, Math.abs(x - ex) - span / 2),
      Math.max(0, Math.abs(d - ed) - span / 2)
    );
    if (dist > (depth ? 115 : 1840) || clipped(x, d, -20, Math.hypot(span * 0.71, 154))) return;
    if (span > 96 && dist < (span === 384 ? 489 : 234)) {
      for (let b = 0; b < 2; b++) for (let a = 0; a < 2; a++) tile(i * 2 + a, j * 2 + b, span / 2);
      return;
    }
    const stride = span === 96 ? (dist < 115 ? 4 : 12) : span === 192 ? 16 : dist < 930 ? 32 : 48;
    const id = idFor(i, j, span, stride);
    draw(cached(w, id, () => w.stream.take(id) ?? tileLand(map, i, j, span, stride)));
  }
  const I = Math.floor(ex / 384),
    J = Math.floor(ed / 384),
    range = depth ? 1 : 5;
  for (let i = I - range; i <= I + range; i++) for (let j = J - range; j <= J + range; j++) tile(i, j, 384);

  // All repetitions of one species are batched into one instanced draw.
  for (const t of w.types) t.coords.length = 0;
  for (const [key, g] of map.districts.groups) {
    const x = (g.i + 0.5) * sector,
      d = (g.j + 0.5) * sector;
    const distance = Math.hypot(x - ex, d - ed);
    if (distance > (depth ? 270 : 1960) || clipped(x, d, 0, 224)) continue;
    const detail = distance < 440;
    if (g.props.length) {
      const lod = detail ? 0 : distance < 900 ? 1 : 2;
      draw(
        cached(w, 's' + key + '/' + lod, () => {
          const m = batch(x, d);
          for (const item of g.props) if (item.range >= [0, 590, 1050][lod]) item.build(m, detail);
          return m;
        })
      );
    }
    if (distance > 795) continue;
    for (const tree of g.trees) {
      const { x, d, y, h, kind } = tree;
      if (clipped(x, d, y + h * 0.5, h)) continue;
      const t = w.types[kind];
      if (depth || !ext) {
        const part = t.mesh;
        bind(part, x, d, y);
        if (depth) gl.uniformMatrix4fv(graphics.shadow.sm, false, model(x, y, -d, h, h, h));
        else gl.vertexAttrib4f(instance, 0, 0, 0, h);
        gl.drawArrays(gl.TRIANGLES, 0, part.n);
        if (!depth) gl.vertexAttrib4f(instance, 0, 0, 0, 1);
      } else t.coords.push(x - ex, y - eye[1], -d - eye[2], h);
      w.stats.trees++;
    }
  }
  const actors = moving(island.life, p, depth, clipped, map, island.boat, island.progress?.rings);
  if (actors.data.length) {
    w.actors = upload(actors, w.actors?.b);
    draw(w.actors);
    if (!depth) w.stats.movingTriangles = w.actors.n / 3;
  }
  if (!depth) {
    if (ext) {
      gl.enableVertexAttribArray(instance);
      ext.vertexAttribDivisorANGLE(instance, 1);
      for (const { mesh, coords, buffer } of w.types) {
        if (!coords.length) continue;
        bind(mesh, ex, ed, eye[1]);
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(coords), gl.DYNAMIC_DRAW);
        gl.vertexAttribPointer(instance, 4, gl.FLOAT, false, 16, 0);
        ext.drawArraysInstancedANGLE(gl.TRIANGLES, 0, mesh.n, coords.length / 4);
        w.stats.draws++;
        w.stats.triangles += (mesh.n * coords.length) / 12;
      }
      ext.vertexAttribDivisorANGLE(instance, 0);
      gl.disableVertexAttribArray(instance);
      gl.vertexAttrib4f(instance, 0, 0, 0, 1);
    }
    const routes = (w.routes ??= []);
    const owner = (routes[p.local || 0] ??= {});
    const route = p.local ? p.route : island.route;
    if (owner.route !== route) {
      owner.route = route;
      owner.arrows = upload(guidance(route), owner.arrows?.b);
    }
    if (owner.arrows) draw(owner.arrows);
    draw(w.water, ex, ed);
    draw(w.sky, ex, ed, eye[1]);
    gl.disableVertexAttribArray(riderUV);
    gl.useProgram(program);
    if (race.mode === 'race')
      w.stream.ahead(p.x + Math.sin(p.camera ?? p.heading) * 32, p.d + Math.cos(p.camera ?? p.heading) * 32);
    island.stats = { ...w.stats, cached: w.cache.size, bytes: w.bytes, ...w.stream.stats };
    drawMarks(p.d);
  }
  graphics.bound = null;
}

import { an, ap, canvas, gl, program, uAO, ue, ul, useShadow, uvp } from './context.js';
import { I, mul, ortho, view } from '../math.js';
import { graphics } from '../state.js';
import { ball, box } from './mesh.js';
import { rand } from '../world/terrain.js';
import { drawApePose } from '../race/passengers.js';
import { dollDraw, hairStep } from './rider.js';
import { applyStudio } from './theme.js';
import { beginScene, finishScene } from './post.js';
import { flushParts, instanceExt, instanceFlag } from './batching.js';
import { medalPaint, podiumSlots, results } from '../race/results.js';

function celebrate(actor, x, floor, t, dt, place) {
  const wave = Math.sin(t * 4.7),
    sway = Math.sin(t * 3.1),
    bounce = Math.max(0, Math.sin(t * 3.9));
  const lift = place === 0 ? 0.16 * bounce * bounce : 0,
    lean = 0.056 * sway;
  const pt = (u, y, z = 0) => [x - u + lean * Math.max(0, y - 0.8), floor + y + lift, z];
  const hip = 0.91 - 0.045 * Math.max(0, -wave);
  const points = [pt(0, hip), pt(0, hip + 0.51), pt(0, hip + 0.82, 0.02)];
  for (const s of [-1, 1]) {
    const high = place === 0 || s === (place === 1 ? 1 : -1);
    const a = high ? 0.41 + 0.34 * Math.sin(t * 5.7 + s) : 1.68 + 0.29 * wave;
    const shoulder = hip + 0.5 + s * 0.04 * sway;
    const e = 0.245 + 0.317 * Math.sin(a),
      ey = shoulder + 0.317 * Math.cos(a);
    const fore = high ? a - 0.36 + 0.42 * wave : 1.39 + 0.49 * wave;
    points.push(
      pt(s * 0.245, shoulder),
      pt(s * e, ey, 0.052),
      pt(s * (e + 0.288 * Math.sin(fore)), ey + 0.288 * Math.cos(fore), 0.18),
      pt(s * 0.14, hip),
      pt(s * 0.19, 0.51, 0.13 + 0.05 * wave),
      pt(s * 0.216, 0.103, 0.01)
    );
  }
  if (actor.ape) {
    const limbs = [pt(0, 0.73), pt(0, 1.27), pt(0, 1.69, 0.23)];
    for (const s of [-1, 1])
      limbs.push(
        pt(s * 0.52, 1.36),
        pt(s * 0.73, 1.77 + 0.15 * wave),
        pt(s * (0.54 + 0.16 * sway), 2.21 + 0.13 * wave, 0.18),
        pt(s * 0.3, 0.46),
        pt(s * 0.34, 0.13, 0.16)
      );
    drawApePose(limbs, 0, false);
    return;
  }
  const q = (actor.pose ??= {
    doll: {
      player: actor.player,
      racer: actor.name,
      color: actor.color,
      coat: actor.color,
      pedestrian: actor.pedestrian,
      points: points.map((pos) => ({ pos, vel: [0, 0, 0], radius: 0.14 })),
    },
  });
  q.doll.points.forEach((n, j) => {
    n.pos = points[j];
  });
  if (q.doll.player || q.doll.racer === 'VIPER') hairStep(q, dt);
  dollDraw(q);
  if (actor.pedestrian)
    for (const i of [5, 11]) {
      ball(I, actor.pedestrian.skin, ...points[i], 0.076, 0.084, 0.076);
      ball(I, '182433', ...points[i + 3], 0.096, 0.103, 0.15);
    }
}
function placeDigit(x, y, n) {
  const bars = ['bc', 'abged', 'abgcd'][n];
  for (const [k, u, v, w, h] of [
    ['a', 0, 1, 1.12, 0.23],
    ['b', 0.51, 0.5, 0.23, 1],
    ['c', 0.51, -0.5, 0.23, 1],
    ['d', 0, -1, 1.12, 0.23],
    ['e', -0.51, -0.5, 0.23, 1],
    ['g', 0, 0, 1.12, 0.23],
  ]) {
    if (bars.includes(k))
      box(
        I,
        '122231',
        x + 0.158 * (u - (n === 0 ? 0.51 : 0)),
        y + 0.158 * v,
        0.74,
        0.158 * w,
        0.158 * h,
        0.04
      );
  }
}
function renderAwards(dt) {
  const t = (results.clock += dt);
  beginScene();
  gl.clearColor(0.047, 0.091, 0.143, 1);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.useProgram(program);
  gl.enableVertexAttribArray(ap);
  gl.enableVertexAttribArray(an);
  gl.uniform1i(instanceFlag, 0);
  applyStudio();
  gl.uniform1f(useShadow, 0);
  gl.uniform4f(uAO, 0, 0, 0, 0);
  gl.uniform1f(gl.getUniformLocation(program, 'uJungle'), 0);
  gl.uniform1f(gl.getUniformLocation(program, 'uCoastSky'), 0);
  const eye = [0, 3.04, 12],
    aspect = canvas.width / canvas.height,
    w = Math.max(4.2, aspect * 2);
  gl.uniformMatrix4fv(
    uvp,
    false,
    mul(ortho(-w, w, -w / aspect, w / aspect, 0.1, 32), view(eye, [0, 1.89, 0]))
  );
  gl.uniformMatrix4fv(ul, false, I);
  gl.uniform3fv(ue, eye);
  graphics.clipPlanes = null;
  graphics.bound = null;
  for (let j = 0; j < 3; j++) {
    const i = podiumSlots[j],
      x = (j - 1) * 2.8,
      h = [1.13, 0.79, 0.5][i],
      row = results.order[i];
    const col = row ? medalPaint[i] : '344553';
    box(I, '23394a', x, (h - 0.07) / 2, 0, 2.77, h - 0.07, 1.41);
    box(I, col, x, h - 0.043, 0, 2.77, 0.086, 1.47);
    box(I, col, x, h * 0.45, 0.714, 0.58, 0.41, 0.035);
    placeDigit(x, h * 0.45, i);
    if (!row) continue;
    const group = (row.group ??= [row, ...row.passengers.map((w) => (w.ape ? w : { pedestrian: w }))]);
    for (const [k, actor] of group.entries()) {
      const center = x + (k - (group.length - 1) / 2) * 1.23;
      ball(I, '152433', center, h + 0.012, 0, 0.55, 0.012, 0.32);
      celebrate(actor, center, h, t + i * 1.93 + k * 1.7, dt, i);
    }
  }
  // Chequered backdrop, trim and drifting confetti, batched on phones.
  graphics.batchCity = !!instanceExt;
  try {
    for (let i = -10; i <= 10; i++)
      for (let k = 0; k < 2; k++)
        box(I, (i + k) % 2 ? '345165' : '172d40', i * 0.43, 2.82 + k * 0.43, -1.8, 0.43, 0.43, 0.05);
    for (const x of [-3.94, -1.42, 1.42, 3.94]) box(I, '62e2d5', x, 1.7, -1.6, 0.029, 3.4, 0.04);
    for (let i = 0; i < 75; i++) {
      const x = 8.5 * (rand(i) - 0.5) + 0.18 * Math.sin(t * 2 + i),
        y = 4.3 - ((t * (0.58 + rand(i + 3) * 0.53) + rand(2 * i) * 5) % 4.6);
      box(
        I,
        ['ffc044', 'f47468', '5cebdd', 'fffee6'][i % 4],
        x,
        y,
        i % 4 === 0 ? 0.93 : -1,
        0.05,
        0.105,
        0.016,
        t * 4 + i,
        t * 2.7 + i,
        i
      );
    }
    flushParts();
    finishScene({ contrast: 1.05, saturation: 1.1, bloom: 0.45, warmth: 0 }, 0, t);
  } finally {
    graphics.batchCity = false;
  }
}

export { renderAwards };

import { parkCamera } from '../park/camera.js';
import { drawPark } from '../park/world.js';
import { City } from '../world/city.js';
import { batchParts } from './batching.js';
import { an, bikeAO, canvas, gl, ortho, program, uAO, ue, ul, useShadow, ust, uvp } from './context.js';
import { graphics, race, track } from '../state.js';
import { I, PI, clamp, lerp, model, mul, perspective, view } from '../math.js';
import { ball, clipFor, cube, draw, rock, rod, streetMaps } from './mesh.js';
import { pathPoint, routeView } from '../world/path.js';
import { center, hill } from '../world/terrain.js';
import { road, scenery } from '../world/scenery.js';
import { inDebrisRange } from '../physics/wrecks.js';
import { bike } from './bike.js';
import { car, drawLoose } from './car.js';
import { contactHeight, flipPivot } from '../physics/suspension.js';
import { field } from '../physics/contact.js';
import { entries } from '../race/rivals.js';
import { bikeDistance, changingSeat, playerBody } from '../race/walking.js';
import { aimMark, drawPistol, gunDirection, recoilAim, shotLine } from '../race/weapons.js';
import { drawFires, puff } from '../race/explosions.js';

function updateBikeAO() {
  const m = model(
    center(race.p.d) + race.p.x,
    race.p.alt,
    -race.p.d,
    1,
    1,
    1,
    -race.p.heading,
    race.p.lean || 0,
    race.p.pitch || 0
  );
  flipPivot(m, race.p);
  const pts = [
    [0, 0.43 + (race.p.frontTravel || 0), -0.83],
    [0, 0.43 + (race.p.rearTravel || 0), 0.77],
    [0, 0.48, 0],
  ];
  pts.forEach(([x, y, z], i) => {
    let a = m[12] + m[0] * x + m[4] * y + m[8] * z,
      b = m[13] + m[1] * x + m[5] * y + m[9] * z,
      c = m[14] + m[2] * x + m[6] * y + m[10] * z;
    let ground = contactHeight(a, -c, b),
      q = pathPoint([a, ground, c]);
    gl.uniform4f(
      bikeAO[i],
      q[0],
      q[1],
      q[2],
      race.wreck ? 100 : Math.max(0, b - ground - (i === 2 ? 0.3 : 0.43))
    );
  });
}

function followTurn(r, heading, dt, slow) {
  const lag = 0.16,
    wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const trail = (r.chase ??= { time: 0, samples: [{ time: 0, yaw: r.camera }] });
  if (!(dt > 0)) return;
  trail.time += dt;
  const samples = trail.samples,
    cutoff = trail.time - lag;
  samples.push({ time: trail.time, yaw: heading });
  while (samples.length > 2 && samples[1].time <= cutoff) samples.shift();
  const [a, b] = samples;
  const target = a.yaw + wrap(b.yaw - a.yaw) * clamp((cutoff - a.time) / (b.time - a.time), 0, 1);
  const gap = wrap(target - r.camera);
  const rate = lerp(5.2, 3.8, slow) + Math.min(3, Math.abs(gap) * 2);
  const catchup = clamp((Math.abs(gap) - 1.15) / 0.85, 0, 1);
  const response = rate * lerp(0.72 - 0.56 * slow, 1, catchup);
  const step = gap * (1 - Math.exp(-response * dt));
  const limit = dt * (0.27 + 3 * catchup + 6 * (1 - slow) ** 3);
  r.camera += clamp(step, -limit, limit);
}
// Use sustained frame timings to avoid resizing on isolated stalls.
let renderScale = 1,
  frameWindow = 0,
  frameSum = 0;
function render(dt, shot) {
  if (race.mode === 'race' && dt > 0 && !document.hidden) {
    frameSum += dt;
    if (++frameWindow >= 90) {
      const mean = frameSum / frameWindow;
      if (mean > 0.023) renderScale = Math.max(0.75, renderScale - 0.125);
      else if (mean < 0.0175) renderScale = Math.min(1, renderScale + 0.125);
      frameWindow = frameSum = 0;
    }
  }
  let w = canvas.clientWidth,
    h = canvas.clientHeight,
    ratio =
      Math.min(devicePixelRatio || 1, 1, Math.sqrt(1350000 / Math.max(1, w * h))) *
      (shot ? shot.scale : Math.min(1, Math.max(renderScale, 720 / h)));
  if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
    canvas.width = Math.round(w * ratio);
    canvas.height = Math.round(h * ratio);
  }
  const {
    d,
    x,
    baseY,
    reverseView,
    dir,
    forward,
    eye,
    target,
    fov,
    offset = 0,
    heightOffset = 0,
  } = shot || (race.park ? parkCamera(race.p, race.park) : raceCamera(dt));
  function drawTraffic(behind, ahead) {
    if (reverseView) [behind, ahead] = [ahead, behind];
    for (const e of entries)
      if (e.bike && e.bike.d > d - behind && e.bike.d < d + ahead) {
        bike(e.bike);
        City.drawWalker(e.runner);
      }
    for (const t of race.traffic) if (t.d > d - behind && t.d < d + ahead) car(t);
    // The police wreck can slide far from the rider's last race position.
    for (const r of race.rivals)
      if (r.debris ? r.debris.some(inDebrisRange) : r.police || (r.d > d - behind && r.d < d + ahead))
        bike(r);
    bike(race.parkedBike || race.p, true);
    drawLoose();
  }
  function world() {
    const depth = graphics.shadowPass;
    if (race.park) {
      drawPark(matrix, eye, race.p);
      bike(race.p, true);
      return;
    }
    if (depth || !track.course?.city) road(d, reverseView);
    scenery(d, reverseView);
    if (depth) drawTraffic(20, 110);
    else drawTraffic(150, 320);
    if (!depth && track.course?.city) road(d, reverseView);
  }
  const projection = perspective(
    (fov * PI) / 180,
    canvas.width / Math.max(1, canvas.height),
    0.22,
    race.park ? 1900 : 470
  );
  // An off-axis projection keeps the point of interest clear of the menu.
  projection[8] = -offset;
  projection[9] = -heightOffset;
  const matrix = mul(projection, view(eye, target));
  graphics.gunMatrix = matrix;
  graphics.gunEye = eye;
  aimMark.style.display =
    race.p.gun && race.mode === 'race' && !race.wreck && !changingSeat() ? 'block' : 'none';
  if (graphics.shadow) {
    let focus = [x + dir * 23, baseY, -d - forward * 23],
      sunEye = [focus[0] - 65, focus[1] + 90, focus[2] + 45];
    graphics.lightVP = mul(ortho(-58, 58, -76, 76, 1, 230), view(sunEye, focus));
    graphics.lightVP = routeView(graphics.lightVP, d);
    for (const k of [12, 13])
      graphics.lightVP[k] =
        (Math.round(graphics.lightVP[k] * graphics.shadow.size * 0.5) * 2) / graphics.shadow.size;
    gl.bindFramebuffer(gl.FRAMEBUFFER, graphics.shadow.fb);
    gl.viewport(0, 0, graphics.shadow.size, graphics.shadow.size);
    gl.clearColor(1, 1, 1, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(graphics.shadow.sp);
    gl.disableVertexAttribArray(an);
    gl.uniformMatrix4fv(graphics.shadow.sl, false, graphics.lightVP);
    graphics.shadowPass = true;
    graphics.clipPlanes = clipFor(graphics.lightVP);
    graphics.bound = null;
    if (shot) batchParts(world);
    else world();
    graphics.shadowPass = false;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  gl.viewport(0, 0, canvas.width, canvas.height);
  gl.clearColor(0.62, 0.77, 0.81, 1);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.useProgram(program);
  for (let unit = 1; unit <= 2; unit++) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, streetMaps[unit]);
  }
  gl.activeTexture(gl.TEXTURE0);
  gl.enableVertexAttribArray(an);
  graphics.bound = null;
  gl.uniform1f(useShadow, graphics.shadow ? 1 : 0);
  gl.uniformMatrix4fv(ul, false, graphics.lightVP || I);
  if (graphics.shadow) {
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, graphics.shadow.tex);
    gl.uniform1i(ust, 0);
  }
  const vp = routeView(matrix, d);
  graphics.clipPlanes = clipFor(vp);
  gl.uniformMatrix4fv(uvp, false, vp);
  gl.uniform3fv(ue, pathPoint(eye));
  gl.uniform4f(uAO, race.p.x, -race.p.d, 0, 0);
  updateBikeAO();
  if (shot) batchParts(world);
  else world();
  drawFires();
  if (race.p.gun && !race.wreck && !changingSeat() && playerBody() && !playerBody().doll.points[11].island) {
    let a = playerBody().doll.points[11].pos,
      dir = gunDirection();
    if (dir) {
      drawPistol(a, recoilAim(dir));
      if (shotLine && performance.now() < shotLine.until)
        rod(
          I,
          'ffe5a0',
          a.map((v, i) => v + dir[i] * 0.29),
          shotLine.end,
          0.012
        );
    }
  }
  for (let v of race.particles) {
    let size = v.size * Math.max(0.05, v.life / v.max);
    if (v.blast === 'flash') {
      let f = v.life / v.max,
        sz = v.size * (1.5 - f * 0.5);
      puff(I, 'ff8c24', v.x, v.y, v.z, sz, sz, sz);
      puff(I, 'fff5ce', v.x, v.y, v.z, sz * 0.78, sz * 0.78, sz * 0.78);
      continue;
    }
    if (v.blast) {
      let smoke = v.blast === 'smoke',
        age = 1 - v.life / v.max,
        sz = v.size * (0.6 + age * 2);
      puff(
        I,
        smoke ? '514b45' : age < 0.25 ? 'fff0a0' : age < 0.6 ? 'ff9a28' : 'b83b12',
        v.x,
        v.y,
        v.z,
        sz,
        sz,
        sz
      );
      continue;
    }
    if (v.blood) {
      ball(I, 'ac1826', v.x, v.y, v.z, size, size, size);
      continue;
    }
    draw(
      v.sparks ? cube : rock,
      model(v.x, v.y, v.z, size, v.sparks ? size * 0.65 : size, size * (v.sparks ? 2.4 : 1)),
      v.sparks ? 'ffc262' : 'b8a17c'
    );
  }
}

export { render };

function raceCamera(dt) {
  // Update cosmetic pose once per frame, shared by shadow and main passes.
  let dabTarget =
    race.p.grounded && !race.wreck
      ? clamp(race.p.bar * 5 || 0, -1, 1) * clamp((32 - Math.abs(race.p.speed)) / 15, 0, 1)
      : 0;
  race.p.balanceDab = lerp(race.p.balanceDab || 0, dabTarget, 1 - Math.exp(-dt * 3.5));
  let d = race.p.d,
    shake = race.crash ? Math.sin(performance.now() * 0.058) * race.crash * 0.38 : 0,
    back = (race.wreck ? 10.5 : 7.8) + (race.boosting ? 0.32 : 0),
    air = Math.max(0, race.p.alt - hill(d));
  let viewHeading = race.p.heading;
  if (race.wreck) viewHeading = race.p.camera;
  else if (!race.p.grounded && Math.hypot(race.p.speed, race.p.side) > 2)
    viewHeading += Math.atan2(race.p.side, race.p.speed);
  let slowTarget = clamp((12 - Math.abs(race.p.speed)) / 10, 0, 1) * (race.p.grounded && !race.wreck ? 1 : 0);
  let slowView = (race.p.cameraSlowView = lerp(
    race.p.cameraSlowView ?? slowTarget,
    slowTarget,
    1 - Math.exp(-dt * 4)
  ));
  if (!race.wreck && !race.foot) followTurn(race.p, viewHeading, dt, slowView);
  let dir = Math.sin(race.p.camera),
    forward = Math.cos(race.p.camera),
    x = center(d) + race.p.x;
  let ex = x - dir * back,
    ed = d - forward * back,
    tx = x + dir * lerp(6, 0.65, slowView),
    td = d + forward * lerp(6, 0.65, slowView);
  // Use a broad terrain sample for camera height, not individual gravel bumps.
  function cameraGround(x, d) {
    return (field(x, d) + field(x, d - 2) + field(x, d + 2) + field(x - 1, d) + field(x + 1, d)) / 5;
  }
  let baseY = cameraGround(x, d);
  let crashBody = race.wreck && race.p.debris?.find((q) => q.name === 'rider' && q.doll);
  let follow = null;
  if (race.wreck) {
    let rider = crashBody?.doll?.points?.[0]?.pos;
    let frame = race.p.debris?.find((q) => q.name === 'frame');
    let bikePos = frame ? [frame.x, frame.y, frame.z] : null;
    let bikeAir = frame ? frame.y - cameraGround(frame.x, -frame.z) : 0;
    let valid = (v) => v && v.every(Number.isFinite);
    let origin = race.wreck.origin || [center(race.wreck.start), -race.wreck.start];
    let distance = (v) => Math.hypot(v[0] - origin[0], v[2] - origin[1]);
    if (valid(rider) && valid(bikePos)) {
      let diff = distance(bikePos) - distance(rider);
      if (!race.wreck.followBike && ((race.wreck.time > 2.6 && diff > 5) || (bikeAir > 3 && diff > 1)))
        race.wreck.followBike = true;
      else if (race.wreck.followBike && diff < -2.5 && bikeAir < 2) race.wreck.followBike = false;
      follow = race.wreck.followBike ? bikePos : rider;
    } else follow = valid(rider) ? rider : valid(bikePos) ? bikePos : null;
  }
  // Follow actual bike elevation during ordinary jumps, with smooth landing recovery.
  let jumpTarget =
    !race.wreck && (!race.p.grounded || (track.course?.city && race.p.alt > City.deck - 0.42)) ? 1 : 0;
  race.p.jumpCameraBlend = lerp(
    race.p.jumpCameraBlend || 0,
    jumpTarget,
    1 - Math.exp(-dt * (jumpTarget ? 9 : 5))
  );
  let jumpBlend = race.wreck ? 0 : race.p.jumpCameraBlend;
  let eyeY = lerp(cameraGround(ex, ed), race.p.alt, jumpBlend) + (race.leanMode ? 2.83 : 3.05),
    targetY = lerp(cameraGround(tx, td) + 1.08, race.p.alt + 1.25, jumpBlend);
  if (follow) {
    let anchor = (race.wreck.cameraAnchor ??= [x, baseY + 1, -d]);
    for (let k = 0; k < 3; k++)
      anchor[k] = lerp(anchor[k], follow[k], 1 - Math.exp(-dt * (k === 1 ? 16 : 10)));
    x = anchor[0];
    d = -anchor[2];
    ex = x - dir * back;
    ed = d - forward * back;
    tx = x;
    td = d;
    eyeY = Math.max(cameraGround(ex, ed) + 2.2, anchor[1] + 2.9);
    targetY = anchor[1] + 0.35;
  }
  if (race.driven) {
    const gap = race.p.heading - race.p.camera;
    race.p.camera += Math.atan2(Math.sin(gap), Math.cos(gap)) * (1 - Math.exp(-dt * 8));
    dir = Math.sin(race.p.camera);
    forward = Math.cos(race.p.camera);
    back = 8.5;
    if (track.course?.city)
      for (let t = 2; t < back; t += 0.3) {
        if (City.wall(x - dir * t, d - forward * t, race.p.alt + 1.9, 0.2)) {
          back = t;
          break;
        }
      }
    ex = x - dir * back;
    ed = d - forward * back;
    tx = x + dir * 4;
    td = d + forward * 4;
    eyeY = Math.max(cameraGround(ex, ed) + 3.45, race.p.alt + 3.3);
    targetY = Math.max(cameraGround(tx, td), race.p.alt) + 0.85;
  } else if (race.foot) {
    const blend = race.foot.blend * race.foot.blend * (3 - 2 * race.foot.blend);
    d = lerp(d, race.foot.d, blend);
    x = lerp(x, race.foot.x, blend);
    baseY = race.foot.y;
    // Blend back to the bike along the shortest arc when mounting.
    const gap = race.foot.view - race.p.camera;
    const facing = race.p.camera + blend * Math.atan2(Math.sin(gap), Math.cos(gap));
    dir = Math.sin(facing);
    forward = Math.cos(facing);
    // Keep the bike in view while stepping off, particularly on narrow screens.
    const near = clamp(1 - (bikeDistance() - 1.1) / 3, 0, 1) * blend;
    x += 0.38 * (race.p.worldX - race.foot.x) * near;
    d += 0.38 * (race.p.d - race.foot.d) * near;
    back = lerp(back, 4.85, blend);
    // Change shoulders if aiming next to a wall. Keep the pivot outside the wall
    // even during the transition, before checking the rest of the camera arm.
    const blocked = (offset) =>
      track.course?.city && City.wall(x + forward * offset, d - dir * offset, race.foot.y + 1.6, 0.2);
    const shoulder = race.p.gun ? (blocked(0.72) ? -0.72 : 0.72) : 0;
    race.foot.aimOffset = lerp(race.foot.aimOffset || 0, shoulder, 1 - Math.exp(-dt * 14));
    if (blocked(race.foot.aimOffset * blend)) race.foot.aimOffset = 0;
    x += forward * race.foot.aimOffset * blend;
    d -= dir * race.foot.aimOffset * blend;
    // Bring the camera in immediately at walls and ease it back out around corners.
    if (track.course?.city) {
      for (let t = 0.15; t < back; t += 0.15) {
        if (City.wall(x - dir * t, d - forward * t, race.foot.y + 1.6, 0.2)) {
          back = Math.max(0.05, t - 0.15);
          break;
        }
      }
    }
    race.foot.boom = Math.min(back, lerp(race.foot.boom ?? back, back, 1 - Math.exp(-dt * 9)));
    back = race.foot.boom;
    ex = x - dir * back;
    ed = d - forward * back;
    // Keep looking ahead as the wall shortens the camera distance.
    const look = Math.max(0, 4.85 - back);
    tx = x + dir * look;
    td = d + forward * look;
    eyeY = Math.max(field(ex, ed) + 0.7, race.foot.y + 2.36);
    targetY = race.foot.y + 1.04;
  }
  let rough = track.course?.city ? 0 : clamp((Math.abs(race.p.x) - 5) / 3, 0, 1);
  graphics.camY = lerp(graphics.camY, eyeY, 1 - Math.exp(-dt * (follow ? 15 : lerp(9, 3.5, rough))));
  graphics.lookY = lerp(graphics.lookY, targetY, 1 - Math.exp(-dt * (follow ? 16 : lerp(10, 4, rough))));
  graphics.camY = Math.max(graphics.camY, field(ex, ed) + 0.65);
  // Put the longer draw distance in front of the walking camera in both passes.
  const reverseView = race.foot && !race.driven && forward < 0;
  const eye = [ex + shake, graphics.camY + shake * 0.28, -ed],
    target = [tx, graphics.lookY, -td];
  return { d, x, baseY, reverseView, dir, forward, eye, target, fov: 62 + (race.boosting ? 6 : 0) };
}

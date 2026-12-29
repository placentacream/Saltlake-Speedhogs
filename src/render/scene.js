import { drawMarks } from './tracks.js';
import { drawStrikes } from '../race/airstrike.js';
import { blastSites, cutScene, drawBlastSites } from '../race/throwables.js';
import { split, views } from '../island/local.js';
import { nearCar, nearBike, nearWalker } from '../island/moving.js';
import { island } from '../island/runtime.js';
import { drawIsland } from '../island/world.js';
import { boatCamera } from '../island/boating.js';
import { islandCamera } from '../island/camera.js';
import { drawPark } from '../park/world.js';
import { parkCamera } from '../park/camera.js';
import { contactHeight, flipPivot } from '../physics/suspension.js';
import { City } from '../world/city.js';
import {
  an,
  ap,
  canvas,
  gl,
  program,
  streetMaps,
  uAO,
  ue,
  ul,
  bikeAO,
  useShadow,
  ust,
  uvp,
  wildFog,
} from './context.js';
import { graphics, race, track } from '../state.js';
import { I, PI, clamp, lerp, model, mul, ortho, perspective, view } from '../math.js';
import { ball, clipFor, cube, draw, outside, rock, rod } from './mesh.js';
import { pathPoint, routeView } from '../world/path.js';
import { center, grade, hill, jungleInland } from '../world/terrain.js';
import { road, scenery } from '../world/scenery.js';
import { silverbacks } from '../race/passengers.js';
import { drawLoose, inDebrisRange } from '../physics/wrecks.js';
import { bike } from './bike.js';
import { flushParts, instanceExt } from './batching.js';
import { drawVapor, plume } from './vapor.js';
import { car, carHeight } from './car.js';
import { drawHauler, haulers } from '../race/haulage.js';
import { renderAwards } from './podium.js';
import { field } from '../physics/contact.js';
import { entries } from '../race/rivals.js';
import { bikeDistance, changingSeat, playerBody } from '../race/walking.js';
import { drawCoastSky, drawJungleMist } from './sky.js';
import { profilePass } from './profiling.js';
import {
  aimMark,
  drawPistol,
  gunDirection,
  mouseAim,
  recoilAim,
  shotLine,
  updateSight,
} from '../race/weapons.js';
import { drawFires, puff } from '../race/explosions.js';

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

const coarseScreen = matchMedia('(pointer:coarse)');
function tuneCityScale(fps) {}

function render(dt, shot) {
  const scale = shot?.scale ?? 1;
  let w = canvas.clientWidth,
    h = canvas.clientHeight,
    ratio = Math.min(devicePixelRatio || 1, 1) * scale;
  if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
    canvas.width = Math.round(w * ratio);
    canvas.height = Math.round(h * ratio);
  }
  if (race.mode === 'finished') return renderAwards(dt);
  if (!shot && split()) {
    const riders = [race.p, ...race.rivals.filter((r) => r.local)];
    const frames = views(canvas.width, canvas.height, riders.length);
    gl.disable(gl.SCISSOR_TEST);
    gl.clearColor(0.04, 0.08, 0.13, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    try {
      for (let i = 0; i < riders.length; i++) {
        const p = riders[i],
          rect = frames[i];
        let shot;
        if (i === 0) shot = raceCamera(dt);
        else {
          const speed = Math.hypot(p.speed, p.side);
          const slip = Math.atan2(p.side, p.speed);
          const travel = speed > 2 && (Math.abs(slip) > 0.32 || !p.grounded) ? p.heading + slip : p.heading;
          if (!p.dead) followTurn(p, travel, dt, clamp((12 - speed) / 10, 0, 1));
          shot = islandCamera(p, dt, false, rect[2] / rect[3]);
        }
        renderScene(dt, shot, rect, p);
      }
    } finally {
      gl.disable(gl.SCISSOR_TEST);
      gl.viewport(0, 0, canvas.width, canvas.height);
    }
    return;
  }
  renderScene(dt, shot, null, race.p);
}

function renderScene(dt, shot, rect, focusRider) {
  if (track.course?.island && (island.boat || (race.foot && !race.driven)) && focusRider === race.p)
    focusRider = island.position ?? focusRider;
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
    up,
  } = shot || (race.wild ? race.wild.camera(raceCamera(dt), dt) : raceCamera(dt));
  function drawTraffic(...a) {
    return profilePass((graphics.shadowPass ? 'shadow.' : 'main.') + 'traffic', drawTrafficRaw, ...a);
  }
  function drawTrafficRaw(behind, ahead) {
    return drawTrafficMeasured(behind, ahead);
  }
  function drawTrafficMeasured(behind, ahead) {
    if (track.course?.city && !graphics.shadowPass) behind = Math.min(behind, race.trailingLimit);
    if (reverseView) [behind, ahead] = [ahead, behind];
    if (haulers.length) {
      const batching = graphics.batchCity;
      graphics.batchCity = !!instanceExt;
      for (const q of haulers)
        if (q.d > d - behind - 6 && q.d < d + ahead + 6) drawHauler(q, Math.abs(q.d - d) < 85);
      graphics.batchCity = batching;
    }
    for (const e of entries)
      if (e.bike && e.bike.d > d - behind && e.bike.d < d + ahead) {
        bike(e.bike);
        City.drawWalker(e.runner);
      }
    if (track.course?.island) {
      for (const w of island.life.nearby)
        if (
          (w.role !== 'cycle' || w.points) &&
          (w.points || (w.x - focusRider.x) ** 2 + (w.d - focusRider.d) ** 2 < nearWalker ** 2) &&
          (!graphics.clipPlanes || !outside(model(w.x, w.alt + 1, -w.d, 2, 2, 2)))
        )
          City.drawWalker(w);
    }
    for (const t of race.traffic)
      if (
        (t.driverId == null ||
          t.tumble ||
          (t.x - focusRider.x) ** 2 + (t.d - focusRider.d) ** 2 < nearCar ** 2) &&
        t.d > d - behind &&
        t.d < d + ahead &&
        (!(track.course?.city || track.course?.island) ||
          !graphics.clipPlanes ||
          !outside(model(t.X, carHeight(t) + 0.7, -t.d, 2.5, 2, 3)))
      )
        car(t);
    // The police wreck can slide far from the rider's last race position.
    for (const r of race.rivals)
      if (
        r.debris
          ? r.debris.some(inDebrisRange)
          : r.police ||
            (r.d > d - behind &&
              r.d < d + ahead &&
              (r.driverId == null ||
                ((r.x - focusRider.x) ** 2 + (r.d - focusRider.d) ** 2 < nearBike ** 2 &&
                  (!graphics.clipPlanes || !outside(model(r.x, r.alt + 1, -r.d, 1.6, 2, 1.6))))))
      )
        bike(r);
    if (shot?.riders) for (const other of shot.riders) if (other.p !== race.p) bike(other.p);
    graphics.giant = race.wild?.giant || null;
    try {
      if (!island.boat && (!rect || Math.abs(race.p.d - d) < 330)) bike(race.parkedBike || race.p, true);
    } finally {
      graphics.giant = null;
    }
    drawLoose();
  }
  const projection = perspective(
    (fov * PI) / 180,
    rect ? rect[2] / rect[3] : canvas.width / Math.max(1, canvas.height),
    0.22,
    track.course?.island ? 2000 : race.wild?.far ?? 470
  );
  projection[8] = -offset;
  projection[9] = -heightOffset;
  const matrix = mul(projection, view(eye, target, up));
  graphics.aimShift = [offset, heightOffset, d];
  graphics.gunMatrix = matrix;
  graphics.gunEye = eye;
  const aiming = race.p.gun || race.p.grenade || race.p.airstrike;
  if (aiming) {
    if (race.foot && !race.driven && race.foot.controllerSight) {
      const gap = race.foot.view - (race.foot.cameraView ?? race.foot.view);
      const yaw = Math.atan2(Math.sin(gap), Math.cos(gap));
      mouseAim[0] =
        0.5 +
        clamp(
          Math.tan(clamp(yaw, -1.3, 1.3)) * Math.hypot(matrix[0], matrix[4], matrix[8]) * 0.5,
          -0.44,
          0.44
        );
    }
    updateSight();
  }
  aimMark.style.borderColor = race.p.airstrike
    ? '#ff2148'
    : race.p.dynamite
      ? '#ff573a'
      : race.p.grenade
        ? '#ffb634'
        : 'white';
  aimMark.style.display = aiming && race.mode === 'race' && !race.wreck && !changingSeat() ? 'block' : 'none';
  if (shot?.riders) gl.disable(gl.SCISSOR_TEST);
  if (graphics.shadow) {
    const shadowBegin = performance.now();
    let focus = [x + dir * 23, baseY, -d - forward * 23],
      sunEye = [focus[0] - 65, focus[1] + 90, focus[2] + 45];
    graphics.lightVP = mul(ortho(-58, 58, -76, 76, 1, 230), view(sunEye, focus));
    graphics.lightVP = routeView(graphics.lightVP, d);
    for (const k of [12, 13])
      graphics.lightVP[k] =
        (Math.round(graphics.lightVP[k] * graphics.shadow.size * 0.5) * 2) / graphics.shadow.size;
    if (rect) gl.disable(gl.SCISSOR_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, graphics.shadow.fb);
    gl.viewport(0, 0, graphics.shadow.size, graphics.shadow.size);
    gl.clearColor(1, 1, 1, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(graphics.shadow.sp);
    gl.enableVertexAttribArray(ap);
    gl.disableVertexAttribArray(an);
    gl.uniformMatrix4fv(graphics.shadow.sl, false, graphics.lightVP);
    graphics.shadowPass = true;
    graphics.clipPlanes = clipFor(graphics.lightVP);
    graphics.bound = null;
    if (track.course?.island) drawIsland(graphics.lightVP, eye, focusRider);
    else if (race.park) drawPark(graphics.lightVP, eye, race.p);
    else if (!race.wild?.ownGround) road(d, reverseView);
    graphics.batchCity = !!((track.course?.city || track.course?.island) && instanceExt && !track.path3);
    try {
      scenery(d, reverseView);
      drawTraffic(20, 110);
      if (track.course?.island) flushParts();
    } finally {
      graphics.batchCity = false;
    }
    graphics.shadowPass = false;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (graphics.passStats) graphics.passStats.shadowMs = performance.now() - shadowBegin;
  }
  const mainBegin = performance.now();
  if (shot?.riders) {
    const cx = canvas.width >> 1,
      cy = canvas.height >> 1,
      i = shot.slot;
    rect = [
      i % 2 ? cx : 0,
      i < 2 ? cy : 0,
      i % 2 ? canvas.width - cx : cx,
      i < 2 ? canvas.height - cy : cy,
    ];
  }
  if (rect) {
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(...rect);
    gl.viewport(...rect);
  } else gl.viewport(0, 0, canvas.width, canvas.height);
  const jf = track.course?.jungle ? jungleInland(d) : 0;
  if (track.course?.emerald) gl.clearColor(0.25, 0.46, 0.46, 1);
  else gl.clearColor(lerp(0.62, 0.29, jf), lerp(0.77, 0.39, jf), lerp(0.81, 0.32, jf), 1);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.useProgram(program);
  if (track.course?.jungle && jf < 0.999) drawCoastSky(eye, target, track.course?.emerald ? -jf : jf, d);
  if (race.wild) race.wild.sky(eye, target, fov, canvas.width / Math.max(1, canvas.height));
  else gl.uniform4f(wildFog, 0, 0, 0, 0);
  gl.uniform1f(gl.getUniformLocation(program, 'uJungle'), track.course?.jungle ? jungleInland(d) : 0);
  gl.uniform1f(
    gl.getUniformLocation(program, 'uCoastSky'),
    track.course?.emerald ? 2 : track.course?.jungle ? 1 : 0
  );
  for (let unit = 1; unit <= 2; unit++) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, streetMaps[unit]);
  }
  gl.activeTexture(gl.TEXTURE0);
  gl.enableVertexAttribArray(ap);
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
  gl.uniform4f(uAO, focusRider.x, -focusRider.d, 0, 0);
  updateBikeAO();
  cutScene(true);
  if (track.course?.island)
    drawIsland(
      mul(
        projection,
        view(
          [0, 0, 0],
          target.map((v, i) => v - eye[i])
        )
      ),
      eye,
      focusRider
    );
  else if (race.park) {
    drawPark(vp, eye, race.p);
    drawMarks(d);
  } else if (!track.course?.city && !race.wild?.ownGround) road(d, reverseView);
  graphics.batchCity = !!((track.course?.city || track.course?.island) && instanceExt && !track.path3);
  try {
    scenery(d, reverseView);
    // Vehicles queued with the scenery must not have crater holes cut in them.
    if (blastSites.length) flushParts();
    cutScene(false);
    drawTraffic(150, 320);
    if (track.course?.island) flushParts();
  } finally {
    graphics.batchCity = false;
  }
  if (blastSites.length) flushParts();
  if (track.course?.city) {
    cutScene(true);
    road(d, reverseView);
    if (blastSites.length) flushParts();
    cutScene(false);
  }
  drawBlastSites();
  drawFires();
  if (track.course?.city) City.drawCollapse();
  drawStrikes();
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
  profilePass('main.particles', () => {
    for (let v of race.particles) {
      let size = v.size * Math.max(0.05, v.life / v.max);
      if (v.gloveDust) {
        const age = 1 - v.life / v.max,
          r = v.size * (0.55 + Math.min(1, age * 5)) * (1 - age);
        puff(I, age < 0.32 ? 'fff1cd' : 'ccb99e', v.x, v.y, v.z, r, r * 0.77, r);
        continue;
      }
      if (v.tyreMist) {
        const age = 1 - v.life / v.max,
          w = v.size * (0.44 + 2.3 * Math.sqrt(age));
        plume(v.x, v.y, v.z, w, w * 0.78, age, -1, v.opacity * (1 - age) ** 1.45, v.seed);
        continue;
      }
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
        plume(
          v.x,
          v.y,
          v.z,
          1.34 * sz,
          1.54 * sz,
          age,
          smoke ? 0.28 * (1 - age) ** 3 : 1.22 * (1 - age) ** 2,
          0.85 * (1 - age * age),
          v.max * 38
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
  });
  drawVapor(vp);
  drawJungleMist(vp, eye, d);
  if (race.wild) race.wild.draw(vp, eye, target);
  if (graphics.passStats) graphics.passStats.mainMs = performance.now() - mainBegin;
}

export { followTurn, render, tuneCityScale };

export function trackBikeYaw(bike, dt, wreck = false, driven = false, foot = false) {
  let viewHeading = bike.heading;
  // Chase the direction of travel, not the rotating chassis, during a slide.
  const travelSpeed = Math.hypot(bike.speed, bike.side);
  const travelSlip = Math.atan2(bike.side, bike.speed);
  if (wreck) viewHeading = bike.camera;
  else if (!driven && !foot) {
    const sliding = Math.abs(travelSlip) > 0.32 || Math.abs(bike.spinRate || 0) > 1.5 || !bike.grounded;
    if (sliding && travelSpeed > 2) viewHeading = bike.heading + travelSlip;
    else if (sliding) viewHeading = bike.camera;
  }
  let slowTarget = clamp((12 - travelSpeed) / 10, 0, 1) * (bike.grounded && !wreck ? 1 : 0);
  let slowView = (bike.cameraSlowView = lerp(
    bike.cameraSlowView ?? slowTarget,
    slowTarget,
    1 - Math.exp(-dt * 4)
  ));
  if (race.park && !driven && !foot && !wreck) {
    const confidence = clamp(travelSpeed / Math.max(3, Math.abs(bike.vy) * 0.55), 0, 1);
    const diff = viewHeading - bike.camera;
    viewHeading = bike.camera + Math.atan2(Math.sin(diff), Math.cos(diff)) * confidence * confidence;
  }
  if (!wreck && !foot) followTurn(bike, viewHeading, dt, slowView);
  return slowView;
}

export function jumpCameraDelta(state, bike, enabled) {
  const last = state.lastBikeAlt;
  state.lastBikeAlt = enabled ? bike.alt : undefined;
  return enabled && !bike.grounded && Number.isFinite(last) ? bike.alt - last : 0;
}

export function raceCamera(dt) {
  if (track.course?.island && island.boat) return boatCamera(island.boat);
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
  const slowView = trackBikeYaw(race.p, dt, race.wreck, race.driven, race.foot);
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
    !race.wreck &&
    (!race.p.grounded || (track.course?.city && race.p.alt > hill(race.p.d) + City.deck - 0.42))
      ? 1
      : 0;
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
    // Follow the bonnet. Don't swing the camera with the rear axle on turn-in.
    const gap = race.p.heading - race.p.camera;
    race.p.camera += Math.atan2(Math.sin(gap), Math.cos(gap)) * (1 - Math.exp(-dt * 9));
    dir = Math.sin(race.p.camera);
    forward = Math.cos(race.p.camera);
    back = 7.7 + clamp(Math.abs(race.p.speed) / 28, 0, 1.5);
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
    const orbit = race.foot.frontView && !race.foot.mounting ? PI : 0;
    race.foot.orbit =
      race.p.gun || race.p.grenade || race.p.airstrike
        ? 0
        : lerp(race.foot.orbit || 0, orbit, 1 - Math.exp(-dt * 9));
    // Camera trails character yaw; controller sight leads the camera during turns.
    const viewTarget = race.foot.view + race.foot.orbit;
    if (!Number.isFinite(race.foot.cameraView)) race.foot.cameraView = race.p.camera;
    const viewGap = viewTarget - race.foot.cameraView;
    const yawGap = Math.atan2(Math.sin(viewGap), Math.cos(viewGap));
    // Controller aiming: free reticle travel before the camera begins to pan.
    // Keep the offset on release; only follow the excess outside the dead zone.
    if (
      (race.p.gun || race.p.grenade || race.p.airstrike) &&
      race.foot.controllerSight &&
      !race.foot.mounting &&
      !race.foot.fall
    ) {
      const focalX = 1 / ((Math.tan((31 * PI) / 180) * canvas.width) / Math.max(1, canvas.height));
      const deadYaw = Math.atan(0.48 / focalX); // 24% of screen width from centre
      const excess = Math.max(0, Math.abs(yawGap) - deadYaw);
      race.foot.cameraView += Math.sign(yawGap) * excess * (1 - Math.exp(-dt * 12));
    } else race.foot.cameraView += yawGap * (1 - Math.exp(-dt * 3.2));
    const gap = race.foot.cameraView - race.p.camera;
    const facing = race.p.camera + blend * Math.atan2(Math.sin(gap), Math.cos(gap));
    dir = Math.sin(facing);
    forward = Math.cos(facing);
    // Keep the bike in view while stepping off, particularly on narrow screens.
    const near = race.foot.fall
      ? 0
      : clamp(1 - (bikeDistance() - 1.1) / 3, 0, 1) * blend * (1 - race.foot.orbit / PI);
    x += 0.38 * (race.p.worldX - race.foot.x) * near;
    d += 0.38 * (race.p.d - race.foot.d) * near;
    const tumble = race.foot.fall ? 1 - (race.foot.fall.rise || 0) : 0;
    const followDistance = 4.85 - (1.65 * race.foot.orbit) / PI;
    back = lerp(back, followDistance + 2.15 * tumble, blend);
    // Change shoulders if aiming next to a wall. Keep the pivot outside the wall
    // even during the transition, before checking the rest of the camera arm.
    const blocked = (offset) =>
      track.course?.city && City.wall(x + forward * offset, d - dir * offset, race.foot.y + 1.6, 0.2);
    const shoulder = race.p.gun && !race.foot.fall ? (blocked(0.72) ? -0.72 : 0.72) : 0;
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
    const look = Math.max(0, followDistance - back);
    tx = x + dir * look;
    td = d + forward * look;
    eyeY = Math.max(field(ex, ed) + 0.7, race.foot.y + 2.36 + tumble);
    targetY = race.foot.y + 1.04 - 0.46 * tumble;
  }
  if (track.course?.city && (!race.foot || race.driven) && !race.wreck) {
    const slopeAhead = grade(d) * forward;
    eyeY += 1.1 * Math.max(0, -slopeAhead);
    targetY -= 3.2 * slopeAhead;
  }
  if (track.course?.jungle && !race.foot && !race.wreck && silverbacks.some((g) => g.riding)) {
    eyeY += 0.86;
    targetY += 0.22;
  }
  let rough = track.course?.openGround || track.course?.city ? 0 : clamp((Math.abs(race.p.x) - 5) / 3, 0, 1);
  const rise = jumpCameraDelta(race.p, race.p, !race.wreck && !race.foot && !race.driven);
  graphics.camY = lerp(graphics.camY + rise, eyeY, 1 - Math.exp(-dt * (follow ? 15 : lerp(9, 3.5, rough))));
  graphics.lookY = lerp(
    graphics.lookY + rise,
    targetY,
    1 - Math.exp(-dt * (follow ? 16 : lerp(10, 4, rough)))
  );
  graphics.camY = Math.max(graphics.camY, field(ex, ed) + 0.65);
  // Put the longer draw distance in front of the walking camera in both passes.
  const reverseView = race.foot && !race.driven && forward < 0;
  const eye = [ex + shake, graphics.camY + shake * 0.28, -ed],
    target = [tx, graphics.lookY, -td];
  // The driver also has a foot record (the rider waiting to climb out).
  // Aim at the active vehicle on the park's steep slopes and long flights.
  if (track.course?.island && !race.wreck && (race.driven || !race.foot))
    return islandCamera(race.p, dt, !!race.driven);
  if (race.park && !race.wreck && (race.driven || !race.foot))
    return parkCamera(race.p, race.park, dt, !!race.driven);
  return { d, x, baseY, reverseView, dir, forward, eye, target, fov: 62 + (race.boosting ? 6 : 0) };
}

function updateBikeAO() {
  if (race.driven || race.wreck || !graphics.aoOn) {
    for (const u of bikeAO) gl.uniform4f(u, 0, 0, 0, 100);
    return;
  }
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
    const a = m[12] + m[0] * x + m[4] * y + m[8] * z,
      b = m[13] + m[1] * x + m[5] * y + m[9] * z,
      c = m[14] + m[2] * x + m[6] * y + m[10] * z;
    const ground = contactHeight(a, -c, b),
      q = pathPoint([a, ground, c]);
    gl.uniform4f(bikeAO[i], q[0], q[1], q[2], Math.max(0, b - ground - (i === 2 ? 0.3 : 0.43)));
  });
}

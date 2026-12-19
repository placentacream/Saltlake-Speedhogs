import { City } from '../world/city.js';
import { $ } from '../render/context.js';
import { PI, clamp, lerp } from '../math.js';
import { graphics, race, track } from '../state.js';
import { center } from '../world/terrain.js';
import { advanceSwing, mounted } from './combat.js';
import { hairStep } from '../render/rider.js';
import { carHeight } from '../render/car.js';
import { keys } from './session.js';
import { noticeText } from '../ui/hud.js';
import { contactHeight } from '../physics/suspension.js';
import { roadside } from '../physics/contact.js';
import { carStopped, enterCar, exitCar, fallenDriver, nearbyCar } from './driving.js';
import { gunDirection, recoilAim } from './weapons.js';
import { clearInputs, touchPad } from './input.js';

// Weapon selection and attack timing belong to the player. Geometry and
// collision queries use the active body, which can be far from the bike.
function playerBody() {
  return race.driven ? null : race.foot ? race.foot.body : race.p.body;
}
function changingSeat() {
  return race.foot && (race.foot.mounting || race.foot.blend < 1 || !!race.foot.fall);
}
function cancelStrike() {
  race.p.swing = null;
  race.p.chargeSide = race.p.nextPunch = race.p.nextCharge = race.p.attackTimer = 0;
}

const mountButton = $('mountBike'),
  rideHelp = document.querySelector('.controls');
const rideHelpHTML = rideHelp.innerHTML;
const footLabels = { w: 'FORWARD', s: 'BACK', shift: 'RUN' };
const walkButtons = [...document.querySelectorAll('.touch [data-k]')].filter(
  (b) => b.dataset.k in footLabels
);
for (const b of walkButtons) b.dataset.rideLabel = b.textContent;
function walkingUI() {
  document.body.classList.toggle('walking', !!race.foot && !race.driven);
  document.body.classList.toggle('driving', !!race.driven);
  for (const b of touchPad.querySelectorAll('.steer')) {
    b.setAttribute(
      'aria-label',
      (race.foot && !race.driven ? 'Turn' : 'Steer') + (b.dataset.k === 'a' ? ' left' : ' right')
    );
  }
  document.querySelector('.meters .meterrow span').textContent = race.driven
    ? 'CAR CONDITION'
    : 'BIKE CONDITION';
  touchPad.querySelector('[data-k=" "]').textContent = race.driven ? 'REVERSE' : 'VAULT';
  rideHelp.innerHTML = race.driven
    ? '<b>W / Shift</b> gas &nbsp; <b>S</b> brake &nbsp; <b>Space</b> reverse<br><b>A / D</b> steer &nbsp; <b>F</b> get out when stopped'
    : race.foot
      ? '<b>← → / A D</b> turn &nbsp; <b>↑ ↓ / W S</b> walk &nbsp; <b>Shift</b> run &nbsp; <b>F</b> get on / in<br><b>M</b> weapon &nbsp; <b>J / K</b> attack &nbsp; <b>G</b> pistol'
      : rideHelpHTML;
  for (const b of walkButtons)
    b.textContent = race.driven
      ? b.dataset.k === 's'
        ? 'BRAKE'
        : b.dataset.rideLabel
      : race.foot
        ? footLabels[b.dataset.k]
        : b.dataset.rideLabel;
  updateMountButton();
}
function stopped() {
  return (
    !race.wreck &&
    race.p.grounded &&
    !race.p.wipeout &&
    !race.p.body?.hanging &&
    !race.p.body?.saving &&
    !race.p.flipActive &&
    Math.hypot(race.p.speed, race.p.side) < 0.45 &&
    Math.abs(race.p.vy) < 1.3 &&
    !race.boosting
  );
}
function bikeDistance() {
  return Math.hypot(race.foot.x - race.p.worldX, race.foot.d - race.p.d, race.foot.y - race.p.alt);
}
function canMount() {
  return bikeDistance() <= 2.15 && Math.abs(race.foot.y - race.p.alt) < 0.75;
}
function updateMountButton() {
  mountButton.hidden =
    race.mode !== 'race' ||
    !!race.foot?.fall ||
    (race.driven ? !carStopped(race.driven) : !race.foot && !stopped());
  if (mountButton.hidden) return;
  const car = nearbyCar(),
    away = race.foot && !race.driven && !car && !canMount();
  mountButton.disabled = !!away || !!race.foot?.mounting || race.foot?.blend < 1;
  $('bikeArrow').hidden = !away;
  let label = race.driven ? 'GET OUT' : car ? 'GET IN' : race.foot ? 'GET ON' : 'GET OFF';
  if (away) {
    const x = race.p.worldX - race.foot.x,
      d = race.p.d - race.foot.d;
    const a = Math.atan2(x, d) - race.foot.view;
    $('bikeArrow').style.transform = 'rotate(' + a + 'rad)';
    label = 'BIKE ' + Math.ceil(bikeDistance()) + ' m';
  }
  if ($('mountText').textContent !== label) $('mountText').textContent = label;
  $('mountKey').hidden = !!away;
}

// Standing capsule against scenery and traffic. Resolve both axes separately
// when walking so holding a diagonal against a wall slides along it.
function walkClear(x, d, y) {
  if (track.course?.city && City.walkBlocked(x, d, y)) return false;
  let clear = true;
  roadside(
    x,
    d,
    ([X, Y, Z, r]) => {
      if (Y + r > y + 0.08 && Y - r < y + 1.87 && Math.hypot(X - x, Z + d) < r + 0.29) clear = false;
    },
    1
  );
  if (!clear) return false;
  for (const t of race.traffic) {
    if (Math.abs(t.d - d) > 3.3 || Math.abs(carHeight(t) - y) > 1.65) continue;
    const dx = x - t.X,
      dd = d - t.d,
      c = Math.cos(t.az),
      s = Math.sin(t.az);
    if (Math.abs(dx * c - dd * s) < 1.28 && Math.abs(dx * s + dd * c) < 2.5) return false;
  }
  return true;
}
function toggleBike() {
  if (race.mode !== 'race' || race.foot?.mounting || race.foot?.fall) return;
  if (race.driven) {
    exitCar();
    return;
  }
  const car = nearbyCar();
  if (car) {
    enterCar(car);
    return;
  }
  if (race.foot) {
    if (race.foot.blend < 1) return;
    if (!canMount()) {
      noticeText('MOVE CLOSER TO A STOPPED CAR OR BIKE');
      return;
    }
    cancelStrike();
    race.foot.mounting = true;
    race.foot.blend = 1;
    race.foot.stride = 0;
    clearInputs();
    updateMountButton();
    return;
  }
  if (!stopped()) {
    noticeText('STOP TO GET OFF');
    return;
  }
  const c = Math.cos(race.p.heading),
    s = Math.sin(race.p.heading);
  for (const side of [-1, 1]) {
    const x = race.p.worldX + side * c * 1.08,
      d = race.p.d - side * s * 1.08,
      y = contactHeight(x, d, race.p.alt);
    if (Math.abs(y - race.p.alt) > 0.5 || !walkClear(x, d, y)) continue;
    clearInputs();
    Object.assign(race.p, {
      speed: 0,
      side: 0,
      vx: 0,
      vy: 0,
      frontOmega: 0,
      rearOmega: 0,
      lean: 0,
      leanV: 0,
      spinRate: 0,
      bar: 0,
      steer: 0,
      throttle: 0,
      brakePressure: 0,
      skid: 0,
      lifting: false,
      swing: null,
      attackTimer: 0,
      weightShift: 0,
      prevFAxle: null,
      prevRAxle: null,
      prevF: null,
      prevR: null,
      pitchRate: 0,
      body: null,
    });
    cancelStrike();
    mounted(race.p, 0);
    race.foot = {
      x,
      d,
      y,
      view: race.p.heading,
      heading: race.p.heading,
      side,
      body: race.p.body,
      seat: race.p.body.doll.points.map((n) => n.pos.slice()),
      blend: 0,
      phase: 0,
      stride: 0,
      vx: 0,
      vd: 0,
      vy: 0,
    };
    race.p.body = null;
    race.activeFighter = null;
    walkingUI();
    noticeText('←  TURN TO LOOK AROUND  →');
    return;
  }
  noticeText('NO ROOM TO GET OFF');
}
mountButton.addEventListener('click', () => {
  toggleBike();
  mountButton.blur();
});
mountButton.addEventListener('contextmenu', (e) => e.preventDefault());

function stepFoot(dt) {
  const f = race.foot;
  if (f.fall) return fallenDriver(f, dt);
  const heldTurn =
    Number(keys.has('d') || keys.has('arrowright')) - Number(keys.has('a') || keys.has('arrowleft'));
  const turn = heldTurn || f.tapTurn;
  f.tapTurn = 0;
  const forward =
    keys.has('w') ||
    keys.has('arrowup') ||
    (keys.has('shift') && touchPad.querySelector('.gas').classList.contains('held'));
  const moveDir = Number(forward) - Number(keys.has('s') || keys.has('arrowdown'));
  const grounded = f.y <= contactHeight(f.x, f.d, f.y) + 0.08;
  const walk = moveDir && !changingSeat() && grounded;
  const speed = keys.has('shift') ? 8 : 2.35;
  // A tap makes a small adjustment. A held arrow turns through 180° in about 1.3 s.
  // Stop on release so the direction of the next step matches the camera.
  if (turn && !changingSeat()) {
    if (f.turn !== turn) f.turnTime = 0;
    f.turn = turn;
    f.turnTime += dt;
    const rate = lerp(52, 150, Math.min(1, f.turnTime / 0.25));
    const angle = f.view + ((turn * rate * PI) / 180) * (heldTurn ? dt : 0.05);
    f.view = Math.atan2(Math.sin(angle), Math.cos(angle));
  } else f.turn = 0;
  const along = walk ? moveDir * speed : 0;
  const dx = Math.sin(f.view) * along,
    dd = Math.cos(f.view) * along;
  const startX = f.x,
    startD = f.d;
  f.blend = clamp(f.blend + ((f.mounting ? -1 : 1) * dt) / 0.38, 0, 1);
  if (f.mounting && !f.blend) {
    cancelStrike();
    race.p.body = null;
    mounted(race.p, 0);
    race.foot = null;
    race.p.chase = null;
    walkingUI();
    noticeText('BACK ON');
    return;
  }
  if (!f.mounting) {
    // Moving traffic can enter the capsule even if the rider stands still.
    const push = (nx, nd, depth, vx, vd) => {
      const speed = vx * nx + vd * nd;
      if (speed <= 0) return;
      f.x += nx * depth;
      f.d += nd * depth;
      if (speed > 3) {
        f.vx = nx * speed;
        f.vd = nd * speed;
        f.vy = Math.min(6, speed * 0.28);
        race.crash = Math.max(race.crash, 0.1);
      }
    };
    for (const t of race.traffic) {
      if (Math.abs(t.d - f.d) > 3.3 || Math.abs(carHeight(t) - f.y) > 1.65) continue;
      const dx = f.x - t.X,
        dd = f.d - t.d,
        c = Math.cos(t.az),
        s = Math.sin(t.az);
      const lateral = dx * c - dd * s,
        longitudinal = dx * s + dd * c;
      const a = 1.28 - Math.abs(lateral),
        b = 2.5 - Math.abs(longitudinal);
      if (a <= 0 || b <= 0) continue;
      const sign = Math.sign(a < b ? lateral : longitudinal) || 1;
      push(sign * (a < b ? c : s), sign * (a < b ? -s : c), Math.min(a, b), t.VX, t.v);
    }
    if (track.course?.city) City.pushWalker(f, push);
    // The parked bike keeps its orientation when the rider turns.
    const c = Math.cos(race.p.heading),
      s = Math.sin(race.p.heading);
    const move = (x, d) => {
      const y = contactHeight(x, d, f.y);
      if (y > f.y + 0.35 || Math.abs(x - center(d)) > 160 || !walkClear(x, d, Math.max(f.y, y))) return;
      const a = x - race.p.worldX,
        b = d - race.p.d;
      if (
        Math.abs(f.y - race.p.alt) < 1.7 &&
        Math.hypot(a * c - b * s, Math.max(0, Math.abs(a * s + b * c) - 0.72)) < 0.6
      )
        return;
      f.x = x;
      f.d = d;
    };
    move(f.x + (dx + f.vx) * dt, f.d);
    move(f.x, f.d + (dd + f.vd) * dt);
    f.vx *= Math.exp(-dt * 3);
    f.vd *= Math.exp(-dt * 3);
    f.vy -= 12 * dt;
    f.y += f.vy * dt;
    const floor = contactHeight(f.x, f.d, f.y);
    if (f.y <= floor) {
      f.y = floor;
      f.vy = 0;
    }
  }
  if (!changingSeat()) advanceSwing(race.p, dt);
  const aim = race.p.gun && gunDirection();
  // Apply the cursor offset to the current view, even between rendered frames.
  const offset = aim
    ? Math.atan2(aim[0], -aim[2]) - Math.atan2(graphics.gunMatrix[3], -graphics.gunMatrix[11])
    : 0;
  const angle = f.mounting ? race.p.heading : f.view + offset;
  f.heading +=
    Math.atan2(Math.sin(angle - f.heading), Math.cos(angle - f.heading)) * (1 - Math.exp(-dt * 24));
  // Backpedal without turning the rider around. Stop stepping at a wall.
  const stride = walk ? clamp(Math.hypot(f.x - startX, f.d - startD) / (speed * dt), 0, 1) : 0;
  f.stride = lerp(f.stride, stride, 1 - Math.exp(-dt * 18));
  f.phase += moveDir * dt * (speed > 3 ? 17 : 9) * f.stride;
  poseFoot(f, dt);
}

// Reuse the player's articulated model. Opposite arms and legs swing together.
function poseFoot(f, dt) {
  const c = Math.cos(f.heading),
    s = Math.sin(f.heading),
    pts = f.body.doll.points;
  const u = f.blend * f.blend * (3 - 2 * f.blend),
    arc = Math.sin(PI * u);
  function joint(i, x, y, z) {
    const a = f.seat[i],
      v = pts[i].pos;
    pts[i].old = v.slice();
    v[0] = lerp(a[0], f.x + x * c - z * s, u);
    v[1] = lerp(a[1], f.y + y, u) + arc * (i === (f.side < 0 ? 14 : 8) ? 0.96 : 0.12);
    v[2] = lerp(a[2], -f.d + x * s + z * c, u);
  }
  const bob = 0.038 * f.stride * Math.cos(f.phase * 2);
  joint(0, 0, 0.91 + bob, 0);
  joint(1, 0, 1.43 + bob, -0.045);
  joint(2, 0, 1.73 + bob, -0.07);
  for (const k of [-1, 1]) {
    const i = k < 0 ? 3 : 9,
      a = k * Math.sin(f.phase) * f.stride,
      lift = Math.max(0, k * Math.cos(f.phase)) * f.stride;
    joint(i, k * 0.24, 1.43 + bob, -0.045 + 0.055 * a);
    const sw = race.p.swing,
      active = (sw?.side || race.p.chargeSide) === k;
    if (k === 1 && race.p.gun) {
      const aim = recoilAim(gunDirection() || [0, 0, -1]);
      const pitch = clamp(aim[1], -0.88, 0.88),
        reach = Math.sqrt(1 - pitch * pitch);
      joint(i + 1, 0.32, 1.31 + bob + 0.3 * pitch, -0.045 - 0.31 * reach);
      joint(i + 2, 0.23, 1.4 + bob + 0.61 * pitch, -0.045 - 0.62 * reach);
    } else if (active) {
      const time = sw?.time || 0;
      const extend = Math.sin(PI * clamp(time / 0.255, 0, 1));
      const angle = sw?.blade ? 1.45 - 1.8 * clamp(time / 0.19, 0, 1) : 1.36 - 0.97 * extend;
      const out = Math.sin(angle) * extend,
        front = Math.cos(angle) * extend;
      const liftHand = sw?.low ? -0.46 : sw?.blade && sw.charge ? 0.38 : 0;
      joint(
        i + 1,
        k * (0.39 + 0.17 * out),
        1.16 + bob + (0.18 + liftHand * 0.6) * extend,
        0.05 - 0.37 * front
      );
      joint(i + 2, k * (0.35 + 0.54 * out), 1.32 + bob + (-0.094 + liftHand) * extend, -0.18 - 0.54 * front);
    } else if (k === 1 && !sw && !race.p.chargeSide && (race.p.bat || race.p.machete)) {
      joint(i + 1, 0.36, 1.17 + bob, 0.01);
      joint(i + 2, 0.4, 1.03 + bob, -0.27);
    } else {
      joint(i + 1, k * 0.32, 1.15 + bob, 0.06 + 0.21 * a);
      joint(i + 2, k * 0.29, 0.93 + bob, -0.065 + 0.41 * a);
    }
    joint(i + 3, k * 0.14, 0.91 + bob, 0);
    joint(i + 4, k * 0.15, 0.51 + 0.11 * lift, -0.09 - 0.19 * a - 0.11 * lift);
    joint(i + 5, k * 0.16, 0.093 + 0.18 * lift, -0.36 * a);
  }
  for (const n of pts) for (let j = 0; j < 3; j++) n.vel[j] = (n.pos[j] - n.old[j]) / dt;
  hairStep(f.body, dt);
}

export {
  bikeDistance,
  canMount,
  cancelStrike,
  changingSeat,
  playerBody,
  poseFoot,
  stepFoot,
  stopped,
  toggleBike,
  updateMountButton,
  walkClear,
  walkingUI,
};

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { flowMove, flowStep, surfaceNormal } from '../src/physics/flow.js';
import { parkHeight } from '../src/park/layout.js';
import { tune, presets } from '../src/garage/builds.js';

const dt = 1 / 120;
function bike(speed = 0, pose = {}) {
  return {
    speed,
    frontOmega: speed / 0.43,
    rearOmega: speed / 0.43,
    grounded: true,
    side: 0,
    lean: 0,
    leanV: 0,
    spinRate: 0,
    bar: 0,
    heading: 0,
    d: 0,
    alt: 0,
    worldX: 0,
    vy: 0,
    pitch: 0,
    pitchRate: 0,
    frontSpin: 0,
    rearSpin: 0,
    airtime: 0,
    throttle: 0,
    ...pose,
  };
}
const flat = (x, d, y, q) => {
  q.nx = q.nd = 0;
  q.ny = 1;
  q.gap = y;
};
const forward = (p) => Math.cos(p.heading) * p.speed - Math.sin(p.heading) * p.side;
const across = (p) => Math.cos(p.heading) * p.side + Math.sin(p.heading) * p.speed;
function tick(p, { turn = 0, gas = false, brake = 0, pitch = 0, roll = 0 } = {}, sample = flat) {
  p.throttle += (+gas - p.throttle) * (1 - Math.exp(-11 * dt));
  const drive = 13.5 * Math.max(0, 1 - ((p.rearOmega * 0.43) / 68) ** 2) * p.throttle;
  const b = flowStep(
    p,
    dt,
    { turn, drive, brake, grip: 1, resist: 0.6 + 0.00205 * p.speed ** 2, pitch, roll },
    sample
  );
  flowMove(p, dt, b.dx, b.dd);
  for (const tyre of [b.front, b.rear]) {
    assert.ok(tyre.load >= 0 && tyre.use <= 1 + 1e-9, 'unilateral contact within friction ellipse');
    assert.ok(Math.abs(Math.hypot(tyre.nx, tyre.nd, tyre.ny) - 1) < 1e-6);
  }
  return b;
}

test('Flow launches, turns at walking speed and reverses without a steering discontinuity', () => {
  const p = bike();
  for (let i = 0; i < 240; i++) tick(p, { gas: true });
  assert.ok(p.speed > 12 && p.worldX === 0);
  const q = bike(6);
  for (let i = 0; i < 120; i++) tick(q, { turn: -1 });
  assert.ok(q.heading < -0.7);
  for (let i = 0; i < 85; i++) {
    const angle = q.heading;
    tick(q, { turn: 1 });
    assert.ok(Math.abs(q.heading - angle) < 0.035);
  }
  assert.ok(q.spinRate > 0.5);
});

test('short mobile tap, sustained carving, rear breakaway and gradual full spins in either direction', () => {
  for (const speed of [22, 36, 50])
    for (const turn of [-1, 1]) {
      const p = bike(speed);
      let spin,
        acrossSlip = 0;
      for (let i = 0; i < 900; i++) {
        tick(p, { turn, gas: true });
        if (i === 23) assert.ok(p.heading * turn > 0.012 && p.heading * turn < 0.16);
        if (i === 119) assert.ok(p.heading * turn > 0.36 && p.heading * turn < 1.3);
        if (i < 180) assert.ok(Math.abs(p.side) < speed * 0.32);
        if (i > 32 && i < 180) assert.ok(p.spinRate * turn > -0.02, 'held steer should keep carving');
        acrossSlip = Math.max(acrossSlip, Math.abs(p.side));
        assert.ok(Math.abs(p.spinRate) < 3.1);
        if (p.heading * turn >= 2 * Math.PI) {
          spin = i * dt;
          break;
        }
      }
      assert.ok(
        spin > 3 && spin < 7.5 && acrossSlip > speed * 0.6,
        [speed, turn, spin, acrossSlip].join(' ')
      );
    }
});

test('release during a slide preserves momentum and returns grip progressively', () => {
  for (const n of [24, 72, 180, 255]) {
    const p = bike(36);
    for (let i = 0; i < n; i++) tick(p, { turn: 1, gas: true });
    const vx = across(p),
      vz = forward(p),
      dir = p.heading;
    assert.ok(Math.abs(p.side) > 0.3);
    tick(p, { gas: true });
    assert.ok(Math.hypot(across(p) - vx, forward(p) - vz) < 0.5);
    assert.ok(Math.abs(dir - p.heading) < 0.026);
    for (let i = 0; i < 270; i++) tick(p, { gas: true });
    assert.ok(Math.abs(p.side) < 0.25 && Math.abs(p.spinRate) < 0.04);
    if (n === 24) assert.ok(p.heading > 0 && p.heading < 0.15);
  }
});

test('straight and trail braking share tyre grip and transfer weight to the front', () => {
  for (const turn of [0, 0.42, 1]) {
    const p = bike(36);
    let peak = 0;
    for (let i = 0; i < 400; i++) {
      tick(p, { turn, brake: 1 });
      peak = Math.max(peak, p.frontLoad);
      if (i === 60) assert.ok(p.frontTravel > p.rearTravel && p.frontLoad > p.rearLoad);
    }
    assert.ok(Math.abs(p.heading) < Math.PI);
    assert.ok(
      peak > 1500 && Math.hypot(p.speed, p.side) < 0.7 && p.d < 75,
      JSON.stringify({ turn, peak, speed: p.speed, side: p.side, d: p.d })
    );
  }
});

test('drifting launches retain yaw and sideways momentum as suspension unloads', () => {
  const ramp = (x, d, y, q) => surfaceNormal(parkHeight, x, d, y, q);
  for (const offset of [-1, 0, 1]) {
    const p = bike(0);
    let launch;
    for (let i = 0; i < 1200; i++) {
      const turn = p.d > 127 ? offset * 0.65 : 0;
      const vx = across(p),
        vz = forward(p),
        w = p.spinRate;
      tick(p, { gas: true, turn }, ramp);
      if (!p.grounded && p.alt > 20 && p.vy > 12) {
        assert.ok(Math.abs(w - p.spinRate) < 0.14);
        assert.ok(Math.hypot(across(p) - vx, forward(p) - vz) < 0.07);
        launch = { w, vx, vy: p.vy };
        break;
      }
    }
    assert.ok(launch && launch.vy > 15);
    if (offset) assert.ok(Math.abs(launch.w) > 0.01 && Math.abs(launch.vx) > 0.12, JSON.stringify(launch));
    else assert.ok(Math.abs(launch.vx) < 1e-6);
  }
});

test('the Airpark tabletop gives slower approaches less air and a single landing', () => {
  const ramp = (x, d, y, q) => surfaceNormal(parkHeight, x, d, y, q);
  let previous = 0;
  for (const [speed, gas] of [[32, false], [40, false], [30, true], [44, true]]) {
    const p = bike(speed, { d: 450, throttle: 1 });
    const flights = [];
    for (let i = 0; i < 2600 && p.d < 700; i++) {
      const { landing } = tick(p, { gas }, ramp);
      if (landing > 0.1) flights.push(landing);
    }
    const info = JSON.stringify({ speed, gas, d: p.d, flights });
    assert.ok(p.d >= 700 && p.grounded && flights.length === 1, info);
    assert.ok(flights[0] > previous && flights[0] < 2.3, info);
    previous = flights[0];
  }
});

test('gravity-axis spin stays isolated through full pitch and roll revolutions', () => {
  for (const turn of [-1, 1])
    for (const coupled of [false, true]) {
      const p = bike(35, { alt: 160, grounded: false, side: 9 });
      let pitch = 0,
        roll = 0;
      for (let i = 0; i < 330; i++) {
        const b = tick(p, { turn, pitch: coupled ? 1 : 0, roll: coupled ? -1 : 0 });
        assert.ok(b.balance === 0);
        assert.equal(p.frontLoad + p.rearLoad, 0);
        assert.ok(Math.abs(across(p) / forward(p) - 9 / 35) < 1e-10);
        pitch += p.pitchRate * dt;
        roll += p.leanV * dt;
      }
      assert.ok(turn * p.heading > Math.PI * 2);
      assert.ok(coupled ? pitch > Math.PI * 2 && roll < -Math.PI * 2 : Math.abs(pitch) < 0.1 && roll === 0);
    }
});

test('off-centre landing compresses and rebounds without snapping to level', () => {
  for (const build of [null, tune({ ...presets[1][1], length: 145, engine: 3 })]) {
    const p = bike(17, { alt: 3, vy: -5, lean: 0.44, pitch: -0.18, grounded: false, build });
    let first,
      compressed = 0,
      rebound = 0;
    for (let i = 0; i < 400; i++) {
      const before = p.lean;
      tick(p);
      if (!first && p.grounded) first = { bank: p.lean, front: p.frontLoad, rear: p.rearLoad };
      assert.ok(Math.abs(before - p.lean) < 0.055);
      compressed = Math.max(compressed, p.frontTravel, p.rearTravel);
      rebound = Math.max(rebound, p.vy);
    }
    assert.ok(first?.bank > 0.15 && first.front > first.rear);
    assert.ok(compressed > 0.05 && rebound > 0.3);
    assert.ok(p.grounded && Math.abs(p.alt) < 0.02 && Math.abs(p.lean) < 0.03);
  }
});

// Reproducible comparison using the actual game loop, collision pipeline and
// keyboard handlers. Only set initial states. Never correct the ride mid-run.
import { handlingPlot } from './handling-plot.mjs';
import { mkdir, writeFile } from 'node:fs/promises';
import { browserFor, gamePage } from '../tests/harness.mjs';
const out = '.artifacts/physics';
await mkdir(out, { recursive: true });

async function capture(pileOnly) {
  await menuTest.engine();
  const { race, update, render, diag, physicsBreakdown, loose } = playtest;
  const dt = 1 / 120;
  const key = (key, down) =>
    dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { key, cancelable: true }));
  const runs = [];
  race.sound = false;
  if (!pileOnly)
    for (const variant of [2, 3]) {
      race.physicsVariant = variant;
      for (const test of ['launch', 'tap', 'turn', 'release', 'brake', 'ramp']) {
        await menuTest.launch(test === 'ramp' ? 'free' : 'pad');
        const p = race.p;
        const start = ['launch', 'ramp'].includes(test) ? 0 : 36;
        Object.assign(p, { speed: start, frontOmega: start / 0.43, rearOmega: start / 0.43 });
        const frames = [];
        key(test === 'brake' ? 's' : 'Shift', true);
        const turn = ['turn', 'tap', 'release'].includes(test);
        if (turn) key('d', true);
        for (let i = 1; i <= (test === 'ramp' ? 2000 : 900); i++) {
          if ((i === 25 && test === 'tap') || (i === 181 && test === 'release')) key('d', false);
          update(dt);
          if (race.p !== p || race.wreck) throw Error('Crash in ' + test + ' at ' + i);
          if (i % 3) continue;
          const record = { time: i * dt, travel: Math.atan2(p.side, p.speed) + p.heading };
          for (const k of [
            'worldX',
            'd',
            'speed',
            'side',
            'heading',
            'spinRate',
            'pitch',
            'lean',
            'alt',
            'vy',
            'grounded',
            'frontTravel',
            'rearTravel',
            'frontLoad',
            'rearLoad',
            'bar',
            'steer',
            'tireSlip',
          ])
            record[k] = p[k];
          if (p.flow) {
            record.front = { ...p.flow.front };
            record.rear = { ...p.flow.rear };
            record.balance = p.flow.balance;
          }
          frames.push(record);
        }
        for (const k of ['s', 'Shift', 'd']) key(k, false);
        runs.push({ mode: variant === 3 ? 'Flow' : 'Carve', test, frames });
      }
    }
  race.physicsVariant = 3;
  let seed = 33;
  Math.random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  await menuTest.launch('physics');
  for (let i = 0; i < 7; i++) {
    key('9', true);
    key('9', false);
  }
  const racers = [race.p, ...race.rivals];
  if (racers.length !== 8) throw Error('Need all eight riders');
  // Two rows of four, five metres apart, closing at 72 m/s.
  for (let i = 0; i < racers.length; i++) {
    const x = ((i % 4) - 1.5) * 1.55;
    const p = racers[i];
    Object.assign(p, {
      body: null,
      d: i < 4 ? 27.5 : 32.5,
      x,
      worldX: x,
      offset: x,
      heading: i < 4 ? 0 : Math.PI,
      speed: 36,
      frontOmega: 36 / 0.43,
      rearOmega: 36 / 0.43,
    });
  }
  const pile = [];
  for (let i = 0; i < 480; i++) {
    diag.calls = {};
    diag.pairSeen.clear();
    for (const k in physicsBreakdown) physicsBreakdown[k] = 0;
    const t = performance.now();
    update(dt);
    const ms = performance.now() - t;
    const pieces = [...loose.debris];
    for (const p of racers) if (p.debris) pieces.push(...p.debris);
    const row = {
      time: i * dt,
      ms,
      breakdown: { ...physicsBreakdown },
      calls: { ...diag.calls },
      parts: pieces.length,
      sleeping: pieces.filter((q) => q.sleepGroup).length,
      fallen: racers.filter((r) => !!r.debris).length,
      heap: performance.memory?.usedJSHeapSize,
    };
    if (i < 12) row.grid = racers.map((p) => [p.x, p.d, p.speed, p.heading, p.health]);
    if (i === 42 || i === 180 || i === 440) {
      const t = performance.now();
      render(1 / 60);
      row.renderSubmitMs = performance.now() - t;
      const gl = document.getElementById('game').getContext('webgl');
      if (gl.getError()) throw Error('WebGL error in pile-up');
    }
    pile.push(row);
  }
  return { runs, pile };
}
const round = (x) => +x.toFixed(3);
function summary({ test, mode, frames: f }) {
  const nearest = (t) => f.find((q) => q.time >= t);
  if (test === 'launch')
    return { mode, test, to20: f.find((q) => q.speed >= 20)?.time, v4: nearest(4).speed };
  if (test === 'brake') return { mode, test, stoppingMetres: f.find((q) => Math.abs(q.speed) < 0.3)?.d };
  if (test === 'ramp')
    return {
      mode,
      test,
      launchSpeed: f.find((q) => !q.grounded && q.alt > 25)?.speed,
      peak: Math.max(...f.map((q) => q.alt)),
    };
  const degrees = 180 / Math.PI;
  const slip = (q) => Math.abs(q.travel - q.heading) * degrees;
  return {
    mode,
    test,
    headingHalf: nearest(0.5).heading * degrees,
    slip1: Math.max(...f.filter((q) => q.time <= 1).map(slip)),
    slip3: slip(nearest(3)),
    circle: f.find((q) => q.heading >= Math.PI * 2)?.time,
    sideways: f.find((q) => slip(q) >= 90)?.time,
    peakYaw: Math.max(...f.map((q) => q.spinRate)),
  };
}
function distribution(values) {
  const a = values.slice().sort((x, y) => x - y);
  const quantile = (p) => a[Math.floor(p * (a.length - 1))];
  return { median: quantile(0.5), p95: quantile(0.95), peak: a.at(-1) };
}
function profile(rows) {
  const stats = (fn) => distribution(rows.map(fn));
  const keys = [
    'fragmentMove',
    'fragmentStep',
    'deep_samplePair',
    'solidContact',
    'trafficStep',
    'worldContacts',
    'wreckContacts',
    'rigWorld',
    'stepDoll',
    'debrisStep',
  ];
  const calls = ['pairAttempts', 'deep_samplePair', 'overlappingSamples', 'wakeBodies', 'fragmentMove'];
  return {
    tickMs: stats((r) => r.ms),
    renderSubmitMs: rows.filter((r) => 'renderSubmitMs' in r).map((r) => r.renderSubmitMs),
    parts: stats((r) => r.parts),
    sleeping: stats((r) => r.sleeping),
    fallen: stats((r) => r.fallen),
    stages: Object.fromEntries(keys.map((k) => [k, stats((r) => r.breakdown[k] || 0)])),
    calls: Object.fromEntries(calls.map((k) => [k, stats((r) => r.calls[k] || 0)])),
  };
}

const browser = await browserFor();
let data;
try {
  const { page, assertClean } = await gamePage(browser, {
    manual: true,
    width: 720,
    height: 405,
    reducedMotion: 'reduce',
  });
  data = await page.evaluate(capture, process.argv.includes('--pile'));
  assertClean();
} finally {
  await browser.close();
}
const report = { tests: data.runs.map(summary), pile: profile(data.pile) };
const replacer = (k, v) => (typeof v === 'number' ? round(v) : v);
console.log(JSON.stringify(report, replacer, 2));
await writeFile(out + '/profile.json', JSON.stringify(report, replacer, 2));
await writeFile(out + '/traces.json', JSON.stringify(data));
if (data.runs.length) await writeFile(out + '/handling.svg', handlingPlot(data.runs));
if (data.pile[0].fallen || !data.pile.some((q) => q.fallen > 1)) throw Error('No pile-up detected');

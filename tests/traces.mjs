// Repeatable rides, run inside the browser with page.evaluate. Sound is off
// because its throttles follow the audio clock and draw random numbers.
export async function drive({ id, fields, handling }) {
  const [route, vehicle, rider, variant] = id.split('-');
  let seed = 33;
  Math.random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  const el = (id) => document.getElementById(id);
  el('vehicleChoice').value = vehicle;
  el('characterChoice').value = rider;
  el('characterChoice').onchange();
  const { race, update } = playtest;
  race.sound = false;
  race.legacyPhysics = variant === 'legacy';
  race.physicsVariant = race.legacyPhysics ? 0 : handling;
  race.leanMode = variant !== 'classic';
  await menuTest.launch(route);
  const key = (k, down = true) =>
    window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { key: k, cancelable: true }));
  key(variant === 'walk' ? 'f' : 'Shift');
  const trace = [];
  for (let i = 1; i <= 840; i++) {
    if (variant === 'walk') {
      if (i === 145) key('w');
      if (i === 260) key('a');
      if (i === 340) key('a', false);
      if (i === 411) key('Shift');
      if (i === 695) key('c');
    }
    if (variant === 'boost' && i === 90) key('n');
    if (variant === 'turn' || variant === 'tilt') {
      if (i === 228) key('a');
      if (i === 278) key('a', false);
      if (i === 432) key('d');
      if (i === 505) key('d', false);
      if (i === 625) key('s');
      if (i === 694) key('s', false);
    }
    if (variant === 'grenades' || variant === 'dynamite') {
      if (i === 120) key(variant === 'dynamite' ? '6' : '5');
      if (i % 130 === 0) key('q');
      if (i === 380) key('s');
    }
    update(1 / 120);
    if (i % 60) continue;
    const { p } = race;
    const state = {
      ...p,
      car: race.driven,
      foot: race.foot,
      wreck: !!race.wreck,
      ground: playtest.contactHeight(p.x, p.d, p.alt),
    };
    trace.push(fields.map((path) => path.split('.').reduce((v, k) => v?.[k], state) ?? null));
  }
  return trace;
}

export async function impact({ vehicle, spawn, ticks, handling }) {
  let seed = 808;
  Math.random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  document.getElementById('vehicleChoice').value = vehicle;
  const { race, update } = playtest;
  race.sound = false;
  race.legacyPhysics = false;
  race.physicsVariant = handling;
  race.leanMode = true;
  await menuTest.launch('physics');
  const key = (key, down = true) =>
    window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { key, cancelable: true }));
  const press = (k) => {
    key(k);
    key(k, false);
  };
  key('Shift');
  key('n');
  const frames = {};
  let ejection = null;
  for (let i = 1; i <= ticks.at(-1); i++) {
    if (i === spawn) press('8');
    if (i === 1010) {
      press('r');
      key('Shift');
    }
    update(1 / 120);
    if (race.wreck) ejection ??= i;
    if (!ticks.includes(i)) continue;
    const { p, traffic, driven, wreck } = race;
    const other = traffic.at(-1);
    frames[i] = [
      p.d,
      p.speed,
      p.health,
      !!wreck,
      driven?.damage ?? null,
      other?.d ?? null,
      other?.damage ?? null,
    ];
  }
  return { ejection, frames };
}

import art from '../mascot/salty.svg';
import { buildName, equip, presets, selectedBike, taglines, tune } from './builds.js';
import { showroom } from './preview.js';

// The garage's front window: every bike the club owns on one turntable.
// Whatever is on the stand is the bike you race.
const $ = (id) => document.getElementById(id);
const fresh = ['Road Hog', 'Salt Rocket', 'Magma', 'Snow Plough'];
const order = [
  ...fresh.map((name) => presets.findIndex(([title]) => title === name)),
  ...presets.keys().filter((i) => !fresh.includes(presets[i][0])),
];
// The original club bike has no build of its own. This is how it measures up.
const stock = tune({ paint: 'ffc31a', trim: '1c222e', metal: '8a5a2a', rim: '4a555b', forkPaint: 'ffb528' });
const bars = {
  drive: ['Speed', 2],
  agility: ['Handling', 1.35],
  brake: ['Brakes', 1.45],
  grip: ['Grip', 1.2],
};
let stand;

function current() {
  const build = selectedBike();
  if (!build) return 'stock';
  const index = presets.findIndex(([name]) => name === buildName(build.b));
  return index < 0 ? 'mine' : String(index);
}
export function refreshShowroom() {
  const choice = $('bikeChoice'),
    value = current();
  choice.querySelector('[value=mine]').hidden = choice.querySelector('[value=mine]').disabled =
    value !== 'mine';
  choice.value = value;
  const build = selectedBike(),
    name = value === 'stock' ? 'Stock' : value === 'mine' ? 'My build' : presets[value][0];
  $('bikeName').textContent = name === 'Stock' ? 'Club Stock' : name;
  $('bikeTag').textContent = value === 'mine' ? 'Built by you in the bike builder.' : taglines[name];
  $('bikeNew').hidden = !fresh.includes(name);
  for (const [key, [, most]] of Object.entries(bars)) {
    const v = build ? build[key] : 1;
    $('bar-' + key).style.width = Math.min(100, (100 * v) / most) + '%';
  }
  $('courseGarage').textContent = 'Bike: ' + $('bikeName').textContent;
  stand?.show(build ?? stock);
}
function choose(value) {
  equip(value === 'stock' ? null : (presets[value]?.[1] ?? selectedBike()?.b));
  $('vehicleChoice').value = 'bike';
  $('vehicleChoice').dispatchEvent(new Event('change', { bubbles: true }));
  document.dispatchEvent(new Event('bikeequipped'));
}
export function openShowroom(motion) {
  if (!stand)
    try {
      stand = showroom($('bikeStand'), true);
    } catch {
      $('bikeStand').hidden = true;
    }
  refreshShowroom();
  if (motion) stand?.spin();
}
export function initShowroom() {
  const choice = $('bikeChoice');
  choice.append(new Option('Club Stock', 'stock'));
  for (const i of order)
    choice.append(new Option(presets[i][0] + (fresh.includes(presets[i][0]) ? ' · new' : ''), i));
  choice.append(new Option('My build', 'mine'));
  $('bikeBars').innerHTML = Object.entries(bars)
    .map(([key, [label]]) => `<div><span>${label}</span><div><i id="bar-${key}"></i></div></div>`)
    .join('');
  choice.onchange = () => choose(choice.value);
  const step = (way) => {
    const list = [...choice.options].filter((o) => !o.disabled);
    choose(list[(list.findIndex((o) => o.value === choice.value) + way + list.length) % list.length].value);
  };
  $('prevBike').onclick = () => step(-1);
  $('nextBike').onclick = () => step(1);
  document.addEventListener('bikeequipped', refreshShowroom);
  // The big one on the title screen is inline so its ears and eyes can move.
  $('mascot').innerHTML = art;
  const src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(art);
  for (const el of document.querySelectorAll('[data-salty]'))
    el.append(Object.assign(new Image(), { src, alt: '' }));
  document.querySelector('link[rel=icon]').href = src;
  refreshShowroom();
}

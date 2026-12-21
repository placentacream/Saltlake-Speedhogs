import { parts, presets, paints, tune, equip, selectedBike, buildName } from './builds.js';
import { showroom } from './preview.js';

const $ = (id) => document.getElementById(id);
const panels = {
  Chassis: ['frame', 'fork', 'arm', 'size', 'length'],
  Running: ['engine', 'front', 'rear', 'brakes'],
  Body: ['tank', 'nose', 'seat', 'exhaust', 'guards'],
  Paint: Object.keys(paints),
};
const swatches = [
  'fff3d6',
  '151921',
  'ed3b28',
  'ff9428',
  'ffd434',
  'a1f235',
  '15d9ba',
  '439cff',
  '9856fa',
  'ff528d',
];
const ratings = { drive: 'Drive', agility: 'Agility', brake: 'Braking', grip: 'Grip' };
let draft, preview, active, dialog;
export function initWorkshop() {
  dialog = document.createElement('dialog');
  dialog.id = 'bikeLab';
  dialog.setAttribute('aria-labelledby', 'labTitle');
  dialog.innerHTML = `
    <header><h2 id="labTitle">BIKE <em>BUILDER</em></h2>
    <button id="labClose" aria-label="Cancel changes">✕</button></header>
    <div class="bench">
    <section class="machine">
      <div class="presets">
        <select id="bikePreset" aria-label="Bike preset">
          ${presets.map(([name], i) => `<option value="${i}">${name}</option>`).join('')}
          <option disabled value="custom">Custom</option>
        </select>
        <button id="shuffleBike" title="Random parts and colours">Shuffle</button>
      </div>
      <div class="model">
        <canvas id="bikePreview" aria-label="3D bike preview. Drag to rotate."></canvas>
        <div class="orbit"><button id="rotateLeft" aria-label="Rotate left">‹</button> DRAG TO ROTATE <button id="rotateRight" aria-label="Rotate right">›</button></div>
        <div id="noPreview" hidden>3D preview requires WebGL</div>
      </div>
      <div id="bikeStats" aria-live="polite"></div>
    </section>
    <section class="rack">
      <nav aria-label="Part categories">${Object.keys(panels)
        .map((name) => `<button data-section="${name}">${name === 'Running' ? 'Drive' : name}</button>`)
        .join('')}</nav>
      <div id="bikeParts"></div>
      <div class="ratingsTitle">PERFORMANCE <span>Stock = 100%</span></div>
      <div class="ratings">${Object.entries(ratings)
        .map(
          ([key, name]) =>
            `<div><label>${name}</label><div class="rail"><i id="meter-${key}"></i></div><output id="rating-${key}"></output></div>`
        )
        .join('')}</div>
    </section></div>
    <footer><button id="factoryBike">Use stock bike</button><button id="equipBike">Save &amp; equip <span>›</span></button></footer>`;
  document.body.append(dialog);
  const trigger = $('buildBike');
  const refresh = () => {
    trigger.textContent = 'Bike builder';
    $('bikeEquipped').textContent = 'Equipped bike · ' + buildName(selectedBike()?.b);
  };
  refresh();
  trigger.onclick = () => {
    draft = { ...(selectedBike()?.b || presets[0][1]) };
    dialog.showModal();
    if (!preview)
      try {
        preview = showroom($('bikePreview'));
      } catch {
        $('noPreview').hidden = false;
      }
    section('Chassis');
    update();
    $('bikePreset').focus();
  };
  $('labClose').onclick = () => dialog.close();
  $('bikePreset').onchange = (e) => {
    draft = { ...presets[e.target.value][1] };
    section(active);
    update();
  };
  $('shuffleBike').onclick = () => {
    const pick = (n) => Math.floor(Math.random() * n);
    for (const [k, [, choices]] of Object.entries(parts)) draft[k] = pick(choices.length);
    for (const k in paints) draft[k] = swatches[pick(swatches.length)];
    draft.length = 85 + pick(61);
    draft.size = 85 + pick(51);
    section(active);
    update();
  };
  $('rotateLeft').onclick = () => preview?.turn(-Math.PI / 6);
  $('rotateRight').onclick = () => preview?.turn(Math.PI / 6);
  for (const button of dialog.querySelectorAll('[data-section]'))
    button.onclick = () => section(button.dataset.section);
  function save(build) {
    const saved = equip(build);
    $('vehicleChoice').value = 'bike';
    $('vehicleChoice').dispatchEvent(new Event('change', { bubbles: true }));
    refresh();
    if (!saved) $('bikeEquipped').textContent += ' · this session only';
    dialog.close();
  }
  $('equipBike').onclick = () => save(draft);
  $('factoryBike').onclick = () => save(null);
  dialog.onclose = () => trigger.focus();
  dialog.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Escape') {
      e.preventDefault();
      dialog.close();
    }
  });
  $('bikeParts').oninput = (e) => {
    const k = e.target.dataset.slot;
    if (!k) return;
    draft[k] = paints[k] ? e.target.value.slice(1) : Number(e.target.value);
    update();
  };
  $('bikeParts').onclick = (e) => {
    const { key, step, swatch } = e.target.dataset;
    if (!key) return;
    const field = $('part-' + key);
    if (step) {
      const count = parts[key][1].length;
      field.value = (draft[key] + Number(step) + count) % count;
    } else field.value = '#' + swatch;
    field.dispatchEvent(new Event('input', { bubbles: true }));
  };
}
function section(name) {
  active = name;
  for (const el of dialog.querySelectorAll('[data-section]'))
    el.setAttribute('aria-pressed', String(el.dataset.section === name));
  $('bikeParts').innerHTML = panels[name]
    .map((k) => {
      const id = 'part-' + k;
      if (paints[k])
        return `<div class="paints"><label for="${id}">${paints[k]}</label><div>
      ${swatches.map((hex) => `<button data-key="${k}" data-swatch="${hex}" style="background:#${hex}" aria-label="${paints[k]} #${hex}"></button>`).join('')}
      <input aria-label="Custom ${paints[k]} colour" id="${id}" data-slot="${k}" type="color" value="#${draft[k]}"></div></div>`;
      if (!parts[k])
        return `<div class="slider"><label for="${id}">${k === 'length' ? 'Length' : 'Size'}</label>
      <input type="range" id="${id}" data-slot="${k}" min="85" max="${k === 'size' ? 135 : 145}" value="${draft[k]}"><output id="value-${k}">${draft[k]}%</output></div>`;
      const [label, options] = parts[k];
      return `<div><label for="${id}">${label}</label><div class="picker">
      <button data-key="${k}" data-step="-1" aria-label="Previous ${label}">‹</button>
      <select data-slot="${k}" id="${id}">${options.map(({ name }, i) => `<option value="${i}" ${draft[k] === i ? 'selected' : ''}>${name}</option>`).join('')}</select>
      <button data-key="${k}" data-step="1" aria-label="Next ${label}">›</button></div></div>`;
    })
    .join('');
  paintSelection();
}
function paintSelection() {
  for (const el of dialog.querySelectorAll('[data-swatch]'))
    el.setAttribute('aria-pressed', String(draft[el.dataset.key] === el.dataset.swatch));
}
function update() {
  const t = tune(draft);
  preview?.show(t);
  const current = buildName(draft);
  const index = presets.findIndex(([name]) => name === current);
  $('bikePreset').value = index < 0 ? 'custom' : String(index);
  for (const k of ['size', 'length']) if ($('value-' + k)) $('value-' + k).textContent = draft[k] + '%';
  paintSelection();
  $('bikeStats').innerHTML = [
    ['Power', t.kw, 'kW'],
    ['With rider', t.mass, 'kg'],
    ['Wheelbase', t.wheelbase.toFixed(2), 'm'],
  ]
    .map(([label, v, unit]) => `<div><small>${label}</small><b>${v} <em>${unit}</em></b></div>`)
    .join('');
  for (const k in ratings) {
    const v = Math.round(t[k] * 100);
    $('meter-' + k).style.width = v / 2 + '%';
    $('meter-' + k).style.background = v >= 100 ? '#57e2ce' : '#ffae52';
    $('rating-' + k).textContent = v + '%';
  }
}
// Gamepads share the title menu's navigation. Keyboard and touch can also
// use the native select, range and colour controls directly.
export function workshopKey(key) {
  if (!dialog?.open) return false;
  if (key === 'Escape') dialog.close();
  else {
    const focus = document.activeElement;
    const items = [...dialog.querySelectorAll('button,select,input')];
    const dir = ['ArrowDown', 'ArrowRight'].includes(key) ? 1 : -1;
    if (key === 'Enter' && focus.tagName !== 'SELECT') focus.click();
    else if (!['ArrowDown', 'ArrowUp'].includes(key) && focus.tagName === 'SELECT') {
      const n = [...focus.options].filter((o) => !o.disabled).length;
      focus.selectedIndex = (focus.selectedIndex + (key === 'Enter' ? 1 : dir) + n) % n;
      for (const event of ['input', 'change']) focus.dispatchEvent(new Event(event, { bubbles: true }));
    } else if (['ArrowLeft', 'ArrowRight'].includes(key) && focus.type === 'range') {
      focus.stepUp(dir);
      focus.dispatchEvent(new Event('input', { bubbles: true }));
    } else items[(items.indexOf(focus) + dir + items.length) % items.length].focus();
  }
  return true;
}

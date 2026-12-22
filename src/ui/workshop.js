import { applyStudio } from '../render/theme.js';
import { $, an, ap, canvas, gl, program, uAO, ue, ul, useShadow, uvp } from '../render/context.js';
import { I, PI, mul, ortho, view } from '../math.js';
import { graphics, track, workshop } from '../state.js';
import { ball } from '../render/mesh.js';
import { bottomCuts, fabricNames, kit, slot76, stockKit, topCuts } from '../render/gear.js';
import { drawBiker } from '../render/rider.js';
import { instanceFlag } from '../render/batching.js';

function setupRiderLab() {
  const lab = $('riderLab'),
    choice = $('characterChoice'),
    preview = $('riderPreview'),
    angle = $('rotateRider');
  const fields = $('riderFields'),
    nav = lab.querySelector('nav');
  const groups = {
    Body: [
      ['skin', 'Skin tone', ['Bronze', 'Light', 'Tan', 'Brown', 'Deep']],
      ['height', 'Height', 75, 145],
      ['shoulder', 'Shoulders', 65, 190],
      ['neck', 'Neck', 65, 175],
      ['chest', 'Chest width', 60, 210],
      ['depth', 'Chest depth', 55, 220],
      ['bust', 'Bust fullness', 0, 250],
      ['bustHeight', 'Bust height', 55, 145],
      ['bustSpacing', 'Bust spacing', 45, 165],
      ['waist', 'Waist', 55, 250],
      ['belly', 'Abdomen', 55, 280],
      ['hips', 'Hips', 60, 230],
      ['seat', 'Seat depth', 55, 250],
      ['arms', 'Arms', 55, 220],
      ['legs', 'Thighs', 55, 220],
      ['calves', 'Calves', 55, 210],
    ],
    Face: [
      ['head', 'Head size', 75, 135],
      ['width', 'Face width', 75, 135],
      ['jaw', 'Jaw width', 65, 145],
      [
        'shades',
        'Sunglasses',
        ['None', 'Narrow', 'Classic', 'Wide', 'Round', 'Aviators', 'Cat-eye', 'Square'],
        [0, 85, 100, 115, 1, 2, 3, 4],
      ],
      ['lens', 'Lens tint', ['Smoke', 'Ocean', 'Sunset', 'Violet', 'Amber']],
    ],
    Hair: [
      ['length', 'Style', ['Long', 'Short', 'Shaved', 'Mohawk', 'Curls']],
      ['hair', 'Colour', ['Blond', 'Brown', 'Black', 'Auburn', 'Silver']],
      ['hairSize', 'Hair length', 65, 145],
      ['tash', 'Facial hair', ['Horseshoe', 'Moustache', 'Clean shaven', 'Full beard', 'Goatee']],
      ['hat', 'Hat', ['None', 'Baseball cap', 'Backwards cap', 'Beanie', 'Wide brim']],
      ['hatColour', 'Hat colour', fabricNames],
      ['scarf', 'Bandana', ['Teal', 'Red', 'Gold', 'Black', 'White', 'None']],
    ],
    Gear: [
      ['shirt', 'Top', topCuts],
      ['jacket', 'Jacket colour', ['Black', 'Burgundy', 'Tan', 'Navy', ...fabricNames]],
      ['top', 'Top colour', fabricNames],
      ['bottom', 'Bottoms', bottomCuts],
      ['denim', 'Bottom colour', ['Indigo', 'Stonewash', 'Black', 'Khaki', ...fabricNames]],
      ['shoes', 'Feet', ['Boots', 'Trainers', 'Barefoot']],
      ['number', 'Race number'],
    ],
  };
  const defaults = { ...stockKit, scarf: 5, tash: 2 };
  const baseShape = Object.fromEntries(groups.Body.slice(1).map(([key]) => [key, stockKit[key]]));
  const builds = {
    Male: { ...baseShape, shoulder: 110, chest: 110, hips: 97, width: 100, jaw: 104 },
    Female: {
      ...baseShape,
      shoulder: 89,
      neck: 88,
      waist: 84,
      belly: 89,
      bust: 88,
      hips: 117,
      seat: 116,
      arms: 86,
      legs: 105,
      width: 93,
      jaw: 82,
    },
    Lean: { waist: 77, belly: 74, arms: 79, legs: 85, calves: 80, depth: 85 },
    Athletic: {
      shoulder: 120,
      chest: 119,
      depth: 119,
      arms: 132,
      waist: 92,
      belly: 89,
      legs: 118,
      calves: 116,
    },
    Stocky: {
      shoulder: 115,
      waist: 140,
      belly: 135,
      chest: 122,
      depth: 125,
      hips: 119,
      arms: 123,
      legs: 120,
    },
    Large: {
      shoulder: 133,
      chest: 150,
      depth: 157,
      waist: 178,
      belly: 188,
      hips: 153,
      seat: 153,
      arms: 148,
      legs: 157,
      calves: 134,
    },
  };
  const outfits = {
    Race: { shirt: 0, bottom: 0, shoes: 0 },
    Casual: { shirt: 2, bottom: 1, shoes: 1 },
    Gym: { shirt: 3, bottom: 2, shoes: 1 },
    Yoga: { shirt: 5, bottom: 3, shoes: 2 },
    Bikini: { shirt: 6, bottom: 6, shoes: 2 },
    Underwear: { shirt: 7, bottom: 4, shoes: 2 },
    'No outfit': { shirt: 7, bottom: 7, shoes: 2, hat: 0, scarf: 5, shades: 0 },
  };
  let saved = { ...defaults },
    previous,
    zoom = false,
    queued = false;
  try {
    const data = JSON.parse(localStorage.getItem(slot76));
    if (data?.jacket === 4 && data.shirt == null) {
      data.shirt = 1;
      data.jacket = 0;
    }
    if (data)
      for (const [key, , options, max] of Object.values(groups).flat()) {
        const v = data[key];
        if (key === 'number') {
          if (typeof v === 'string' && /^\d{1,2}$/.test(v)) saved[key] = v;
        } else if (
          Number.isInteger(v) &&
          (Array.isArray(options) ? (max || options.map((_, i) => i)).includes(v) : v >= options && v <= max)
        )
          saved[key] = v;
      }
  } catch {}
  const panelKeys = [...groups.Body, ...groups.Gear].map(([key]) => key);
  function update(values) {
    if (workshop.riderPanels && panelKeys.some((k) => k in values && kit[k] !== values[k])) {
      for (const panels of Object.values(workshop.riderPanels))
        for (const [g] of panels) gl.deleteBuffer(g.b);
      workshop.riderPanels = null;
    }
    Object.assign(kit, values);
    if (!lab.open) return;
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      if (!lab.open) return;
      try {
        renderPreview();
      } catch (err) {
        $('riderStatus').textContent = 'Preview unavailable';
        console.error(err);
      }
    });
  }
  // Use the race renderer and the same articulated model, with a neutral pose.
  const pose = [
    [0, 0.91, 0],
    [0, 1.43, 0],
    [0, 1.73, -0.04],
  ];
  for (const side of [-1, 1])
    pose.push(
      [side * 0.24, 1.43, 0],
      [side * 0.36, 1.16, 0.02],
      [side * 0.39, 0.9, -0.1],
      [side * 0.14, 0.91, 0],
      [side * 0.17, 0.51, -0.05],
      [side * 0.2, 0.095, 0]
    );
  const mannequin = {
    preview: true,
    doll: { player: true, points: pose.map((pos) => ({ pos, vel: [0, 0, 0] })) },
  };
  function renderPreview() {
    const yaw = (+angle.value * PI) / 180,
      scale = kit.height / 100,
      y = (zoom ? 1.73 : 1.09) * scale;
    const eye = [4 * Math.sin(yaw), y + 0.16, -4 * Math.cos(yaw)];
    const h = zoom
      ? ((0.52 * kit.head) / 100) * Math.max(scale, kit.width / 100)
      : Math.max(1.32 * scale, 1.08, kit.belly * 0.0026 + 0.53);
    const w = (h * preview.width) / preview.height;
    const route = track.path3;
    try {
      track.path3 = null;
      graphics.clipPlanes = null;
      graphics.bound = null;
      if (canvas.width !== preview.width) canvas.width = preview.width;
      if (canvas.height !== preview.height) canvas.height = preview.height;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0.047, 0.09, 0.14, 1);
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
      gl.uniformMatrix4fv(uvp, false, mul(ortho(-w, w, -h, h, 0.1, 12), view(eye, [0, y, 0])));
      gl.uniformMatrix4fv(ul, false, I);
      gl.uniform3fv(ue, eye);
      ball(I, '23434d', 0, -0.04, 0, 0.75, 0.052, 0.75);
      drawBiker(mannequin, pose);
      preview.getContext('2d').drawImage(canvas, 0, 0, preview.width, preview.height);
    } finally {
      track.path3 = route;
      graphics.bound = null;
    }
  }
  function setZoom(on) {
    zoom = on;
    $('zoomRider').textContent = on ? 'Full body' : 'Face';
    update({});
  }
  function tab(name) {
    for (const b of nav.children) b.setAttribute('aria-pressed', String(b.textContent === name));
    fields.replaceChildren();
    fields.parentElement.scrollTop = 0;
    if (name === 'Body' || name === 'Gear') {
      const hint = document.createElement('p');
      hint.className = 'hint';
      hint.textContent =
        name === 'Body'
          ? 'Start with a shape, then adjust any measurement. All outfits fit both presets.'
          : 'Pick a look or mix any top and bottoms.';
      const row = document.createElement('div');
      row.className = 'presets';
      for (const [label, values] of Object.entries(name === 'Body' ? builds : outfits)) {
        const b = document.createElement('button');
        b.textContent = label;
        b.onclick = () => {
          update(values);
          tab(name);
        };
        row.append(b);
      }
      fields.append(hint, row);
    }
    for (const [key, title, options, max] of groups[name]) {
      if (
        (key === 'jacket' && kit.shirt !== 0) ||
        (key === 'number' && kit.shirt > 1) ||
        (key === 'top' && topCuts[kit.shirt] === 'None') ||
        (key === 'denim' && bottomCuts[kit.bottom] === 'None') ||
        (key === 'lens' && !kit.shades) ||
        (key === 'hairSize' && kit.length >= 2) ||
        (key === 'hatColour' && !kit.hat) ||
        (key === 'scarf' && kit.hat)
      )
        continue;
      const label = document.createElement('label'),
        caption = document.createElement('span');
      const select = Array.isArray(options),
        control = document.createElement(select ? 'select' : 'input');
      caption.textContent = title;
      control.name = key;
      if (select) options.forEach((text, i) => control.add(new Option(text, max ? max[i] : i)));
      else if (key === 'number') {
        control.inputMode = 'numeric';
        control.maxLength = 2;
      } else {
        control.type = 'range';
        control.min = options;
        control.max = max;
      }
      control.value = kit[key];
      const output = document.createElement('output');
      if (control.type === 'range') {
        caption.append(' ', output);
        output.value = kit[key] + '%';
      }
      control.oninput = () => {
        if (key === 'number') {
          control.value = control.value.replace(/\D/g, '').slice(0, 2);
          if (!control.value) return;
        }
        output.value = control.value + '%';
        update({ [key]: key === 'number' ? control.value : +control.value });
      };
      control.onblur = () => {
        control.value = kit[key];
      };
      if (['shirt', 'bottom', 'hat', 'length', 'shades'].includes(key))
        control.onchange = () => {
          const scroll = fields.parentElement.scrollTop;
          tab(name);
          fields.parentElement.scrollTop = scroll;
          fields.querySelector(`[name="${key}"]`)?.focus({ preventScroll: true });
        };
      label.append(caption, control);
      fields.append(label);
    }
    setZoom(name === 'Face' || name === 'Hair');
  }
  for (const name of Object.keys(groups)) {
    const b = document.createElement('button');
    b.textContent = name;
    b.onclick = () => tab(name);
    nav.append(b);
  }
  angle.oninput = () => update({});
  $('frontRider').onclick = () => {
    angle.value = 0;
    update({});
  };
  $('zoomRider').onclick = () => setZoom(!zoom);
  let startX, startAngle;
  preview.onpointerdown = (e) => {
    preview.setPointerCapture(e.pointerId);
    startX = e.clientX;
    startAngle = +angle.value;
  };
  preview.onpointermove = (e) => {
    if (!preview.hasPointerCapture(e.pointerId)) return;
    angle.value = ((((startAngle + (e.clientX - startX) * 1.2 + 180) % 360) + 360) % 360) - 180;
    update({});
  };
  choice.onchange = () => update(choice.value === 'custom' ? saved : stockKit);
  $('buildRider').onclick = () => {
    previous = choice.value;
    choice.value = 'custom';
    angle.value = 0;
    $('riderStatus').textContent = 'Drag to rotate';
    lab.showModal();
    update(saved);
    tab('Body');
  };
  $('resetRider').onclick = () => {
    update(defaults);
    tab('Body');
  };
  $('cancelRider').onclick = () => lab.close();
  lab.onclose = () => {
    choice.value = previous;
    choice.onchange();
  };
  $('saveRider').onclick = () => {
    saved = { ...kit };
    previous = 'custom';
    try {
      localStorage.setItem(slot76, JSON.stringify(saved));
    } catch {
      $('buildRider').textContent = 'CUSTOMISE RIDER · SESSION ONLY';
    }
    lab.close();
  };
  choice.onchange();
}
setupRiderLab();

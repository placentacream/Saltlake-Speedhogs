import art from '../mascot/salty.svg';
import { gl, signs } from './context.js';
import { graphics } from '../state.js';

// Billboards, banners and shop signs for every course, painted once into one
// texture. Coordinates are in a 1024 px square.
const size = 1024;
const regions = {
  dust: [0, 0, 512, 256],
  speedhogs: [512, 0, 512, 256],
  fuel: [0, 256, 512, 256],
  oink: [512, 256, 512, 256],
  banner: [0, 512, 1024, 128],
  face: [0, 640, 192, 192],
  slow: [192, 640, 192, 192],
  bends: [384, 640, 192, 192],
};
const blades = ['MOTEL', 'RAMEN', 'HOGWASH', 'ARCADE', 'TATTOO', 'PIZZA', 'OPEN 24H', 'DINER'];
const tones = ['#ff3f8e', '#3ff2ff', '#ffc02e', '#a26bff', '#ff5a36', '#4dff9f', '#58a9ff', '#ff7bd5'];
// Blade signs are drawn sideways in rows to use the space, then stood upright.
blades.forEach((name, i) => {
  regions['blade' + i] =
    i < 4 ? [576 + (i % 2) * 224, 640 + (i >> 1) * 96, 224, 96] : [(i - 4) * 256, 864, 256, 110];
});

function paint(face) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const c = canvas.getContext('2d');
  c.fillStyle = '#151426';
  c.fillRect(0, 0, size, size);
  const font = (px, weight = 800) => {
    c.font = 'italic ' + weight + ' ' + px + 'px Grid, Impact, sans-serif';
  };
  const text = (value, x, y, fill, edge = '#1a1122', w = 10) => {
    c.lineJoin = 'round';
    if (w) {
      c.lineWidth = w;
      c.strokeStyle = edge;
      c.strokeText(value, x, y);
    }
    c.fillStyle = fill;
    c.fillText(value, x, y);
  };
  function board(name, from, to, draw) {
    const [x, y, w, h] = regions[name];
    c.save();
    c.beginPath();
    c.rect(x, y, w, h);
    c.clip();
    c.translate(x, y);
    const g = c.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, from);
    g.addColorStop(1, to);
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    draw(w, h);
    c.restore();
  }
  const rays = (x, y, color) => {
    c.fillStyle = color;
    for (let i = 0; i < 18; i += 2) {
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(x + 700 * Math.cos((i * Math.PI) / 9), y + 700 * Math.sin((i * Math.PI) / 9));
      c.lineTo(x + 700 * Math.cos(((i + 1) * Math.PI) / 9), y + 700 * Math.sin(((i + 1) * Math.PI) / 9));
      c.fill();
    }
  };
  const salty = (x, y, s) => face && c.drawImage(face, x, y, s, s);
  c.textBaseline = 'middle';
  board('dust', '#ff8a1f', '#ff3d1c', () => {
    rays(120, 140, 'rgba(255,220,80,.32)');
    salty(-6, 14, 262);
    font(96);
    text('EAT MY', 252, 86, '#fff4d8', '#3b1026', 16);
    font(124);
    text('DUST!', 246, 180, '#ffe04a', '#3b1026', 18);
  });
  board('speedhogs', '#171330', '#2c1f55', (w) => {
    c.fillStyle = '#ff4c1f';
    for (let i = 0; i < 5; i++) c.fillRect(0, 196 + i * 12, w - i * 60, 6);
    c.textAlign = 'center';
    font(64);
    text('SALTLAKE', w / 2 - 20, 56, '#3df0e4', '#0b0818', 10);
    font(128);
    text('SPEEDHOGS', w / 2, 138, '#ffc336', '#0b0818', 16);
    c.textAlign = 'left';
  });
  board('fuel', '#0a7f8c', '#12c2b0', () => {
    rays(400, 130, 'rgba(255,255,255,.14)');
    font(104);
    text('HOG FUEL', 26, 82, '#fff', '#0a2638', 14);
    font(46);
    text('PREMIUM SLOP. 98 OINKTANE.', 28, 168, '#ffe04a', '#0a2638', 8);
    font(32);
    text('NEXT TROUGH 2 KM', 28, 220, '#d8fff8', '#0a2638', 6);
    salty(372, 96, 160);
  });
  board('oink', '#ff77a8', '#b13cff', () => {
    rays(256, 128, 'rgba(255,255,255,.13)');
    font(92);
    text('OINK IF', 28, 78, '#fff', '#351050', 14);
    text("YOU'RE FAST", 28, 178, '#fff27a', '#351050', 14);
    salty(330, -8, 160);
  });
  board('banner', '#1b1533', '#1b1533', (w, h) => {
    for (let i = 0; i < 64; i++)
      for (let j = 0; j < 2; j++) {
        c.fillStyle = (i + j) % 2 ? '#fff6e2' : '#14101f';
        c.fillRect(i * 16, j * 11, 16, 11);
        c.fillRect(i * 16, h - 22 + j * 11, 16, 11);
      }
    c.textAlign = 'center';
    font(78);
    text('SALTLAKE SPEEDHOGS', w / 2, h / 2 + 3, '#ffc336', '#ff4c1f', 6);
    c.textAlign = 'left';
    salty(76, 18, 92);
    salty(w - 168, 18, 92);
  });
  board('face', '#ffc336', '#ff8a1f', () => {
    rays(96, 96, 'rgba(255,255,255,.22)');
    salty(4, 8, 184);
  });
  board('slow', '#ffd23a', '#ffb51f', (w) => {
    c.strokeStyle = '#1a1122';
    c.lineWidth = 9;
    c.strokeRect(9, 9, w - 18, w - 18);
    c.textAlign = 'center';
    font(56);
    text('HOGS', w / 2, 56, '#1a1122', '', 0);
    text("DON'T", w / 2, 102, '#1a1122', '', 0);
    text('BRAKE', w / 2, 148, '#1a1122', '', 0);
    c.textAlign = 'left';
  });
  board('bends', '#1a1626', '#1a1626', (w) => {
    c.strokeStyle = '#ffb528';
    c.lineWidth = 26;
    for (const x of [34, 100]) {
      c.beginPath();
      c.moveTo(x, 36);
      c.lineTo(x + 56, w / 2);
      c.lineTo(x, w - 36);
      c.stroke();
    }
  });
  blades.forEach((name, i) => {
    board('blade' + i, '#0d0a18', '#171029', (w, h) => {
      c.shadowColor = tones[i];
      c.shadowBlur = 14;
      c.strokeStyle = tones[i];
      c.lineWidth = 5;
      c.strokeRect(9, 9, w - 18, h - 18);
      c.textAlign = 'center';
      font(name.length > 6 ? 52 : 66);
      c.fillStyle = '#fff';
      for (let k = 0; k < 2; k++) c.fillText(name, w / 2, h / 2 + 3);
      c.strokeStyle = tones[i];
      c.lineWidth = 2.5;
      c.strokeText(name, w / 2, h / 2 + 3);
      c.shadowBlur = 0;
      c.textAlign = 'left';
    });
  });
  gl.activeTexture(gl.TEXTURE4);
  gl.bindTexture(gl.TEXTURE_2D, signs.texture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  const ext = gl.getExtension('EXT_texture_filter_anisotropic');
  if (ext) gl.texParameterf(gl.TEXTURE_2D, ext.TEXTURE_MAX_ANISOTROPY_EXT, 4);
  gl.activeTexture(gl.TEXTURE0);
}

paint(null);
const face = new Image();
face.onload = () =>
  (document.fonts?.load('italic 800 60px Grid') ?? Promise.resolve()).then(() => paint(face));
face.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(art);

// A thin panel, one metre each way, with the picture on both sides.
const panels = new Map();
export function signMesh(name, lit = false) {
  const key = name + lit;
  if (panels.has(key)) return panels.get(key);
  const [x, y, w, h] = regions[name].map((v) => v / size);
  const upright = name.startsWith('blade');
  const data = [];
  for (const side of [1, -1])
    for (const [a, b] of [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 0],
      [1, 1],
      [0, 1],
    ]) {
      // Blade signs read from top to bottom.
      const u = upright ? 1 - b : a,
        v = upright ? 1 - a : 1 - b;
      data.push(
        (a - 0.5) * side,
        b - 0.5,
        0.5 * side,
        0,
        0,
        side,
        x + (0.004 + u * 0.992) * w,
        y + (0.01 + v * 0.98) * h
      );
    }
  const g = { b: gl.createBuffer(), n: 12, gear: true, mat: lit ? 29 : 28 };
  gl.bindBuffer(gl.ARRAY_BUFFER, g.b);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
  graphics.bound = null;
  panels.set(key, g);
  return g;
}
export const bladeCount = blades.length;

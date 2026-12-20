import { an, ap, canvas, gl, program, shader } from './context.js';
import { PI, clamp, model, view } from '../math.js';
import { graphics, race, track } from '../state.js';
import { pathPoint, routeView } from '../world/path.js';
import { center, jungleInland, rand, terrain } from '../world/terrain.js';
import { carFrame, styleOf } from './car.js';
import { countDraw } from './profiling.js';

let mistGL = null;
const mistVertices = new Float32Array(1600 * 6 * 6);

const autoHeadlights = (d) => !!track.course?.jungle && jungleInland(d) > 0.12;
const playerHeadlights = () => graphics.headlightOverride ?? autoHeadlights(race.p.d);
function drawJungleMist(vp, eye, d) {
  if (!track.course?.jungle || d < 180) return;
  if (!mistGL) {
    const pr = gl.createProgram();
    gl.attachShader(
      pr,
      shader(
        gl.VERTEX_SHADER,
        `attribute vec3 pos;attribute vec3 uvAlpha;uniform mat4 vp;varying vec3 v;varying vec3 wp;void main(){v=uvAlpha;wp=pos;gl_Position=vp*vec4(pos,1.);}`
      )
    );
    gl.attachShader(
      pr,
      shader(
        gl.FRAGMENT_SHADER,
        `precision mediump float;varying vec3 v;varying vec3 wp;uniform sampler2D cloud;uniform vec4 lamps[8];uniform vec3 axes[8];void main(){float a=texture2D(cloud,v.xy).a*abs(v.z);float light=0.;for(int i=0;i<8;i++){vec3 delta=wp-lamps[i].xyz;float t=dot(delta,axes[i]);float r=length(delta-axes[i]*t);float cone=1.-smoothstep(.08+max(t,0.)*.08,.55+max(t,0.)*.27,r);light+=lamps[i].w*cone*smoothstep(0.,.22,t)*(1.-smoothstep(8.,19.,t));}light=1.-exp(-light*2.8);if(v.z<0.){gl_FragColor=vec4(1.,.91,.69,a*light*.7);return;}gl_FragColor=vec4(mix(vec3(.49,.60,.51),vec3(1.,.94,.76),light*.5),min(.85,a*(1.+light*2.5)));}`
      )
    );
    gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return;
    const tex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    const n = 64,
      pixels = new Uint8Array(n * n * 4);
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const u = ((x + 0.5) / n) * 2 - 1,
          v = ((y + 0.5) / n) * 2 - 1;
        let edge = Math.max(0, 1 - u * u - v * v);
        let noise =
          0.58 +
          0.18 * Math.sin(u * 8 + v * 5) +
          0.13 * Math.cos(v * 13 - u * 4) +
          0.09 * Math.sin(u * 19 + v * 17);
        let i = (y * n + x) * 4;
        pixels[i] = pixels[i + 1] = pixels[i + 2] = 255;
        pixels[i + 3] = Math.round(255 * edge * edge * Math.max(0, noise));
      }
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, n, n, 0, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    mistGL = {
      pr,
      tex,
      buf: gl.createBuffer(),
      pos: gl.getAttribLocation(pr, 'pos'),
      uv: gl.getAttribLocation(pr, 'uvAlpha'),
      vp: gl.getUniformLocation(pr, 'vp'),
      cloud: gl.getUniformLocation(pr, 'cloud'),
      lamps: gl.getUniformLocation(pr, 'lamps[0]'),
      axes: gl.getUniformLocation(pr, 'axes[0]'),
    };
  }
  const lamps = new Float32Array(32),
    axes = new Float32Array(24);
  const groundLamps = [];
  let li = 0;
  function lamp(mat, x, y, z) {
    if (li >= 8) return;
    const a = pathPoint([
      mat[12] + mat[0] * x + mat[4] * y + mat[8] * z,
      mat[13] + mat[1] * x + mat[5] * y + mat[9] * z,
      mat[14] + mat[2] * x + mat[6] * y + mat[10] * z,
    ]);
    const b = pathPoint([
      mat[12] + mat[0] * x + mat[4] * y + mat[8] * (z - 2),
      mat[13] + mat[1] * x + mat[5] * y + mat[9] * (z - 2) - 0.62,
      mat[14] + mat[2] * x + mat[6] * y + mat[10] * (z - 2),
    ]);
    const dx = b[0] - a[0],
      dy = b[1] - a[1],
      dz = b[2] - a[2],
      l = Math.hypot(dx, dy, dz) || 1;
    groundLamps.push([
      mat[12] + mat[0] * x + mat[4] * y + mat[8] * z,
      mat[14] + mat[2] * x + mat[6] * y + mat[10] * z,
      -mat[8],
      -mat[10],
    ]);
    lamps.set([...a, 1], li * 4);
    axes.set([dx / l, dy / l, dz / l], li * 3);
    li++;
  }
  if (playerHeadlights() && !race.driven && !race.wreck && !race.foot) {
    const r = race.p;
    lamp(
      model(
        center(r.d) + r.x,
        r.alt ?? terrain(r.d, r.x),
        -r.d,
        1,
        1,
        1,
        -(r.heading ?? 0),
        r.lean || 0,
        r.pitch || 0
      ),
      0,
      1.02,
      -0.8
    );
  }
  for (const r of race.rivals) {
    if (li >= 4) break;
    if (r.dead || r.debris?.length || Math.abs(r.d - d) > 65 || jungleInland(r.d) < 0.12) continue;
    lamp(
      model(
        center(r.d) + r.x,
        r.alt ?? terrain(r.d, r.x),
        -r.d,
        1,
        1,
        1,
        -(r.heading ?? 0),
        r.lean || 0,
        r.pitch || 0
      ),
      0,
      1.02,
      -0.8
    );
  }
  const cars = race.traffic
    .filter(
      (t) =>
        (t === race.driven ? playerHeadlights() : jungleInland(t.d) > 0.12) &&
        !t.exploded &&
        !t.tumble &&
        Math.abs(t.d - d) < 90
    )
    .sort((a, b) => Math.abs(a.d - d) - Math.abs(b.d - d));
  if (playerHeadlights() && race.driven && !cars.includes(race.driven)) cars.unshift(race.driven);
  for (const t of cars) {
    if (li > 6) break;
    const mat = carFrame(t),
      parts = styleOf(t).parts;
    for (const i of [7, 10]) {
      if (t.mounts?.[i]?.gone) continue;
      const a = parts[i];
      lamp(mat, a[1], a[2], a[3] - 0.08);
    }
  }
  const m = mistGL,
    e = pathPoint(eye),
    time = performance.now() * 0.001;
  let count = 0;
  const corners = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, -1],
    [1, 1],
    [-1, 1],
  ];
  for (let i = Math.floor((d + 125) / 9); i >= Math.floor((d - 65) / 9); i--) {
    const t = i * 9 + rand(i * 31 + 8) * 7,
      f = jungleInland(t);
    if (f < 0.03) continue;
    for (let j = 0; j < 3; j++) {
      const k = i * 113 + j * 17,
        off = (rand(k + 1) - 0.5) * 48 + Math.sin(time * 0.12 + k) * 2.5,
        dist = t + Math.sin(time * 0.09 + k) * 2;
      const y = terrain(dist, off) + 0.9 + rand(k + 2) * (j === 2 ? 7 : 1.6),
        c = pathPoint([center(dist) + off, y, -dist]);
      const dx = e[0] - c[0],
        dz = e[2] - c[2],
        r = Math.hypot(dx, dz) || 1,
        w = 5 + rand(k + 3) * 9,
        h = j === 2 ? 2.5 + rand(k + 4) * 2 : 1.1 + rand(k + 4) * 1.4;
      const alpha =
        f * (0.07 + rand(k + 5) * 0.09) * clamp((r - 12) / 16, 0, 1) * clamp((135 - r) / 25, 0, 1);
      if (alpha <= 0) continue;
      for (const [a, b] of corners) {
        mistVertices[count++] = c[0] + (a * w * dz) / r;
        mistVertices[count++] = c[1] + b * h;
        mistVertices[count++] = c[2] - (a * w * dx) / r;
        mistVertices[count++] = (a + 1) * 0.5;
        mistVertices[count++] = (b + 1) * 0.5;
        mistVertices[count++] = alpha;
      }
    }
  }
  // Local scattering sheets anchored to each lamp, independent of ambient mist placement.
  for (let i = 0; i < li; i++) {
    const x = lamps[i * 4],
      y = lamps[i * 4 + 1],
      z = lamps[i * 4 + 2],
      ax = axes[i * 3],
      ay = axes[i * 3 + 1],
      az = axes[i * 3 + 2];
    const dist = Math.hypot(e[0] - x, e[1] - y, e[2] - z);
    if (dist > 65) continue;
    const norm = Math.hypot(ax, az) || 1,
      rx = -az / norm,
      rz = ax / norm;
    for (let j = 0; j < 20; j++) {
      const t = 0.12 + j * 0.46,
        w = 0.22 + t * 0.22,
        h = 0.2 + t * 0.19;
      const cx = x + ax * t,
        cy = y + ay * t,
        cz = z + az * t;
      for (const [a, b] of corners) {
        mistVertices[count++] = cx + a * w * rx;
        mistVertices[count++] = cy + b * h;
        mistVertices[count++] = cz + a * w * rz;
        mistVertices[count++] = (a + 1) * 0.5;
        mistVertices[count++] = (b + 1) * 0.5;
        mistVertices[count++] = 0.028 * (1 - j * 0.035) * jungleInland(d);
      }
    }
  }
  // Terrain-conforming light footprints, subdivided to follow hills and road curvature.
  for (const [x, z, fx, fz] of groundLamps) {
    const n = Math.hypot(fx, fz) || 1,
      ax = fx / n,
      az = fz / n;
    for (let j = 0; j < 12; j++)
      for (let k = 0; k < 4; k++) {
        for (const [u, v] of [
          [0, 0],
          [1, 0],
          [1, 1],
          [0, 0],
          [1, 1],
          [0, 1],
        ]) {
          const t = 0.2 + (j + v) * 0.85,
            side = (k + u - 2) * (0.18 + t * 0.12),
            xx = x + ax * t - az * side,
            zz = z + az * t + ax * side,
            dd = -zz,
            off = xx - center(dd),
            yy = terrain(dd, off) + 0.045;
          const pt = pathPoint([xx, yy, zz]);
          mistVertices[count++] = pt[0];
          mistVertices[count++] = pt[1];
          mistVertices[count++] = pt[2];
          mistVertices[count++] = (k + u) / 4;
          mistVertices[count++] = (j + v) / 12;
          mistVertices[count++] = -0.8;
        }
      }
  }
  if (!count) return;
  gl.useProgram(m.pr);
  gl.bindBuffer(gl.ARRAY_BUFFER, m.buf);
  gl.bufferData(gl.ARRAY_BUFFER, mistVertices.subarray(0, count), gl.DYNAMIC_DRAW);
  gl.enableVertexAttribArray(m.pos);
  gl.enableVertexAttribArray(m.uv);
  gl.vertexAttribPointer(m.pos, 3, gl.FLOAT, false, 24, 0);
  gl.vertexAttribPointer(m.uv, 3, gl.FLOAT, false, 24, 12);
  gl.uniformMatrix4fv(m.vp, false, vp);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, m.tex);
  gl.uniform1i(m.cloud, 0);
  gl.uniform4fv(m.lamps, lamps);
  gl.uniform3fv(m.axes, axes);
  const cull = gl.isEnabled(gl.CULL_FACE),
    blend = gl.isEnabled(gl.BLEND);
  gl.disable(gl.CULL_FACE);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  gl.depthMask(false);
  (countDraw(count / 6), gl.drawArrays(gl.TRIANGLES, 0, count / 6));
  gl.depthMask(true);
  if (!blend) gl.disable(gl.BLEND);
  if (cull) gl.enable(gl.CULL_FACE);
  gl.disableVertexAttribArray(m.pos);
  gl.disableVertexAttribArray(m.uv);
  gl.useProgram(program);
  gl.enableVertexAttribArray(ap);
  gl.enableVertexAttribArray(an);
  graphics.bound = null;
}
let coastSky = null;
function drawCoastSky(eye, target, f, d) {
  if (!coastSky) {
    const pr = gl.createProgram();
    gl.attachShader(
      pr,
      shader(
        gl.VERTEX_SHADER,
        `attribute vec2 a;varying vec2 uv;void main(){uv=a;gl_Position=vec4(a,0.,1.);}`
      )
    );
    gl.attachShader(
      pr,
      shader(
        gl.FRAGMENT_SHADER,
        `precision highp float;varying vec2 uv;uniform vec3 forward,right,up;uniform vec2 scale;uniform float inland;
 float rnd(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*4375.85);}
float noise2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(rnd(i),rnd(i+vec2(1,0)),f.x),mix(rnd(i+vec2(0,1)),rnd(i+vec2(1,1)),f.x),f.y);}
float ridge(float a,float k){return .065+.065*abs(sin(a*3.+k))+.037*sin(a*7.+k*2.)+.028*noise2(vec2(a*23.,k))+.017*noise2(vec2(a*67.,k))+.008*noise2(vec2(a*173.,k));}
void main(){vec3 ray=normalize(forward+right*uv.x*scale.x+up*uv.y*scale.y);float h=floor(ray.y*330.)/330.;float a=floor(atan(ray.x,-ray.z)*330.)/330.;vec2 q=vec2(a,h);vec3 horizon=vec3(.96,.64,.42),zenith=vec3(.28,.39,.55);vec3 c=mix(horizon,zenith,smoothstep(0.,.65,h));vec3 sun=normalize(vec3(-.48,.14,-.86));float sd=length(vec3(sin(a)*cos(h),sin(h),-cos(a)*cos(h))-sun);c+=vec3(.29,.12,.025)*exp(-sd*sd*9.);c=mix(c,vec3(1.,.91,.65),step(sd,.044));float cloud=noise2(q*vec2(12.,55.))*.65+noise2(q*vec2(31.,105.))*.25+noise2(q*vec2(85.,190.))*.1;float band=smoothstep(.05,.13,h)*(1.-smoothstep(.33,.57,h));c=mix(c,vec3(.61,.37,.39),step(.57,cloud)*band*.55);c=mix(c,vec3(.98,.67,.46),step(.69,cloud)*band*.6);float land=smoothstep(-.7,.15,ray.x);float r1=ridge(a,1.4)*land-.018;float r2=ridge(a,3.1)*land*.76-.025;float r3=ridge(a,5.7)*land*.53-.03;float tex=noise2(q*vec2(105.,90.));float canopy=noise2(vec2(a*240.,3.))* .009;vec3 farC=vec3(.373,.408,.377)+vec3(.07)*tex;vec3 midC=vec3(.29,.36,.28)+vec3(.055)*tex;vec3 nearC=vec3(.17,.28,.20)+vec3(.055)*tex;c=mix(c,farC,step(h,r1));c=mix(c,midC,step(h,r2));c=mix(c,nearC,step(h,r3+canopy));float haze=1.-smoothstep(-.035,.035,abs(h));c=mix(c,vec3(.65,.57,.43),haze*.78);float dither=(mod(floor(a*330.)+floor(h*330.),2.)-.5)*.018;c=floor(clamp(c+dither,0.,1.)*40.+.5)/40.;c=mix(c,inland<0.?vec3(.25,.46,.46):vec3(.29,.39,.32),abs(inland));gl_FragColor=vec4(c,1.);}`
      )
    );
    gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) {
      console.error(gl.getProgramInfoLog(pr));
      return;
    }
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    coastSky = { pr, buf, a: gl.getAttribLocation(pr, 'a') };
  }
  const q = coastSky; // Extract the exact world-space camera rotation used by the scene, ignoring translation.
  const V = routeView(view(eye, target), d),
    F = [-V[2], -V[6], -V[10]],
    R = [V[0], V[4], V[8]],
    U = [V[1], V[5], V[9]];
  gl.useProgram(q.pr);
  gl.bindBuffer(gl.ARRAY_BUFFER, q.buf);
  gl.enableVertexAttribArray(q.a);
  gl.vertexAttribPointer(q.a, 2, gl.FLOAT, false, 0, 0);
  for (const [k, v] of [
    ['forward', F],
    ['right', R],
    ['up', U],
  ])
    gl.uniform3fv(gl.getUniformLocation(q.pr, k), v);
  const t = Math.tan(((62 + (race.boosting ? 6 : 0)) * PI) / 360);
  gl.uniform2f(gl.getUniformLocation(q.pr, 'scale'), (t * canvas.width) / canvas.height, t);
  gl.uniform1f(gl.getUniformLocation(q.pr, 'inland'), f);
  const c = gl.isEnabled(gl.CULL_FACE);
  gl.disable(gl.CULL_FACE);
  gl.disable(gl.DEPTH_TEST);
  gl.depthMask(false);
  (countDraw(3), gl.drawArrays(gl.TRIANGLES, 0, 3));
  gl.depthMask(true);
  gl.enable(gl.DEPTH_TEST);
  if (c) gl.enable(gl.CULL_FACE);
  gl.disableVertexAttribArray(q.a);
  gl.useProgram(program);
  gl.enableVertexAttribArray(ap);
  gl.enableVertexAttribArray(an);
  graphics.bound = null;
}

export { drawCoastSky, drawJungleMist, playerHeadlights };

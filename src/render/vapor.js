import { an, ap, gl, program as sceneProgram, shader } from './context.js';
import { graphics } from '../state.js';
import { SKY } from './scene-shader.js';
import { currentTheme, setUniforms, skyUniforms } from './theme.js';
import { pathPoint } from '../world/path.js';

// Fire and smoke are collected during the frame, then drawn back to front.
const vapor = [];
let mistGL;
export function clearVapor() {
  vapor.length = 0;
}

export function plume(x, y, z, w, h, age, heat, alpha, seed) {
  if (alpha <= 5e-3 || w <= 0) return;
  const drift = age * w;
  vapor.push([
    pathPoint([
      x + drift * (0.42 + 0.22 * Math.sin(seed + age * 6)),
      y + age * h * 0.48,
      z + 0.24 * drift * Math.cos(seed * 3 + age * 5),
    ]),
    w,
    h,
    age,
    heat,
    alpha,
    seed,
  ]);
}

// Dust, snow and salt spray. A tint replaces the soot colours.
export function haze(x, y, z, size, age, alpha, color, seed) {
  if (alpha <= 5e-3) return;
  const at = pathPoint([x, y + size * 0.35, z]);
  vapor.push([at, size, size * 0.8, age, -1 - parseInt(color, 16), alpha, seed]);
}

export function drawVapor(vp) {
  if (!vapor.length) return;
  if (!mistGL) {
    const program = gl.createProgram();
    gl.attachShader(
      program,
      shader(
        gl.VERTEX_SHADER,
        `attribute vec3 center;attribute vec4 quad,fx;uniform mat4 vp;varying vec2 uv;varying vec4 effect;void main(){vec4 clip=vp*vec4(center,1.);clip.xy+=quad.xy*quad.zw*vec2(length(vec3(vp[0].x,vp[1].x,vp[2].x)),length(vec3(vp[0].y,vp[1].y,vp[2].y)));gl_Position=clip;uv=quad.xy;effect=fx;}`
      )
    );
    gl.attachShader(
      program,
      shader(
        gl.FRAGMENT_SHADER,
        `precision highp float;varying vec2 uv;varying vec4 effect;
${SKY}
 float hash(vec2 p){return fract(sin(dot(p,vec2(47.93,83.27)))*43758.545);}
 float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.)),f.x),f.y);}
 void main(){
 vec2 p=(floor(uv*16.)+.5)/16.;float life=effect.x;
 vec2 q=p*2.6+vec2(effect.w,life*-2.2);float v=noise(q)*.58+noise(q*2.23+life)*.29+noise(q*4.7)*.13;
 float density=1.-length(p)+(v-.56)*1.38;
 float alpha=smoothstep(.04,.68,density)*effect.z*(1.-smoothstep(.78,1.,max(abs(p.x),abs(p.y))));
 float light=floor(7.*v+1.1*p.y)/7.;
 vec3 ash=mix(vec3(.068,.076,.093),vec3(.49,.51,.55),clamp(light*.76+life*.2,0.,1.));
 float fire=clamp(effect.y*(1.1-.48*p.y+.9*(v-.5)),0.,1.);
 if(effect.y<-.5){float n=-effect.y-1.;vec3 tint=vec3(floor(n/65536.),floor(mod(n,65536.)/256.),mod(n,256.))/255.;gl_FragColor=vec4(tint*(.72+.34*light+.12*p.y)*(.45+.6*skyBase(vec3(0.,.3,-1.))),alpha);return;}
 vec3 color=mix(ash,mix(vec3(.86,.21,.035),vec3(1.,.92,.52),smoothstep(.56,1.,fire)),fire);
 gl_FragColor=vec4(color,alpha);}`
      )
    );
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
    mistGL = {
      program: program,
      buffer: gl.createBuffer(),
      loc: gl.getUniformLocation(program, 'vp'),
      attrs: ['center', 'quad', 'fx'].map((n) => gl.getAttribLocation(program, n)),
    };
  }
  const { program, buffer, loc, attrs } = mistGL;
  const data = new Float32Array(vapor.length * 66);
  let k = 0;
  for (const v of vapor) {
    const p = v[0];
    v[7] = vp[3] * p[0] + vp[7] * p[1] + vp[11] * p[2] + vp[15];
  }
  vapor.sort((a, b) => b[7] - a[7]);
  for (const [p, w, h, t, heat, alpha, seed, depth] of vapor) {
    if (depth < 0.24 || depth > 230) continue;
    for (const j of [0, 1, 2, 2, 1, 3]) {
      data.set(
        [
          p[0],
          p[1],
          p[2],
          j & 1 ? 1 : -1,
          j & 2 ? 1 : -1,
          w,
          h,
          t,
          heat,
          alpha * Math.min(1, depth * 0.48, (230 - depth) / 85),
          seed,
        ],
        k
      );
      k += 11;
    }
  }
  vapor.length = 0;
  if (!k) return;
  gl.useProgram(program);
  setUniforms(program, skyUniforms(currentTheme()));
  gl.uniformMatrix4fv(loc, false, vp);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.STREAM_DRAW);
  attrs.forEach((v, i) => {
    gl.enableVertexAttribArray(v);
    gl.vertexAttribPointer(v, i ? 4 : 3, gl.FLOAT, false, 44, [0, 12, 28][i]);
  });
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  gl.depthMask(false);
  gl.drawArrays(gl.TRIANGLES, 0, k / 11);
  gl.depthMask(true);
  gl.disable(gl.BLEND);
  for (const v of attrs) gl.disableVertexAttribArray(v);
  gl.useProgram(sceneProgram);
  gl.enableVertexAttribArray(ap);
  gl.enableVertexAttribArray(an);
  graphics.bound = null;
}

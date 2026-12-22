import { canvas, gl, program as sceneProgram, shader } from './context.js';
import { graphics } from '../state.js';
import { setUniforms } from './theme.js';

// The race is drawn to a texture, then finished in three steps: pick out the
// bright areas, blur them at two sizes, and combine everything with
// antialiasing, a colour grade and streaks at speed. Any failure falls back
// to drawing straight to the page, as before.
const VERTEX =
  'attribute vec2 corner;varying vec2 uv;void main(){uv=corner*.5+.5;gl_Position=vec4(corner,0.,1.);}';
const BRIGHT = `
precision mediump float;varying vec2 uv;uniform sampler2D image;uniform vec2 texel;uniform float cut;
void main(){
  vec3 c=vec3(0.);
  for(int i=0;i<4;i++){
    vec2 o=vec2(i<2?-1.:1.,(i==0||i==2)?-1.:1.);
    vec3 s=min(texture2D(image,uv+o*texel).rgb,vec3(3.));
    float peak=max(s.r,max(s.g,s.b));
    c+=s*max(0.,peak-cut)/max(peak,.001);
  }
  gl_FragColor=vec4(c*.25,1.);
}`;
const BLUR = `
precision mediump float;varying vec2 uv;uniform sampler2D image;uniform vec2 texel;
void main(){
  vec3 c=texture2D(image,uv).rgb*.227;
  c+=(texture2D(image,uv+texel*1.385).rgb+texture2D(image,uv-texel*1.385).rgb)*.316;
  c+=(texture2D(image,uv+texel*3.231).rgb+texture2D(image,uv-texel*3.231).rgb)*.0703;
  gl_FragColor=vec4(c,1.);
}`;
const FINISH = `
precision highp float;varying vec2 uv;
uniform sampler2D image,small,large;
uniform vec2 texel;
uniform vec4 grade;
uniform float speed,time;
float luma(vec3 c){return dot(min(c,vec3(1.)),vec3(.299,.587,.114));}
vec3 smoothEdges(){
  vec3 m=texture2D(image,uv).rgb;
  float a=luma(texture2D(image,uv+vec2(-1.,-1.)*texel).rgb),b=luma(texture2D(image,uv+vec2(1.,-1.)*texel).rgb);
  float c=luma(texture2D(image,uv+vec2(-1.,1.)*texel).rgb),d=luma(texture2D(image,uv+texel).rgb),l=luma(m);
  float low=min(l,min(min(a,b),min(c,d))),high=max(l,max(max(a,b),max(c,d)));
  if(high-low<max(.035,high*.11))return m;
  vec2 dir=vec2(-((a+b)-(c+d)),(a+c)-(b+d));
  float k=1./(min(abs(dir.x),abs(dir.y))+max((a+b+c+d)*.03125,.0078));
  dir=clamp(dir*k,-8.,8.)*texel;
  vec3 near=.5*(texture2D(image,uv+dir*-.1667).rgb+texture2D(image,uv+dir*.1667).rgb);
  vec3 far=near*.5+.25*(texture2D(image,uv-dir*.5).rgb+texture2D(image,uv+dir*.5).rgb);
  float v=luma(far);
  return v<low||v>high?near:far;
}
void main(){
  vec3 c=smoothEdges();
  vec2 out2=uv-vec2(.5,.54);
  float edge=smoothstep(.16,.62,length(out2*vec2(1.,.82)));
  if(speed>.01&&edge>.01){
    vec3 s=c;
    for(int i=1;i<6;i++)s+=texture2D(image,uv-out2*float(i)*.014*speed*edge).rgb;
    c=mix(c,s/6.,edge);
  }
  c+=(texture2D(small,uv).rgb*.62+texture2D(large,uv).rgb*.75)*grade.z;
  // Roll the highlights off softly instead of clipping them to flat white.
  c=mix(c,.72+.28*(1.-exp(-(c-.72)/.28)),step(vec3(.72),c));
  c=(c-.5)*grade.x+.5;
  float grey=dot(c,vec3(.299,.587,.114));
  c=mix(vec3(grey),c,grade.y);
  c+=vec3(grade.w,grade.w*.15,-grade.w);
  c*=1.-.27*smoothstep(.34,.92,length(out2*vec2(1.08,.95)));
  float grain=fract(sin(dot(gl_FragCoord.xy+mod(time,7.)*31.,vec2(12.9898,78.233)))*43758.5453);
  c+=(grain-.5)/170.;
  gl_FragColor=vec4(clamp(c,0.,1.),1.);
}`;

let kit, failed;
function link(fragment) {
  const p = gl.createProgram();
  gl.attachShader(p, shader(gl.VERTEX_SHADER, VERTEX));
  gl.attachShader(p, shader(gl.FRAGMENT_SHADER, fragment));
  gl.bindAttribLocation(p, 0, 'corner');
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p));
  return p;
}
function target(type, depth) {
  const t = { texture: gl.createTexture(), frame: gl.createFramebuffer(), type, w: 0, h: 0 };
  if (depth) t.depth = gl.createRenderbuffer();
  return t;
}
function resize(t, w, h) {
  if (t.w === w && t.h === h) return true;
  t.w = w;
  t.h = h;
  gl.bindTexture(gl.TEXTURE_2D, t.texture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, t.type, null);
  for (const [k, v] of [
    [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
    [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
    [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
    [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
  ])
    gl.texParameteri(gl.TEXTURE_2D, k, v);
  gl.bindFramebuffer(gl.FRAMEBUFFER, t.frame);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.texture, 0);
  if (t.depth) {
    // 24 bits of depth. Sixteen are not enough for lane paint at a distance.
    gl.bindRenderbuffer(gl.RENDERBUFFER, t.depth);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_STENCIL, w, h);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_STENCIL_ATTACHMENT, gl.RENDERBUFFER, t.depth);
  }
  return gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
}
function setup() {
  // Half floats keep neon and lava brighter than white, for a wider glow.
  const half = gl.getExtension('OES_texture_half_float');
  const usable =
    half &&
    gl.getExtension('OES_texture_half_float_linear') &&
    gl.getExtension('EXT_color_buffer_half_float') &&
    !matchMedia('(pointer:coarse)').matches;
  let type = usable ? half.HALF_FLOAT_OES : gl.UNSIGNED_BYTE;
  let scene = target(type, true);
  if (!resize(scene, 16, 16)) {
    type = gl.UNSIGNED_BYTE;
    scene = target(type, true);
    if (!resize(scene, 16, 16)) throw Error('No render target');
  }
  const corner = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, corner);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  return {
    scene,
    corner,
    wide: type !== gl.UNSIGNED_BYTE,
    glow: [0, 1, 2, 3].map(() => target(type)),
    bright: link(BRIGHT),
    blur: link(BLUR),
    finish: link(FINISH),
  };
}

export function beginScene() {
  graphics.target = null;
  if (!failed && graphics.quality !== 'fast') {
    try {
      kit ??= setup();
      gl.activeTexture(gl.TEXTURE0);
      if (!resize(kit.scene, canvas.width, canvas.height)) throw Error('Render target too large');
      graphics.target = kit.scene.frame;
    } catch (err) {
      console.warn('Using simple graphics', err);
      failed = true;
    }
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, graphics.target);
  gl.viewport(0, 0, canvas.width, canvas.height);
}

function pass(program, out, inputs, uniforms) {
  gl.bindFramebuffer(gl.FRAMEBUFFER, out ? out.frame : null);
  gl.viewport(0, 0, out ? out.w : canvas.width, out ? out.h : canvas.height);
  gl.useProgram(program);
  Object.entries(inputs).forEach(([name, t], i) => {
    gl.activeTexture(gl.TEXTURE5 + i);
    gl.bindTexture(gl.TEXTURE_2D, t.texture);
    gl.uniform1i(gl.getUniformLocation(program, name), 5 + i);
  });
  setUniforms(program, uniforms);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}

export function finishScene({ contrast, saturation, bloom, warmth }, speed = 0, time = 0) {
  if (!graphics.target) return;
  const { scene, glow, corner, wide } = kit;
  const w = canvas.width,
    h = canvas.height;
  gl.activeTexture(gl.TEXTURE0);
  glow.forEach((t, i) => {
    const k = i < 2 ? 4 : 10;
    resize(t, Math.max(1, Math.ceil(w / k)), Math.max(1, Math.ceil(h / k)));
  });
  const [a, b, c, d] = glow;
  const attributes = [];
  for (let i = 0; i < gl.getParameter(gl.MAX_VERTEX_ATTRIBS); i++)
    if (gl.getVertexAttrib(i, gl.VERTEX_ATTRIB_ARRAY_ENABLED)) attributes.push(i);
  for (const i of attributes) gl.disableVertexAttribArray(i);
  gl.disable(gl.DEPTH_TEST);
  gl.depthMask(false);
  gl.enableVertexAttribArray(0);
  gl.bindBuffer(gl.ARRAY_BUFFER, corner);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  pass(kit.bright, a, { image: scene }, { texel: [1 / w, 1 / h], cut: wide ? 0.92 : 0.8 });
  pass(kit.blur, b, { image: a }, { texel: [1 / a.w, 0] });
  pass(kit.blur, a, { image: b }, { texel: [0, 1 / a.h] });
  pass(kit.blur, d, { image: a }, { texel: [1 / c.w, 0] });
  pass(kit.blur, c, { image: d }, { texel: [0, 1 / c.h] });
  pass(kit.blur, d, { image: c }, { texel: [2 / c.w, 0] });
  pass(kit.blur, c, { image: d }, { texel: [0, 2 / c.h] });
  pass(
    kit.finish,
    null,
    { image: scene, small: a, large: c },
    { texel: [1 / w, 1 / h], grade: [contrast, saturation, bloom, warmth], speed, time }
  );
  gl.disableVertexAttribArray(0);
  for (const i of attributes) gl.enableVertexAttribArray(i);
  gl.depthMask(true);
  gl.enable(gl.DEPTH_TEST);
  gl.activeTexture(gl.TEXTURE0);
  gl.useProgram(sceneProgram);
  graphics.bound = null;
  graphics.target = null;
}

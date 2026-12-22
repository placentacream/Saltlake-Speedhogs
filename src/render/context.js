import { graphics } from '../state.js';
import { FS, VS } from './scene-shader.js';
const $ = (id) => document.getElementById(id),
  canvas = $('game'),
  gl = canvas.getContext('webgl', { antialias: false, alpha: false });
if (!gl) {
  $('desc').textContent = 'This game needs WebGL-enabled graphics. Try opening it in a desktop browser.';
  throw Error('WebGL unavailable');
}
function shader(type, source) {
  let s = gl.createShader(type);
  gl.shaderSource(s, source);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s));
  return s;
}
// Skinning uses the four instance attribute slots only during a rider draw.
const skinGLSL = `
uniform bool skinOn;
uniform mat4 pose[10];
uniform float attachment[10];
uniform bool divided;
attribute float winner;
mat4 blendPose(vec4 ids,vec4 w){
 if(divided&&winner<10.0){
  vec4 groups=vec4(attachment[int(ids.x)],attachment[int(ids.y)],attachment[int(ids.z)],attachment[int(ids.w)]);
  w*=vec4(equal(groups,vec4(winner)));
  float sum=dot(w,vec4(1.0));
  if(sum<=0.0)return pose[int(winner)];
  w/=sum;
 }
 return pose[int(ids.x)]*w.x+pose[int(ids.y)]*w.y+pose[int(ids.z)]*w.z+pose[int(ids.w)]*w.w;
}
`;
const skinVS = VS.replace(
  'void main(){',
  skinGLSL +
    `
attribute vec4 idsB,weightsB,idsC,weightsC,faceRef;
void main(){
 vec3 position=aPosition,normal=aNormal;
 if(skinOn){
  mat4 A=blendPose(partMatrix[0],partMatrix[1]);
  position=(A*vec4(aPosition,1.0)).xyz;
  if(partMatrix[2].w>0.5){
   normal=mat3(A)*aNormal;
  }else{
  mat4 B=blendPose(idsB,weightsB),C=blendPose(idsC,weightsC);
  vec3 b=(B*vec4(partMatrix[2].xyz,1.0)).xyz;
  vec3 c=(C*vec4(partMatrix[3].xyz,1.0)).xyz;
  vec3 face=cross(b-position,c-position);
  vec3 refN=mat3(faceRef.w<0.5?A:(faceRef.w<1.5?C:B))*faceRef.xyz;
  float len=length(face);
  if(len>0.0)face*=((dot(face,refN)<0.0?-1.0:1.0)/len);
  normal=0.78*face+0.22*(mat3(A)*aNormal);
  }
 }
`
)
  .replace('uModel*vec4(aPosition', 'uModel*vec4(position')
  .replaceAll('*aNormal.', '*normal.');
function linkScene(src) {
  const p = gl.createProgram();
  gl.attachShader(p, shader(gl.VERTEX_SHADER, src));
  gl.attachShader(p, shader(gl.FRAGMENT_SHADER, FS));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p));
  return p;
}
let program;
if (gl.getParameter(gl.MAX_VERTEX_ATTRIBS) >= 13 && gl.getParameter(gl.MAX_VERTEX_UNIFORM_VECTORS) >= 64) {
  try {
    program = linkScene(skinVS);
    graphics.skinEnabled = true;
  } catch (error) {
    console.warn('Using CPU skinning', error);
  }
}
if (!program) program = linkScene(VS);
gl.useProgram(program);
const skinExtra = graphics.skinEnabled
  ? ['idsB', 'weightsB', 'idsC', 'weightsC', 'faceRef'].map((n) => gl.getAttribLocation(program, n))
  : [];
function skinUniforms(p) {
  return {
    winner: gl.getAttribLocation(p, 'winner'),
    divided: gl.getUniformLocation(p, 'divided'),
    attachment: gl.getUniformLocation(p, 'attachment[0]'),
    on: gl.getUniformLocation(p, 'skinOn'),
    pose: gl.getUniformLocation(p, 'pose[0]'),
  };
}
const mainSkin = graphics.skinEnabled ? skinUniforms(program) : null;
let depthSkin = null;
const bikeAO = ['uBikeFront', 'uBikeRear', 'uBikeBody'].map((n) => gl.getUniformLocation(program, n));
const uAO = gl.getUniformLocation(program, 'uAO');
const ap = gl.getAttribLocation(program, 'aPosition'),
  an = gl.getAttribLocation(program, 'aNormal'),
  um = gl.getUniformLocation(program, 'modelSingle'),
  uvp = gl.getUniformLocation(program, 'uVP'),
  uc = gl.getUniformLocation(program, 'uColor'),
  ue = gl.getUniformLocation(program, 'uEye'),
  ul = gl.getUniformLocation(program, 'uLightVP'),
  ust = gl.getUniformLocation(program, 'uShadowTex'),
  useShadow = gl.getUniformLocation(program, 'uShadowEnabled'),
  umat = gl.getUniformLocation(program, 'uMaterial');
gl.enableVertexAttribArray(ap);
gl.enableVertexAttribArray(an);
gl.enable(gl.DEPTH_TEST);
gl.clearColor(0.62, 0.77, 0.81, 1);

const plainDepth =
  'attribute vec3 aPosition;attribute mat4 partMatrix;uniform bool useParts;uniform mat4 uModel,uLightVP;void main(){mat4 m=useParts?partMatrix:uModel;gl_Position=uLightVP*m*vec4(aPosition,1.0);}';
const skinDepth =
  'precision highp float;' +
  skinGLSL +
  plainDepth.replace(
    'm*vec4(aPosition,1.0)',
    'm*(skinOn?blendPose(partMatrix[0],partMatrix[1])*vec4(aPosition,1.0):vec4(aPosition,1.0))'
  );
try {
  let sp = gl.createProgram();
  function attachDepth(src) {
    gl.attachShader(sp, shader(gl.VERTEX_SHADER, src));
  }
  try {
    attachDepth(graphics.skinEnabled ? skinDepth : plainDepth);
  } catch (e) {
    graphics.skinEnabled = false;
    attachDepth(plainDepth);
  }
  gl.attachShader(
    sp,
    shader(
      gl.FRAGMENT_SHADER,
      'precision highp float;void main(){float z=gl_FragCoord.z;gl_FragColor=vec4(floor(z*255.0)/255.0,fract(z*255.0),0.0,1.0);}'
    )
  );
  gl.bindAttribLocation(sp, ap, 'aPosition');
  gl.bindAttribLocation(sp, gl.getAttribLocation(program, 'partMatrix'), 'partMatrix');
  gl.linkProgram(sp);
  if (!gl.getProgramParameter(sp, gl.LINK_STATUS) && graphics.skinEnabled) {
    graphics.skinEnabled = false;
    for (const sh of gl.getAttachedShaders(sp))
      if (gl.getShaderParameter(sh, gl.SHADER_TYPE) === gl.VERTEX_SHADER) gl.detachShader(sp, sh);
    attachDepth(plainDepth);
    gl.linkProgram(sp);
  }
  if (!gl.getProgramParameter(sp, gl.LINK_STATUS)) throw Error('Shadow shader link failed');
  if (graphics.skinEnabled) depthSkin = skinUniforms(sp);
  let tex = gl.createTexture(),
    fb = gl.createFramebuffer(),
    depth = gl.createRenderbuffer(),
    size = matchMedia('(pointer:coarse)').matches ? 1024 : 1536;
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
  gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, size, size);
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE)
    graphics.shadow = {
      sp,
      fb,
      tex,
      size,
      instances: gl.getUniformLocation(sp, 'useParts'),
      sm: gl.getUniformLocation(sp, 'uModel'),
      sl: gl.getUniformLocation(sp, 'uLightVP'),
    };
  else console.warn('Shadow framebuffer unavailable');
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
} catch (e) {
  console.warn('Shadows unavailable', e);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
}

// Bake stable, repeatable road grain and slab seams once. Filter across mip levels.
const streetMaps = [];
function streetTexture(paving, unit, name) {
  const n = 512,
    data = new Uint8Array(n * n * 4);
  let seed = 9437;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const tones = Array.from({ length: 32 }, () => random() * 18 - 9);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const i = (x + y * n) * 4;
      let v = 128 + (random() + random() - 1) * 82;
      if (paving) {
        const row = x >> 7,
          dy = (y + row * 41) % 64,
          dx = x % 128;
        v = 150 + tones[row * 8 + (((y + row * 41) >> 6) % 8)] + (random() + random() - 1) * 21;
        if (dx < 2 || dy === 0) v *= 0.59;
        else if (dx === 2 || dy === 1) v += 12;
      }
      data[i] = data[i + 1] = data[i + 2] = v;
      data[i + 3] = 255;
    }
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(gl.TEXTURE_2D, (streetMaps[unit] = gl.createTexture()));
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, n, n, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  const ext = gl.getExtension('EXT_texture_filter_anisotropic');
  if (ext)
    gl.texParameterf(
      gl.TEXTURE_2D,
      ext.TEXTURE_MAX_ANISOTROPY_EXT,
      Math.min(4, gl.getParameter(ext.MAX_TEXTURE_MAX_ANISOTROPY_EXT))
    );
  gl.useProgram(program);
  gl.uniform1i(gl.getUniformLocation(program, name), unit);
  gl.activeTexture(gl.TEXTURE0);
}
// Billboards, banners and shop signs share one atlas. signs.js paints it.
const signs = { texture: gl.createTexture() };
gl.activeTexture(gl.TEXTURE4);
gl.bindTexture(gl.TEXTURE_2D, signs.texture);
gl.texImage2D(
  gl.TEXTURE_2D,
  0,
  gl.RGBA,
  1,
  1,
  0,
  gl.RGBA,
  gl.UNSIGNED_BYTE,
  new Uint8Array([40, 44, 60, 255])
);
gl.uniform1i(gl.getUniformLocation(program, 'uSigns'), 4);
gl.activeTexture(gl.TEXTURE0);
streetTexture(true, 1, 'uPaving');
streetTexture(false, 2, 'uAsphalt');

const riderUV = gl.getAttribLocation(program, 'riderUV');

export {
  $,
  an,
  ap,
  bikeAO,
  canvas,
  depthSkin,
  gl,
  mainSkin,
  program,
  riderUV,
  shader,
  signs,
  skinExtra,
  streetMaps,
  uAO,
  uc,
  ue,
  ul,
  um,
  umat,
  useShadow,
  ust,
  uvp,
};

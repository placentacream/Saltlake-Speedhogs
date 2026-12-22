import { an, ap, canvas, gl, program, shader } from './context.js';
import { SKY } from './scene-shader.js';
import { view } from '../math.js';
import { graphics, race } from '../state.js';
import { pathPoint, routeView } from '../world/path.js';
import { countDraw } from './profiling.js';
import { sceneTime, setUniforms, skyUniforms } from './theme.js';

function link(vertex, fragment) {
  const p = gl.createProgram();
  gl.attachShader(p, shader(gl.VERTEX_SHADER, vertex));
  gl.attachShader(p, shader(gl.FRAGMENT_SHADER, fragment));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p));
  return p;
}
function restore() {
  gl.useProgram(program);
  gl.enableVertexAttribArray(ap);
  gl.enableVertexAttribArray(an);
  graphics.bound = null;
}

const skyFragment = `
precision highp float;
varying vec2 uv;
uniform vec3 forward,right,up,uDisc,uCloud,uCloudShade,uPeaks,inlandColor;
uniform vec2 scale,offset;
uniform float inland,uClouds,uStars,uAurora,uPeakHeight,uSnowline,uVolcano,uTime,uNight;
${SKY}
float rnd(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float noise(vec2 p){
  vec2 i=floor(p),f=fract(p);
  f=f*f*(3.-2.*f);
  return mix(mix(rnd(i),rnd(i+vec2(1.,0.)),f.x),mix(rnd(i+vec2(0.,1.)),rnd(i+vec2(1.)),f.x),f.y);
}
float cloudField(vec2 p){
  float v=0.,k=.5;
  mat2 turn=mat2(.8,.6,-.6,.8);
  for(int i=0;i<5;i++){v+=k*noise(p);p=turn*p*2.07+3.1;k*=.5;}
  return v;
}
float range(float a,float seed,float rough){
  float x=a*3.1831;
  float v=.55*abs(noise(vec2(x*1.7+seed,seed))-.5)*2.;
  v+=.5*noise(vec2(x*3.9+seed,2.));
  v+=.22*rough*abs(noise(vec2(x*11.+seed,4.))-.5)*2.;
  v+=.11*rough*noise(vec2(x*31.,seed));
  return v+.04*rough*noise(vec2(x*97.,seed));
}
void main(){
  vec3 ray=normalize(forward+right*(uv.x+offset.x)*scale.x+up*(uv.y+offset.y)*scale.y);
  float a=atan(ray.x,-ray.z),h=ray.y;
  vec3 c=skyBase(ray);
  if(uStars>0.&&h>0.){
    vec2 g=vec2(a*95.,h*110.),cell=floor(g);
    float s=rnd(cell);
    vec2 at=fract(g)-.5-(vec2(rnd(cell+3.),rnd(cell+7.))-.5)*.6;
    float twinkle=.65+.35*sin(uTime*2.+s*90.);
    c+=uStars*step(.955,s)*smoothstep(.16,.0,length(at))*twinkle*smoothstep(.02,.35,h)*vec3(.85,.92,1.);
  }
  if(uAurora>0.&&h>0.){
    float bend=noise(vec2(a*1.7,uTime*.05))*1.6+noise(vec2(a*4.,uTime*.08))*.5;
    float curtain=0.;
    for(int i=0;i<3;i++){
      float base=.2+.13*float(i)+.09*sin(a*2.1+bend*2.+float(i)*2.);
      float y=h-base;
      float rays=.55+.45*noise(vec2(a*38.+float(i)*9.+bend*3.,uTime*.4));
      curtain+=smoothstep(-.012,.02,y)*exp(-max(y,0.)*9.)*rays*(.75-.18*float(i));
    }
    float k=clamp((h-.2)*2.2,0.,1.);
    c+=uAurora*curtain*mix(vec3(.10,.78,.46),vec3(.42,.20,.82),k)*.62;
  }
  float s=dot(ray,uGlow);
  c+=uDisc*smoothstep(.99915,.99955,s);
  if(uVolcano<.5)c+=uDisc*.16*pow(max(s,0.),420.);
  // Two decks of drifting cloud, lit on the side that faces the sun.
  if(h>.0){
    vec2 plane=ray.xz/(h+.13);
    vec2 drift=uTime*vec2(.006,.011);
    float v=cloudField(plane*.85+drift);
    float lit=cloudField(plane*.85+drift+normalize(uGlow.xz+.001)*.16);
    float cover=smoothstep(1.-uClouds-.02,1.-uClouds+.26,v+.12);
    float bright=clamp(.5+(v-lit)*3.4,0.,1.);
    vec3 cloud=mix(uCloudShade,uCloud,bright)+uGlowColor*pow(max(s,0.),7.)*bright*.9;
    c=mix(c,cloud,cover*smoothstep(.0,.16,h)*.88);
  }
  if(uVolcano>.5){
    // The mountain at the end of the course, with a fountain and lava streams.
    float x=a-.02;
    float cone=.33-abs(x)*(.62-.25*abs(x))+.013*noise(vec2(a*42.,1.))+.006*noise(vec2(a*150.,2.));
    cone=min(cone,.262+.012*noise(vec2(a*60.,9.)));
    float ash=cloudField(vec2(a*3.4-uTime*.018+h*.8,h*4.2-uTime*.05));
    float plume=smoothstep(.36+.1*h,.0,abs(x+.32*(h-.26)-.12*(ash-.5)))*smoothstep(.24,.36,h);
    c=mix(c,mix(vec3(.10,.065,.085),vec3(.95,.27,.06),exp(-(h-.25)*7.)*.8)*(.45+ash),plume*.93);
    float jet=0.;
    for(int i=0;i<7;i++){
      float f=float(i),t=fract(uTime*(.31+.03*f)+f*.37),v=(f-3.)*.034;
      vec2 at=vec2(v*t*2.2,.262+.3*t-.36*t*t);
      jet+=.0000085/(dot(vec2(x,h)-at,vec2(x,h)-at)+.000012)*(1.-t);
    }
    c+=vec3(1.4,.5,.1)*min(jet*1.8,2.);
    c+=vec3(1.,.27,.05)*exp(-length(vec2(x*1.2,h-.27))*9.)*(.85+.15*sin(uTime*3.));
    if(h<cone){
      float rib=noise(vec2(x*24./(.35-h+.05),h*9.));
      c=vec3(.085,.045,.06)*(.6+.8*rib);
      float wander=.018*sin(h*47.)+.012*sin(h*91.);
      float flow=min(min(abs(x-wander-.01),abs(x+.075+(.262-h)*.33+wander)),abs(x-.06-(.262-h)*.42-wander));
      float heat=smoothstep(.012,.0,flow)*(.75+.35*noise(vec2(h*70.+uTime*1.1,x*40.)));
      c+=vec3(1.5,.43,.05)*heat+vec3(.5,.10,.02)*smoothstep(.055,.0,flow);
      c=mix(c,uHorizon,clamp(exp(-max(h,0.)*22.)*1.25,0.,1.));
    }
  }
  // Three ranges, each paler with distance and dusted above the snow line.
  float height=uPeakHeight;
  for(int i=0;i<3;i++){
    float f=float(i);
    float ridge=height*(1.-.26*f)*(range(a+f*2.3,3.7+f*9.,1.)*.95+.16)-.012;
    if(h<ridge){
      float x=a*3.1831,y=h/max(.001,height);
      float slope=noise(vec2(x*26.+f*5.+y*5.,y*13.))-noise(vec2(x*26.+f*5.+y*5.+.5,y*13.+.4));
      vec3 rock=uPeaks*(.80-.12*f)*(1.+slope*.62);
      float snow=smoothstep(uSnowline,uSnowline+.22,y+.22*(noise(vec2(x*34.,y*17.))-.5));
      rock=mix(rock,mix(vec3(.93,.96,1.),uHorizon,.24)*(.93+slope*.5)*(1.-.45*uNight),snow*.86);
      c=mix(rock,uHorizon+uGlowColor*pow(max(s,0.),6.)*.6,clamp((.62-.17*f)*(1.-.72*uVolcano)+exp(-max(h,0.)*30.)*.42,0.,1.));
    }
  }
  c=mix(c,skyBase(normalize(vec3(ray.x,.015,ray.z))),smoothstep(.012,-.02,h));
  c+=(rnd(gl_FragCoord.xy)-.5)*.008;
  gl_FragColor=vec4(mix(c,inlandColor,inland),1.);
}`;

let sky;
// The backdrop is one triangle. It uses the race camera's rotation and lens
// shift, so mountains stay put while the camera moves along the course.
export function drawSky(t, eye, target, projection, d, inland, inlandColor) {
  if (!sky) {
    sky = {
      p: link('attribute vec2 a;varying vec2 uv;void main(){uv=a;gl_Position=vec4(a,0.,1.);}', skyFragment),
      buffer: gl.createBuffer(),
    };
    gl.bindBuffer(gl.ARRAY_BUFFER, sky.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    sky.a = gl.getAttribLocation(sky.p, 'a');
  }
  const V = routeView(view(eye, target), d);
  gl.useProgram(sky.p);
  gl.bindBuffer(gl.ARRAY_BUFFER, sky.buffer);
  gl.enableVertexAttribArray(sky.a);
  gl.vertexAttribPointer(sky.a, 2, gl.FLOAT, false, 0, 0);
  setUniforms(sky.p, {
    ...skyUniforms(t),
    forward: [-V[2], -V[6], -V[10]],
    right: [V[0], V[4], V[8]],
    up: [V[1], V[5], V[9]],
    scale: [1 / projection[0], 1 / projection[5]],
    offset: [projection[8], projection[9]],
    uDisc: t.disc,
    uCloud: t.cloud,
    uCloudShade: t.cloudShade,
    uClouds: t.clouds,
    uStars: t.stars,
    uAurora: t.aurora,
    uPeaks: t.peaks,
    uPeakHeight: t.peakHeight,
    uSnowline: t.snowline,
    uVolcano: t.volcano,
    uTime: sceneTime(),
    uNight: t.night,
    inland,
    inlandColor,
  });
  const cull = gl.isEnabled(gl.CULL_FACE);
  gl.disable(gl.CULL_FACE);
  gl.disable(gl.DEPTH_TEST);
  gl.depthMask(false);
  countDraw(3);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.depthMask(true);
  gl.enable(gl.DEPTH_TEST);
  if (cull) gl.enable(gl.CULL_FACE);
  if (sky.a !== ap && sky.a !== an) gl.disableVertexAttribArray(sky.a);
  restore();
}

// Snow, rain and embers live in a box that wraps around the camera. The GPU
// moves them, so thousands of flakes cost one small draw call.
const box = [26, 13, 34];
const weatherVertex = `
precision highp float;
attribute vec4 seed;
attribute vec2 corner;
uniform mat4 vp;
uniform vec3 eye,box,velocity,motion;
uniform float uTime,size,streak;
varying vec2 uv;
varying float fade;
void main(){
  vec3 wander=vec3(sin(uTime*.7+seed.w*40.),0.,cos(uTime*.6+seed.w*70.))*.5*(1.-streak);
  vec3 at=mod(seed.xyz*box+velocity*uTime*(.75+.5*seed.w)+wander-eye,box)-box*.5;
  vec3 world=at+eye;
  vec4 a=vp*vec4(world,1.);
  // Stretch each drop along its path as seen from the moving bike.
  vec3 path=(velocity-motion)*mix(.006,.022,streak);
  vec4 b=vp*vec4(world+path,1.);
  vec2 dir=b.xy/max(b.w,.1)-a.xy/max(a.w,.1);
  float len=length(dir);
  dir=len>.0001?dir/len:vec2(0.,1.);
  vec2 side=vec2(-dir.y,dir.x);
  float w=size*(.6+.8*seed.w);
  vec4 p=corner.y>0.?b:a;
  p.xy+=side*corner.x*w+dir*corner.y*w;
  gl_Position=(a.w<.4||b.w<.4)?vec4(2.,2.,2.,1.):p;
  uv=corner;
  fade=smoothstep(.4,2.2,a.w)*(1.-smoothstep(10.,17.,length(at)));
}`;
const weatherFragment = `
precision mediump float;
varying vec2 uv;varying float fade;
uniform vec3 color;uniform float alpha;
void main(){gl_FragColor=vec4(color,alpha*fade*smoothstep(1.,.25,length(uv)));}`;
let weather;
export function drawWeather(t, vp, eye, speed) {
  const w = t.weather;
  if (!w || graphics.quality === 'fast') return;
  if (!weather) {
    const p = link(weatherVertex, weatherFragment),
      most = 2600,
      data = new Float32Array(most * 36);
    let k = 0;
    for (let i = 0; i < most; i++) {
      const seed = [Math.random(), Math.random(), Math.random(), Math.random()];
      for (const [x, y] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, -1],
        [1, 1],
        [-1, 1],
      ]) {
        data.set([...seed, x, y], k);
        k += 6;
      }
    }
    weather = { p, buffer: gl.createBuffer() };
    gl.bindBuffer(gl.ARRAY_BUFFER, weather.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    weather.seed = gl.getAttribLocation(p, 'seed');
    weather.corner = gl.getAttribLocation(p, 'corner');
  }
  const { p, buffer, seed, corner } = weather;
  gl.disableVertexAttribArray(ap);
  gl.disableVertexAttribArray(an);
  gl.useProgram(p);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  for (const [at, n, offset] of [
    [seed, 4, 0],
    [corner, 2, 16],
  ]) {
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, n, gl.FLOAT, false, 24, offset);
  }
  const rain = w.kind === 'rain' ? 1 : 0;
  setUniforms(p, {
    eye: pathPoint(eye),
    box,
    velocity: [rain ? 1.5 : 0.8, -w.fall, 0.4],
    motion: [0, 0, -speed * (rain ? 0.5 : 0.8)],
    uTime: sceneTime(),
    size: w.size,
    streak: rain,
    color: w.color,
    alpha: rain ? 0.3 : 0.85,
  });
  gl.uniformMatrix4fv(gl.getUniformLocation(p, 'vp'), false, vp);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA, w.kind === 'ember' ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
  gl.depthMask(false);
  countDraw(w.count * 6);
  gl.drawArrays(gl.TRIANGLES, 0, w.count * 6);
  gl.depthMask(true);
  gl.disable(gl.BLEND);
  gl.disableVertexAttribArray(seed);
  gl.disableVertexAttribArray(corner);
  restore();
}
export const ridingSpeed = () => (race.foot && !race.driven ? 0 : race.p?.speed || 0);

import { an, ap, canvas, gl, program as sceneProgram, shader } from '../render/context.js';
import { graphics } from '../state.js';
import { I, clamp, cross, model, mul, norm } from '../math.js';

// The wild events draw hundreds of simple shapes per frame, many of them
// glowing. They share one instanced program, a sky and a sprite pass, and use
// the race's camera and depth buffer so bikes, cars and roads mix with them.
const ext = gl.getExtension('ANGLE_instanced_arrays');

// Surface finishes, passed per instance.
export const MATTE = 0,
  GLOW = 1,
  WOOD = 2,
  GLOSS = 3,
  BRICK = 4,
  GROUND = 5,
  CHEESE = 6,
  TOWER = 7,
  CHECK = 8,
  FUR = 9,
  WATER = 10,
  WIND = 11,
  SKIN = 12,
  GHOST = 13,
  ROOF = 14,
  NEON = 15,
  LEAF = 16,
  RUG = 17,
  METAL = 18,
  CLOTH = 19;

export const noise = `
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.)),f.x),f.y);}
float fbm(vec2 p){return noise(p)*.55+noise(p*2.1+7.)*.29+noise(p*4.3+3.)*.16;}`;

export function link(vs, fs) {
  const p = gl.createProgram();
  gl.attachShader(p, shader(gl.VERTEX_SHADER, vs));
  gl.attachShader(p, shader(gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p));
  const uniforms = new Map();
  return {
    p,
    a: (name) => gl.getAttribLocation(p, name),
    u(name) {
      if (!uniforms.has(name)) uniforms.set(name, gl.getUniformLocation(p, name));
      return uniforms.get(name);
    },
  };
}

// The sea. The bikes and boats ask the same question in waveAt below.
const swells = [
  [0.031, 0.017, 1.1, 1.5],
  [-0.022, 0.043, 1.35, 1.15],
  [0.083, -0.051, 1.9, 0.5],
  [-0.12, -0.14, 2.6, 0.24],
];
let sea = 1;
export function waveAt(x, z, t) {
  let y = 0;
  for (const [a, b, s, h] of swells) y += h * Math.sin(x * a + z * b + t * s);
  return y * sea;
}
export const setSea = (height) => (sea = height);
const glslSea = `float wave(vec2 p){return swell*(${swells
  .map(([a, b, s, h]) => `${h.toFixed(3)}*sin(p.x*(${a.toFixed(4)})+p.y*(${b.toFixed(4)})+time*${s.toFixed(3)})`)
  .join('+')});}`;

let programs;
function effects() {
  if (programs) return programs;
const solid = link(
  `precision highp float;
attribute vec3 pos,nrm;attribute mat4 inst;attribute vec4 paint;
uniform mat4 vp,place;uniform float time,swell;varying vec3 vN,vW,vL,vQ,vF;varying vec4 vC;${glslSea}
void main(){mat4 I=place*inst;vec4 w=I*vec4(pos,1.);vec3 X=I[0].xyz,Y=I[1].xyz,Z=I[2].xyz;
vN=X/max(dot(X,X),1e-5)*nrm.x+Y/max(dot(Y,Y),1e-5)*nrm.y+Z/max(dot(Z,Z),1e-5)*nrm.z;
if(abs(paint.a-10.)<.5&&nrm.y>.5){float h=wave(w.xz);w.y+=h;vN=vec3(h-wave(w.xz+vec2(1.,0.)),1.,h-wave(w.xz+vec2(0.,1.)));}
vW=w.xyz;vL=pos;vF=nrm;vQ=pos*vec3(length(inst[0].xyz),length(inst[1].xyz),length(inst[2].xyz));vC=paint;gl_Position=vp*w;}`,
  `precision highp float;varying vec3 vN,vW,vL,vQ,vF;varying vec4 vC;
uniform vec3 eye,sun,sunCol,ambient;uniform vec4 fog;uniform float time,pulse,fogStart;${noise}
void main(){vec3 n=normalize(vN),v=normalize(eye-vW);vec3 c=vC.rgb;float k=floor(vC.a+.5);float dist=length(vW-eye);
float haze=smoothstep(fogStart,fog.w,dist),lit=max(dot(n,sun),0.),near=exp(-dist*.009);
vec3 light=ambient*(.82+.26*n.y)+sunCol*lit,o;vec3 h=normalize(sun+v);float rim=1.-max(dot(n,v),0.);
vec3 f=abs(vF);vec2 uv=f.y>.7?vQ.xz:f.x>f.z?vQ.zy:vQ.xy;
if(k==1.){o=c;haze*=.6;}
else if(k==2.){float across=uv.x;float i=floor(across/.55);float grain=noise(vec2(across*13.,uv.y*.7+i*5.));float gap=1.-smoothstep(.88,1.,abs(fract(across/.55)-.5)*2.);float ends=step(.03,fract(uv.y/4.+hash(vec2(i,3.))));o=c*mix(1.,(.72+.36*grain)*(.86+.24*hash(vec2(i,1.)))*(.55+.45*gap)*(.6+.4*ends),near);o=o*light;}
else if(k==3.){o=c*light+vec3(.7)*pow(max(dot(n,h),0.),48.)*sunCol+.2*rim*rim*rim*ambient;}
else if(k==4.){float row=floor(uv.y/.9);vec2 b=vec2(fract(uv.x/1.9+.5*mod(row,2.)),fract(uv.y/.9));float m=smoothstep(0.,.06,b.x)*smoothstep(1.,.94,b.x)*smoothstep(0.,.1,b.y)*smoothstep(1.,.9,b.y);
 float t=hash(vec2(floor(uv.x/1.9+.5*mod(row,2.)),row));o=c*mix(1.,(.6+.4*m)*(.82+.3*t)*(.9+.2*noise(uv*3.)),near)*light;}
else if(k==5.){float m=fbm(vW.xz*.045)*.6+fbm(vW.xz*.4)*.4;float d=noise(vW.xz*3.1);o=c*(.72+.5*m)*(1.+near*(d-.5)*.3)*light;}
else if(k==6.){vec3 q=vL*4.2;float g=noise(q.xy*1.3+q.z)*.6+noise(q.zx*1.5+q.y*.7)*.4;o=mix(c,c*vec3(.72,.55,.3),smoothstep(.6,.68,g))*light;}
else if(k==7.){vec2 w=fract(uv/vec2(3.,3.6));float pane=step(.2,w.x)*step(w.x,.8)*step(.25,w.y)*step(w.y,.8)*step(f.y,.5);
 float on=step(.55,hash(floor(uv/vec2(3.,3.6))));o=mix(c*light,mix(vec3(.13,.2,.32)*light,vec3(1.,.8,.42),on),pane);}
else if(k==8.){vec2 g=vW.xz/9.;vec2 e=abs(fract(g)-.5)*2.;float t=mod(floor(g.x)+floor(g.y),2.);o=mix(c,vec3(.96,.93,.86),t);float line=smoothstep(.965,.985,max(e.x,e.y));o=mix(o,vec3(.42,.38,.36),line*near);
 o=o*(.94+.1*noise(vW.xz*.3))*light+pow(max(dot(n,h),0.),70.)*.35*sunCol+rim*rim*rim*.18;}
else if(k==9.){float s=sin(vQ.z*.9+noise(vQ.xy*.35)*3.2+vQ.y*.25);float hair=noise(vec2(vQ.x*9.+vQ.y*7.,vQ.z*2.2))*.5+noise(vQ.xy*17.+vQ.z*5.)*.5;o=mix(c,c*vec3(.55,.42,.36),smoothstep(.25,.65,s));o*=.78+.4*hair;o=o*(light+.1)+rim*rim*c*.35;}
else if(k==10.){float t=noise(vW.xz*.7+time*vec2(.9,.5))+noise(vW.xz*1.7-time*vec2(.6,1.1))*.6;n=normalize(n+vec3(t-.8,0.,noise(vW.xz*.8-time*.7)-.5)*.32*near);rim=1.-max(dot(n,v),0.);
 float crest=smoothstep(.9,2.8,vW.y+noise(vW.xz*.35+time*.2)*1.6);o=mix(c*(ambient+.35*sunCol),fog.rgb,.12+.6*rim*rim*rim);o+=sunCol*pow(max(dot(n,h),0.),90.)*1.3;o+=c*vec3(.25,.7,.6)*max(vW.y,0.)*.11;
 float foam=smoothstep(.62,.8,noise(vW.xz*.55+vec2(time*.3,0.))*.5+noise(vW.xz*1.6)*.5);o=mix(o,vec3(.9,.96,1.)*(ambient+sunCol*.6),crest*foam*.85);}
else if(k==11.){float a=atan(vW.z,vW.x);float s=vW.y*.03;float g=0.;for(int i=0;i<2;i++){float b=i==1&&a<0.?a+6.28319:a;float q=fbm(vec2(b*5.+s*4.+time*2.4,vW.y*.045-time*.25))*.6+fbm(vec2(b*17.+s*9.+time*5.2,vW.y*.13))*.4;float n=smoothstep(1.2,1.9,abs(a));g+=q*(i==1?n:1.-n);}float str=smoothstep(.3,.75,g);
 o=c*(.34+1.05*str)*(.75+.4*max(dot(n,sun),0.));o+=vec3(1.,.9,.7)*smoothstep(.72,.9,g)*.3;haze*=.75;}
else if(k==12.){vec2 q=vL.xz*5.+vL.y*3.;float spot=smoothstep(.55,.7,noise(q*1.2+vC.rg*9.));o=mix(c,c*vec3(1.5,.8,1.25)+.05,spot*.7);float bump=noise(q*6.);o=o*(.85+.25*bump)*light+vec3(.9,.95,1.)*pow(max(dot(n,h),0.),26.)*.55+vec3(.35,.2,.6)*rim*rim*.7;}
else if(k==13.){float wob=noise(vW.xy*.5+time*.8);o=c*(.2+1.25*pow(rim,1.4)+.25*wob);haze*=.5;}
else if(k==14.){float row=floor(uv.y/.7);float x=uv.x/.8+.5*mod(row,2.);float s=fract(uv.y/.7);float t=hash(vec2(floor(x),row));o=c*mix(1.,(.62+.45*smoothstep(0.,.5,s))*(.84+.26*t)*(.75+.25*smoothstep(0.,.08,abs(fract(x)-.5)*-1.+.5)),near)*light;}
else if(k==15.){vec2 g=vec2(uv.x/2.4,uv.y/3.2);vec2 w=fract(g),i=floor(g);float side=step(f.y,.5);float pane=step(.14,w.x)*step(w.x,.86)*step(.3,w.y)*step(w.y,.78)*side;float on=step(.45,hash(i+floor(c.rg*50.)));
 vec3 base=vec3(.05,.05,.11)*(.6+light);float strip=side*step(.93,fract(uv.y/25.6));o=mix(base,mix(vec3(.05,.07,.15),mix(c,vec3(1.,.9,.75),.35*hash(i+7.))*(.6+.4*hash(i+2.)),on),pane);o=mix(o,c*1.25,strip);o+=c*.12*rim;haze*=.8;}
else if(k==16.){float g=noise(vQ.xz*2.3+vQ.y*1.9)*.6+noise(vQ.xy*5.+vQ.z*3.)*.4;o=c*(.5+.85*g)*(light+.12)+c*vec3(.9,1.,.3)*rim*rim*.25;}
else if(k==17.){vec2 g=vW.xz/7.;vec2 e=abs(fract(g)-.5);float dia=e.x+e.y;float ring=step(.32,dia)*step(dia,.42)+step(dia,.12);float t=mod(floor(g.x)+floor(g.y),2.);o=mix(c,mix(vec3(.95,.8,.5),vec3(.16,.22,.42),t),clamp(ring,0.,1.));o*=.75+.45*mix(.5,noise(vW.xz*6.),near);o*=light;}
else if(k==18.){vec3 r=reflect(-v,n);float env=smoothstep(-.3,.9,r.y+.25*sin(r.x*4.));o=c*(light*.45+env*.75)+sunCol*pow(max(dot(n,h),0.),30.)*.8;}
else if(k==19.){float s=step(.5,fract(uv.x/2.2));o=mix(c,vec3(.97,.94,.86),s*.85)*(light*.85+.2);}
else o=c*light;
gl_FragColor=vec4(mix(o,fog.rgb,haze),1.);}`
);

const skyPass = link(
  `attribute vec2 pos;varying vec2 uv;void main(){uv=pos;gl_Position=vec4(pos,0.,1.);}`,
  `precision highp float;varying vec2 uv;uniform vec3 F,R,U,top,horizon,glow,glowDir;uniform vec2 scale;uniform float stars,time,kind,pulse;uniform vec3 cloud;${noise}
void main(){vec3 r=normalize(F+R*uv.x*scale.x+U*uv.y*scale.y);float h=r.y;float a=atan(r.x,-r.z);
vec3 c=mix(horizon,top,smoothstep(0.,.55,h));float g=max(dot(r,normalize(glowDir)),0.);c+=glow*(pow(g,6.)*.55+pow(g,90.)*1.2);
if(stars>0.){vec2 s=vec2(a*70.,asin(clamp(h,-1.,1.))*70.);vec2 i=floor(s);float t=hash(i);vec2 f=fract(s)-.5;c+=stars*step(.93,t)*smoothstep(.22,.02,length(f))*(.6+.4*sin(time*3.+t*90.));}
if(kind==1.){vec2 q=r.xz/(max(h,0.)+.14);float m=fbm(q*1.3+vec2(time*.05,time*.03));float e=smoothstep(.38,.72,m);c=mix(c,cloud*(.7+.7*fbm(q*3.+4.)),e*smoothstep(-.02,.2,h)*.92);}
if(kind==2.){for(int i=0;i<6;i++){float j=float(i);float d=a-(j-2.5)*.42-.35*sin(time*(.7+j*.13)+j*2.);float w=.012+.03*h;c+=(.5+.5*cos(6.283*(vec3(0.,.33,.67)+j*.17+time*.08)))*smoothstep(w,0.,abs(d-h*sin(time*.9+j)))*step(0.,h)*(1.-h)*(.25+.5*pulse);}}
if(kind==3.){vec2 q=r.xz/(max(h,0.)+.16);float m=fbm(q*1.7+time*.012);c=mix(c,cloud,smoothstep(.5,.74,m)*smoothstep(.02,.12,h)*(1.-smoothstep(.35,.6,h))*.85);}
gl_FragColor=vec4(c,1.);}`
);


  return programs = {solid, skyPass};
}
const spritePass = link(
  `attribute vec2 pos;attribute vec4 at;attribute vec4 tint;uniform mat4 vp;uniform vec3 right,up;varying vec2 uv;varying vec4 vC;
void main(){uv=pos;vC=tint;gl_Position=vp*vec4(at.xyz+(right*pos.x+up*pos.y)*at.w,1.);}`,
  `precision mediump float;varying vec2 uv;varying vec4 vC;void main(){float d=length(uv);float a=smoothstep(1.,0.,d);a=a*a*.75+.6*smoothstep(.4,.0,d);
float solid=step(1.5,vC.a);a*=solid>0.?vC.a-2.:vC.a;gl_FragColor=vec4(vC.rgb*a,a*solid);}`
);

const shapes = [];
// A solid made of triangles: [x, y, z, nx, ny, nz] for each corner.
export function shape(faces) {
  const data = new Float32Array(faces);
  const b = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, b);
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  const g = { b, n: data.length / 6, count: 0, list: new Float32Array(20 * 16), reach: 1 };
  for (let i = 0; i < data.length; i++) if (i % 6 < 3) g.reach = Math.max(g.reach, Math.abs(data[i]));
  shapes.push(g);
  return g;
}
// Spin a list of [radius, height] points around the upright axis.
export function lathe(profile, sides = 20) {
  const out = [];
  const normals = profile.map((p, i) => {
    const a = profile[Math.max(0, i - 1)],
      b = profile[Math.min(profile.length - 1, i + 1)];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l];
  });
  function put(i, j) {
    const t = (j / sides) * Math.PI * 2,
      c = Math.cos(t),
      s = Math.sin(t);
    const [r, y] = profile[i],
      [nr, ny] = normals[i];
    out.push(r * c, y, r * s, nr * c, ny, nr * s);
  }
  for (let i = 0; i < profile.length - 1; i++)
    for (let j = 0; j < sides; j++) {
      put(i, j);
      put(i + 1, j);
      put(i + 1, j + 1);
      put(i, j);
      put(i + 1, j + 1);
      put(i, j + 1);
    }
  return shape(out);
}
function boxShape() {
  const out = [];
  for (let axis = 0; axis < 3; axis++)
    for (const sign of [-1, 1])
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) {
        const p = [0, 0, 0],
          n = [0, 0, 0];
        p[axis] = sign / 2;
        n[axis] = sign;
        p[(axis + 1) % 3] = a / 2;
        p[(axis + 2) % 3] = b / 2;
        out.push(...p, ...n);
      }
  return shape(out);
}
export function ringShape(tube, around = 36, sides = 10) {
  const out = [];
  const put = (i, j) => {
    const a = (i / around) * Math.PI * 2,
      b = (j / sides) * Math.PI * 2;
    const n = [Math.cos(a) * Math.cos(b), Math.sin(a) * Math.cos(b), Math.sin(b)];
    out.push(Math.cos(a) + n[0] * tube, Math.sin(a) + n[1] * tube, n[2] * tube, ...n);
  };
  for (let i = 0; i < around; i++)
    for (let j = 0; j < sides; j++) {
      put(i, j);
      put(i + 1, j);
      put(i + 1, j + 1);
      put(i, j);
      put(i + 1, j + 1);
      put(i, j + 1);
    }
  return shape(out);
}
const arc = (from, to, steps, f) =>
  Array.from({ length: steps + 1 }, (_, i) => f(from + ((to - from) * i) / steps));

export const box = boxShape(),
  ball = lathe(arc(-Math.PI / 2, Math.PI / 2, 14, (a) => [Math.cos(a), Math.sin(a)]), 22),
  tube = lathe([[0, -0.5], [1, -0.5], [1, -0.5], [1, 0.5], [1, 0.5], [0, 0.5]], 22),
  cone = lathe([[0, 0], [1, 0], [1, 0], [0, 1]], 24),
  hoop = ringShape(0.07),
  dome = lathe([[0, 0], ...arc(0, Math.PI / 2, 8, (a) => [Math.cos(a), Math.sin(a)])], 24),
  // One metre tall, standing on its base.
  pin = lathe(
    [[0, 0], [0.09, 0], [0.13, 0.07], [0.165, 0.2], [0.17, 0.3], [0.135, 0.46], [0.08, 0.6], [0.07, 0.7], [0.09, 0.8], [0.1, 0.89], [0.075, 0.96], [0, 1]],
    18
  );
// Push a flat outline [[x, y], ...], anticlockwise, half a metre each way along z.
export function extrude(outline) {
  const out = [];
  const n = outline.length;
  for (let i = 0; i < n; i++) {
    const a = outline[i],
      b = outline[(i + 1) % n],
      l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
      nx = (b[1] - a[1]) / l,
      ny = -(b[0] - a[0]) / l;
    for (const [q, z] of [[a, 0.5], [a, -0.5], [b, -0.5], [a, 0.5], [b, -0.5], [b, 0.5]]) out.push(q[0], q[1], z, nx, ny, 0);
  }
  const middle = outline.reduce((m, q) => [m[0] + q[0] / n, m[1] + q[1] / n], [0, 0]);
  for (let i = 0; i < n; i++)
    for (const s of [1, -1]) {
      const a = outline[i],
        b = outline[(i + 1) % n];
      for (const q of s > 0 ? [middle, a, b] : [middle, b, a]) out.push(q[0], q[1], s / 2, 0, 0, s);
    }
  return shape(out);
}
export const wedge = extrude([[-0.5, 0], [0.5, 0], [0, 1]]),
  gear = extrude(
    Array.from({ length: 48 }, (_, i) => {
      const a = (i / 48) * Math.PI * 2,
        r = i % 4 < 2 ? 1 : 0.8;
      return [Math.cos(a) * r, Math.sin(a) * r];
    })
  ),
  star = extrude(Array.from({ length: 10 }, (_, i) => [Math.sin(-i * 0.6283) * (i % 2 ? 0.45 : 1), Math.cos(i * 0.6283) * (i % 2 ? 0.45 : 1)])),
  // A lumpy boulder.
  rock = (() => {
    const at = (a, b) => {
      const x = Math.cos(b) * Math.cos(a),
        y = Math.sin(b),
        z = Math.cos(b) * Math.sin(a);
      const r = 0.86 + 0.13 * Math.sin(x * 5 + y * 3) + 0.11 * Math.sin(z * 6 - y * 4 + 1);
      return [x * r, y * r, z * r];
    };
    const out = [];
    for (let i = 0; i < 10; i++)
      for (let j = 0; j < 6; j++) {
        const a = [i, i + 1].map((v) => (v / 10) * Math.PI * 2),
          b = [j, j + 1].map((v) => (v / 6 - 0.5) * Math.PI);
        for (const t of [
          [at(a[0], b[0]), at(a[0], b[1]), at(a[1], b[1])],
          [at(a[0], b[0]), at(a[1], b[1]), at(a[1], b[0])],
        ]) {
          const u = t[1].map((v, k) => v - t[0][k]),
            w = t[2].map((v, k) => v - t[0][k]);
          const c = cross(u, w);
          if (Math.hypot(...c) < 1e-6) continue;
          const m = norm(c);
          for (const q of t) out.push(...q, ...m);
        }
      }
    return shape(out);
  })(),
  // A flat sheet that gets finer towards the middle, one metre from middle to edge.
  sheetGrid = (() => {
    const out = [],
      N = 70,
      at = (i) => {
        const u = (i / N) * 2 - 1;
        return Math.sign(u) * (0.25 * Math.abs(u) + 0.75 * Math.abs(u) ** 3);
      };
    for (let i = 0; i < N; i++)
      for (let j = 0; j < N; j++)
        for (const [a, b] of [[0, 0], [0, 1], [1, 1], [0, 0], [1, 1], [1, 0]]) out.push(at(i + a), 0, at(j + b), 0, 1, 0);
    return shape(out);
  })();

const paints = new Map();
export function rgb(hex) {
  let c = paints.get(hex);
  if (!c) paints.set(hex, (c = [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255]));
  return c;
}
// h, s and l run from 0 to 1.
export function hue(h, l = 0.55, s = 1) {
  const f = (n) => {
    const k = (n + h * 12) % 12;
    return l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return [f(0), f(8), f(4)];
}
export function add(shape, m, color, kind = MATTE) {
  let g = shape;
  if (recording) {
    g = recording.get(shape);
    if (!g) recording.set(shape, (g = { count: 0, list: new Float32Array(20 * 64) }));
  }
  if (g.count * 20 === g.list.length) {
    const bigger = new Float32Array(g.list.length * 2);
    bigger.set(g.list);
    g.list = bigger;
  }
  const c = typeof color === 'number' ? rgb(color) : color;
  const at = g.count++ * 20;
  g.list.set(m, at);
  g.list[at + 16] = c[0];
  g.list[at + 17] = c[1];
  g.list[at + 18] = c[2];
  g.list[at + 19] = kind;
}
export function put(g, color, kind, x, y, z, sx, sy = sx, sz = sx, ry = 0, rz = 0, rx = 0) {
  add(g, model(x, y, z, sx, sy, sz, ry, rz, rx), color, kind);
}
// A model made of parts, each placed relative to m.
export function kit(m) {
  return (g, color, kind, x, y, z, sx, sy = sx, sz = sx, ry = 0, rz = 0, rx = 0) =>
    add(g, mul(m, model(x, y, z, sx, sy, sz, ry, rz, rx)), color, kind);
}
// A bar from a to b.
export function beam(color, kind, a, b, r, g = tube) {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
    y = norm(d),
    x = norm(cross(y, Math.abs(y[1]) > 0.96 ? [0, 0, 1] : [0, 1, 0])),
    z = cross(x, y),
    l = Math.hypot(...d);
  add(
    g,
    new Float32Array([
      x[0] * r, x[1] * r, x[2] * r, 0,
      y[0] * l, y[1] * l, y[2] * l, 0,
      z[0] * r, z[1] * r, z[2] * r, 0,
      (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, 1,
    ]),
    color,
    kind
  );
}

// Scenery that never changes is recorded once and drawn from the graphics card.
// Inside a recording, stamping another recording copies it in.
let recording = null;
export function bake(paint) {
  const before = recording;
  recording = new Map();
  paint();
  const lists = recording;
  recording = before;
  const lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9],
    parts = [];
  for (const [g, l] of lists) {
    const list = l.list.slice(0, l.count * 20);
    for (let i = 0; i < l.count; i++) {
      const m = list.subarray(i * 20, i * 20 + 16);
      for (let k = 0; k < 3; k++) {
        const r = Math.hypot(m[k], m[4 + k], m[8 + k]) * g.reach;
        lo[k] = Math.min(lo[k], m[12 + k] - r);
        hi[k] = Math.max(hi[k], m[12 + k] + r);
      }
    }
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, list, gl.STATIC_DRAW);
    parts.push({ g, b, n: l.count, list });
  }
  const middle = lo.map((v, k) => (v + hi[k]) / 2);
  return { parts, middle, radius: Math.hypot(...hi.map((v, k) => v - middle[k])) };
}
// Build something the first time it is needed.
export function once(make) {
  let made;
  return () => (made ??= make());
}
const stamps = [];
let stampCount = 0;
export function stamp(batch, m = I) {
  if (recording) {
    for (const { g, n, list } of batch.parts)
      for (let i = 0; i < n; i++) {
        const q = list.subarray(i * 20, i * 20 + 20);
        add(g, mul(m, q.subarray(0, 16)), [q[16], q[17], q[18]], q[19]);
      }
    return;
  }
  stamps[stampCount++] = { batch, m };
}

// Triangles rebuilt every frame, in world coordinates: [x, y, z, nx, ny, nz].
const sheet = gl.createBuffer();
const sheets = [];
export function skin(data, color, kind) {
  sheets.push({ data, c: rgb(color), kind });
}

let glowCount = 0,
  glows = new Float32Array(8 * 2048);
// opacity above 0 adds light. Pass smoke to cover what is behind instead.
export function glow(x, y, z, size, color, opacity = 1, smoke = false) {
  if (glowCount * 8 === glows.length) return;
  const c = typeof color === 'number' ? rgb(color) : color;
  glows.set([x, y, z, size, c[0], c[1], c[2], smoke ? 2 + clamp(opacity, 0, 1) : opacity], glowCount++ * 8);
}

// A soft dark patch, for things standing on level ground.
let shadeCount = 0,
  shades = new Float32Array(8 * 1024);
export function shade(x, y, z, size, opacity = 0.5) {
  if (shadeCount * 8 === shades.length) return;
  shades.set([x, y, z, size, 0.02, 0.01, 0.05, 2 + clamp(opacity, 0, 1)], shadeCount++ * 8);
}

const corner = gl.createBuffer();
gl.bindBuffer(gl.ARRAY_BUFFER, corner);
gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]), gl.STATIC_DRAW);
const big = gl.createBuffer();
gl.bindBuffer(gl.ARRAY_BUFFER, big);
gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
const stream = gl.createBuffer();

export function restore() {
  gl.useProgram(sceneProgram);
  gl.enableVertexAttribArray(ap);
  gl.enableVertexAttribArray(an);
  graphics.bound = null;
}
// Loops and walls turn the view over, so the camera says which way is up.
let upright = [0, 1, 0];
export const setUp = (up) => (upright = up || [0, 1, 0]);
function axes(eye, target) {
  const F = norm(target.map((v, i) => v - eye[i])),
    R = norm(cross(F, upright));
  return [F, R, cross(R, F)];
}

export function drawSky(look, eye, target, fov, aspect, flip = 1) {
  const { skyPass } = look.programs || effects();
  const [F, R, U] = axes(eye, target);
  const t = Math.tan((fov * Math.PI) / 360);
  gl.disableVertexAttribArray(ap);
  gl.disableVertexAttribArray(an);
  gl.useProgram(skyPass.p);
  for (const [k, v] of Object.entries({ F, R, U, top: look.top, horizon: look.horizon, deep: look.deep || look.horizon, glow: look.glow, glowDir: look.glowDir, cloud: look.cloud || [1, 1, 1] }))
    gl.uniform3fv(skyPass.u(k), v);
  gl.uniform2f(skyPass.u('scale'), t * aspect * flip, t);
  for (const k of ['stars', 'time', 'kind', 'pulse']) gl.uniform1f(skyPass.u(k), look[k] || 0);
  const a = skyPass.a('pos');
  gl.bindBuffer(gl.ARRAY_BUFFER, big);
  gl.enableVertexAttribArray(a);
  gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
  gl.disable(gl.DEPTH_TEST);
  gl.depthMask(false);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.depthMask(true);
  gl.enable(gl.DEPTH_TEST);
  gl.disableVertexAttribArray(a);
  restore();
}

function sprites(vp, right, up, list, count) {
  gl.useProgram(spritePass.p);
  gl.uniformMatrix4fv(spritePass.u('vp'), false, vp);
  gl.uniform3fv(spritePass.u('right'), right);
  gl.uniform3fv(spritePass.u('up'), up);
  const quad = spritePass.a('pos'),
    at = spritePass.a('at'),
    tint = spritePass.a('tint');
  gl.bindBuffer(gl.ARRAY_BUFFER, corner);
  gl.enableVertexAttribArray(quad);
  gl.vertexAttribPointer(quad, 2, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ARRAY_BUFFER, stream);
  gl.bufferData(gl.ARRAY_BUFFER, list.subarray(0, count * 8), gl.STREAM_DRAW);
  for (const [s, offset] of [
    [at, 0],
    [tint, 16],
  ]) {
    gl.enableVertexAttribArray(s);
    gl.vertexAttribPointer(s, 4, gl.FLOAT, false, 32, offset);
    ext.vertexAttribDivisorANGLE(s, 1);
  }
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.depthMask(false);
  ext.drawArraysInstancedANGLE(gl.TRIANGLES, 0, 6, count);
  gl.depthMask(true);
  gl.disable(gl.BLEND);
  for (const s of [at, tint]) {
    ext.vertexAttribDivisorANGLE(s, 0);
    gl.disableVertexAttribArray(s);
  }
  gl.disableVertexAttribArray(quad);
}

// Is any of a sphere on screen?
function inView(vp, [x, y, z], r) {
  for (let axis = 0; axis < 2; axis++)
    for (const s of [1, -1]) {
      const a = vp[3] + s * vp[axis],
        b = vp[7] + s * vp[4 + axis],
        c = vp[11] + s * vp[8 + axis],
        d = vp[15] + s * vp[12 + axis];
      if (a * x + b * y + c * z + d < -r * Math.hypot(a, b, c)) return false;
    }
  return vp[3] * x + vp[7] * y + vp[11] * z + vp[15] > -r;
}

// Draw everything queued since the last clear. A mirror draws the same
// queue twice, so emptying it is a separate step.
export function flush(look, vp, eye, target) {
  const { solid } = look.programs || effects();
  gl.disableVertexAttribArray(ap);
  gl.disableVertexAttribArray(an);
  gl.useProgram(solid.p);
  gl.uniformMatrix4fv(solid.u('vp'), false, vp);
  gl.uniform3fv(solid.u('eye'), eye);
  gl.uniform3fv(solid.u('sun'), norm(look.sun || [-0.58, 0.8, 0.4]));
  gl.uniform3fv(solid.u('sunCol'), look.sunCol || [0.75, 0.72, 0.66]);
  gl.uniform3fv(solid.u('ambient'), look.ambient || [0.42, 0.44, 0.5]);
  gl.uniform4f(solid.u('fog'), ...look.fog, look.fogEnd);
  gl.uniform1f(solid.u('time'), look.time);
  gl.uniform1f(solid.u('pulse'), look.pulse || 0);
  gl.uniform4fv(solid.u('under'), look.under || [0, 0, 0, 0]);
  gl.uniform1f(solid.u('ring'), look.ring || 0);
  gl.uniform3fv(solid.u('ringCol'), look.ringCol || [1, 1, 1]);
  gl.uniform1f(solid.u('fogStart'), look.fogStart ?? look.fogEnd * 0.25);
  gl.uniform1f(solid.u('swell'), sea);
  gl.uniformMatrix4fv(solid.u('place'), false, I);
  const pos = solid.a('pos'),
    nrm = solid.a('nrm'),
    inst = solid.a('inst'),
    paint = solid.a('paint');
  gl.enableVertexAttribArray(pos);
  gl.enableVertexAttribArray(nrm);
  for (const s of sheets) {
    gl.bindBuffer(gl.ARRAY_BUFFER, sheet);
    gl.bufferData(gl.ARRAY_BUFFER, s.data, gl.STREAM_DRAW);
    gl.vertexAttribPointer(pos, 3, gl.FLOAT, false, 24, 0);
    gl.vertexAttribPointer(nrm, 3, gl.FLOAT, false, 24, 12);
    for (let i = 0; i < 4; i++) gl.vertexAttrib4f(inst + i, +(i === 0), +(i === 1), +(i === 2), +(i === 3));
    gl.vertexAttrib4f(paint, ...s.c, s.kind);
    gl.drawArrays(gl.TRIANGLES, 0, s.data.length / 6);
  }
  // How far down a stage the camera can see. All of it, looking over the edge.
  let reach;
  if (look.set && ext) {
    const pitch = Math.atan2(eye[1] - target[1], Math.hypot(target[0] - eye[0], target[2] - eye[2])) + 0.68;
    reach = pitch > 1.3 ? 1500 : Math.min(1500, Math.tan(Math.max(0.2, pitch)) * 430);
    for (let i = 0; i < 4; i++) gl.vertexAttrib4f(inst + i, +(i === 0), +(i === 1), +(i === 2), +(i === 3));
    gl.enableVertexAttribArray(paint);
    for (const b of look.set.bands) {
      if (!b.mesh || !look.set.near(b, eye, reach)) continue;
      gl.bindBuffer(gl.ARRAY_BUFFER, b.mesh);
      gl.vertexAttribPointer(pos, 3, gl.FLOAT, false, 40, 0);
      gl.vertexAttribPointer(nrm, 3, gl.FLOAT, false, 40, 12);
      gl.vertexAttribPointer(paint, 4, gl.FLOAT, false, 40, 24);
      gl.drawArrays(gl.TRIANGLES, 0, b.meshCount);
    }
  }
  if (ext) {
    const slots = [inst, inst + 1, inst + 2, inst + 3, paint];
    for (const s of slots) {
      gl.enableVertexAttribArray(s);
      ext.vertexAttribDivisorANGLE(s, 1);
    }
    const run = (g, n, offset = 0) => {
      slots.forEach((s, i) => gl.vertexAttribPointer(s, 4, gl.FLOAT, false, 80, offset + i * 16));
      gl.bindBuffer(gl.ARRAY_BUFFER, g.b);
      gl.vertexAttribPointer(pos, 3, gl.FLOAT, false, 24, 0);
      gl.vertexAttribPointer(nrm, 3, gl.FLOAT, false, 24, 12);
      ext.drawArraysInstancedANGLE(gl.TRIANGLES, 0, g.n, n);
    };
    if (look.set) for (const b of look.set.bands) {
      if (!b.data) continue;
      for (const part of b.parts) {
        if (!look.set.near(b, eye, reach, part.fine)) continue;
        const g = (Math.abs(b.y - eye[1]) > 150 && part.g.far) || part.g;
        gl.bindBuffer(gl.ARRAY_BUFFER, b.data);
        run(g, part.count, part.at);
      }
    }
    for (const g of shapes) {
      if (!g.count) continue;
      gl.bindBuffer(gl.ARRAY_BUFFER, stream);
      gl.bufferData(gl.ARRAY_BUFFER, g.list.subarray(0, g.count * 20), gl.STREAM_DRAW);
      run(g, g.count);
    }
    for (let i = 0; i < stampCount; i++) {
      const { batch, m } = stamps[i];
      const [a, b, c] = batch.middle;
      const at = [0, 1, 2].map((k) => m[k] * a + m[4 + k] * b + m[8 + k] * c + m[12 + k]);
      if (!inView(vp, at, batch.radius * Math.max(Math.hypot(m[0], m[1], m[2]), Math.hypot(m[4], m[5], m[6]), Math.hypot(m[8], m[9], m[10])))) continue;
      gl.uniformMatrix4fv(solid.u('place'), false, m);
      for (const q of batch.parts) {
        gl.bindBuffer(gl.ARRAY_BUFFER, q.b);
        run(q.g, q.n);
      }
    }
    for (const s of slots) {
      ext.vertexAttribDivisorANGLE(s, 0);
      gl.disableVertexAttribArray(s);
    }
  }
  gl.disableVertexAttribArray(pos);
  gl.disableVertexAttribArray(nrm);
  if (ext) {
    const [, R, U] = axes(eye, target);
    if (shadeCount) sprites(vp, [1, 0, 0], [0, 0, -1], shades, shadeCount);
    if (glowCount) sprites(vp, R, U, glows, glowCount);
  }
  restore();
}
export function clear() {
  for (const g of shapes) g.count = 0;
  sheets.length = 0;
  glowCount = shadeCount = stampCount = 0;
}

// Draw into a rectangle of the screen, measured from the bottom left, 0 to 1.
export function inset(x, y, w, h, paint) {
  const r = [x * canvas.width, y * canvas.height, w * canvas.width, h * canvas.height].map(Math.round);
  gl.enable(gl.SCISSOR_TEST);
  gl.scissor(...r);
  gl.viewport(...r);
  gl.clear(gl.DEPTH_BUFFER_BIT);
  try {
    paint(r[2] / r[3]);
  } finally {
    gl.disable(gl.SCISSOR_TEST);
    gl.viewport(0, 0, canvas.width, canvas.height);
  }
}

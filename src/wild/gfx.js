import { an, ap, canvas, gl, program as sceneProgram, shader } from '../render/context.js';
import { graphics } from '../state.js';
import { clamp, cross, model, norm } from '../math.js';

// The wild events draw hundreds of simple shapes per frame, many of them
// glowing. They share one instanced program, a sky and a sprite pass, and use
// the race's camera and depth buffer so bikes, cars and roads mix with them.
const ext = gl.getExtension('ANGLE_instanced_arrays');

// Surface finishes, passed per instance.
export const MATTE = 0,
  GLOW = 1,
  LAVA = 2,
  GLOSS = 3,
  TILE = 4,
  TURF = 5,
  CHEESE = 6,
  TOWER = 7,
  MIRROR = 8,
  LANE = 9,
  CLOUD = 10,
  SOLAR = 11,
  HAZARD = 12,
  WOOD = 13,
  CHECK = 14,
  VINE = 15,
  SALT = 16,
  BRICK = 17;

const noise = `
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.)),f.x),f.y);}
float fbm(vec2 p){return noise(p)*.55+noise(p*2.1+7.)*.29+noise(p*4.3+3.)*.16;}`;

function link(vs, fs) {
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

const solid = link(
  `precision highp float;
attribute vec3 pos,nrm;attribute mat4 inst;attribute vec4 paint;
uniform mat4 vp;varying vec3 vN,vW,vL;varying vec4 vC;
void main(){vec4 w=inst*vec4(pos,1.);vec3 X=inst[0].xyz,Y=inst[1].xyz,Z=inst[2].xyz;
vN=X/max(dot(X,X),1e-5)*nrm.x+Y/max(dot(Y,Y),1e-5)*nrm.y+Z/max(dot(Z,Z),1e-5)*nrm.z;
vW=w.xyz;vL=pos;vC=paint;gl_Position=vp*w;}`,
  `precision highp float;varying vec3 vN,vW,vL;varying vec4 vC;
uniform vec3 eye,sun,sunCol,ambient,ringCol;uniform vec4 fog,under;uniform float time,pulse,ring;${noise}
void main(){vec3 n=normalize(vN),v=normalize(eye-vW);vec3 c=vC.rgb;float k=floor(vC.a+.5);float dist=length(vW-eye);
float haze=smoothstep(fog.w*.25,fog.w,dist),lit=max(dot(n,sun),0.);vec3 o;
if(k==1.){o=c;haze*=.55;}
else if(k==2.){vec2 q=vec2(vW.x+vW.z*.35,vW.y*1.1+vW.z*.8)*.085;float f=fbm(q+vec2(sin(time*.35)*.5,-time*.55));f=fbm(q*1.7+vec2(f*2.6,time*.32));
 float crack=smoothstep(.34,.66,f);o=mix(vec3(.16,.025,.02),vec3(1.,.27,.02),crack);o=mix(o,vec3(1.,.86,.3),smoothstep(.6,.8,f));o*=1.+.35*sin(time*2.+vW.x*.05);haze*=.45;}
else if(k==3.){vec3 h=normalize(sun+v);o=c*(ambient+sunCol*(.25+.75*lit))+vec3(.75)*pow(max(dot(n,h),0.),42.)+.22*pow(1.-max(dot(n,v),0.),3.);}
else if(k==4.){vec2 q=abs(vL.xz)*2.;float e=max(q.x,q.y);float inner=1.-smoothstep(.55,.98,e);o=c*(.3+.85*inner)+vec3(.05,.04,.08);if(e>.95)o=vec3(.03,.02,.06);haze*=.7;}
else if(k==5.){vec2 g=abs(fract(vW.xz/60.)-.5)*60.;float road=1.-step(4.,min(g.x,g.y));float m=fbm(vW.xz*.09)*.5+fbm(vW.xz*.7)*.5;o=mix(vec3(.33,.62,.2),vec3(.5,.76,.27),m);
 float stripe=step(min(g.x,g.y),.16)*step(.5,fract((g.x<g.y?vW.z:vW.x)/7.));o=mix(o,vec3(.25,.26,.31)+.05*m,road);o=mix(o,vec3(.98,.86,.4),stripe);o*=ambient+sunCol*lit;}
else if(k==6.){vec3 q=vL*4.2;float h=noise(q.xy*1.3+q.z)*.6+noise(q.zx*1.5+q.y*.7)*.4;float hole=smoothstep(.6,.68,h);o=mix(c,c*vec3(.72,.55,.3),hole);o*=ambient+sunCol*(.25+.75*lit);}
else if(k==7.){vec2 q=abs(n.x)>.5?vW.zy:vW.xy;vec2 w=fract(q/vec2(3.,3.6));float pane=step(.2,w.x)*step(w.x,.8)*step(.25,w.y)*step(w.y,.8)*step(abs(n.y),.5);
 float on=step(.55,hash(floor(q/vec2(3.,3.6))));o=mix(c,mix(vec3(.13,.22,.33),vec3(1.,.84,.48),on),pane);o*=ambient+sunCol*(.3+.7*lit);}
else if(k==8.){vec3 r=reflect(-v,n);vec2 s=floor(vec2(atan(vL.z,vL.x)*9.,vL.y*11.));float t=hash(s+floor(time*5.));o=.5+.5*cos(6.283*(vec3(0.,.33,.67)+hash(s)+time*.35+r.y));o=mix(o*.55+.1,vec3(1.35),step(.8,t));}
else if(k==9.){float b=fract(vW.x/1.1);float s=hash(vec2(floor(vW.x/1.1),floor(vW.z/9.+hash(vec2(floor(vW.x/1.1),2.))*7.)));o=c*(.82+.3*s)*(.9+.1*noise(vec2(vW.x*9.,vW.z*.5)));o*=step(.03,b)*.4+.6;o*=ambient+sunCol*lit;float g=pow(1.-max(dot(n,v),0.),4.);o+=g*vec3(.5,.35,.4);}
else if(k==10.){float m=fbm(vW.xz*.16+vW.y*.11);o=mix(c*vec3(.72,.77,.93),c,smoothstep(-.7,.75,n.y+m*.7-.2))*mix(vec3(.8,.85,.97),vec3(1.),max(smoothstep(60.,170.,dist),smoothstep(.36,.6,fbm(vW.xz*.34))));o+=.16*pow(1.-max(dot(n,v),0.),2.);}
else if(k==11.){vec2 g=fract(vL.xz*vec2(4.,8.));vec2 w=fract(vW.xz*.9);float e=step(.93,max(w.x,w.y));o=mix(c*(.7+.5*noise(vW.xz*.5)),vec3(.75,.82,.95),e)*(ambient+sunCol*(.3+.7*lit));vec3 r=reflect(-v,n);o+=vec3(.35,.5,.8)*pow(max(dot(r,sun),0.),6.);}
else if(k==12.){float s=step(.5,fract((vW.x+vW.y+vW.z)*.42));o=mix(vec3(.08,.08,.1),c,s)*(ambient+sunCol*(.3+.7*lit));}
else if(k==13.){vec2 q=abs(n.y)>.5?vW.xz:vec2(vW.x+vW.z,vW.y*5.);float g=noise(vec2(q.x*1.2,q.y*6.))*.6+noise(q*vec2(.5,14.))*.4;o=c*(.78+.34*g)*(ambient+sunCol*(.25+.75*lit));}
else if(k==14.){vec2 q=floor(vW.xz*.5);float s=mod(q.x+q.y,2.);o=mix(c,vec3(1.),s)*(ambient+sunCol*(.3+.7*lit))+.12*pow(1.-max(dot(n,v),0.),3.);}
else if(k==15.){float a=atan(vL.z,vL.x);float g=fbm(vec2(vW.y*.16,(vW.x+vW.z)*.5));o=c*(.62+.6*g)*(ambient+sunCol*(.25+.75*lit))+vec3(.12,.2,.04)*pow(1.-max(dot(n,v),0.),2.);}
else if(k==16.){vec2 q=vW.xz*.035;float a=noise(q*3.)*.5+noise(q*11.)*.3;vec2 i=floor(q*5.+a),f=fract(q*5.+a);float e=smoothstep(.0,.06,min(min(f.x,f.y),min(1.-f.x,1.-f.y)));o=mix(c*vec3(.82,.84,.9),c,.4+.6*e*(.8+.4*a))*(ambient+sunCol*lit);}
else if(k==17.){vec2 q=vec2(vW.x+vW.z,vW.y);float r=floor(q.y/.8);vec2 b=fract(vec2(q.x/1.9+mod(r,2.)*.5,q.y/.8));float m=step(.06,b.x)*step(.1,b.y)*step(abs(n.y),.5)+step(.5,abs(n.y));o=mix(vec3(.85,.8,.74),c*(.8+.35*hash(floor(vec2(q.x/1.9+mod(r,2.)*.5,r)))),m)*(ambient+sunCol*(.25+.75*lit));}
else{o=c*(ambient*(.8+.3*n.y)+sunCol*lit)+c*.06+.1*vec3(.8,.9,1.)*pow(1.-max(dot(n,v),0.),3.);}
if(k!=1.&&k!=2.)o=min(o,.74+max(o-.74,0.)*.42);
if(under.w>0.&&n.y>.25&&vW.y<under.y+.6){float q=length(vW.xz-under.xz);if(k!=1.)o*=1.-.62*smoothstep(under.w,under.w*.25,q)*(1.-haze);if(ring>0.){float b=abs(q-ring);o=mix(o,ringCol,smoothstep(.42,.2,b)*.92);o=mix(o,ringCol,.24*step(q,ring));}}
gl_FragColor=vec4(mix(o,fog.rgb,haze),1.);}`
);

const skyPass = link(
  `attribute vec2 pos;varying vec2 uv;void main(){uv=pos;gl_Position=vec4(pos,0.,1.);}`,
  `precision highp float;varying vec2 uv;uniform vec3 F,R,U,top,horizon,deep,glow,glowDir;uniform vec2 scale;uniform float stars,time,kind,pulse;${noise}
void main(){vec3 r=normalize(F+R*uv.x*scale.x+U*uv.y*scale.y);float h=r.y;float a=atan(r.x,-r.z);
vec3 c=mix(mix(horizon,deep,smoothstep(0.,-.85,h)),top,smoothstep(0.,.55,h));float g=max(dot(r,normalize(glowDir)),0.);c+=glow*(pow(g,6.)*.55+pow(g,90.)*1.2);
if(stars>0.){vec2 s=vec2(a*70.,asin(clamp(h,-1.,1.))*70.);vec2 i=floor(s);float t=hash(i);vec2 f=fract(s)-.5;c+=stars*step(.93,t)*smoothstep(.22,.02,length(f))*(.6+.4*sin(time*3.+t*90.));}
if(kind==1.){vec2 q=r.xz/(max(h,0.)+.14);float m=fbm(q*1.3+vec2(time*.05,time*.03));c=mix(c,vec3(.09,.03,.04),smoothstep(.42,.75,m)*smoothstep(-.02,.25,h)*.85);c+=vec3(1.,.3,.05)*pow(1.-clamp(abs(h)*3.,0.,1.),3.)*.5;}
if(kind==2.){for(int i=0;i<6;i++){float j=float(i);float d=a-(j-2.5)*.42-.35*sin(time*(.7+j*.13)+j*2.);float w=.012+.03*h;c+=(.5+.5*cos(6.283*(vec3(0.,.33,.67)+j*.17+time*.08)))*smoothstep(w,0.,abs(d-h*sin(time*.9+j)))*step(0.,h)*(1.-h)*(.25+.5*pulse);}}
if(kind==3.){vec2 q=r.xz/(max(h,0.)+.16);float m=fbm(q*1.7+time*.012);c=mix(c,vec3(1.),smoothstep(.5,.74,m)*smoothstep(.02,.12,h)*(1.-smoothstep(.35,.6,h))*.85);}
gl_FragColor=vec4(c,1.);}`
);

const spritePass = link(
  `attribute vec2 pos;attribute vec4 at;attribute vec4 tint;uniform mat4 vp;uniform vec3 right,up;varying vec2 uv;varying vec4 vC;
void main(){uv=pos;vC=tint;gl_Position=vp*vec4(at.xyz+(right*pos.x+up*pos.y)*at.w,1.);}`,
  `precision mediump float;varying vec2 uv;varying vec4 vC;void main(){float d=length(uv);float a=smoothstep(1.,0.,d);a=a*a*.75+.6*smoothstep(.4,.0,d);
float solid=step(1.5,vC.a);a*=solid>0.?vC.a-2.:vC.a;gl_FragColor=vec4(vC.rgb*a,a*solid);}`
);

function shape(faces) {
  const data = new Float32Array(faces);
  const b = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, b);
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  return { b, n: data.length / 6, count: 0, list: new Float32Array(20 * 64) };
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
function ringShape(tube, around = 36, sides = 10) {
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
// Flat outlines pushed out one metre along z.
function prism(outline) {
  const out = [];
  const n = outline.length;
  for (const z of [-0.5, 0.5]) {
    const mid = outline.reduce((a, p) => [a[0] + p[0] / n, a[1] + p[1] / n], [0, 0]);
    for (let i = 0; i < n; i++) for (const p of [mid, outline[i], outline[(i + 1) % n]]) out.push(p[0], p[1], z, 0, 0, Math.sign(z));
  }
  for (let i = 0; i < n; i++) {
    const a = outline[i],
      b = outline[(i + 1) % n],
      l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
      nx = (b[1] - a[1]) / l,
      ny = -(b[0] - a[0]) / l;
    for (const [p, z] of [[a, -0.5], [b, -0.5], [b, 0.5], [a, -0.5], [b, 0.5], [a, 0.5]]) out.push(p[0], p[1], z, nx, ny, 0);
  }
  return shape(out);
}
// Triangles with flat normals, pointing away from the centre.
function facets(tris) {
  const out = [];
  for (const [a, b, c] of tris) {
    let n = norm(cross(b.map((v, i) => v - a[i]), c.map((v, i) => v - a[i])));
    if (n[0] * a[0] + n[1] * a[1] + n[2] * a[2] < 0) n = n.map((v) => -v);
    for (const p of [a, b, c]) out.push(...p, ...n);
  }
  return shape(out);
}
function boulder() {
  const at = (i, j) => {
    const v = (i / 6 - 0.5) * Math.PI,
      a = ((j % 9) / 9) * Math.PI * 2;
    const r = i % 6 ? 0.82 + 0.3 * Math.abs(Math.sin((j % 9) * 12.9 + i * 78.2)) : 0.9;
    return [Math.cos(v) * Math.cos(a) * r, Math.sin(v) * r, Math.cos(v) * Math.sin(a) * r];
  };
  const tris = [];
  for (let i = 0; i < 6; i++)
    for (let j = 0; j < 9; j++) tris.push([at(i, j), at(i + 1, j), at(i + 1, j + 1)], [at(i, j), at(i + 1, j + 1), at(i, j + 1)]);
  return facets(tris);
}
// A leaf one metre long with a raised rib, lying flat with its stalk at the origin.
function blade() {
  const out = [];
  const row = (u) => {
    const w = 0.34 * Math.sin(Math.PI * u ** 0.72) + 0.001,
      y = 0.16 * Math.sin(u * 3);
    return [[-w, y + 0.05, -u], [0, y, -u], [w, y + 0.05, -u]];
  };
  for (let i = 0; i < 10; i++) {
    const a = row(i / 10),
      b = row((i + 1) / 10);
    for (const k of [0, 1])
      for (const t of [[a[k], a[k + 1], b[k + 1]], [a[k], b[k + 1], b[k]]]) for (const p of t) out.push(...p, k ? -0.2 : 0.2, 0.97, 0);
  }
  return shape(out);
}
// A box with its edges eased off, so big plain blocks still catch the light.
function softBox(e) {
  const tris = [];
  const h = 0.5,
    i = h - e;
  const quad = (a, b, c, d) => tris.push([a, b, c], [a, c, d]);
  for (let k = 0; k < 3; k++)
    for (const s of [-1, 1]) {
      const p = (u, v) => {
        const q = [0, 0, 0];
        q[k] = s * h;
        q[(k + 1) % 3] = u;
        q[(k + 2) % 3] = v;
        return q;
      };
      quad(p(-i, -i), p(i, -i), p(i, i), p(-i, i));
      for (const t of [-1, 1]) {
        const m = (kk, u) => {
          const q = [0, 0, 0];
          q[k] = s * (kk ? i : h);
          q[(k + 1) % 3] = t * (kk ? h : i);
          q[(k + 2) % 3] = u;
          return q;
        };
        quad(m(0, -i), m(0, i), m(1, i), m(1, -i));
      }
    }
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) tris.push([[x * h, y * i, z * i], [x * i, y * h, z * i], [x * i, y * i, z * h]]);
  return facets(tris);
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
  // Small things use fewer triangles.
  bead = lathe(arc(-Math.PI / 2, Math.PI / 2, 6, (a) => [Math.cos(a), Math.sin(a)]), 10),
  post = lathe([[0, -0.5], [1, -0.5], [1, -0.5], [1, 0.5], [1, 0.5], [0, 0.5]], 8),
  donut = ringShape(0.42, 26, 12),
  cup = lathe([[0, 0], [0.72, 0], [0.72, 0], [1, 1], [1, 1], [0.92, 1], [0.92, 1], [0.66, 0.08], [0.66, 0.08], [0, 0.08]], 26),
  bulb = lathe([[0, 0], [0.16, 0.02], [0.3, 0.2], [0.72, 0.62], [0.98, 1.05], [1, 1.35], [0.86, 1.72], [0.5, 1.97], [0, 2.05]], 22),
  wedge = prism([[-0.5, 0], [0.5, 0], [-0.5, 1]]),
  star = prism(arc(0, 9, 9, (i) => { const a = (i * Math.PI) / 5 + Math.PI / 2, r = i % 2 ? 0.42 : 1; return [Math.cos(a) * r, Math.sin(a) * r]; })),
  heart = prism(arc(0, 21, 21, (i) => { const a = (i * Math.PI) / 11; return [Math.sin(a) ** 3, (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)) / 16]; })),
  leaf = blade(),
  rock = boulder(),
  slab = softBox(0.09),
  pin = lathe(
    [[0, 0], [0.09, 0], [0.13, 0.07], [0.165, 0.2], [0.17, 0.3], [0.135, 0.46], [0.08, 0.6], [0.07, 0.7], [0.09, 0.8], [0.1, 0.89], [0.075, 0.96], [0, 1]],
    18
  );
// Stand-ins for things a few hundred metres off.
ball.far = bead;
tube.far = post;
donut.far = ringShape(0.42, 12, 5);
hoop.far = ringShape(0.07, 18, 3);
cone.far = lathe([[0, 0], [1, 0], [1, 0], [0, 1]], 8);
cup.far = lathe([[0, 0], [0.72, 0], [1, 1], [0, 1]], 8);
bulb.far = lathe([[0, 0], [0.72, 0.62], [1, 1.35], [0, 2.05]], 8);
slab.far = box;
const shapes = [box, ball, tube, cone, hoop, dome, bead, post, donut, cup, bulb, wedge, star, heart, leaf, rock, slab, pin];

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
export function add(g, m, color, kind = MATTE) {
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
// A bar from a to b.
export function beam(color, kind, a, b, r) {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
    y = norm(d),
    x = norm(cross(y, Math.abs(y[1]) > 0.96 ? [0, 0, 1] : [0, 1, 0])),
    z = cross(x, y),
    l = Math.hypot(...d);
  add(
    tube,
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

const corner = gl.createBuffer();
gl.bindBuffer(gl.ARRAY_BUFFER, corner);
gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]), gl.STATIC_DRAW);
const big = gl.createBuffer();
gl.bindBuffer(gl.ARRAY_BUFFER, big);
gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
const stream = gl.createBuffer();

function restore() {
  gl.useProgram(sceneProgram);
  gl.enableVertexAttribArray(ap);
  gl.enableVertexAttribArray(an);
  graphics.bound = null;
}
function axes(eye, target) {
  const F = norm(target.map((v, i) => v - eye[i])),
    R = norm(cross(F, [0, 1, 0]));
  return [F, R, cross(R, F)];
}

export function drawSky(look, eye, target, fov, aspect, flip = 1) {
  const [F, R, U] = axes(eye, target);
  const t = Math.tan((fov * Math.PI) / 360);
  gl.disableVertexAttribArray(ap);
  gl.disableVertexAttribArray(an);
  gl.useProgram(skyPass.p);
  for (const [k, v] of Object.entries({ F, R, U, top: look.top, horizon: look.horizon, deep: look.deep || look.horizon, glow: look.glow, glowDir: look.glowDir }))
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

// Draw everything queued since the last clear. The lava mirror draws the same
// queue twice, so emptying it is a separate step.
export function flush(look, vp, eye, target) {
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
  const pitch = Math.atan2(eye[1] - target[1], Math.hypot(target[0] - eye[0], target[2] - eye[2])) + 0.68,
    reach = pitch > 1.3 ? 1500 : Math.min(1500, Math.tan(Math.max(0.2, pitch)) * 430);
  if (look.set && ext) {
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
    for (const b of look.set?.bands || []) {
      if (!b.data) continue;
      for (const part of b.parts) {
        if (!look.set.near(b, eye, reach, part.fine)) continue;
        const g = (Math.abs(b.y - eye[1]) > 150 && part.g.far) || part.g;
        gl.bindBuffer(gl.ARRAY_BUFFER, g.b);
        gl.vertexAttribPointer(pos, 3, gl.FLOAT, false, 24, 0);
        gl.vertexAttribPointer(nrm, 3, gl.FLOAT, false, 24, 12);
        gl.bindBuffer(gl.ARRAY_BUFFER, b.data);
        slots.forEach((s, i) => gl.vertexAttribPointer(s, 4, gl.FLOAT, false, 80, part.at + i * 16));
        ext.drawArraysInstancedANGLE(gl.TRIANGLES, 0, g.n, part.count);
      }
    }
    for (const g of shapes) {
      if (!g.count) continue;
      gl.bindBuffer(gl.ARRAY_BUFFER, g.b);
      gl.vertexAttribPointer(pos, 3, gl.FLOAT, false, 24, 0);
      gl.vertexAttribPointer(nrm, 3, gl.FLOAT, false, 24, 12);
      gl.bindBuffer(gl.ARRAY_BUFFER, stream);
      gl.bufferData(gl.ARRAY_BUFFER, g.list.subarray(0, g.count * 20), gl.STREAM_DRAW);
      slots.forEach((s, i) => gl.vertexAttribPointer(s, 4, gl.FLOAT, false, 80, i * 16));
      ext.drawArraysInstancedANGLE(gl.TRIANGLES, 0, g.n, g.count);
    }
    for (const s of slots) {
      ext.vertexAttribDivisorANGLE(s, 0);
      gl.disableVertexAttribArray(s);
    }
  }
  gl.disableVertexAttribArray(pos);
  gl.disableVertexAttribArray(nrm);
  if (glowCount && ext) {
    const [, R, U] = axes(eye, target);
    gl.useProgram(spritePass.p);
    gl.uniformMatrix4fv(spritePass.u('vp'), false, vp);
    gl.uniform3fv(spritePass.u('right'), R);
    gl.uniform3fv(spritePass.u('up'), U);
    const quad = spritePass.a('pos'),
      at = spritePass.a('at'),
      tint = spritePass.a('tint');
    gl.bindBuffer(gl.ARRAY_BUFFER, corner);
    gl.enableVertexAttribArray(quad);
    gl.vertexAttribPointer(quad, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, stream);
    gl.bufferData(gl.ARRAY_BUFFER, glows.subarray(0, glowCount * 8), gl.STREAM_DRAW);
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
    ext.drawArraysInstancedANGLE(gl.TRIANGLES, 0, 6, glowCount);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    for (const s of [at, tint]) {
      ext.vertexAttribDivisorANGLE(s, 0);
      gl.disableVertexAttribArray(s);
    }
    gl.disableVertexAttribArray(quad);
  }
  restore();
}
export function clear() {
  for (const g of shapes) g.count = 0;
  sheets.length = 0;
  glowCount = 0;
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

// ---- Scenery that never moves ----------------------------------------------
// A stage can hold tens of thousands of pieces. They are uploaded once, split
// into bands by height, and only the bands near the camera are drawn.
export function bakery(height) {
  const bands = new Map();
  function band(y) {
    const k = Math.floor(y / height);
    if (!bands.has(k)) bands.set(k, { y: (k + 0.5) * height, big: new Map(), fine: new Map(), mesh: [] });
    return bands.get(k);
  }
  return {
    add(g, m, color, kind = MATTE, fine = false) {
      if (g === ball && Math.max(Math.hypot(m[0], m[1], m[2]), Math.hypot(m[4], m[5], m[6]), Math.hypot(m[8], m[9], m[10])) < 1.6) g = bead;
      // The simple stand-ins only suit things that look small from far off.
      else if (g.far && Math.max(Math.hypot(m[0], m[1], m[2]), Math.hypot(m[8], m[9], m[10])) > 11) g = g.big ??= { ...g, far: null };
      const set = band(m[13])[fine ? 'fine' : 'big'];
      if (!set.has(g)) set.set(g, []);
      const c = typeof color === 'number' ? rgb(color) : color;
      set.get(g).push(...m, c[0], c[1], c[2], kind);
    },
    // Corners in order around a flat or slightly bent quad.
    quad(a, b, c, d, n, color, kind = MATTE) {
      const list = band(a[1]).mesh,
        t = typeof color === 'number' ? rgb(color) : color;
      for (const p of [a, b, c, a, c, d]) list.push(p[0], p[1], p[2], n[0], n[1], n[2], t[0], t[1], t[2], kind);
    },
    seal(near) {
      let pieces = 0;
      const out = [];
      for (const b of bands.values()) {
        const row = { y: b.y, parts: [], data: null, mesh: null, meshCount: b.mesh.length / 10 };
        const all = [];
        for (const fine of [false, true])
          for (const [g, list] of b[fine ? 'fine' : 'big']) {
            row.parts.push({ g, fine, at: all.length * 80, count: list.length / 20 });
            for (let i = 0; i < list.length; i += 20) all.push(list.slice(i, i + 20));
          }
        pieces += all.length;
        const upload = (data) => {
          const buffer = gl.createBuffer();
          gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
          gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
          return buffer;
        };
        if (all.length) row.data = upload(new Float32Array(all.flat()));
        if (b.mesh.length) row.mesh = upload(new Float32Array(b.mesh));
        out.push(row);
      }
      graphics.bound = null;
      return { bands: out, near, pieces };
    },
  };
}

// ---- Lettering --------------------------------------------------------------
const signPass = link(
  `attribute vec3 pos;attribute vec2 st;uniform mat4 vp;varying vec2 uv;varying vec3 w;void main(){uv=st;w=pos;gl_Position=vp*vec4(pos,1.);}`,
  `precision mediump float;varying vec2 uv;varying vec3 w;uniform sampler2D art;uniform vec4 fog;uniform vec3 eye;void main(){vec4 c=texture2D(art,uv);if(c.a<.4)discard;float h=smoothstep(fog.w*.25,fog.w,length(w-eye))*.8;gl_FragColor=vec4(mix(c.rgb,fog.rgb,h),1.);}`
);
const COLS = 4,
  ROWS = 16;
export function signwriter() {
  const page = document.createElement('canvas');
  page.width = page.height = 2048;
  const c = page.getContext('2d'),
    data = [],
    slots = new Map();
  const cw = page.width / COLS,
    ch = page.height / ROWS;
  function slot(text, ink, paper) {
    const key = text + ink + paper;
    if (slots.has(key)) return slots.get(key);
    const i = slots.size;
    if (i >= COLS * ROWS) throw Error('Too many signs');
    slots.set(key, i);
    const x = (i % COLS) * cw,
      y = Math.floor(i / COLS) * ch;
    if (paper) {
      c.fillStyle = paper;
      c.fillRect(x + 2, y + 2, cw - 4, ch - 4);
      c.strokeStyle = ink;
      c.lineWidth = 5;
      c.strokeRect(x + 9, y + 9, cw - 18, ch - 18);
    }
    c.fillStyle = ink;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    const lines = text.split('\n');
    let size = lines.length > 1 ? 52 : 84;
    const font = () => (c.font = `italic 800 ${size}px Grid, "Barlow Condensed", Impact, sans-serif`);
    font();
    while (Math.max(...lines.map((l) => c.measureText(l).width)) > cw - 44) {
      size -= 3;
      font();
    }
    lines.forEach((l, k) => c.fillText(l, x + cw / 2, y + ch / 2 + 3 + (k - (lines.length - 1) / 2) * size * 0.98));
    return i;
  }
  return {
    // m puts a one metre square, facing +z, into the world.
    write(m, text, ink = '#fff', paper = '#d8232f') {
      const i = slot(text, ink, paper),
        u = (i % COLS) / COLS,
        v = Math.floor(i / COLS) / ROWS;
      const p = (a, b) => [0, 1, 2].map((k) => m[k] * a + m[4 + k] * b + m[12 + k]);
      const e = 0.0012;
      const corner = [
        [...p(-0.5, 0.5), u + e, v + e],
        [...p(0.5, 0.5), u + 1 / COLS - e, v + e],
        [...p(0.5, -0.5), u + 1 / COLS - e, v + 1 / ROWS - e],
        [...p(-0.5, -0.5), u + e, v + 1 / ROWS - e],
      ];
      for (const k of [0, 1, 2, 0, 2, 3]) data.push(...corner[k]);
    },
    seal() {
      const b = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
      const art = gl.createTexture();
      gl.activeTexture(gl.TEXTURE5);
      gl.bindTexture(gl.TEXTURE_2D, art);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, page);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.activeTexture(gl.TEXTURE0);
      graphics.bound = null;
      return { b, art, n: data.length / 5 };
    },
  };
}
export function drawSigns(signs, look, vp, eye) {
  gl.disableVertexAttribArray(ap);
  gl.disableVertexAttribArray(an);
  gl.useProgram(signPass.p);
  gl.uniformMatrix4fv(signPass.u('vp'), false, vp);
  gl.uniform4f(signPass.u('fog'), ...look.fog, look.fogEnd);
  gl.uniform3fv(signPass.u('eye'), eye);
  gl.uniform1i(signPass.u('art'), 5);
  gl.activeTexture(gl.TEXTURE5);
  gl.bindTexture(gl.TEXTURE_2D, signs.art);
  gl.activeTexture(gl.TEXTURE0);
  const pos = signPass.a('pos'),
    st = signPass.a('st');
  gl.bindBuffer(gl.ARRAY_BUFFER, signs.b);
  gl.enableVertexAttribArray(pos);
  gl.enableVertexAttribArray(st);
  gl.vertexAttribPointer(pos, 3, gl.FLOAT, false, 20, 0);
  gl.vertexAttribPointer(st, 2, gl.FLOAT, false, 20, 12);
  gl.drawArrays(gl.TRIANGLES, 0, signs.n);
  gl.disableVertexAttribArray(pos);
  gl.disableVertexAttribArray(st);
  restore();
}

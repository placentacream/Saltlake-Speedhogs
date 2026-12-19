import { graphics } from '../state.js';

const $ = (id) => document.getElementById(id),
  canvas = $('game'),
  gl = canvas.getContext('webgl', { antialias: true, alpha: false });
if (!gl) {
  $('desc').textContent = 'This game needs WebGL-enabled graphics. Try opening it in a desktop browser.';
  throw Error('WebGL unavailable');
}
const VS =
  'precision highp float;attribute vec2 riderUV;varying vec2 gearUV;attribute vec3 aPosition;attribute vec3 aNormal;attribute mat4 partMatrix;uniform bool useParts;uniform mat4 modelSingle,uVP,uLightVP;uniform vec3 uEye;varying vec3 vN,vWorld;varying vec4 vLight;varying float vDist;void main(){gearUV=riderUV;mat4 uModel=useParts?partMatrix:modelSingle;vec4 world=uModel*vec4(aPosition,1.0);gl_Position=uVP*world;vec3 X=uModel[0].xyz,Y=uModel[1].xyz,Z=uModel[2].xyz;vN=X/max(dot(X,X),0.00001)*aNormal.x+Y/max(dot(Y,Y),0.00001)*aNormal.y+Z/max(dot(Z,Z),0.00001)*aNormal.z;vWorld=world.xyz;vLight=uLightVP*world;vDist=length(world.xyz-uEye);}';
const FS =
  'precision highp float;varying vec2 gearUV;uniform sampler2D gear;uniform vec3 uEye,uColor;uniform vec4 uAO,uBikeFront,uBikeRear,uBikeBody;uniform sampler2D uShadowTex,uPaving,uAsphalt;uniform float uShadowEnabled,uMaterial;varying vec3 vN,vWorld;varying vec4 vLight;varying float vDist;float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}float valueNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),f.x),f.y);}float shade(float light){if(uShadowEnabled<0.5)return 1.0;vec3 q=vLight.xyz/vLight.w*.5+.5;if(q.x<.003||q.x>.997||q.y<.003||q.y>.997||q.z<0.0||q.z>1.0)return 1.0;float bias=.00095+.0012*(1.0-light);float result=0.0;for(int x=0;x<=1;x++){for(int y=0;y<=1;y++){vec2 packedDepth=texture2D(uShadowTex,q.xy+(vec2(float(x),float(y))-.5)/768.0).rg;float depth=packedDepth.x+packedDepth.y/255.0;result+=step(q.z-bias,depth);}}float border=min(min(q.x,1.-q.x),min(q.y,1.-q.y));return mix(1.,result/4.,smoothstep(.005,.14,border));}float contactAO(vec4 a,float radius,float strength){vec2 q=vWorld.xz-a.xz;float h=max(0.,a.w);float r=radius+h*.55;return strength*exp(-dot(q,q)/(r*r))*exp(-h*3.5)*(1.-smoothstep(.06,.32,abs(vWorld.y-a.y)));}void main(){if(uMaterial<-.5){gl_FragColor=vec4(uColor,1.);return;}vec3 n=normalize(vN),sun=normalize(vec3(-.58,.80,.40));float l=max(dot(n,sun),0.0);vec3 c=uColor;vec2 p=vWorld.xz;if(uMaterial>6.5){c=texture2D(gear,gearUV).rgb;}else if(uMaterial>5.5){ float x=abs(p.x),d=-p.y; float junction=floor(d/150.+.5); float offset=abs(d-junction*150.); bool crossRoad=junction>=1.&&junction<=25.&&offset<8.; float slab=texture2D(uPaving,vec2((x-6.22)/7.44,d/20.8)).r; float grain=texture2D(uAsphalt,p/16.).r; float dirt=texture2D(uAsphalt,p/95.).r; c=vec3(.22,.245,.273)*(.72+.35*grain+.21*dirt); if(crossRoad){ if(mod(junction,4.)>.5){ if(x<5.3&&abs(x-floor(x+.5))<.275&&abs(offset-6.5)<.825)c=vec3(.91,.91,.85); if(x>6.&&x<86.&&abs(offset-6.5)<.08)c=vec3(.88,.71,.3); } }else if(x<5.9){ if(abs(x-5.58)<.06)c=vec3(.9,.82,.63); if(abs(x-1.85)<.06&&abs(mod(d+6.,12.)-6.)<2.1)c=vec3(.88,.88,.8); }else if(p.x>=10.&&p.x<32.&&d>=1950.&&d<2100.){c=vec3(.635,.686,.714);}else if(x<30.5){ c=vec3(.98,1.,.965)*slab*(.82+.35*dirt); c*=1.-.18*smoothstep(9.65,11.35,x); c=mix(vec3(.69,.68,.61),c,smoothstep(6.14,6.24,x)); }else c=vec3(.51,.55,.60); }else if(uMaterial>4.5){float x=abs(p.x)-5.9;float slab=texture2D(uPaving,vec2((x-.32)/7.44,p.y/20.8)).r;c=vec3(.98,1.,.965)*slab*(.86+.23*valueNoise(p*.72));c*=1.-.18*smoothstep(3.75,5.45,x);c=mix(vec3(.69,.68,.61),c,smoothstep(.24,.34,x));}else if(uMaterial>2.5){vec2 q=vec2(vWorld.x+vWorld.z*.63,vWorld.y+vWorld.z*.29);float grain=hash(floor(q*19.0));float mottling=valueNoise(q*1.8);float strata=sin(q.y*3.4+valueNoise(q*.55)*4.0);c*=.73+.24*mottling+.16*grain+.09*strata;}else if(uMaterial>.5){float grain=texture2D(uAsphalt,p/16.).r;float medium=valueNoise(p*4.2);float coarse=valueNoise(p*.34);float patch=smoothstep(.64,.82,valueNoise(p*.16));float cracks=1.0-smoothstep(.012,.043,abs(sin(p.y*.82+sin(p.x*2.0)*.53+sin(p.y*.29)*2.4)));cracks*=step(.56,valueNoise(p*.38));if(uMaterial<1.5)c*=.82+.20*medium+.16*grain+.10*coarse-.19*patch-.28*cracks;else c*=.78+.25*medium+.13*grain+.12*coarse;}float occ=0.;if(uAO.w>.5){if(uMaterial>5.5&&uMaterial<6.5){float ax=abs(p.x);float t=mod(-p.y,150.);float gap=max(0.,max(9.-t,t-141.));if(p.x>0.&&-p.y>=1950.&&-p.y<2100.)gap=20.;float wall=length(vec2(max(11.5-ax,0.),gap));occ=.34*(1.-smoothstep(0.,2.7,wall));vec2 delta=p-uAO.xy;occ+=.47*uAO.z*(1.-smoothstep(.08,1.24,dot(delta,delta)));}else if(abs(n.y)<.75){occ=.34*(1.-smoothstep(0.,1.35,vWorld.y));if(abs(p.x)>11.3&&abs(p.x)<30.6&&vWorld.y>4.9){float seam=abs(mod(vWorld.y-6.+1.85,3.7)-1.85);occ+=.21*(1.-smoothstep(.22,.66,seam))*(1.-smoothstep(65.,150.,vDist));}}}if((uMaterial>.5&&uMaterial<2.5)||(uMaterial>4.5&&uMaterial<6.5)){occ+=smoothstep(.55,.9,abs(n.y))*(contactAO(uBikeFront,.23,.42)+contactAO(uBikeRear,.23,.42)+contactAO(uBikeBody,.65,.24));}c*=1.-clamp(occ,0.,.65);float lit=shade(l);c*=.40+.60*l*(.33+.67*lit);c+=vec3(.018,.024,.032);float fog=smoothstep(115.0,305.0,length(vWorld-uEye));gl_FragColor=vec4(mix(c,vec3(.62,.77,.81),fog),1.0);}';
function shader(type, source) {
  let s = gl.createShader(type);
  gl.shaderSource(s, source);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s));
  return s;
}
const program = gl.createProgram();
gl.attachShader(program, shader(gl.VERTEX_SHADER, VS));
gl.attachShader(program, shader(gl.FRAGMENT_SHADER, FS));
gl.linkProgram(program);
if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
gl.useProgram(program);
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

try {
  let sp = gl.createProgram();
  gl.attachShader(
    sp,
    shader(
      gl.VERTEX_SHADER,
      'attribute vec3 aPosition;attribute mat4 partMatrix;uniform bool useParts;uniform mat4 uModel,uLightVP;void main(){mat4 m=useParts?partMatrix:uModel;gl_Position=uLightVP*m*vec4(aPosition,1.0);}'
    )
  );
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
  if (!gl.getProgramParameter(sp, gl.LINK_STATUS)) throw Error('Shadow shader link failed');
  let tex = gl.createTexture(),
    fb = gl.createFramebuffer(),
    depth = gl.createRenderbuffer(),
    size = 768;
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
      sm: gl.getUniformLocation(sp, 'uModel'),
      sl: gl.getUniformLocation(sp, 'uLightVP'),
      instanceFlag: gl.getUniformLocation(sp, 'useParts'),
    };
  else console.warn('Shadow framebuffer unavailable');
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
} catch (e) {
  console.warn('Shadows unavailable', e);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
}
function ortho(l, r, b, t, n, f) {
  return new Float32Array([
    2 / (r - l),
    0,
    0,
    0,
    0,
    2 / (t - b),
    0,
    0,
    0,
    0,
    -2 / (f - n),
    0,
    -(r + l) / (r - l),
    -(t + b) / (t - b),
    -(f + n) / (f - n),
    1,
  ]);
}

const riderUV = gl.getAttribLocation(program, 'riderUV');

export {
  $,
  an,
  ap,
  bikeAO,
  canvas,
  gl,
  ortho,
  program,
  riderUV,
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

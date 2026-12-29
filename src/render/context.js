import { graphics } from '../state.js';
const $ = (id) => document.getElementById(id),
  canvas = $('game'),
  gl = canvas.getContext('webgl', { antialias: false, alpha: false });
if (!gl) {
  $('desc').textContent = 'This game needs WebGL-enabled graphics. Try opening it in a desktop browser.';
  throw Error('WebGL unavailable');
}
const VS =
  'precision highp float;attribute vec2 riderUV;varying vec2 gearUV;attribute vec3 aPosition;attribute vec3 aNormal;attribute mat4 partMatrix;uniform bool useParts;uniform mat4 modelSingle,uVP,uLightVP;uniform vec3 uEye;varying vec3 vN,vWorld;varying vec4 vLight;varying float vDist,vFacadeY;void main(){gearUV=riderUV;mat4 uModel=useParts?partMatrix:modelSingle;vec4 world=uModel*vec4(aPosition,1.0);gl_Position=uVP*world;vec3 X=uModel[0].xyz,Y=uModel[1].xyz,Z=uModel[2].xyz;vN=X/max(dot(X,X),0.00001)*aNormal.x+Y/max(dot(Y,Y),0.00001)*aNormal.y+Z/max(dot(Z,Z),0.00001)*aNormal.z;vWorld=world.xyz;vFacadeY=world.y-uModel[3].y+.5*uModel[1].y;vLight=uLightVP*world;vDist=length(world.xyz-uEye);}';
const FS =
  'precision highp float;varying vec2 gearUV;uniform sampler2D gear;uniform vec4 uWildFog;uniform vec3 uWildTint;uniform vec3 uEye,uColor;uniform float uJungle,uCoastSky;uniform vec4 uAO,uBikeFront,uBikeRear,uBikeBody;uniform sampler2D uShadowTex,uPaving,uAsphalt;uniform float uShadowEnabled,uMaterial;varying vec3 vN,vWorld;varying vec4 vLight;varying float vDist,vFacadeY;float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}float valueNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),f.x),f.y);}float shade(float light){if(uShadowEnabled<0.5)return 1.0;vec3 q=vLight.xyz/vLight.w*.5+.5;if(q.x<.003||q.x>.997||q.y<.003||q.y>.997||q.z<0.0||q.z>1.0)return 1.0;float bias=.00095+.0012*(1.0-light);float result=0.0;for(int x=0;x<=1;x++){for(int y=0;y<=1;y++){vec2 packedDepth=texture2D(uShadowTex,q.xy+(vec2(float(x),float(y))-.5)/768.0).rg;float depth=packedDepth.x+packedDepth.y/255.0;result+=step(q.z-bias,depth);}}float border=min(min(q.x,1.-q.x),min(q.y,1.-q.y));return mix(1.,result/4.,smoothstep(.005,.14,border));}float contactAO(vec4 a,float radius,float strength){vec2 q=vWorld.xz-a.xz;float h=max(0.,a.w);float r=radius+h*.55;return strength*exp(-dot(q,q)/(r*r))*exp(-h*3.5)*(1.-smoothstep(.06,.32,abs(vWorld.y-a.y)));}uniform vec4 cuts[48];uniform vec4 cutBounds;uniform int cutCount;void main(){float soot=0.;int countSites=cutCount<0?-cutCount:cutCount;if(countSites>0&&all(greaterThanEqual(vWorld.xz,cutBounds.xy))&&all(lessThanEqual(vWorld.xz,cutBounds.zw)))for(int j=0;j<24;j++){if(j>=countSites)break;vec4 b=cuts[2*j];vec4 floorData=cuts[2*j+1];vec3 diff=vWorld-b.xyz;float dist2=dot(diff.xz,diff.xz);if(dist2>b.w*b.w*6.25)continue;float a=atan(-diff.z,diff.x+.00001)+floorData.w,p=abs(floorData.z);float edge=.94+(floorData.z<0.?.44:1.)*(.19*sin(2.*a+p)+.128*cos(3.*a-2.*p)+.073*sin(7.*a+p)+.047*cos(13.*a+3.*p));float rubble=hash(floor(vWorld.xz*5.)+floor(vWorld.y*5.));if(cutCount>0&&((dist2<floorData.y*floorData.y*edge*edge*(1.49+.06*rubble)&&(b.w<0.||abs(vWorld.y-floorData.x)<3.))|| (b.w>0.&&diff.y*diff.y+dist2<b.w*b.w*(.85+.25*rubble+.11*sin(a*5.+p+diff.y*2.))&&vWorld.y>floorData.x+.18)))discard;float height=vWorld.y-floorData.x;float rGround=sqrt(dist2)/max(.01,floorData.y*edge);float rWall=length(diff)/abs(b.w);float ash=0.;if(floorData.y>.01&&abs(height)<3.&&rGround<1.84){float q=rGround+.13*(rubble-.5)+.09*sin(a*9.+p);ash=(1.-smoothstep(.89,1.67,q))*smoothstep(.24,.81,q);}if(b.w>0.&&height>.12&&rWall<1.7){float q=rWall+.15*(rubble-.5)+.07*sin(a*6.+diff.y*4.);ash=max(ash,(1.-smoothstep(.98,1.53,q))*smoothstep(.12,.7,height));}soot=max(soot,ash*(.68+.16*rubble));}if(uMaterial<-.5){gl_FragColor=vec4(uColor,1.);return;}vec3 n=normalize(vN),sun=normalize(vec3(-.58,.80,.40));float l=max(dot(n,sun),0.0);vec3 c=uColor;vec2 p=vWorld.xz;if(uMaterial>15.5){}else if(uMaterial>10.5){vec2 q=abs(n.y)>.55?p:vec2(abs(n.x)>.5?vWorld.z:vWorld.x,vWorld.y);float fade=1.-smoothstep(35.,100.,vDist);vec2 pix=floor(q*12.);float grain=hash(pix);float patch=hash(floor(pix/4.));if(uMaterial<11.5){c*=.85+.23*patch+.12*grain*fade;c=mix(c,c*vec3(.78,.91,.68),step(.72,patch)*.45);}else if(uMaterial<12.5){vec2 bark=floor(q*vec2(18.,3.));float ridge=hash(vec2(bark.x,floor(bark.y/5.)));c*=.76+.35*ridge+.13*hash(bark)*fade;}else if(uMaterial<13.5){c*=.82+.28*patch+.13*grain*fade;c=mix(c,c*vec3(1.10,1.08,.84),step(.72,patch)*.5);}else if(uMaterial<14.5){c*=.91+.13*patch+.07*grain*fade;}else{float ripple=hash(floor(q*vec2(1.5,8.)));c*=.92+.13*ripple+.06*patch;}}else if(uMaterial>9.5){vec2 q=vec2(abs(n.x)>.5?vWorld.z:vWorld.x,vWorld.y);vec2 pix=floor(q*18.);float grain=hash(pix);float blocks=hash(floor(pix/4.));float seam=step(.92,fract(q.y/.72));c*=.96+.045*grain+.045*blocks-.045*seam;}else if(uMaterial>8.5){vec2 q=vec2(abs(n.x)>.5?vWorld.z:vWorld.x,vFacadeY);float id=hash(vec2(floor(vWorld.z/30.),sign(vWorld.x)));float bay=2.4+floor(id*3.)*.45;vec2 cell=fract(vec2(q.x/bay,(q.y-4.)/3.7));float pane=step(.15,cell.x)*step(cell.x,.85)*step(.20,cell.y)*step(cell.y,.83)*step(4.,q.y);float grit=hash(floor(q*7.));c*=.97+.055*grit;float row=floor(q.y/.23);vec2 brick=vec2(q.x/.48+mod(row,2.)*.5,q.y/.23);vec2 joint=fract(brick);float mortar=1.-smoothstep(.025,.055,min(joint.x,1.-joint.x))*smoothstep(.035,.075,min(joint.y,1.-joint.y));float brickTone=hash(floor(brick));float masonry=step(.72,id)*(1.-pane)*(1.-smoothstep(25.,65.,vDist))*step(abs(n.y),.5);vec3 brickColor=c*vec3(1.08,.91,.84)*(.96+.08*brickTone);brickColor=mix(brickColor,c*.83,mortar*.65);c=mix(c,brickColor,masonry);float paneSeed=hash(floor(vec2(q.x/bay,(q.y-4.)/3.7))); vec3 warped=normalize(n+vec3((paneSeed-.5)*.12,(grit-.5)*.035,(paneSeed-.5)*.10));vec3 refl=reflect(normalize(vWorld-uEye),warped);float horizon=smoothstep(-.22,.32,refl.y);vec3 sky=mix(vec3(.19,.27,.30),vec3(.65,.81,.86),horizon);float silhouette=step(refl.y,.04+.22*hash(vec2(floor(refl.x*12.),floor(refl.z*12.))));sky=mix(sky,vec3(.15,.22,.26),silhouette*.65);float glint=pow(max(0.,dot(refl,normalize(vec3(-.58,.8,.4)))),12.);sky+=glint*.14;float litWindow=step(.88,hash(floor(vec2(q.x/bay,q.y/3.7))));sky=mix(sky,vec3(.83,.65,.38),litWindow*.7);sky=mix(sky,vec3(.24,.29,.30),.32+.25*paneSeed);sky*=.97+.06*grit;c=mix(c,sky,pane*(.62+.16*paneSeed));c*=1.-.22*step(.46,cell.x)*step(cell.x,.52)*pane;}else if(uMaterial>6.5){c=texture2D(gear,uMaterial>7.5?vec2(1.,.5)*(floor(gearUV*384.)+.5)/384.:gearUV).rgb;}else if(uMaterial>5.5){ float x=abs(p.x),d=-p.y; float junction=floor(d/150.+.5); float offset=abs(d-junction*150.); bool crossRoad=junction>=1.&&junction<=25.&&offset<8.; float slab=texture2D(uPaving,vec2((x-6.22)/7.44,d/20.8)).r; float grain=texture2D(uAsphalt,p/16.).r; float dirt=texture2D(uAsphalt,p/95.).r; c=vec3(.22,.245,.273)*(.72+.35*grain+.21*dirt); if(crossRoad){ if(mod(junction,4.)>.5){ if(x<5.3&&abs(x-floor(x+.5))<.275&&abs(offset-6.5)<.825)c=vec3(.91,.91,.85); if(x>6.&&x<86.&&abs(offset-6.5)<.08)c=vec3(.88,.71,.3); } }else if(x<5.9){ if(abs(x-5.58)<.06)c=vec3(.9,.82,.63); if(abs(x-1.85)<.06&&abs(mod(d+6.,12.)-6.)<2.1)c=vec3(.88,.88,.8); }else if(p.x>=10.&&p.x<32.&&d>=1950.&&d<2100.){c=vec3(.635,.686,.714);}else if(x<30.5){ c=vec3(.98,1.,.965)*slab*(.82+.35*dirt); c*=1.-.18*smoothstep(9.65,11.35,x); c=mix(vec3(.69,.68,.61),c,smoothstep(6.14,6.24,x)); }else c=vec3(.51,.55,.60); }else if(uMaterial>4.5){float x=abs(p.x)-5.9;float slab=texture2D(uPaving,vec2((x-.32)/7.44,p.y/20.8)).r;c=vec3(.98,1.,.965)*slab*(.86+.23*valueNoise(p*.72));c*=1.-.18*smoothstep(3.75,5.45,x);c=mix(vec3(.69,.68,.61),c,smoothstep(.24,.34,x));}else if(uMaterial>2.5){vec2 q=vec2(vWorld.x+vWorld.z*.63,vWorld.y+vWorld.z*.29);float grain=hash(floor(q*19.0));float mottling=valueNoise(q*1.8);float strata=sin(q.y*3.4+valueNoise(q*.55)*4.0);c*=.73+.24*mottling+.16*grain+.09*strata;}else if(uMaterial>.5){float grain=texture2D(uAsphalt,p/16.).r;float medium=valueNoise(p*4.2);float coarse=valueNoise(p*.34);float patch=smoothstep(.64,.82,valueNoise(p*.16));float cracks=1.0-smoothstep(.012,.043,abs(sin(p.y*.82+sin(p.x*2.0)*.53+sin(p.y*.29)*2.4)));cracks*=step(.56,valueNoise(p*.38));if(uMaterial<1.5)c*=.82+.20*medium+.16*grain+.10*coarse-.19*patch-.28*cracks;else c*=.78+.25*medium+.13*grain+.12*coarse;}float occ=0.;if(uAO.w>.5){if(uMaterial>5.5&&uMaterial<6.5){float ax=abs(p.x);float t=mod(-p.y,150.);float gap=max(0.,max(9.-t,t-141.));if(p.x>0.&&-p.y>=1950.&&-p.y<2100.)gap=20.;float wall=length(vec2(max(11.5-ax,0.),gap));occ=.34*(1.-smoothstep(0.,2.7,wall));vec2 delta=p-uAO.xy;occ+=.47*uAO.z*(1.-smoothstep(.08,1.24,dot(delta,delta)));}else if(abs(n.y)<.75){occ=.34*(1.-smoothstep(0.,1.35,vWorld.y));if(abs(p.x)>11.3&&abs(p.x)<30.6&&vWorld.y>4.9){float seam=abs(mod(vWorld.y-6.+1.85,3.7)-1.85);occ+=.21*(1.-smoothstep(.22,.66,seam))*(1.-smoothstep(65.,150.,vDist));}}}if((uMaterial>.5&&uMaterial<2.5)||(uMaterial>4.5&&uMaterial<6.5)){occ+=smoothstep(.55,.9,abs(n.y))*(contactAO(uBikeFront,.23,.42)+contactAO(uBikeRear,.23,.42)+contactAO(uBikeBody,.65,.24));}c*=1.-clamp(occ,0.,.65);float lit=shade(l);if(uMaterial>15.5){  vec3 view=normalize(uEye-vWorld);  vec3 refl=reflect(-view,n);  float fres=pow(1.-clamp(dot(n,view),0.,1.),3.);  float spec=max(dot(n,normalize(sun+view)),0.);  float sky=smoothstep(-.08,.42,refl.y);  float gloss=uMaterial>17.5?.85:uMaterial>16.5?.12:.55;  float wrap=clamp(.24+.76*dot(n,sun),0.,1.);  c*=.30+.22*(.5+.5*n.y)+.59*wrap*(.32+.68*lit);  c+=gloss*(vec3(.14,.19,.26)*sky*(.36+fres)+vec3(.16,.18,.2)*fres+lit*vec3(1.,.91,.72)*(.34*pow(spec,13.)+.75*pow(spec,65.)));  }else c*=.40+.60*l*(.33+.67*lit);c+=vec3(.018,.024,.032);if(uCoastSky>1.5){if(abs(uMaterial-14.25)<.01||abs(uMaterial-11.25)<.01){float bands=smoothstep(.28,.76,sin(vWorld.z*.31+vWorld.x*.52+vWorld.y*.39+sin(vWorld.z*.73))*.5+.5);float shore=1.-smoothstep(325.,475.,-vWorld.z);vec3 vergeLight=mix(vec3(.68,.87,.91),vec3(1.28,1.16,.82),bands*.85);if(uMaterial>14.)vergeLight=mix(vec3(1.19,1.1165,.8335),vergeLight,.12);c*=mix(vec3(1.),vergeLight,shore);}float canopy=smoothstep(440.,615.,-vWorld.z)*(1.-smoothstep(2635.,2810.,-vWorld.z));if(canopy>0.){vec2 sunP=vWorld.xz+vWorld.y*vec2(.48,-.31);vec2 grove=mat2(.8,.6,-.6,.8)*sunP;float gaps=.49*valueNoise(grove*.127)+.33*valueNoise(sunP*.437+17.3)+.18*valueNoise(mat2(.38,-.925,.925,.38)*sunP*1.43);float lightPatch=smoothstep(.39,.63,gaps);vec3 dapples=mix(vec3(.68,.87,.91),vec3(1.28,1.16,.82),lightPatch*.85);c=mix(c,c*dapples+vec3(.015,.04,.038)*uJungle,canopy);}}else c*=mix(vec3(1.0),vec3(.57,.68,.54),uJungle);if(soot>0.){vec3 unburnt=c;c=mix(c,vec3(.96,.99,1.04)*dot(c,vec3(.299,.587,.114)),smoothstep(0.,.28,soot));c=mix(c,vec3(.97,.99,1.03)*(.012+.26*dot(c,vec3(.299,.587,.114))),soot);c*=1.-.64*soot*soot;c=mix(unburnt,c,.56);}float fog=smoothstep(mix(115.0,18.0,uJungle),mix(305.0,135.0,uJungle),length(vWorld-uEye));if(uWildFog.w>0.){fog=smoothstep(uWildFog.w*.25,uWildFog.w,length(vWorld-uEye));gl_FragColor=vec4(mix(c*uWildTint,uWildFog.rgb,fog),1.);return;}gl_FragColor=vec4(mix(c,mix(mix(vec3(.62,.77,.81),vec3(.65,.57,.43),min(1.,uCoastSky)),(uCoastSky>1.5?vec3(.25,.46,.46):vec3(.29,.39,.32)),uJungle),fog),1.0);}';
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
  wildFog = gl.getUniformLocation(program, 'uWildFog'),
  wildTint = gl.getUniformLocation(program, 'uWildTint'),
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
  wildFog,
  wildTint,
};

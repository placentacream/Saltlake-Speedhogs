// The first six events use a different set of surface finishes. Share the
// geometry, instancing, particle and camera passes with the newer events.
import { link, noise } from './gfx.js';
export * from './gfx.js';

export const MATTE = 0,
  GLOW = 1,
  LAVA = 2,
  GLOSS = 3,
  TILE = 4,
  TURF = 5,
  CHEESE = 6,
  TOWER = 7,
  MIRROR = 8,
  LANE = 9;

let programs;
export function classicPrograms() {
 if (programs) return programs;
const solid = link(
  `precision highp float;
attribute vec3 pos,nrm;attribute mat4 inst;attribute vec4 paint;
uniform mat4 vp;varying vec3 vN,vW,vL;varying vec4 vC;
void main(){vec4 w=inst*vec4(pos,1.);vec3 X=inst[0].xyz,Y=inst[1].xyz,Z=inst[2].xyz;
vN=X/max(dot(X,X),1e-5)*nrm.x+Y/max(dot(Y,Y),1e-5)*nrm.y+Z/max(dot(Z,Z),1e-5)*nrm.z;
vW=w.xyz;vL=pos;vC=paint;gl_Position=vp*w;}`,
  `precision highp float;varying vec3 vN,vW,vL;varying vec4 vC;
uniform vec3 eye,sun,sunCol,ambient;uniform vec4 fog;uniform float time,pulse;${noise}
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
else o=c*(ambient+sunCol*lit)+c*.08*(.5+.5*n.y);
gl_FragColor=vec4(mix(o,fog.rgb,haze),1.);}`
);

const skyPass = link(
  `attribute vec2 pos;varying vec2 uv;void main(){uv=pos;gl_Position=vec4(pos,0.,1.);}`,
  `precision highp float;varying vec2 uv;uniform vec3 F,R,U,top,horizon,glow,glowDir;uniform vec2 scale;uniform float stars,time,kind,pulse;${noise}
void main(){vec3 r=normalize(F+R*uv.x*scale.x+U*uv.y*scale.y);float h=r.y;float a=atan(r.x,-r.z);
vec3 c=mix(horizon,top,smoothstep(0.,.55,h));float g=max(dot(r,normalize(glowDir)),0.);c+=glow*(pow(g,6.)*.55+pow(g,90.)*1.2);
if(stars>0.){vec2 s=vec2(a*70.,asin(clamp(h,-1.,1.))*70.);vec2 i=floor(s);float t=hash(i);vec2 f=fract(s)-.5;c+=stars*step(.93,t)*smoothstep(.22,.02,length(f))*(.6+.4*sin(time*3.+t*90.));}
if(kind==1.){vec2 q=r.xz/(max(h,0.)+.14);float m=fbm(q*1.3+vec2(time*.05,time*.03));c=mix(c,vec3(.09,.03,.04),smoothstep(.42,.75,m)*smoothstep(-.02,.25,h)*.85);c+=vec3(1.,.3,.05)*pow(1.-clamp(abs(h)*3.,0.,1.),3.)*.5;}
if(kind==2.){for(int i=0;i<6;i++){float j=float(i);float d=a-(j-2.5)*.42-.35*sin(time*(.7+j*.13)+j*2.);float w=.012+.03*h;c+=(.5+.5*cos(6.283*(vec3(0.,.33,.67)+j*.17+time*.08)))*smoothstep(w,0.,abs(d-h*sin(time*.9+j)))*step(0.,h)*(1.-h)*(.25+.5*pulse);}}
if(kind==3.){vec2 q=r.xz/(max(h,0.)+.16);float m=fbm(q*1.7+time*.012);c=mix(c,vec3(1.),smoothstep(.5,.74,m)*smoothstep(.02,.12,h)*(1.-smoothstep(.35,.6,h))*.85);}
gl_FragColor=vec4(c,1.);}`
);


  return programs = {solid,skyPass};
}

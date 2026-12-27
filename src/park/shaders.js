import { tabletop } from './layout.js';

// The same painted edges in both modes make the lip and landing readable.
// Use park-local metres so the marks never move relative to the surface.
const [, centre, width, run, , halfTop, , landing] = tabletop;
export const tabletopPaint = `
vec3 markTabletop(vec3 base,float x,float d){
  float edge=${width.toFixed(1)}-x;
  float lip=d-${(centre - halfTop).toFixed(1)};
  float slope=d-${(centre + halfTop).toFixed(1)};
  if(edge<0.||lip<-${run.toFixed(1)}||slope>${landing.toFixed(1)})return base;
  vec3 navy=vec3(.11,.16,.24);
  vec3 line=lip<0.?gold:vec3(.07,.86,.82);
  if(edge<.35)return paper;
  if(edge<2.3)return mix(navy,line,step(.5,fract((d+x*.74)/5.6)));
  if(edge<2.64)return navy;
  if(edge<2.93)return line;
  if(abs(lip)<.75)return gold;
  if(edge<5.4&&mod(lip,10.)<.58)return paper;
  if(lip< -6.&&x<4.5&&mod(lip+x*.52,14.)<1.)return gold;
  return mix(base,navy,.28);
}`;

// The park uses vertex colours, graphic lane paint and the racing renderer's
// shadow map. The camera can see the entire park from a single jump.
export const vertexSource = `
attribute vec3 position, normal;
attribute vec4 paint;
uniform mat4 vp, light;
uniform vec3 eye;
varying vec3 world, n;
varying vec4 tint, shadowPosition;
void main() {
  world=position;
  n=normal;
  tint=paint;
  shadowPosition=light*vec4(position,1.);
  bool sky=paint.a<-.5;
  gl_Position=vp*vec4(position+(sky?eye:vec3(0.)),1.);
  if(sky) gl_Position.z=gl_Position.w*.99999;
}`;

export const fragmentSource = `
precision highp float;
varying vec3 world, n;
varying vec4 tint, shadowPosition;
uniform vec3 eye, rider;
uniform vec4 ramp;
uniform float contact, enabled;
uniform sampler2D shadowTex;
const vec3 haze=vec3(1.,.783,.628);
const vec3 gold=vec3(1.,.736,.096);
const vec3 paper=vec3(1.,.953,.797);
const vec3 ink=vec3(.105,.124,.203);
const vec3 teal=vec3(.071,.782,.783);
const vec3 orange=vec3(1.,.269,.091);
${tabletopPaint}
float hash(vec2 p) {
  vec3 a=fract(p.xyx*vec3(.1031,.103,.0973));
  a+=dot(a,a.yzx+33.33);
  return fract((a.x+a.y)*a.z);
}
float noise(vec2 p){
  vec2 i=floor(p),f=fract(p);
  f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),
             mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.)),f.x),f.y);
}
vec3 skyColour(vec3 r) {
  float h=max(0.,r.y);
  vec3 c=mix(haze,vec3(.47,.739,.868),smoothstep(.0,.32,h));
  c=mix(c,vec3(.087,.34,.628),smoothstep(.24,1.,pow(h,.69)));
  vec3 sun=normalize(vec3(-.68,.42,-1.));
  float k=max(dot(r,sun),0.);
  vec2 p=r.xz/max(.015,h)*vec2(1.75,4.4);
  float mist=.64*noise(p)+.25*noise(p*2.6)+.11*noise(p*5.7);
  c=mix(c,vec3(1.,.928,.857),smoothstep(.54,.85,mist)*.76*smoothstep(.08,.34,h));
  c+=vec3(.46,.27,.12)*(pow(k,11.)+pow(k,120.));
  c=mix(c,vec3(1.,.98,.815),smoothstep(.9977,.9981,k));
  return c;
}
float occlusion(){
  if(enabled<.5)return 1.;
  vec3 q=shadowPosition.xyz/shadowPosition.w*.5+.5;
  if(q.z>=1.||q.z<=0.||min(q.x,q.y)<.005||max(q.x,q.y)>.995)return 1.;
  float lit=0.;
  for(int i=0;i<2;i++)for(int j=0;j<2;j++){
    vec2 s=texture2D(shadowTex,q.xy+(vec2(float(i),float(j))-.5)/768.).rg;
    lit+=step(q.z-.00082,s.r+s.g/255.);
  }
  return mix(1.,lit*.25,1.-smoothstep(.39,.495,max(abs(q.x-.5),abs(q.y-.5))));
}
float stripe(float v,float width,float aa){
  return 1.-smoothstep(width,width+aa,abs(v));
}
vec3 concrete(vec3 base, float dist){
  vec2 p=vec2(world.x,-world.z);
  float x=abs(p.x),d=p.y,aa=clamp(dist*.0015,.008,.35);
  float seam=min(abs(mod(x+4.,8.)-4.),abs(mod(d+4.,8.)-4.));
  vec3 c=base;
  float paint=0.;
  if(tint.a>3.5) {
    float r=length(tint.xy);
    c=vec3(.698,.686,.675);
    if(r<1.043)c=ink;
    if(r<.995)c=paper;
    if(r<.94)c=teal;
    if(r<.846)c=vec3(.10,.407,.578);
    if(r<.79)c=mix(vec3(.54,.721,.776),vec3(.297,.598,.707),smoothstep(.34,.79,r));
    if(abs(r-.42)<.008 || abs(r-.68)<.009)c=paper;
    if(r<.256) {
      vec2 q=tint.xy;
      c=r<.228?ink:gold;
      float z=q.x+.57*q.y;
      if(abs(q.y)<.165 && ((q.y<.018&&z>-.047&&z<.083)||(q.y>-.018&&z<.047&&z>-.083)))c=gold;
    }
  }else if(abs(world.y)<.02) {
    float line=abs(x-88.-20.*cos(d*.023));
    if(line<1.6)c=gold;
    if(line<.97)c=ink;
    if(line<.23 && fract(d/9.)<.5)c=paper;
  }
  // A painted acceleration lane with nested slashes running to the lip.
  if(d>-18. && d<=ramp.y+.01 && x<ramp.w+2.) {
    float u=clamp((d-ramp.x)/(ramp.y-ramp.x),0.,1.);
    float run=d+world.y*.61;
    float w=ramp.w-.75;
    c=mix(vec3(.184,.201,.279),vec3(.268,.304,.37),.5+.5*cos(x*1.66));
    if(x>w) c=orange;
    if(x>w+1.1)c=ink;
    if(x<w && x>w-2.4)c=mix(ink,gold,step(.5,fract((run+x*.75)/3.6)));
    if(x>w-3.7 && x<w-2.65)c=teal;
    if(x<w-4.2 && x>w-4.5)c=paper;
    float lane=5.+3.*u;
    if(x<lane) {
      c=mix(vec3(.152,.195,.284),vec3(.204,.278,.36),u);
      float a=mod(run+x*.62+3.,13.);
      if(d>1.5 && x<lane-.76){
        float arrow=max(stripe(a-4.5,1.02,aa),stripe(a-2.48,.37,aa));
        c=mix(c,mix(gold,vec3(1.,.45,.06),x/lane*.7),arrow);
        paint=arrow;
      }
      if(x>lane-.28)c=gold;
    }
    if(d>ramp.y-2.25)c=mix(paper,ink,mod(floor(p.x*.8)+floor((ramp.y-d)*.89),2.));
    if(abs(d+2.)<.95)c=mix(paper,ink,mod(floor(p.x)+floor(d+2.),2.));
    if(d<ramp.x && x>7.4 && x<10.7) c=mix(c,paper,step(.63,fract((x+d*.6)/2.4)));
  } else if(d>312.&&d<580.&&x<21. && abs(d-446.)>26.) {
    c=mix(base,vec3(.31,.348,.406),.83);
    if(x>18.) c=mix(ink,teal,step(.5,fract((d+x)/5.)));
    if(abs(x-17.)<.18 || (x<.24&&fract(d/11.)<.57))c=paper;
    if(mod(d-312.,25.)<.62&&x>11.)c=gold;
    float len=length(vec2(p.x,d-350.));
    if(len<14.)c=mix(orange,paper,step(.5,fract(len*.14)));
  }
  c=markTabletop(c,x,d);
  if(min(256.-x,min(752.-d,d+80.))<4.) c=mix(ink,orange,step(.5,fract((p.x+d)/7.)));
  float grain=hash(floor(p*22.))-.5;
  c+=grain*.054*(1.-smoothstep(32.,135.,dist));
  c+=.027*(noise(p*.74)-.5);
  c*=1.-.25*stripe(seam,.016,aa)*(1.-smoothstep(10.,80.,dist))*(1.-paint);
  return c;
}
uniform vec4 parkCuts[24];
uniform int parkCutCount;
bool excavated(vec2 worldXZ){
  for(int j=0;j<24;j++){
    if(j>=parkCutCount)break;
    vec4 cut=parkCuts[j];
    vec2 v=worldXZ-cut.xy;
    float d2=dot(v,v);
    if(d2>3.1*cut.z*cut.z)continue;
    float a=atan(-v.y,v.x+.00001),p=abs(cut.w);
    float edge=.94+(cut.w<0.?.44:1.)*(.19*sin(2.*a+p)+.128*cos(3.*a-2.*p)+.073*sin(7.*a+p)+.047*cos(13.*a+3.*p));
    if(d2<1.49*cut.z*cut.z*edge*edge)return true;
  }
  return false;
}
void main() {
  if(tint.a<-.5) { gl_FragColor=vec4(skyColour(normalize(world)),1.);return; }
  float dist=length(world-eye);
  vec3 lightDir=normalize(vec3(-.65,.9,.45));
  vec3 N=normalize(n);
  float diffuse=max(0.,dot(N,lightDir));
  vec3 colour=tint.rgb;
  bool ground=(tint.a>.5&&tint.a<1.5)||tint.a>3.5;
  if(ground&&excavated(world.xz))discard;
  if(ground)colour=concrete(colour,dist);
  if(tint.a>2.5&&!ground){
    colour*=.67+.38*diffuse;
    colour=mix(colour,haze,clamp((dist-120.)/1180.,.06,.88));
  } else if(tint.a<1.5||ground) {
    float sun=diffuse*occlusion();
    vec3 ambient=vec3(.47,.515,.637)+vec3(.039,.046,.05)*N.y;
    colour*=ambient+vec3(.746,.659,.51)*sun;
    if(ground){
      vec2 q=world.xz-rider.xz;
      colour*=1.-contact*.49*exp(-dot(q,q)*.78);
    }
  }
  colour=mix(colour,haze,.56*smoothstep(105.,760.,dist));
  gl_FragColor=vec4(colour,1.);
}`;

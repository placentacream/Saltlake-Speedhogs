import { tabletopPaint } from '../park/shaders.js';

// Local tile vertices plus a camera-relative origin keep paint lines stable
// at both ends of the island. Lighting is baked per face at mesh creation.
export const vertexSource = `
attribute vec3 position, normal;
attribute vec4 paint,instance;
uniform mat4 vp,light;
uniform vec3 eye,offset;
varying vec3 world,colour;
varying vec4 material,shadowPosition;
void main(){
  vec3 local=position*instance.w+instance.xyz+offset;
  world=local+eye;
  colour=normal;
  material=paint;
  shadowPosition=light*vec4(world,1.);
  gl_Position=vp*vec4(local,1.);
  if(paint.x< -1.5)gl_Position.z=gl_Position.w*.999995;
}`;

export const fragmentSource = `
precision highp float;
uniform vec3 eye,rider;
uniform float time,enabled,mood;
uniform sampler2D shadowTex;
uniform int count;
uniform vec4 cuts[12];
varying vec3 world,colour;
varying vec4 material,shadowPosition;
const vec3 dayHorizon=vec3(.998,.849,.705);
const vec3 sunsetHorizon=vec3(1.,.53,.31);
const vec3 nightHorizon=vec3(.13,.15,.28);
const vec3 paper=vec3(1.,.964,.85);
const vec3 gold=vec3(1.,.76,.15);
const vec3 cyan=vec3(.24,.97,.92);
${tabletopPaint}
vec3 curHorizon(){
  return mood<.5?dayHorizon:mood<1.5?sunsetHorizon:nightHorizon;
}
float hash(vec2 p){
  vec3 h=fract(p.xyx*vec3(.1031,.11369,.13787));
  h+=dot(h,h.yzx+19.19);
  return fract((h.x+h.y)*h.z);
}
float noise(vec2 p) {
  vec2 i=floor(p),f=fract(p);
  f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
}
vec3 sky(vec3 r){
  float h=max(0.,r.y);
  vec3 hor=curHorizon();
  vec3 mid=mood<.5?vec3(.415,.78,.957):mood<1.5?vec3(.78,.42,.47):vec3(.07,.11,.24);
  vec3 top=mood<.5?vec3(.035,.295,.675):mood<1.5?vec3(.19,.14,.38):vec3(.02,.03,.09);
  vec3 c=mix(hor,mid,smoothstep(.01,.235,h));
  c=mix(c,top,smoothstep(.16,.85,pow(h,.73)));
  vec3 sunDir=normalize(mood<1.5&&mood>=.5?vec3(-.55,.12,-1.):vec3(-.50,.32,-1.));
  float glow=max(0.,dot(r,sunDir));
  vec2 q=r.xz*vec2(1.55,3.67)/max(.026,h)+vec2(time*.006,0.);
  float cloud=.6*noise(q)+.26*noise(q*2.72)+.14*noise(q*5.1);
  vec3 cloudCol=mood<.5?vec3(.99,.98,.935):mood<1.5?vec3(1.,.77,.58):vec3(.16,.21,.34);
  c=mix(c,cloudCol,smoothstep(.49,.72,cloud)*.88*smoothstep(.03,.17,h));
  if(mood>=1.5){
    float st=hash(floor(r.xz/max(.08,h)*95.));
    c+=vec3(.92,.95,1.)*step(.993,st)*smoothstep(.12,.38,h);
    c+=vec3(.18,.24,.36)*pow(glow,18.);
    c=mix(c,vec3(.95,.97,1.),smoothstep(.9982,.9986,glow));
  }else{
    vec3 sunGlow=mood<.5?vec3(.45,.27,.07):vec3(.78,.34,.09);
    c+=sunGlow*(pow(glow,14.)+.75*pow(glow,95.));
    c=mix(c,mood<.5?vec3(1.,1.,.91):vec3(1.,.92,.72),smoothstep(.9976,.998,glow));
  }
  return c;
}
float shade(){
  if(enabled<.5)return 1.;
  vec3 q=shadowPosition.xyz/shadowPosition.w*.5+.5;
  if(q.z>=1.||q.z<=0.||min(q.x,q.y)<.005||max(q.x,q.y)>.995)return 1.;
  float lit=0.;
  for(int i=0;i<2;i++)for(int j=0;j<2;j++){
    vec2 s=texture2D(shadowTex,q.xy+(vec2(float(i),float(j))-.5)/768.).rg;
    lit+=step(q.z-.00145,s.r+s.g/255.);
  }
  return mix(.63,1.,lit*.25);
}
vec3 water(vec3 r,float dist){
  vec2 p=world.xz;
  float waves=noise(p*.014);
  vec3 deep=mood<.5?vec3(.03,.47,.66):mood<1.5?vec3(.08,.26,.46):vec3(.02,.08,.17);
  vec3 shallow=mood<.5?vec3(.025,.825,.807):mood<1.5?vec3(.24,.52,.62):vec3(.03,.2,.29);
  vec3 sea=mix(deep,shallow,waves);
  vec2 uv=p*vec2(.48,1.5);
  float a=noise(uv+vec2(time,-time*.74));
  float b=noise(uv*.33+vec2(0.,time*.69));
  float sun=pow(max(0.,dot(normalize(vec3(-.5,-.23,-1.)),r)),27.);
  vec3 spec=mood<.5?vec3(.22,.22,.17):mood<1.5?vec3(.55,.32,.14):vec3(.14,.26,.34);
  sea+=spec*smoothstep(.995,1.29,a+.57*b)*(1.+2.*sun);
  return mix(sea,curHorizon(),.33*smoothstep(-.57,.14,r.y)+.64*smoothstep(570.,1710.,dist));
}
vec3 ground(float kind,float dist) {
  vec3 c=colour;
  float across=abs(material.y);
  float along=material.z;
  float side=material.w-across;
  if(kind>1.5 && side>-.9){
    bool trail=kind>3.5&&kind<4.5;
    bool runway=kind>4.5&&kind<5.5;
    bool bridge=kind>2.5&&kind<3.5;
    float blend=smoothstep(-.87,-.1,side);
    vec3 asphalt=bridge?vec3(.265,.305,.37):vec3(.267,.3,.335);
    if(trail)asphalt=vec3(.76,.472,.272);
    if(runway)asphalt=vec3(.3,.32,.35);
    float grain=hash(floor(world.xz*21.));
    asphalt+=(grain-.5)*(.078-.057*smoothstep(14.,75.,dist));
    asphalt+=.038*(noise(world.xz*.16)-.5);
    float rub=abs(fract((across-.65)/3.6)-.5);
    if(kind<5.5)asphalt-=.058*smoothstep(.31,.5,rub)*(1.-smoothstep(10.,100.,dist));
    if(kind<5.5&&!trail){
      float dash=step(.56,fract(along*.093));
      float stripe=max(.072,.00095*dist);
      float centre=runway?1.-step(.27,across):1.-step(stripe,abs(across-.168));
      if(side>0.&&side<.6)asphalt=mix(asphalt,mod(floor(along*.29),2.)<1.?paper:vec3(.87,.295,.17),.99);
      if(side>.89&&side<1.15)asphalt=paper*.98;
      if(centre>.5&&kind<4.5)asphalt=gold;
      if(runway&&dash>.5&&centre>.5)asphalt=paper;
      if(abs(across-material.w*.475)<stripe&&dash>.5)asphalt=paper*.91;
      if(bridge&&side>0.&&side<.88)asphalt=vec3(.84,.83,.76);
      if(bridge&&fract(along/32.)<.011)asphalt*=.7;
    }
    if(material.w>1020.&&along>8.&&along<156.){
      vec3 mint=vec3(.05,.87,.82);
      if(across<16.){
        asphalt+=.045;
        if(across>14.)asphalt=mod(floor(along*.19),2.)<1.?gold:paper;
        else if(across>13.54)asphalt=mint;
        else if(across<6.&&mod(along+across*.47,16.)<1.7)asphalt=mint;
        if(along>152.)asphalt=mod(floor(across*.6)+floor(along*.6),2.)<1.?paper:vec3(.11,.18,.23);
      }else if(across<24.)asphalt=mix(vec3(.1,.23,.32),asphalt,(across-16.)/8.);
    }
    if(material.w>1020.)asphalt=markTabletop(asphalt,across,along);
    c=mix(c,asphalt,blend);
  }
  if(kind<1.5||side<0.){
    c*=.91+.12*noise(world.xz*.21)+.083*hash(floor(world.xz*4.));
    c=mix(paper,c,smoothstep(-96.,-95.,world.y));
  }
  if(world.x>=-952.&&world.x<=-904.&&abs(world.z+16.)<=16.){
    float plank=floor(world.x*2.5);
    float joint=fract(world.x*2.5);
    c=mix(vec3(.61,.357,.191),vec3(.84,.59,.35),hash(vec2(plank,0.)));
    c*=mix(.74,1.,smoothstep(.02,.085,joint));
    if(abs(world.z+16.)>15.45||world.x> -904.7)c=gold;
  }
  vec2 delta=world.xz-rider.xz;
  c*=1.-.53*max(0.,1.-length(delta)*.76)*clamp(1.-abs(rider.y-world.y)*.65,0.,1.);
  return c;
}
void main(){
  float k=material.x;
  vec3 ray=world-eye;
  float dist=length(ray);
  vec3 r=ray/dist;
  if(k< -1.5){gl_FragColor=vec4(sky(r),1.);return;}
  if(k< -.5){gl_FragColor=vec4(water(r,dist),1.);return;}
  vec3 c=colour;
  if(k>.5&&k<6.5){
    for(int i=0;i<12;i++){
      if(i>=count)break;
      if(distance(world.xz,cuts[i].xy)<cuts[i].z&&abs(world.y-cuts[i].w)<8.)discard;
    }
    c=ground(k,dist);
  }else if(k>6.5&&k<7.5){
    vec2 uv=material.yz;
    vec2 f=fract(uv);
    float window=step(.14,f.x)*step(.18,f.y)*step(f.y,.91);
    float rnd=hash(floor(uv));
    vec3 glass=mix(vec3(.13,.245,.37),vec3(.416,.65,.735),rnd);
    if(mood>=1.5&&rnd>.42){
      glass=mix(vec3(1.,.78,.32),vec3(.28,.95,.96),step(.82,rnd));
      c=mix(c*vec3(.38,.43,.58),glass,window);
    }else if(mood>=.5&&rnd>.68){
      glass=vec3(1.,.74,.36);
      c=mix(c,glass,window*.92);
    }else{
      c=mix(c,glass,window*.9);
    }
  }else if(k>7.5&&k<8.5){
    vec2 uv=material.yz;
    float check=mod(floor(uv.x)+floor(uv.y),2.);
    c=mix(vec3(.069,.1,.19),paper,check);
  }else if(k>8.5&&k<9.5){
    vec2 uv=material.yz;
    c=mix(c,paper,step(.49,fract(uv.x-.61*abs(uv.y-.5))));
  }else if(k>9.5&&k<10.5){
    c=mix(c,paper,.42+.3*sin(time*3.));
  }
  if(k>10.5){
    // Break the wake into streaks in local coordinates. Holes show the
    // actual moving water below and thin out towards the stern trail.
    vec2 uv=material.yz;
    float n=noise(uv*vec2(9.,30.)-vec2(0.,time*10.));
    float streak=noise(uv*vec2(16.,8.)-vec2(time*.31,time*4.));
    float foam=n*.61+streak*.39-abs(uv.x-.5)*.71-.47*uv.y;
    if(foam<.015)discard;
    c=mix(vec3(.23,.84,.87),c,smoothstep(.0,.42,foam));
  }
  if(dist<145.&&k<9.5)c*=shade();
  if(k<9.5){
    if(mood>=1.5){
      float head=smoothstep(52.,6.,length(world.xz-rider.xz));
      c*=mix(vec3(.36,.42,.58),vec3(.88,.9,.96),head*.65);
    }else if(mood>=.5){
      c*=vec3(1.06,.92,.82);
    }
  }
  vec3 hor=curHorizon();
  vec3 haze=mix(mood<.5?vec3(.647,.755,.87):mood<1.5?vec3(.85,.54,.44):vec3(.09,.13,.25),hor,.42);
  c=mix(c,haze,.85*smoothstep(53.,1700.,dist));
  c=mix(c,hor,smoothstep(1420.,1890.,dist));
  gl_FragColor=vec4(c,1.);
}`;

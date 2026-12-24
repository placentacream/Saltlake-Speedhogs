export const VS = `
precision highp float;
attribute vec2 riderUV;
varying vec2 gearUV;
attribute vec3 aPosition;
attribute vec3 aNormal;
attribute mat4 partMatrix;
uniform bool useParts;
uniform mat4 modelSingle,uVP,uLightVP;
uniform vec3 uEye;
varying vec3 vN,vWorld;
varying vec4 vLight;
varying float vDist,vFacadeY;
void main(){
  gearUV=riderUV;
  mat4 uModel=useParts?partMatrix:modelSingle;
  vec4 world=uModel*vec4(aPosition,1.0);
  gl_Position=uVP*world;
  vec3 X=uModel[0].xyz,Y=uModel[1].xyz,Z=uModel[2].xyz;
  vN=X/max(dot(X,X),0.00001)*aNormal.x+Y/max(dot(Y,Y),0.00001)*aNormal.y+Z/max(dot(Z,Z),0.00001)*aNormal.z;
  vWorld=world.xyz;
  vFacadeY=world.y-uModel[3].y+.5*uModel[1].y;
  vLight=uLightVP*world;
  vDist=length(world.xyz-uEye);
}
`;

// One sky for the backdrop, the fog and every reflection.
export const SKY = `
uniform vec3 uZenith,uHorizon,uGlow,uGlowColor;
vec3 skyBase(vec3 r){
  float h=max(r.y,0.);
  vec3 c=mix(uHorizon,uZenith,1.-exp(-h*4.2));
  float s=max(dot(r,uGlow),0.);
  c+=uGlowColor*(.55*pow(s,5.)+.55*pow(s,40.))*(.55+.45*exp(-h*3.));
  return c;
}
`;

export const FS = `
precision highp float;
varying vec2 gearUV;
uniform sampler2D gear;
uniform vec3 uEye,uColor;
uniform float uJungle,uCoastSky;
uniform vec4 uAO,uBikeFront,uBikeRear,uBikeBody;
uniform sampler2D uShadowTex,uPaving,uAsphalt;
uniform float uShadowEnabled,uMaterial;
uniform vec3 uSun,uSunColor,uSkyLight,uGroundLight,uLampAim;
uniform vec2 uFog;
uniform vec4 uLamp;
uniform float uWet,uNight,uEmit,uTime,uCity,uShadowSize,uGroundY;
uniform sampler2D uSigns;
${SKY}varying vec3 vN,vWorld;
varying vec4 vLight;
varying float vDist,vFacadeY;
float hash(vec2 p){
  return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);
}
float valueNoise(vec2 p){
  vec2 i=floor(p),f=fract(p);
  f=f*f*(3.0-2.0*f);
  return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),f.x),f.y);
}
float shade(float light){
  if(uShadowEnabled<0.5)return 1.0;
  vec3 q=vLight.xyz/vLight.w*.5+.5;
  if(q.x<.003||q.x>.997||q.y<.003||q.y>.997||q.z<0.0||q.z>1.0)return 1.0;
  float bias=.00095+.0012*(1.0-light);
  float result=0.0;
  for(int x=-1;x<=1;x++){
    for(int y=-1;y<=1;y++){
      vec2 packedDepth=texture2D(uShadowTex,q.xy+vec2(float(x),float(y))*.85/uShadowSize).rg;
      float depth=packedDepth.x+packedDepth.y/255.0;
      result+=step(q.z-bias,depth);
    }
  }
  float border=min(min(q.x,1.-q.x),min(q.y,1.-q.y));
  return mix(1.,result/9.,smoothstep(.005,.14,border));
}
float contactAO(vec4 a,float radius,float strength){
  vec2 q=vWorld.xz-a.xz;
  float h=max(0.,a.w);
  float r=radius+h*.55;
  return strength*exp(-dot(q,q)/(r*r))*exp(-h*3.5)*(1.-smoothstep(.06,.32,abs(vWorld.y-a.y)));
}
vec3 hue(float h){
  return clamp(abs(fract(h+vec3(0.,.667,.333))*6.-3.)-1.,0.,1.);
}
// The city after dark: lit windows and LED strips on the face of a tower.
// The wet road reflects this same pattern.
vec3 cityLights(float z,float y,float side){
  float id=hash(vec2(floor(z/30.),side));
  float bay=2.4+floor(id*3.)*.45;
  vec2 q=vec2(z/bay,(y-4.)/3.7);
  vec2 cell=fract(q),at=floor(q);
  float seed=hash(at+side*7.);
  float pane=smoothstep(.12,.18,cell.x)*smoothstep(.88,.82,cell.x)*smoothstep(.17,.23,cell.y)*smoothstep(.86,.80,cell.y)*step(4.,y);
  vec3 tone=mix(vec3(1.,.72,.40),vec3(.52,.78,1.),step(.66,hash(at.yx+3.)));
  tone=mix(tone,vec3(1.,.36,.74),step(.93,hash(at+9.)));
  vec3 c=tone*pane*step(.56,seed)*(.28+.62*hash(at+21.));
  // Tubes run along every fourth floor and up the corner of the building.
  float strip=exp(-abs(mod(y-4.9+7.4,14.8)-7.4)*5.5)*step(4.,y)*step(.35,id);
  float corner=exp(-abs(mod(z,30.)-3.4)*4.)*step(4.,y)*step(.5,hash(vec2(id,2.)));
  c+=(hue(id*7.3)*.8+.12)*(strip*1.2+corner);
  // Shopfronts spill light at street level.
  c+=(hue(id*3.1+.4)*.4+vec3(.6,.42,.26))*smoothstep(.5,.9,y)*smoothstep(3.5,2.9,y)*step(.18,fract(z/5.))*.55;
  return c;
}
float hexGrid(vec2 p){
  vec2 s=vec2(1.,1.732);
  vec4 h=vec4(mod(p,s),mod(p+s*.5,s))-s.xyxy*.5;
  vec2 g=dot(h.xy,h.xy)<dot(h.zw,h.zw)?h.xy:h.zw;
  g=abs(g);
  return .5-max(dot(g,s*.5),g.x);
}
uniform vec4 cuts[48];
uniform int cutCount;
void main(){
  float soot=0.;
  int countSites=cutCount<0?-cutCount:cutCount;
  for(int j=0;j<24;j++){
    if(j>=countSites)break;
    vec4 b=cuts[2*j];
    vec4 floorData=cuts[2*j+1];
    vec3 diff=vWorld-b.xyz;
    float dist2=dot(diff.xz,diff.xz);
    if(dist2>b.w*b.w*6.25)continue;
    float a=atan(-diff.z,diff.x+.00001)+floorData.w,p=abs(floorData.z);
    float edge=.94+(floorData.z<0.?.44:1.)*(.19*sin(2.*a+p)+.128*cos(3.*a-2.*p)+.073*sin(7.*a+p)+.047*cos(13.*a+3.*p));
    float rubble=hash(floor(vWorld.xz*5.)+floor(vWorld.y*5.));
    if(cutCount>0&&((dist2<floorData.y*floorData.y*edge*edge*(1.49+.06*rubble)&&(b.w<0.||abs(vWorld.y-floorData.x)<3.))|| (b.w>0.&&diff.y*diff.y+dist2<b.w*b.w*(.85+.25*rubble+.11*sin(a*5.+p+diff.y*2.))&&vWorld.y>floorData.x+.18)))discard;
    float height=vWorld.y-floorData.x;
    float rGround=sqrt(dist2)/max(.01,floorData.y*edge);
    float rWall=length(diff)/abs(b.w);
    float ash=0.;
    if(floorData.y>.01&&abs(height)<3.&&rGround<1.84){
      float q=rGround+.13*(rubble-.5)+.09*sin(a*9.+p);
      ash=(1.-smoothstep(.89,1.67,q))*smoothstep(.24,.81,q);
    }
    if(b.w>0.&&height>.12&&rWall<1.7){
      float q=rWall+.15*(rubble-.5)+.07*sin(a*6.+diff.y*4.);
      ash=max(ash,(1.-smoothstep(.98,1.53,q))*smoothstep(.12,.7,height));
    }
    soot=max(soot,ash*(.68+.16*rubble));
  }
  if(uMaterial<-.5){
    gl_FragColor=vec4(uColor*uEmit,1.);
    return;
  }
  vec3 n=normalize(vN),sun=uSun;
  vec3 view=normalize(uEye-vWorld);
  vec3 glow=vec3(0.);
  float gloss=0.,wetness=0.;
  float l=max(dot(n,sun),0.0);
  vec3 c=uColor;
  vec2 p=vWorld.xz;
  if(uMaterial>28.5){
    c=texture2D(uSigns,gearUV).rgb;
    glow=c*c*1.15;
    c*=.3;
  }else if(uMaterial>27.5){
    c=texture2D(uSigns,gearUV).rgb;
    glow=c*uNight*.7;
  }else if(uMaterial>26.5){
    glow=uColor;
    c*=.2;
  }else if(uMaterial>25.5){
    // Leaves and needles let some of the light through.
    float leaf=hash(floor(vec2(vWorld.x+vWorld.z*.7,vWorld.y)*9.));
    float clump=valueNoise(vec2(vWorld.x+vWorld.z,vWorld.y*1.7)*1.6);
    c*=.66+.3*clump+.28*leaf;
    n=normalize(mix(n,vec3(0.,1.,0.),.22));
  }else if(uMaterial>24.5){
    // Standing water.
    vec2 w=p*.35+uTime*vec2(.11,.23);
    n=normalize(vec3((valueNoise(w*2.3)-.5)*.045,1.,(valueNoise(w*2.3+31.)-.5)*.045));
    wetness=1.;
  }else if(uMaterial>23.5){
    // Basalt, with embers in the deepest cracks.
    vec2 q=abs(n.y)>.6?p:vec2(vWorld.x+vWorld.z,vWorld.y);
    float grain=valueNoise(q*3.1)*.6+valueNoise(q*9.)*.4;
    float seam=abs(valueNoise(q*.34)-valueNoise(q*.34+17.));
    c*=.56+.66*grain;
    float ember=smoothstep(.035,.0,seam)*smoothstep(.5,.72,valueNoise(q*.12+5.));
    glow+=vec3(1.,.24,.03)*ember*(.6+.4*sin(uTime*1.4+q.x))*(1.-smoothstep(80.,200.,vDist));
    gloss=.25;
  }else if(uMaterial>22.5){
    // Lava: dark plates drifting on a bright melt.
    vec2 q=p*.21;
    q+=.7*vec2(valueNoise(q*1.3+uTime*.05),valueNoise(q*1.3+9.-uTime*.04));
    q.y+=uTime*.055;
    float a=valueNoise(q*2.),b=valueNoise(q*2.+vec2(13.,7.));
    float crack=1.-smoothstep(.02,.26,abs(a-b));
    float heat=clamp(crack*1.05+.42*smoothstep(.55,.95,valueNoise(q*.8+uTime*.03)),0.,1.);
    c=vec3(.085,.045,.05)*(.6+.8*valueNoise(p*3.));
    glow=mix(vec3(.55,.045,.0),mix(vec3(1.25,.30,.02),vec3(1.5,1.02,.36),smoothstep(.62,1.,heat)),smoothstep(.05,.62,heat))*smoothstep(.02,.4,heat);
  }else if(uMaterial>21.5){
    // Sandstone in tilted beds, streaked with desert varnish.
    float bed=vWorld.y+.09*vWorld.x+1.1*valueNoise(vWorld.xz*.055);
    float layer=valueNoise(vec2(bed*1.15,3.));
    float thin=valueNoise(vec2(bed*5.2,vWorld.x*.03+vWorld.z*.03));
    vec2 q=abs(n.y)>.6?p:vec2(vWorld.x+vWorld.z,vWorld.y);
    c*=.70+.42*layer+.17*thin+.10*(hash(floor(q*14.))-.5)*(1.-smoothstep(20.,70.,vDist));
    c=mix(c,vec3(.94,.74,.55)*c*1.5,smoothstep(.68,.84,layer)*.55);
    float varnish=smoothstep(.55,.86,valueNoise(vec2((vWorld.x+vWorld.z)*.55,vWorld.y*.05)))*step(abs(n.y),.55);
    c*=1.-.32*varnish;
    if(n.y>.75){
      float ripple=sin(p.x*1.9+p.y*.8+2.4*valueNoise(p*.23))*.5+.5;
      c=mix(c,uColor*(.86+.13*ripple+.11*valueNoise(p*1.7)),.82);
    }
  }else if(uMaterial>20.5){
    // Snow. Drifts read as soft blue hollows, with glints close to the camera.
    float drift=valueNoise(p*.16)*.6+valueNoise(p*.55)*.4;
    c=mix(c*vec3(.77,.86,1.),c*1.05,smoothstep(.25,.75,drift));
    float glint=step(.9955,hash(floor(p*17.)+floor(vWorld.y*9.)))*(1.-smoothstep(6.,34.,vDist));
    glow+=vec3(.8,.9,1.)*glint*.7;
    if(abs(n.y)<.45)c*=vec3(.74,.84,.98);
  }else if(uMaterial>19.5){
    // Salt crust: polygons with raised rims, then a skin of water further out.
    vec2 q=p/1.7+vec2(valueNoise(p*.42),valueNoise(p*.42+11.))*.55;
    float rim=hexGrid(q);
    float close=1.-smoothstep(35.,140.,vDist);
    c*=.90+.09*valueNoise(p*.9)+.06*valueNoise(p*7.)*close;
    c*=1.-.1*(1.-smoothstep(.02,.09,rim))*close;
    c+=.06*(1.-smoothstep(.0,.03,rim))*close;
    float pool=smoothstep(.4,.6,valueNoise(p*.021+3.)+.25*valueNoise(p*.09))*smoothstep(.09,.2,abs(gearUV.x));
    wetness=pool*.94;
    n=normalize(mix(n,vec3((valueNoise(p*2.3)-.5)*.02,1.,(valueNoise(p*2.3+7.)-.5)*.02),pool));
    c=mix(c,c*vec3(.72,.77,.88),pool);
  }else if(uMaterial>15.5){
  }else if(uMaterial>10.5){
    vec2 q=abs(n.y)>.55?p:vec2(abs(n.x)>.5?vWorld.z:vWorld.x,vWorld.y);
    float fade=1.-smoothstep(35.,100.,vDist);
    vec2 pix=floor(q*12.);
    float grain=hash(pix);
    float patch=hash(floor(pix/4.));
    if(uMaterial<11.5){
      c*=.85+.23*patch+.12*grain*fade;
      c=mix(c,c*vec3(.78,.91,.68),step(.72,patch)*.45);
    }else if(uMaterial<12.5){
      vec2 bark=floor(q*vec2(18.,3.));
      float ridge=hash(vec2(bark.x,floor(bark.y/5.)));
      c*=.76+.35*ridge+.13*hash(bark)*fade;
    }else if(uMaterial<13.5){
      c*=.82+.28*patch+.13*grain*fade;
      c=mix(c,c*vec3(1.10,1.08,.84),step(.72,patch)*.5);
    }else if(uMaterial<14.5){
      c*=.91+.13*patch+.07*grain*fade;
    }else{
      float ripple=hash(floor(q*vec2(1.5,8.)));
      c*=.92+.13*ripple+.06*patch;
    }
  }else if(uMaterial>9.5){
    vec2 q=vec2(abs(n.x)>.5?vWorld.z:vWorld.x,vWorld.y);
    vec2 pix=floor(q*18.);
    float grain=hash(pix);
    float blocks=hash(floor(pix/4.));
    float seam=step(.92,fract(q.y/.72));
    c*=.96+.045*grain+.045*blocks-.045*seam;
  }else if(uMaterial>8.5){
    vec2 q=vec2(abs(n.x)>.5?vWorld.z:vWorld.x,vFacadeY);
    float id=hash(vec2(floor(vWorld.z/30.),sign(vWorld.x)));
    float bay=2.4+floor(id*3.)*.45;
    vec2 cell=fract(vec2(q.x/bay,(q.y-4.)/3.7));
    float pane=step(.15,cell.x)*step(cell.x,.85)*step(.20,cell.y)*step(cell.y,.83)*step(4.,q.y);
    float grit=hash(floor(q*7.));
    c*=.97+.055*grit;
    float row=floor(q.y/.23);
    vec2 brick=vec2(q.x/.48+mod(row,2.)*.5,q.y/.23);
    vec2 joint=fract(brick);
    float mortar=1.-smoothstep(.025,.055,min(joint.x,1.-joint.x))*smoothstep(.035,.075,min(joint.y,1.-joint.y));
    float brickTone=hash(floor(brick));
    float masonry=step(.72,id)*(1.-pane)*(1.-smoothstep(25.,65.,vDist))*step(abs(n.y),.5);
    vec3 brickColor=c*vec3(1.08,.91,.84)*(.96+.08*brickTone);
    brickColor=mix(brickColor,c*.83,mortar*.65);
    c=mix(c,brickColor,masonry);
    float paneSeed=hash(floor(vec2(q.x/bay,(q.y-4.)/3.7)));
    vec3 warped=normalize(n+vec3((paneSeed-.5)*.12,(grit-.5)*.035,(paneSeed-.5)*.10));
    vec3 refl=reflect(-view,warped);
    float horizon=smoothstep(-.22,.32,refl.y);
    vec3 sky=mix(uHorizon*.32,skyBase(vec3(refl.x,abs(refl.y),refl.z)),horizon);
    float silhouette=step(refl.y,.04+.22*hash(vec2(floor(refl.x*12.),floor(refl.z*12.))));
    sky=mix(sky,uHorizon*.24,silhouette*.65);
    float glint=pow(max(0.,dot(refl,sun)),12.)*(1.-uNight);
    sky+=glint*.14;
    float litWindow=step(.88,hash(floor(vec2(q.x/bay,q.y/3.7))));
    sky=mix(sky,vec3(.83,.65,.38),litWindow*.7);
    sky=mix(sky,vec3(.20,.25,.29),(.26+.2*paneSeed)*(1.-.6*uNight));
    sky*=.97+.06*grit;
    c=mix(c,sky,pane*(.62+.16*paneSeed));
    c*=1.-.22*step(.46,cell.x)*step(cell.x,.52)*pane;
    if(uNight>.5&&abs(n.y)<.5)glow+=cityLights(vWorld.z,vFacadeY,sign(vWorld.x))*mix(1.,.3,step(.5,abs(n.z)));
  }else if(uMaterial>6.5){
    c=texture2D(gear,uMaterial>7.5?vec2(1.,.5)*(floor(gearUV*384.)+.5)/384.:gearUV).rgb;
  }else if(uMaterial>5.5){
    float x=abs(p.x),d=-p.y;
    float junction=floor(d/150.+.5);
    float offset=abs(d-junction*150.);
    bool crossRoad=junction>=1.&&junction<=25.&&offset<8.;
    float slab=texture2D(uPaving,vec2((x-6.22)/7.44,d/20.8)).r;
    float grain=texture2D(uAsphalt,p/16.).r;
    float dirt=texture2D(uAsphalt,p/95.).r;
    c=vec3(.22,.245,.273)*(.72+.35*grain+.21*dirt);
    if(crossRoad){
      if(mod(junction,4.)>.5){
        if(x<5.3&&abs(x-floor(x+.5))<.275&&abs(offset-6.5)<.825)c=vec3(.91,.91,.85);
        if(x>6.&&x<86.&&abs(offset-6.5)<.08)c=vec3(.88,.71,.3);
      }
    }else if(x<5.9){
      if(abs(x-5.58)<.06)c=vec3(.9,.82,.63);
      if(abs(x-1.85)<.06&&abs(mod(d+6.,12.)-6.)<2.1)c=vec3(.88,.88,.8);
    }else if(p.x>=10.&&p.x<32.&&d>=1950.&&d<2100.){
      c=vec3(.635,.686,.714);
    }else if(x<30.5){
      c=vec3(.98,1.,.965)*slab*(.82+.35*dirt);
      c*=1.-.18*smoothstep(9.65,11.35,x);
      c=mix(vec3(.69,.68,.61),c,smoothstep(6.14,6.24,x));
    }else c=vec3(.51,.55,.60);
  }else if(uMaterial>4.5){
    float x=abs(p.x)-5.9;
    float slab=texture2D(uPaving,vec2((x-.32)/7.44,p.y/20.8)).r;
    c=vec3(.98,1.,.965)*slab*(.86+.23*valueNoise(p*.72));
    c*=1.-.18*smoothstep(3.75,5.45,x);
    c=mix(vec3(.69,.68,.61),c,smoothstep(.24,.34,x));
  }else if(uMaterial>2.5){
    vec2 q=vec2(vWorld.x+vWorld.z*.63,vWorld.y+vWorld.z*.29);
    float grain=hash(floor(q*19.0));
    float mottling=valueNoise(q*1.8);
    float strata=sin(q.y*3.4+valueNoise(q*.55)*4.0);
    c*=.73+.24*mottling+.16*grain+.09*strata;
  }else if(uMaterial>.5){
    float grain=texture2D(uAsphalt,p/16.).r;
    float medium=valueNoise(p*4.2);
    float coarse=valueNoise(p*.34);
    float patch=smoothstep(.64,.82,valueNoise(p*.16));
    float cracks=1.0-smoothstep(.012,.043,abs(sin(p.y*.82+sin(p.x*2.0)*.53+sin(p.y*.29)*2.4)));
    cracks*=step(.56,valueNoise(p*.38));
    if(uMaterial<1.5)c*=.82+.20*medium+.16*grain+.10*coarse-.19*patch-.28*cracks;
    else c*=.78+.25*medium+.13*grain+.12*coarse;
  }
  float occ=0.;
  if(uAO.w>.5){
    if(uMaterial>5.5&&uMaterial<6.5){
      float ax=abs(p.x);
      float t=mod(-p.y,150.);
      float gap=max(0.,max(9.-t,t-141.));
      if(p.x>0.&&-p.y>=1950.&&-p.y<2100.)gap=20.;
      float wall=length(vec2(max(11.5-ax,0.),gap));
      occ=.34*(1.-smoothstep(0.,2.7,wall));
      vec2 delta=p-uAO.xy;
      occ+=.47*uAO.z*(1.-smoothstep(.08,1.24,dot(delta,delta)));
    }else if(abs(n.y)<.75){
      occ=.34*(1.-smoothstep(0.,1.35,vWorld.y));
      if(abs(p.x)>11.3&&abs(p.x)<30.6&&vWorld.y>4.9){
        float seam=abs(mod(vWorld.y-6.+1.85,3.7)-1.85);
        occ+=.21*(1.-smoothstep(.22,.66,seam))*(1.-smoothstep(65.,150.,vDist));
      }
    }
  }
  if((uMaterial>.5&&uMaterial<2.5)||(uMaterial>4.5&&uMaterial<6.5)){
    occ+=smoothstep(.55,.9,abs(n.y))*(contactAO(uBikeFront,.23,.42)+contactAO(uBikeRear,.23,.42)+contactAO(uBikeBody,.65,.24));
  }
  c*=1.-clamp(occ,0.,.65);
  float lit=shade(l);
  vec3 ambient=mix(uGroundLight,uSkyLight,.5+.5*n.y);
  // After dark a soft fill from the camera keeps the nearest riders readable.
  ambient+=vec3(.50,.50,.58)*uNight*max(dot(n,view),0.)/(1.+vDist*vDist*.007);
  vec3 refl=reflect(-view,n);
  bool asphalt=(uMaterial>.5&&uMaterial<1.5)||(uMaterial>5.5&&uMaterial<6.5);
  if(asphalt&&n.y>.7){
    gloss=.35*(1.-uNight);
    if(uWet>0.){
      float puddle=smoothstep(.42,.68,valueNoise(p*.13)*.85+valueNoise(p*.5)*.2);
      wetness=uWet*mix(.3,.85,puddle);
      vec2 w=p*1.7;
      float rough=mix(.055,.012,puddle);
      float drops=puddle*step(.92,hash(floor(p*2.6)+floor(uTime*5.)))*.05;
      refl=normalize(refl+vec3((valueNoise(w*3.+uTime)-.5)*rough+drops,0.,(valueNoise(w*3.+9.)-.5)*rough*7.));
      c*=mix(1.,.8,uWet);
    }
  }
  if(uMaterial>15.5&&uMaterial<19.5){
    float fres=pow(1.-clamp(dot(n,view),0.,1.),3.);
    float spec=max(dot(n,normalize(sun+view)),0.);
    float shine=uMaterial>18.5?.5:uMaterial>17.5?.95:uMaterial>16.5?.12:.7;
    float wrap=clamp(.24+.76*dot(n,sun),0.,1.);
    vec3 mirror=skyBase(vec3(refl.x,abs(refl.y),refl.z))*mix(.35,1.,smoothstep(-.12,.2,refl.y));
    if(uCity>.5&&uNight>.5){
      float reach=max(0.,(11.5-abs(vWorld.x))/max(.12,abs(refl.x)));
      mirror+=cityLights(vWorld.z+refl.z*reach,vWorld.y+refl.y*reach+2.,sign(refl.x))*.9;
    }
    c*=ambient*.86+uSunColor*wrap*(.24+.76*lit)*1.08;
    c+=shine*(mirror*(.11+.5*fres)+lit*uSunColor*(.42*pow(spec,13.)+1.35*pow(spec,80.)));
  }else{
    c*=ambient+uSunColor*l*lit*1.06;
    if(gloss>0.){
      float grazing=pow(1.-clamp(dot(n,view),0.,1.),4.);
      c+=gloss*grazing*(skyBase(refl)*.36+uGlowColor*pow(max(dot(refl,uGlow),0.),7.));
    }
  }
  // Pools of light from the street lamps, spaced every 30 m on both kerbs.
  if(uCity>.5&&uNight>.5&&vWorld.y<30.){
    float at=floor(vWorld.z/30.+.5)*30.;
    for(int k=0;k<2;k++){
      vec3 bulb=vec3(k==0?-4.4:4.4,uGroundY+5.4,at)-vWorld;
      float len=dot(bulb,bulb);
      vec3 dir=bulb/sqrt(len);
      glow+=uMaterial>8.5&&uMaterial<9.5?vec3(0.):vec3(1.,.70,.42)*.30*max(0.,.25+.75*dot(n,dir))/(1.+len*.05)*(.35+c);
    }
  }
  if(uLamp.w>0.){
    vec3 beam=vWorld-uLamp.xyz;
    float along=dot(beam,uLampAim),off=length(beam-uLampAim*along);
    float cone=exp(-pow(off/(.6+max(along,0.)*.2),2.))*smoothstep(.2,2.2,along)/(1.+along*along*.0022);
    c+=(c*1.5+.03)*cone*uLamp.w*vec3(1.,.93,.76)*max(.2,dot(n,-normalize(beam)))*1.5;
  }
  if(wetness>0.){
    float fres=.05+.95*pow(1.-clamp(dot(vec3(0.,1.,0.),view),0.,1.),4.);
    vec3 r=vec3(refl.x,abs(refl.y),refl.z);
    vec3 image=skyBase(r);
    if(uCity>.5){
      float reach=max(0.,(11.4-abs(vWorld.x))/max(.004,abs(r.x)));
      vec3 wall=vec3(vWorld.x,0.,vWorld.z)+r*reach;
      if(reach<260.&&wall.y<34.)image=mix(uHorizon*.35,image,smoothstep(60.,260.,reach))+cityLights(wall.z,wall.y,sign(r.x))*1.5*exp(-reach*.006);
    }
    c=mix(c,image,wetness*clamp(fres,0.,1.)*.9);
    c+=uSunColor*lit*.5*wetness*pow(max(dot(refl,sun),0.),90.);
    c+=uGlowColor*wetness*fres*pow(max(dot(refl,uGlow),0.),60.)*1.2;
  }
  if(uCoastSky>1.5){
    if(abs(uMaterial-14.25)<.01||abs(uMaterial-11.25)<.01){
      float bands=smoothstep(.28,.76,sin(vWorld.z*.31+vWorld.x*.52+vWorld.y*.39+sin(vWorld.z*.73))*.5+.5);
      float shore=1.-smoothstep(325.,475.,-vWorld.z);
      vec3 vergeLight=mix(vec3(.68,.87,.91),vec3(1.28,1.16,.82),bands*.85);
      if(uMaterial>14.)vergeLight=mix(vec3(1.19,1.1165,.8335),vergeLight,.12);
      c*=mix(vec3(1.),vergeLight,shore);
    }
    float canopy=smoothstep(440.,615.,-vWorld.z)*(1.-smoothstep(2635.,2810.,-vWorld.z));
    if(canopy>0.){
      vec2 sunP=vWorld.xz+vWorld.y*vec2(.48,-.31);
      vec2 grove=mat2(.8,.6,-.6,.8)*sunP;
      float gaps=.49*valueNoise(grove*.127)+.33*valueNoise(sunP*.437+17.3)+.18*valueNoise(mat2(.38,-.925,.925,.38)*sunP*1.43);
      float lightPatch=smoothstep(.39,.63,gaps);
      vec3 dapples=mix(vec3(.68,.87,.91),vec3(1.28,1.16,.82),lightPatch*.85);
      c=mix(c,c*dapples+vec3(.015,.04,.038)*uJungle,canopy);
    }
  }else c*=mix(vec3(1.0),vec3(.57,.68,.54),uJungle);
  if(soot>0.){
    vec3 unburnt=c;
    c=mix(c,vec3(.96,.99,1.04)*dot(c,vec3(.299,.587,.114)),smoothstep(0.,.28,soot));
    c=mix(c,vec3(.97,.99,1.03)*(.012+.26*dot(c,vec3(.299,.587,.114))),soot);
    c*=1.-.64*soot*soot;
    c=mix(unburnt,c,.56);
  }
  c+=glow*uEmit;
  float haze=smoothstep(mix(uFog.x,18.,uJungle),mix(uFog.y,135.,uJungle),length(vWorld-uEye));
  vec3 air=mix(skyBase(normalize(vec3(-view.x,max(.015,-view.y*.5),-view.z))),uCoastSky>1.5?vec3(.25,.46,.46):vec3(.29,.39,.32),uJungle);
  gl_FragColor=vec4(mix(c,air,haze*haze*(3.-2.*haze)*.5+haze*.5),1.);
}
`;

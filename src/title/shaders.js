// Shader colors use display space to keep the same palette as the 2D artwork.
export const modelVertex = `
attribute vec3 position,normal;
attribute vec4 coat;
attribute float joint;
uniform mat4 vp,model;
uniform float spin,turn;
varying vec3 N,P,local;
varying vec4 surface;
mat2 rot(float t){return mat2(cos(t),sin(t),-sin(t),cos(t));}
void main(){
 vec3 p=position,n=normal;
 if(abs(joint)==1.){
   vec2 axle=vec2(.348,.745*joint);
   p.yz=axle+rot(spin)*(p.yz-axle);
   n.yz=rot(spin)*n.yz;
 }else if(joint==2.){
   vec2 pivot=vec2(0.,.385);
   p.xz=pivot+rot(turn)*(p.xz-pivot);
   n.xz=rot(turn)*n.xz;
 }
 local=p;
 surface=coat;
 P=(model*vec4(p,1.)).xyz;
 N=mat3(model)*n;
 gl_Position=vp*vec4(P,1.);
}`;

export const modelFragment = `
precision highp float;
uniform vec3 eye,team;
varying vec3 N,P,local;
varying vec4 surface;
const vec3 hot=vec3(1.,.54,.18),sky=vec3(.55,.67,1.);
const vec3 key=vec3(-.71,.57,.41);
const vec3 sun=vec3(-.32,.24,-.917);
void main(){
 vec3 V=normalize(eye-P),n=normalize(N);
 if(dot(n,V)<0.)n=-n;
 vec3 r=reflect(-V,n);
 float h=r.y,f=surface.w;
 float rim=pow(1.-max(dot(V,n),0.),3.);
 vec3 albedo=surface.rgb;
 if(f>4.5)albedo*=team;
 float a=clamp(dot(key,n),0.,1.), b=clamp(dot(sun,n),0.,1.);
 float shade=.60+.40*smoothstep(.0,.5,local.y);
 vec3 lamp=vec3(.39,.37,.48)+sky*.16*n.y+vec3(.72,.61,.46)*a;
 lamp+=b*hot*.73;
 vec3 col=albedo*lamp;
 float edge=pow(max(0.,dot(r,sun)),8.);
 vec3 env=mix(vec3(.08,.07,.14),vec3(.99,.51,.18),smoothstep(-.02,.03,h));
 env=mix(env,vec3(.25,.32,.54),smoothstep(.035,.68,h));
 env+=vec3(.25,.3,.34)*smoothstep(.65,.85,h);
 env+=hot*(1.-smoothstep(.005,.06,abs(h-.12)))*.35;
 if (f>.5 && f<1.5) {
  col=albedo*(env*1.23+.25)+vec3(.63,.69,.87)*pow(max(0.,dot(r,key)),18.);
 }else if (f>2.5 && f<3.5) {
  float v=local.y-.015*local.x;
  col=mix(vec3(.087,.043,.103),vec3(.5,.103,.011),smoothstep(1.442,1.494,v));
  col=mix(col,vec3(1.,.65,.06),smoothstep(1.49,1.541,v));
  col=mix(col,vec3(1.,.98,.77),smoothstep(1.541,1.57,v));
  col*=.6+.48*smoothstep(.0,.75,dot(V,n));
  col+=vec3(1.,.55,.22)*pow(max(0.,dot(r,normalize(vec3(-.8,.15,.5)))),14.);
  col+=.47*step(.95,sin(r.x*60.))*smoothstep(.32,.55,r.y);
 }else if(f>3.5 && f<4.5){
  col=albedo*1.35;
 }else {
  float lacquer=step(1.5,f);
  col+=env*(.055+.16*lacquer);
  col+=sky*pow(max(0.,dot(r,key)),24.)*(.12+.53*lacquer);
  col+=sky*lacquer*.15*smoothstep(.55,.59,h);
  col+=hot*(.1+.23*lacquer)*(1.-smoothstep(.0,.025,abs(h-.13)));
 }
 col+=rim*(.29*sky+1.58*hot*smoothstep(-.2,.6,dot(n,sun)));
 col+=hot*edge*(.22+rim);
 col=col*shade+vec3(.014,.011,.032);
 float fog=clamp((distance(P,eye)-5.)*.023,0.,.73);
 gl_FragColor=vec4(mix(col,vec3(.96,.47,.29),fog),1.);
}`;
export const screenVertex = `
attribute vec2 position;
varying vec2 uv;
void main(){uv=position*.5+.5;gl_Position=vec4(position,0.,1.);}`;

export const landscape = `
precision highp float;
varying vec2 uv;
uniform sampler2D skyline, grain;
uniform mat4 inverseVP;
uniform vec3 eye;
uniform vec2 size;
uniform float distanceM;
uniform vec3 bike[4];
uniform float horizon,skyScale,sunX;
float noise(vec2 p){return texture2D(grain,p/256.).r;}
float dash(float a,float w,float feather){return 1.-smoothstep(w,w+feather,abs(a));}
float shadow(vec2 p,vec3 origin){
 vec2 v=p-origin.xz;
 float s=dot(v*v,vec2(3.3,.43));
 v.y=abs(v.y)-.74;
 return (1.-.84*exp(-s*1.4))*(1.-.87*exp(-dot(v*v,vec2(30.,12.))));
}
void main(){

 vec2 frag=(uv-vec2(sunX,horizon))*vec2(size.x/size.y,1.);
 vec2 st=vec2(.5+frag.x/(4.*skyScale),1.-frag.y/skyScale);
 vec4 w=inverseVP*vec4(uv*2.-1.,.5,1.);
 vec3 ray=w.xyz/w.w-eye;
 vec3 color;
 if(ray.y>=-.00001){
   color=texture2D(skyline,st).rgb;
 }else{
   float t=-eye.y/ray.y;
   vec2 p=eye.xz+ray.xz*t;
   float d=length(p-eye.xz);
   // The bikes face +Z. A fixed mark on the asphalt must pass from
   // the front tyre to the rear as the camera travels with the pack.
   vec2 q=p+vec2(1.23,distanceM);
   float feather=.002*d;
   float stripes=noise(vec2(q.x*73.,q.y*1.2))-.5;
   float streaks=noise(vec2(q.x*12.,q.y*.07))-.5;
   float grit=noise(vec2(q.x*197.,q.y*3.))-.5;
   float shine=exp(-abs(frag.x)*4.);
   float paint=dash(mod(q.x+2.1,4.2)-2.1,.066,feather)*smoothstep(.0,.35,2.16-abs(mod(q.y,12.)-6.));
   paint*=step(abs(q.x),7.);
   float outside=abs(p.x)-7.45;
   float doubleLine=dash(abs(outside)-.12,.036,feather);
   vec3 base=vec3(.114,.095,.155);
   base+=vec3(.10,.066,.08)*exp(-.055*d);
   base+=.115*stripes+.065*grit+.074*streaks;
   base+=vec3(.62,.255,.096)*shine*(.51+streaks*.8+stripes*.9);
   base=mix(base,vec3(.85,.63,.5),paint*.84);
   base=mix(base,vec3(.97,.46,.14),doubleLine);
   if(outside>.45)base=mix(vec3(.27,.133,.19),vec3(.74,.24,.12),(1.-smoothstep(8.,24.,d))*step(2.,mod(q.y,4.)));
   base*=shadow(p,bike[0])*shadow(p,bike[1])*shadow(p,bike[2])*shadow(p,bike[3]);
   color=mix(base,vec3(.99,.51,.27),smoothstep(8.,150.,d)*.79);
   color=mix(color,texture2D(skyline,vec2(st.x,.999)).rgb,smoothstep(70.,160.,d));
 }
 color+=.023*(noise(gl_FragCoord.xy)-.5);
 gl_FragColor=vec4(color,1.);
}`;

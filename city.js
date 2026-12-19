'use strict';

// Distances use the race coordinates: x across the road, d towards the finish.
const City = (() => {
 const base={name:'City Circuit',distance:4000,curves:0,hills:0,crowd:true,cars:false,rails:false,items:[]};
 const blocks=[],heavy=[],walkers=[],ramps=[];
 const facade=11.35,lip=6.25,deck=4.2;
 const skyRamp={d:1440,x:3.35,run:40,rise:10,half:2.4};
 let patrolAt,officer,cruiserAt,helicopter;
 const passes=[],wrecks=[],lights=new Map();

 // Randomise once per race, independent of frame rate and time spent stopped.
 function planPatrols(){
  passes.length=wrecks.length=0;
  const slots=[0,1,2,3,4],count=1+Math.floor(Math.random()*slots.length);
  for(let i=0;i<count;i++){
   const slot=slots.splice(Math.floor(Math.random()*slots.length),1)[0];
   const start=235+570*slot+Math.random()*135;
   passes.push({start,dive:start+360});
  }
  passes.sort((a,b)=>a.start-b.start);
  passes.push({start:length-800,dive:length-180});
 }

 function install(){
  const menu=document.createElement('div');
  menu.style.cssText='display:flex;gap:8px;margin:20px 0 8px;flex-wrap:wrap';
  function select(route){
   course=route;length=route.distance;path3=null;curveScale=route.curves;hillScale=route.hills;
   jumpCrests.splice(0,jumpCrests.length,...route.items.map(a=>[a.d,a.height,a.width]));
   clearGeometry();fixtures.clear();lastMarker=null;
   $('courseMeta').textContent=route.name+' · '+(length/1000).toFixed(1)+' KM';
   $('finishDist').textContent=length.toLocaleString('en-US')+' m';
  }
  const city={...base,city:true};
  select(city);
  for(const route of [city,originalCourse]){
   const button=document.createElement('button');
   button.textContent='Race '+route.name;
   button.style.cssText='flex:1;padding:12px;border:1px solid #72dfdc;color:#fff;background:#16434d;font-weight:800;cursor:pointer';
   button.onclick=()=>{
    select(route);
    startRace();
   };
   menu.append(button);
  }
  $('desc').before(menu);
  $('desc').textContent='City Circuit: take the blue ramp on the right at 1,400 m to reach the rooftops. Helicopters can appear throughout the race. Dodge the red markers. Two hits wreck a healthy bike.';
  $('start').hidden=true;
 }

 function reset(){
  blocks.length=heavy.length=walkers.length=ramps.length=0;
  patrolAt=215;
  cruiserAt=410;
  helicopter=null;
  planPatrols();
  lights.clear();
  for(let d=30;d<length;d+=30){
   if(d%150===0)continue;
   for(const side of [-1,1]){
    // Keep the pole clear of shop awnings and the skyline ramp.
    if(!canopy(side*6.6,d)&&!(side>0&&d>=1380&&d<=1500))addLight(side,d);
   }
  }
  ramps.push(skyRamp);
  officer={...rivals[0],name:'PATROL',color:'214db5',police:true,flank:1};
  // Leave the final straight clear for the helicopter pass.
  for(let i=1;i*150<length-200;i++){
   const d=i*150,rail=i%4===0;
   const b={d,rail,offset:(i*7)%16};
   blocks.push(b);
   b.signals=[-1,1].map(side=>addLight(side,d+7.6,b));
   if(i!==10&&(i%2===0||i===1))ramps.push({d:d-19,x:(i%4===0?-1:1)*4.35,run:12,rise:1.85,half:1.45});
   for(const dir of [-1,1]){
    if(!rail){
     const lane=d+dir*2.25;
     if(dir===1&&i%2){
      heavy.push(vehicle(b,dir,lane,0));
     }else{
      traffic.push({cross:{b,dir,lane},d:lane,x:-dir*34,v:0,style:i%4,color:carColors[(i+dir)%carColors.length]});
     }
    }
    walkers.push({b,dir,x:dir*8,d:d-32,sidewalk:true,color:dir>0?'ec8751':'46b3b2'});
    if(!rail)walkers.push({b,dir,x:-dir*8,d:d-dir*6.5,color:dir>0?'fac443':'ca658e'});
   }
   if(rail)for(let car=0;car<3;car++)heavy.push(vehicle(b,i%8?1:-1,d,car));
  }
  for(const [i,d] of [215,720,1130,1810,2360,2810].entries()){
   const oncoming=i%2;
   traffic.push({x:oncoming?-3.2:3.2,d,v:oncoming?-14:16,style:i%4,color:carColors[i%carColors.length]});
  }
  for(const t of traffic){
   initCar(t);
   if(t.cross)t.az=t.cross.dir*PI/2;
  }
  for(const [i,w] of walkers.entries()){
   w.look=['classic','glam','strong','classic','strong','glam','classic'][i%7];
   w.skin=['d6a27e','955e40','efbc95','b77b58'][i%4];
   w.hair=['302532','e8b652','482c20','a34832'][i%4];
   placeWalker(w,0);
  }
 }

 function vehicle(b,dir,lane,car){
  const rail=b.rail;
  return {b,dir,lane,car,d:lane,x:-dir*(42+car*12),half:rail?5.9:5,width:rail?1.55:1.25,
   mass:rail?14500:8200,vx:rail?dir*19:0,vd:0,yaw:0,spin:0,roll:0,rollV:0,damage:0};
 }

 function towerBounds(i,side){
  const edge=((i%5)+5)%5;
  const sky=side===1&&i>=48&&i<=64;
  // Leave an open plaza after the stepped roofs to rejoin the avenue.
  if(side===1&&i>=65&&i<70)return {d:i*30+15,depth:0,h:0,plaza:true};
  const h=sky?Math.max(5,16-3*Math.max(0,i-60)):22+rand(i*3+side)*64;
  return {d:i*30+15,depth:edge===0||edge===4?12:28,h,sky,
   awning:!sky&&((i+side+5)%4<2||i===1||i===2||(side===1&&i>=6&&i<=8))};
 }

 function shadeBounds(i,side){
  const b=towerBounds(i,side);
  if(!b.awning)return;
  const half=b.depth/2;
  const joins=neighbor=>half===14&&neighbor.depth===28&&neighbor.awning;
  const start=joins(towerBounds(i-1,side))?15:half;
  const end=joins(towerBounds(i+1,side))?15:half;
  return {d:b.d+(end-start)/2,depth:start+end};
 }

 // Geometry and collision share the same footprint. No invisible bridges.
 function canopy(x,d){
  if(Math.abs(x)<lip||Math.abs(x)>facade)return false;
  const b=shadeBounds(Math.floor(d/30),Math.sign(x));
  return !!b&&Math.abs(d-b.d)<=b.depth/2;
 }

 function platform(x,d){
  if(Math.abs(x)<facade)return canopy(x,d)?deck:0;
  if(Math.abs(x)>30.5)return 0;
  const b=towerBounds(Math.floor(d/30),Math.sign(x));
  if(b.sky)return b.h;
  return Math.abs(d-b.d)<=b.depth/2?b.h:0;
 }

 function rampAt(x,d){
  return ramps.find(a=>d>=a.d-a.run&&d<=a.d&&Math.abs(x-a.x)<=a.half);
 }

 function height(x,d,y=0){
  const top=platform(x,d);
  if(top&&y>=top-.46)return top;
  const a=rampAt(x,d);
  return a?a.rise*((d-a.d+a.run)/a.run)**2:0;
 }

 function rivalLane(r,lane){
  for(const a of ramps){
   const gap=a.d-r.d;
   if(gap>=0&&gap<a.run+40&&Math.abs(r.offset-a.x)<1.6)return a.x;
  }
  return lane;
 }

 function rivalJump(r,dt){
  const a=rampAt(r.x,r.d),floor=height(r.x,r.d,r.alt);
  if(r.grounded&&floor<r.alt-.06){r.grounded=false;r.airtime=0}
  if(!r.grounded){
   r.airtime+=dt;r.alt+=r.vy*dt-4.905*dt*dt;r.vy-=9.81*dt;
   if(r.alt<=floor&&r.vy<=0){r.grounded=true;r.airtime=0}
  }
  if(r.grounded){
   r.alt=floor;
   r.vy=a?2*a.rise*(r.d-a.d+a.run)*r.speed/(a.run*a.run):0;
  }
  const pitch=Math.atan2(r.vy,Math.max(1,r.speed));
  r.pitch=lerp(r.pitch,clamp(pitch,-.55,.55),Math.min(1,dt*13));
  wheelSuspension(r,dt);
 }

 // Stop a hard landing at the suspension limit before the next wheel
 // sample can switch to the street below. Test the underside separately.
 function bikeSurface(r,oldD,oldY){
  if(oldD<skyRamp.d&&r.d>=skyRamp.d&&r.alt>8&&r.vy>0&&Math.abs(r.x-skyRamp.x)<skyRamp.half){
   // The banked lip sends a straight approach towards the right roof lane.
   r.side+=clamp(17/Math.max(2,2*r.vy/9.81),2,7);
   noticeText('SKYLINE · STEER LEFT TO EXIT');
  }
  const top=platform(r.x,r.d);
  if(!top)return;
  if(oldY>=top-.46&&r.alt<top-.32&&r.vy<0){
   r.alt=top-.32;r.vy=Math.max(-2,r.vy);
   for(const w of [r.prevFAxle,r.prevRAxle])if(w){
    w.y=Math.max(w.y,top-.04);w.v=Math.max(w.v,-2);
   }
  }
  const ceiling=deck-.38-1.9;
  if(top===deck&&oldY<=ceiling&&r.alt>ceiling){
   r.alt=ceiling;r.vy=-Math.abs(r.vy)*.25;r.pitchRate=0;
   hit(5,'AWNING',.93);
  }
 }

 // Resolve the nearest face of the expanded building footprint, including
 // the ends exposed to the cross streets. The gaps between blocks stay open.
 function wall(x,d,y,radius){
  if(Math.abs(x)<lip-radius||Math.abs(x)>30.5+radius)return;
  const side=Math.sign(x),a=Math.abs(x),i=Math.floor(d/30);
  for(let j=i-1;j<=i+1;j++){
   const b=towerBounds(j,side);
   if(b.plaza)continue;
   const shade=b.awning&&y+radius>deck-.38&&y<deck?shadeBounds(j,side):null;
   const shape=shade||b;
   const end=shape.depth/2+radius-Math.abs(d-shape.d);
   if(end<=0||y>=b.h)continue;
   const edge=shade?lip:facade;
   const front=a-edge+radius,back=30.5+radius-a;
   if(front<=0)continue;
   if(end<Math.min(front,back))return {nx:0,nd:Math.sign(d-shape.d),depth:end};
   return {nx:front<back?-side:side,nd:0,depth:Math.min(front,back)};
  }
 }

 function bikeWall(){
  if(Math.abs(p.x)<lip-1.3)return;
  const s=Math.sin(p.heading),c=Math.cos(p.heading);
  for(const [arm,y,radius] of [[-.78,.44,.44],[0,.85,.38],[.83,.44,.44],[0,1.28,.32],[0,1.68,.22]]){
   const h=wall(p.x+arm*s,p.d+arm*c,p.alt+y,radius);
   if(!h)continue;
   const {nx,nd,depth}=h;
   p.x+=nx*depth;p.worldX=p.x;p.d+=nd*depth;
   const forward=nx*s+nd*c,lateral=nx*c-nd*s;
   const closing=-(p.speed*forward+p.side*lateral);
   if(closing<=0)continue;
   p.speed+=1.12*closing*forward;p.side+=1.12*closing*lateral;
   p.vx=p.speed*s+p.side*c;
   if(closing>3)hit(Math.min(45,closing*1.2),Math.abs(p.x)<9?'AWNING':'WALL IMPACT');
   if(closing>19&&p.body){eject(p,Math.sign(lateral)||1,closing);return}
  }
 }

 function vehicleWall(q,car){
  const angle=car?q.az:q.yaw,s=Math.sin(angle),c=Math.cos(angle);
  const radius=car?1:q.width,half=car?2.2:q.half;
  for(const k of [-1,0,1]){
   const x=k*(half-radius)*(car?s:c),d=k*(half-radius)*(car?c:s);
   const h=wall(q.x+x,q.d+d,(q.alt||0)+1,radius);
   if(!h)continue;
   q.x+=h.nx*h.depth;q.d+=h.nd*h.depth;
   const arm=(car?1:-1)*(d*h.nx-x*h.nd);
   const inertia=car?q.inertia:q.mass*(half**2+radius**2)/3;
   const closing=-((car?q.VX:q.vx)*h.nx+(car?q.v:q.vd)*h.nd+arm*q.spin);
   const j=1.1*Math.max(0,closing)/(1/q.mass+arm*arm/inertia);
   q.spin+=j*arm/inertia;
   if(car){
    q.X=q.x;q.VX+=j*h.nx/q.mass;q.v+=j*h.nd/q.mass;stunCar(q,j);
    if(j>900)dent(q,x-h.nx,d-h.nd,.8,h.nx,h.nd,0,j);
   }else{
    q.vx+=j*h.nx/q.mass;q.vd+=j*h.nd/q.mass;
   }
  }
 }

 // Cars and pedestrians move parallel to each other while the avenue has a red light.
 const phase=b=>(elapsed+b.offset)%16;
 function speed(b,dir,x,half){
  const gap=-dir*x-7-half;
  if(gap<-.1||phase(b)<5)return 13;
  return Math.min(13,Math.sqrt(2*6*Math.max(0,gap)));
 }

 function driveCar(t){
  const {b,dir,lane}=t.cross;
  if(dir*t.X>40){
   t.x=t.X=-dir*40;t.d=lane;t.v=t.VX=t.spin=0;t.az=dir*PI/2;
  }
  const goal=speed(b,dir,t.X,2.2);
  t.targetV=goal;
  if(goal<13)t.VX=dir*Math.min(dir*t.VX,goal);
 }

 function dispatch(){
  if(wreck||p.d<cruiserAt||p.d>2780||p.speed<15||p.alt>2||traffic.some(t=>t.cruiser&&!t.disabled))return;
  const flank=p.x>0?-1:1,d=p.d-26,x=flank*3.4;
  if(traffic.some(t=>Math.abs(t.d-d)<7&&Math.abs(t.x-x)<3))return;
  const car={cruiser:true,flank,style:0,x,d,v:p.speed+9,targetV:p.speed+9,color:'15263e',nextRam:elapsed+1.2};
  initCar(car);traffic.push(car);
  cruiserAt=p.d+820+rand(d)*310;
  noticeText('POLICE CAR · WATCH YOUR FLANK');
 }

 function pursue(t){
  if(t.disabled)return;
  if(t.damage>=.32||t.missing||t.punctures||t.shotMarks?.length>=3||t.delay>.32){
   t.disabled=true;t.targetV=0;t.lane=t.x;t.delay=Math.max(t.delay,1.6);
   if(Math.abs(p.d-t.d)<70)noticeText('PATROL CAR DISABLED');
   return;
  }
  const gap=p.d-t.d;
  if(t.airborne){t.ramming=false;return}
  const pace=wreck?0:p.speed*Math.cos(p.heading)-p.side*Math.sin(p.heading);
  t.targetV=clamp(pace+gap*.95-(t.v-pace)*.6,0,68);
  if(Math.abs(gap)>8)t.flank=p.x>0?-1:1;
  const beside=(t.x-p.x)*t.flank;
  if(!wreck&&p.alt<1.6&&Math.abs(gap)<2&&beside>1.6&&beside<3.8&&elapsed>t.nextRam){
   t.ramUntil=elapsed+.88;t.nextRam=elapsed+3.8;
   noticeText(t.flank>0?'RAM FROM RIGHT':'RAM FROM LEFT');
  }
  t.ramming=elapsed<t.ramUntil;
  t.lane=clamp(p.x+t.flank*(t.ramming?-1.6:2.55),-5,5);
  for(const a of ramps){
   const ahead=a.d-t.d;
   if(ahead<0||ahead>a.run+42)continue;
   if(t.launchRamp===a||Math.abs(t.x-a.x)<2||Math.abs(p.x-a.x)<a.half){
    t.launchRamp=a;t.ramming=false;t.lane=a.x;
   }
  }
 }

 function cruiserJump(t,dt){
  const ramp=rampAt(t.x,t.d);
  const floor=height(t.x,t.d,t.alt);
  if(!t.airborne&&t.alt>floor+.04)t.airborne=true;
  if(t.airborne){
   t.alt+=t.vy*dt-4.905*dt*dt;t.vy-=9.81*dt;
   if(t.alt<=floor&&t.vy<=0){
    t.airborne=false;
    t.diveV+=clamp(-t.vy*.09,0,2);
    if(Math.abs(t.d-p.d)<45)thump(.45,.18,160);
   }
  }
  if(!t.airborne){
   t.alt=floor;
   const slope=ramp?2*ramp.rise*(t.d-ramp.d+ramp.run)/(ramp.run*ramp.run):0;
   t.vy=t.v*slope;
  }
  const pitch=Math.atan2(t.vy,Math.max(5,Math.abs(t.v)));
  t.pitch=lerp(t.pitch,clamp(pitch,-.38,.5),Math.min(1,dt*10));
 }

 function lightBar(t,m){
  const roof=styleOf(t).roof;
  box(m,'142234',0,roof+.07,0,1.24,.12,.34);
  for(const s of [-1,1]){
   const on=!t.disabled&&Math.sin(elapsed*23)*s>0;
   box(m,on?(s<0?'ff292f':'37baff'):'29384b',s*.34,roof+.18,0,.56,.17,.31);
   box(m,'e6eef1',s*.983,.79,.04,.035,.32,1.72);
   box(m,'efb93e',s*1.008,.8,-.34,.03,.24,.24,0,0,.785);
  }
 }

 function moveVehicle(q,dt){
  if(!q.loose&&q.coast>0){
   q.coast-=dt;
  }else if(!q.loose){
   if(q.b.rail){
    // Keep the carriages coupled until a derailment.
    q.vx=q.dir*19;
   }else{
    const goal=speed(q.b,q.dir,q.x,q.half);
    q.vx+=q.dir*clamp(goal-q.dir*q.vx,-7*dt,4*dt);
   }
   q.vd+=((q.lane-q.d)*12-6*q.vd)*dt;
   q.spin-=dt*(12*q.yaw+5*q.spin);
  }else{
   const drag=Math.exp(-dt*.65);
   q.vx*=drag;q.vd*=drag;q.spin*=drag;
  }
  q.x+=q.vx*dt;q.d+=q.vd*dt;q.yaw+=q.spin*dt;
  q.rollV-=dt*(32*q.roll+5*q.rollV);q.roll=clamp(q.roll+q.rollV*dt,-.65,.65);
  if(!q.loose&&q.x*q.dir>(q.b.rail?66:42))q.x-=q.dir*(q.b.rail?144:84);
 }

 // Closest face of a rotated bus or carriage against a circular contact patch.
 function contact(q,x,d,r){
  const dx=x-q.x,dd=d-q.d;
  if(Math.abs(dx)>q.half+r+2||Math.abs(dd)>q.half+r+2)return;
  const c=Math.cos(q.yaw),s=Math.sin(q.yaw),u=c*dx+s*dd,v=c*dd-s*dx;
  const a=q.half+r-Math.abs(u),b=q.width+r-Math.abs(v);
  if(a<=0||b<=0)return;
  const sign=Math.sign(a<b?u:v)||1;
  return {nx:sign*(a<b?c:-s),nd:sign*(a<b?s:c),depth:Math.min(a,b),arm:sign*(a<b?-v:u)};
 }

 function unmoor(q){
  q.loose=true;
  if(q.b.rail){
   for(const car of heavy)if(car.b===q.b)car.loose=true;
   if(Math.abs(q.d-p.d)<55)noticeText('TRAIN DERAILED');
  }
 }

 function blast(wave,source){
  for(const q of heavy){
   // Apply the strongest pressure along the vehicle, including at either end.
   const c=Math.cos(q.yaw),s=Math.sin(q.yaw);
   let a,arm;
   for(const u of [-.85,0,.85]){
    const offset=q.half*u;
    const sample=wave(q.x+offset*c,1.4,-q.d-offset*s,q.width);
    if(sample&&(!a||sample.power>a.power)){a=sample;arm=offset}
   }
   if(!a)continue;
   const j=a.power*57000,dv=j/q.mass;
   if(!q.loose&&j>(q.b.rail?36000:4200))unmoor(q);
   q.vx+=a.x*dv;q.vd-=a.z*dv;
   const across=-a.z*c-a.x*s;
   q.spin+=3*arm*across*dv/(q.half*q.half+q.width*q.width);
   q.rollV+=across*dv*.65;
   q.damage=Math.min(1,q.damage+.55*a.power);
  }
  for(const h of wrecks){
   if(h===source)continue;
   const a=wave(h.x,h.y,-h.d);
   if(!a)continue;
   h.vx+=a.x*a.power*14;h.vd-=a.z*a.power*14;
   h.vy+=a.power*8;h.rollV+=a.power*3;
  }
  for(const w of walkers){
   const a=wave(w.x,(w.alt||0)+1,-w.d);
   if(!a)continue;
   const kick=28*a.power;
   if(!w.points)knock(w,w.vx+a.x*kick,w.vd-a.z*kick,BIKE_MASS);
   else if(kick>2){
    w.rising=null;w.rest=w.fall=0;
    for(const n of w.points){n.vx+=a.x*kick;n.vd-=a.z*kick;n.vy+=kick*.55}
   }
  }
  for(const list of lights.values())for(const f of list){
   if(broken.has(f))continue;
   const a=wave(...f.mid);
   if(!a)continue;
   const j=a.power*3400;
   if(j>f.strength)releaseFixture(f,[f.mid[0],1,f.mid[2]],[a.x*j,.32*j,a.z*j]);
  }
 }

 function impulse(q,h,vx,vd,mass){
  const {nx,nd,arm}=h;
  const closing=(q.vx-vx)*nx+(q.vd-vd)*nd+q.spin*arm;
  if(closing<=0)return 0;
  const inertia=q.mass*(q.half**2+q.width**2)/3;
  const j=1.12*closing/(1/mass+1/q.mass+arm*arm/inertia);
  q.vx-=j*nx/q.mass;q.vd-=j*nd/q.mass;q.spin-=j*arm/inertia;
  q.rollV+=j*nd/q.mass;q.damage=Math.min(1,q.damage+j/32000);
  // A rider can nudge a bus without disabling its driver.
  if(!q.loose&&mass>BIKE_MASS&&j>(q.b.rail?16000:4200))unmoor(q);
  if(!q.loose&&!q.b.rail&&j>500)q.coast=.45;
  return j/mass;
 }

 function collide(q,r){
  if(r.dead||r.debris||r.alt>3.5||!r.body)return;
  const h=contact(q,r.x,r.d,1);
  if(!h)return;
  const player=r===p,C=player?Math.cos(p.heading):1,S=player?Math.sin(p.heading):0;
  const dv=impulse(q,h,r.vx,r.speed*C-(r.side||0)*S,BIKE_MASS);
  r.d+=h.nd*h.depth;r.x+=h.nx*h.depth;
  if(player){
   r.worldX=r.x;r.side+=dv*(h.nx*C-h.nd*S);
   if(dv>2)hit(Math.min(45,dv),q.aircraft?'HELICOPTER IMPACT':q.b.rail?'RAIL IMPACT':'BUS IMPACT');
  }
  r.vx+=dv*h.nx;r.speed=Math.max(0,r.speed+dv*(h.nd*C+h.nx*S));
  if(dv>16){
   eject(r,Math.sign(h.nx||q.vx)||1,dv);
   if(!player)r.dead=true;
   else if(q.b.rail&&q.loose)noticeText('TRAIN DERAILED');
  }
 }

 function carContact(q,t){
  if(t.alt>3.5)return;
  if(Math.abs(t.d-q.d)>10||Math.abs(t.X-q.x)>12)return;
  for(const offset of [-1.15,1.15]){
   const x=offset*Math.sin(t.az),d=offset*Math.cos(t.az);
   const h=contact(q,t.X+x,t.d+d,1.05);
   if(!h)continue;
   const dv=impulse(q,h,t.VX+t.spin*d,t.v-t.spin*x,t.mass);
   t.VX+=dv*h.nx;t.v+=dv*h.nd;t.spin+=dv*(d*h.nx-x*h.nd)*t.mass/t.inertia;
   t.X+=h.nx*h.depth;t.d+=h.nd*h.depth;t.x=t.X;
   stunCar(t,dv*t.mass);
   if(dv>1.2)dent(t,x-h.nx,d-h.nd,.86,h.nx,h.nd,0,dv*t.mass);
  }
 }

 // Arcade mass keeps the reaction on the bike small. Both bodies receive
 // the same horizontal impulse, with a glancing blow transferring less.
 function knock(w,vx,vd,mass,offset=0){
  const dx=vx-w.vx,dd=vd-w.vd,speed=Math.hypot(dx,dd);
  if(speed<1.2)return;
  const skew=clamp(offset,-1,1)*.65,c=Math.sqrt(1-skew*skew);
  const nx=(dx*c+dd*skew)/speed,nd=(dd*c-dx*skew)/speed;
  const walkerMass=16,j=1.12*speed*c/(1/mass+1/walkerMass);
  const kick=j/walkerMass;
  w.vx+=nx*kick;w.vd+=nd*kick;w.vy=kick*.37;
  w.fall=0;w.points=[];w.links=[];
  w.escape=null;
  w.health=(w.health??100)-Math.max(10,speed*c*2.8);
  w.dead=w.health<=0;
  if(Math.abs(w.d-p.d)<125)emitBlood([w.x,1+(w.alt||0),-w.d],[w.vx,w.vy,-w.vd],kick,[nx,.6,-nd]);
  const sin=Math.sin(w.facing),cos=Math.cos(w.facing);
  function node(x,y,z,r){
   const spin=kick*(1-y)*.47;
   const n={x:w.x+x*cos-z*sin,y:y+(w.alt||0),d:w.d-x*sin-z*cos,r,
    vx:w.vx+nx*spin,vd:w.vd+nd*spin,vy:w.vy+kick*x*.32};
   if(!w.dead)n.standing=[n.x-w.x,y,n.d-w.d];
   w.points.push(n);return n;
  }
  function link(a,b,width,color,broken=false){
   if(!broken)w.links.push({a,b,width,color,len:Math.hypot(a.x-b.x,a.y-b.y,a.d-b.d)});
  }
  const hip=node(0,.91,0,.19),neck=node(0,1.47,0,.2),head=node(0,1.7,0,.17);
  link(hip,neck,0);link(neck,head,.1,w.skin);
  // Only a severe, direct hit can break a joint on the struck side.
  const normalSpeed=speed*c;
  const struck=skew? -Math.sign(skew):w.dir;
  const strong=w.look==='strong',glam=w.look==='glam';
  for(const side of [-1,1]){
   const elbow=node(side*.32,1.23,0,.085),hand=node(side*.36,.92,.08,.08);
   const knee=node(side*.14,.5,0,.11),foot=node(side*.15,.11,-.06,.1);
   const arm=strong||glam?w.skin:w.color,pants=glam?'242138':'293853';
   link(neck,elbow,strong?.115:.073,arm,side===struck&&normalSpeed>55);
   link(elbow,hand,strong?.115:.073,arm);
   link(hip,knee,strong?.115:.095,pants,side===struck&&normalSpeed>63);
   link(knee,foot,strong?.115:.095,pants);
   for(const n of [elbow,hand,knee,foot]){
    n.vx+=side*nd*kick*.14;n.vd-=side*nx*kick*.14;
   }
  }
  return {x:-nx*j/mass,d:-nd*j/mass};
 }

 function tumble(w,dt){
  if(w.rising)return standUp(w,dt);
  if(w.dead&&w.fall>12)return;
  w.fall+=dt;
  const drag=Math.exp(-.21*dt);
  for(const n of w.points){
   n.ox=n.x;n.oy=n.y;n.od=n.d;
   n.vy-=9.81*dt;
   n.x+=n.vx*dt;n.y+=n.vy*dt;n.d+=n.vd*dt;
  }
  for(let pass=0;pass<5;pass++){
   for(const {a,b,len} of w.links){
    const x=b.x-a.x,y=b.y-a.y,d=b.d-a.d;
    const k=.5*(1-len/(Math.hypot(x,y,d)||1));
    a.x+=k*x;a.y+=k*y;a.d+=k*d;b.x-=k*x;b.y-=k*y;b.d-=k*d;
   }
   for(const n of w.points){
    const h=wall(n.x,n.d,n.y,n.r);
    if(h){n.x+=h.nx*h.depth;n.d+=h.nd*h.depth}
    const top=platform(n.x,n.d),floor=n.oy>=top?top:0;
    if(top===deck&&n.oy+n.r<=deck-.38)n.y=Math.min(n.y,deck-.38-n.r);
    n.y=Math.max(n.y,floor+n.r);
   }
   // Keep the head in line with the torso even when the limbs tumble.
   const [hip,neck,head]=w.points;
   for(const key of ['x','y','d']){
    const correction=(hip[key]+(neck[key]-hip[key])*(.79/.56)-head[key])*.3;
    head[key]+=correction;neck[key]-=correction*.35;
   }
   head.y=Math.max(head.r,head.y);
  }
  for(const n of w.points){
   const grounded=n.y<=n.r+.001||n.y===platform(n.x,n.d)+n.r;
   const friction=grounded?Math.exp(-6*dt):drag;
   n.vx=(n.x-n.ox)/dt*friction;n.vd=(n.d-n.od)/dt*friction;
   n.vy=grounded&&n.vy< -2?-.23*n.vy:(n.y-n.oy)/dt*drag;
  }
  const hip=w.points[0];
  w.x=hip.x;w.d=hip.d;
  if(w.dead)return;
  // Wait for ground contact and the end of the slide before getting up.
  const top=platform(hip.x,hip.d);
  const floor=hip.y>=top?top:0;
  const settled=hip.y-floor<.65&&Math.hypot(hip.vx,hip.vy,hip.vd)<1.6;
  w.rest=settled?(w.rest||0)+dt:0;
  if(w.rest>.45||(w.fall>5&&hip.y-floor<1)){
   w.alt=floor;w.vy=0;
   w.rising={time:0,x:hip.x,d:hip.d};
   for(const n of w.points)n.from=[n.x,n.y,n.d];
  }
 }

 function standUp(w,dt){
  const rise=w.rising;
  rise.time+=dt;
  const t=Math.min(1,rise.time/.8);
  for(const n of w.points){
   // The torso lifts first. The hips follow as the feet plant.
   const [x,y,d]=n.standing;
   const u=clamp(t+(y-1)*t*(1-t),0,1),k=u*u*(3-2*u);
   n.x=lerp(n.from[0],rise.x+x,k);
   n.y=lerp(n.from[1],w.alt+y,k);
   n.d=lerp(n.from[2],rise.d+d,k);
  }
  if(t<1)return;
  w.points=w.links=w.rising=null;
  w.rest=0;
  flee(w);
 }
 function placeWalker(w,clock){
  const time=clock+w.b.offset;
  if(w.sidewalk){
   w.d=w.b.d-70+48*Math.sin(clock*.033+w.dir*1.3);
   w.vx=0;w.vd=48*.033*Math.cos(clock*.033+w.dir*1.3);
   w.facing=Math.cos(clock*.033+w.dir*1.3)>0?0:PI;
  }else{
   const trip=Math.floor(time/16)%2?-w.dir:w.dir;
   w.vx=time%16<7.5?trip*16/7.5:0;w.vd=0;
   w.x=trip*lerp(-8,8,clamp((time%16)/7.5,0,1));w.facing=trip*PI/2;
  }
 }
 function targetWalkers(sphere){
  for(const w of walkers){
   if(w.points||Math.abs(w.d-p.d)>115)continue;
   const width=w.look==='strong'?.36:.28;
   for(const y of [.2,.54,.87,1.15,1.41,1.7]){
    sphere([w.x,y+(w.alt||0),-w.d],y===1.7?.19:y<.87?.22:width,'pedestrian',w);
   }
  }
 }

 function hitWalker(w,dir){
  w.health=(w.health??100)-50;
  if(w.health<=0){
   const angle=Math.hypot(dir[0],dir[2])>.1?Math.atan2(dir[0],-dir[2]):w.facing;
   knock(w,w.vx+Math.sin(angle)*9,w.vd+Math.cos(angle)*9,BIKE_MASS);
   return;
  }
  emitBlood([w.x,1.15+(w.alt||0),-w.d],[w.vx,0,-w.vd],12,dir);
  flee(w);
 }

 const cries=['Arrrgh!','Oh no!','Jesus save me!','Terrorist!'];
 function flee(w){
  if(Math.abs(w.d-p.d)<70&&!wreck){
   speak({name:'PEDESTRIAN',color:w.color},cries[Math.floor(Math.random()*cries.length)]);
  }
  const side=Math.abs(w.x)>5.9?Math.sign(w.x):Math.sign(w.x-p.worldX)||w.dir;
  w.escape={x:side*9.2,forward:Math.sign(w.d-p.d)||1};
 }

 function runAway(w,dt){
  // Clear the road first, then follow the footpath away from the rider.
  const dx=w.escape.x-w.x;
  w.vx=clamp(dx*3,-5.6,5.6);
  w.vd=w.escape.forward*Math.sqrt(36-w.vx*w.vx);
  w.x+=w.vx*dt;w.d+=w.vd*dt;
  if(w.alt>0){
   const floor=platform(w.x,w.d);
   w.vy-=9.81*dt;
   w.alt=Math.max(floor<=w.alt?floor:0,w.alt+w.vy*dt);
   if(w.alt===floor)w.vy=0;
  }
  w.facing=Math.atan2(w.vx,w.vd);
 }

 function shotBlocked(x,y,d){
  if(wall(x,d,y,0)||(y>=deck-.38&&y<=deck&&canopy(x,d)))return true;
  return y<3.5&&heavy.some(q=>contact(q,x,d,0));
 }

 function walk(w,dt,bikes){
  if(w.points)return tumble(w,dt);
  if(w.escape)runAway(w,dt);
  else placeWalker(w,elapsed);
  for(const r of bikes){
   if(r.dead||r.debris||Math.abs(r.alt-(w.alt||0))>1.8||Math.abs(w.d-r.d)>1.6||Math.abs(w.x-r.x)>1.6)continue;
   const s=r===p?Math.sin(p.heading):0,c=r===p?Math.cos(p.heading):1;
   const dx=w.x-r.x,dd=w.d-r.d,offset=dx*c-dd*s;
   if(Math.abs(offset)>.74||Math.abs(dx*s+dd*c)>1.3)continue;
   const kick=knock(w,r.vx,r.speed*c-(r.side||0)*s,BIKE_MASS,offset/.74);
   if(!kick)continue;
   r.speed=Math.max(0,r.speed+kick.x*s+kick.d*c);r.vx+=kick.x;
   if(r===p){
    p.side+=kick.x*c-kick.d*s;
    crash=Math.max(crash,.055);thump(.32,.1,320);
   }
   return;
  }
  if(w.alt>3.5)return;
  for(const q of heavy)if(contact(q,w.x,w.d,.28)){knock(w,q.vx,q.vd,q.mass);return}
  for(const t of traffic){
   if(Math.abs((t.alt||0)-(w.alt||0))>1.8)continue;
   const dx=w.x-t.X,dd=w.d-t.d;
   if(Math.abs(dx)>2.8||Math.abs(dd)>2.8)continue;
   const c=Math.cos(t.az),s=Math.sin(t.az);
   if(Math.abs(dx*c-dd*s)<1.3&&Math.abs(dx*s+dd*c)<2.45){knock(w,t.VX,t.v,t.mass);return}
  }
 }

 function patrol(){
  const cop=rivals.find(r=>r.police);
  if(cop){
   if(!passedWreck(cop))return;
   rivals.splice(rivals.indexOf(cop),1);
  }
  if(wreck||p.speed<10||p.d<patrolAt||p.d>2800)return;
  const flank=p.x>0?-1:1;
  const r={...officer,d:p.d-14,x:flank*3.8,flank,speed:p.speed+6,nextSwing:elapsed+1,
   frontOmega:p.frontOmega,rearOmega:p.rearOmega,base:35};
  rivals.push(r);patrolAt=p.d+650+Math.random()*350;
  noticeText('POLICE IN PURSUIT');
 }

 function aircraftFrame(h){
  return model(h.x,h.y,-h.d,1,1,1,h.yaw+PI/2,h.roll,h.pitch);
 }

 function targetHelicopter(sphere){
  const h=helicopter;
  if(!h||h.phase==='down')return;
  const m=aircraftFrame(h);
  function zone(y,z,r,part){
   const a=mul(m,model(0,y,z));
   sphere([a[12],a[13],a[14]],r,'helicopter',h,part);
  }
  for(const z of [-1.55,0,1.35])zone(0,z,1.3,'body');
  zone(1.87,0,.55,'rotor');
  zone(1.2,6.2,.85,'tail');
 }

 function downHelicopter(h){
  if(h.phase==='down')return;
  h.phase='down';h.aim=h.target=null;h.flash=0;
  wrecks.push(h);
  helicopter=null;
  h.spin=(Math.sign(h.vx)||1)*2.6;
  h.rollV=h.spin*.65;
  const m=aircraftFrame(h);
  function detach(shape,side,mass){
   scatter([{g:cube,col:'425265',m:mul(m,shape)}],h,
    [h.vx+side*8,h.vy+3,-h.vd],[3,side*6,2],mass);
  }
  for(const s of [-1,1]){
   detach(model(s*2.65,1.9,0,5.3,.08,.24),s,18);
   detach(model(0,1.9,s*2.65,.24,.08,5.3),-s,18);
  }
  detach(model(0,.65,4.15,.45,.52,4.8),0,85);
  crashAudio(1);
  noticeText('HELICOPTER DOWN');
 }

 function hitHelicopter(h,part,dir){
  h.kx+=dir[0]*8;h.ky-=4;h.kd-=dir[2]*5;
  h.rollV+=dir[0]*3;
  h.hp-=part==='rotor'?4:part==='tail'?2:1;
  if(h.hp<=0){
   h.vx+=dir[0]*8;h.vy-=4;h.vd-=dir[2]*5;
   downHelicopter(h);
  }
  else noticeText('HELICOPTER HIT · '+h.hp*25+'%');
 }

 function strikeHelicopter(point,sw){
  const h=helicopter;
  if(!h||h.phase!=='dive'||Math.abs(point[2]+h.d)>2.8)return false;
  if(Math.hypot((point[0]-h.x)/1.45,(point[1]-h.y)/1.35,(point[2]+h.d)/2.8)>1)return false;
  h.vx+=sw.side*(9+sw.charge*6);
  downHelicopter(h);
  return true;
 }

 function fallingHelicopter(h,dt){
  h.vy-=18*dt;
  h.x+=h.vx*dt;h.d+=h.vd*dt;h.y+=h.vy*dt;
  h.yaw+=h.spin*dt;h.roll+=h.rollV*dt;h.pitch+=h.spin*.35*dt;
  const barrier=wall(h.x,h.d,h.y,1.6);
  if(barrier){
   const {nx,nd,depth}=barrier;
   h.x+=nx*depth;h.d+=nd*depth;
   const speed=Math.min(0,h.vx*nx+h.vd*nd);
   h.vx-=1.35*nx*speed;h.vd-=1.35*nd*speed;
   h.spin+=speed*.09*nx;
   detonate(h);
  }
  // Detect the roof of a bus or train before falling through to the road.
  if(!h.exploded&&h.y<=4.8&&heavy.some(q=>contact(q,h.x,h.d,1.3)))detonate(h);
  const floor=height(h.x,h.d,h.y-1.4)+1.4;
  if(h.y<=floor){
   detonate(h);
   h.y=floor;h.vy=h.vy<-2?-h.vy*.28:0;
   const drag=Math.exp(-1.55*dt);
   h.vx*=drag;h.vd*=drag;h.spin*=drag;h.rollV*=drag;
  }
  for(const r of [p,...rivals]){
   if((r!==p||!wreck)&&Math.abs(h.y-r.alt-1)<2)collide(h,r);
  }
  for(const t of traffic)if(Math.abs(h.y-carHeight(t)-.8)<2)carContact(h,t);
 }

 function airPatrol(dt){
  // A downed helicopter can still hit traffic after a later patrol arrives.
  for(let i=wrecks.length-1;i>=0;i--){
   const body=wrecks[i];
   if(body.d<p.d-cleanupDistance)wrecks.splice(i,1);
   else if(Math.abs(body.d-p.d)<180||body.y>1.5)fallingHelicopter(body,dt);
  }
  if(helicopter?.phase==='leave'&&helicopter.y>45)helicopter=null;
  if(!helicopter){
   if(wreck||p.d>=length-100)return;
   while(passes.length>1&&p.d>=passes[1].start)passes.shift();
   if(!passes.length||p.d<passes[0].start)return;
   const pass=passes.shift();
   helicopter={x:Math.random()<.5?-4:4,y:12,d:p.d-18,phase:'chase',nextShot:elapsed+2.8,hp:4,
    diveAt:Math.max(p.d+150,pass.dive),
    aircraft:true,b:{},mass:1450,half:2.55,width:1.4,loose:true,damage:0,
    vx:0,vy:0,vd:0,kx:0,ky:0,kd:0,yaw:PI/2,spin:0,roll:0,rollV:0,pitch:0};
   noticeText('POLICE HELICOPTER');
  }
  const h=helicopter;
  const oldX=h.x,oldD=h.d,oldY=h.y;
  fly(h,dt);
  if(h.phase==='down')return;
  const damp=Math.exp(-3*dt);
  h.x+=h.kx*dt;h.y+=h.ky*dt;h.d+=h.kd*dt;
  h.kx*=damp;h.ky*=damp;h.kd*=damp;
  // Keep the actual flight velocity for the transition to free fall.
  h.vx=clamp((h.x-oldX)/dt,-25,25);
  h.vd=clamp((h.d-oldD)/dt,-60,90);
  h.vy=clamp((h.y-oldY)/dt,-25,25);
  h.roll=.09*Math.sin(elapsed*2)+h.rollV*.18;
  h.rollV*=damp;
  h.pitch=h.phase==='dive'?.22:-.06;
  if(wall(h.x,h.d,h.y,1.4)||h.y<=height(h.x,h.d,h.y)+1.4){
   downHelicopter(h);detonate(h);return;
  }
  if(h.phase==='dive'){
   for(const r of rivals)if(r.body&&!r.dead&&Math.abs(h.y-r.alt-1)<2&&contact(h,r.x,r.d,1)){
    downHelicopter(h);collide(h,r);return;
   }
   for(const t of traffic)if(Math.abs(h.y-carHeight(t)-.8)<2&&contact(h,t.X,t.d,1)){
    downHelicopter(h);carContact(h,t);return;
   }
  }
 }

 function fly(h,dt){
  h.flash=Math.max(0,(h.flash||0)-dt);
  if(wreck){
   h.aim=null;h.y=lerp(h.y,14,dt*2);h.nextShot=elapsed+2;
   if(h.phase==='dive')h.phase='leave';
   return;
  }
  if(h.phase==='chase'&&p.d>=h.diveAt){
   h.phase='dive';h.start=elapsed;h.aim=null;h.startY=h.y;h.lead=h.d-p.d;
   h.lane=clamp(p.x,-4.5,4.5);
   noticeText('HELICOPTER DIVING · CHANGE LANES');
  }
  if(h.phase==='leave'){
   h.y+=dt*12;h.d+=dt*12;
   return;
  }
  if(h.phase==='dive'){
   // Commit to one lane. The player has time to steer clear.
   const u=clamp((elapsed-h.start)/1.85,0,1);
   h.x=lerp(h.x,h.lane,1-Math.exp(-dt*5));
   h.y=lerp(h.startY,1.55,u*u);
   h.d=p.d+lerp(h.lead,-3,u);
   if(Math.abs(h.d-p.d)<3&&Math.abs(h.x-p.x)<1.85&&Math.abs(h.y-p.alt-1)<1.9){
    const side=Math.sign(p.x-h.x)||1;
    hit(42,'HELICOPTER IMPACT',.42,side*6);
    if(p.body&&p.speed>10)eject(p,side,24);
    h.vx-=side*5;
    downHelicopter(h);
   }else if(u===1){h.phase='leave';h.aim=h.target=null}
   return;
  }
  const pace=p.speed*Math.cos(p.heading)-p.side*Math.sin(p.heading);
  h.d=lerp(h.d+pace*dt,p.d+27,1-Math.exp(-dt*1.6));
  h.x=lerp(h.x,clamp(p.x*.48+3*Math.sin(elapsed*1.5),-4.5,4.5),dt*3);
  h.y=lerp(h.y,9.4+Math.sin(elapsed*2),dt*2);
  if(!h.aim&&elapsed>=h.nextShot){
   h.aim={x:p.x,d:p.d+pace*.65,fire:elapsed+.65};
  }
  if(h.aim&&elapsed>=h.aim.fire){
   const a=h.aim;
   h.aim=null;h.nextShot=elapsed+1.35;
   h.flash=.14;h.target=a;
   thump(.45,.11,720);
   if(Math.abs(p.x-a.x)<1.15&&Math.abs(p.d-a.d)<3.2&&p.alt<1.8&&!canopy(a.x,a.d)){
    hit(50,'HELICOPTER FIRE',.96,Math.sign(p.x-h.x)*.7,true);
   }
  }
 }

 function drawHelicopter(h){
  if(!h||h.y>60||Math.abs(p.d-h.d)>180)return;
  const navy=h.exploded?'241f20':'16283d',white=h.exploded?'55453a':'e4e9ef',steel='425265';
  const m=aircraftFrame(h);
  ball(m,navy,0,0,0,1.4,1.28,2.65);
  ball(m,h.exploded?'312d2a':'416f88',0,.25,-1.16,1.27,.93,1.72);
  box(m,white,0,-.2,.38,2.76,.5,2.86);
  if(h.phase!=='down'){
   box(m,steel,0,.47,3.91,.45,.52,5.2,0,0,-.12);
   box(m,navy,0,1.42,6.1,.22,2.1,.95);
   rod(m,steel,[0,1,0],[0,1.9,0],.17);
   ball(m,'ce4727',0,1.87,0,.48,.34,.48);
  }
  for(const s of [-1,1]){
   box(m,navy,s*1.36,.38,.28,.08,.58,1.46);
   box(m,!h.exploded&&Math.sin(elapsed*22)*s>0?(s>0?'ff212b':'37cfff'):steel,s*.68,1.2,0,.47,.25,.52);
   rod(m,steel,[s*.85,-.65,.45],[s*1.27,-1.52,.45],.085);
   rod(m,steel,[s*1.27,-1.52,-1.83],[s*1.27,-1.52,1.97],.085);
  }
  if(h.phase==='down')return;
  for(let i=0;i<2;i++){
   box(m,'202432',0,1.9,0,10.6,.08,.24,elapsed*32+i*PI/2);
   box(m,steel,.21,1.17,6.25,.08,1.78,.16,0,0,elapsed*42+i*PI/2);
  }
  if(shadowPass||wreck)return;
  if(h.phase==='dive'){
   for(const s of [-1,1])box(I,'ff3925',h.lane+1.85*s,.08,-p.d-12,.16,.04,32);
  }
  const a=h.aim||h.target;
  if(!a||(!h.aim&&!h.flash))return;
  const muzzle=[h.x,h.y-.6,-h.d+2],target=[a.x,.12,-a.d];
  rod(I,h.aim?'ff3624':'ffdf83',muzzle,target,h.aim?.025:.095);
  for(const s of [-1,1])box(I,'ff3624',a.x+s*1.12,.08,-a.d,.15,.05,6);
 }

 function step(dt){
  airPatrol(dt);
  patrol();
  dispatch();
  if(!wreck)bikeWall();
  const bikes=wreck?[...rivals]:[p,...rivals];
  const behind=p.d-cleanupDistance;
  for(let i=traffic.length-1;i>=0;i--){
   const t=traffic[i];
   if(t.d>=behind||(!t.disabled&&!t.cross&&t.targetV>0))continue;
   if(t.shell)for(const panel of t.shell.panels)if(panel)gl.deleteBuffer(panel.b);
   traffic.splice(i,1);
  }
  for(let i=heavy.length-1;i>=0;i--)if(heavy[i].d<behind)heavy.splice(i,1);
  for(let i=walkers.length-1;i>=0;i--){
   const w=walkers[i];
   if(w.d<behind&&(w.points?w.points.every(n=>n.d<behind):w.b.d<behind))walkers.splice(i,1);
  }
  for(const t of traffic){
   if(t.cross&&!t.exploded)driveCar(t);
   if(t.cruiser)pursue(t);
   vehicleWall(t,true);
  }
  for(const q of heavy){
   moveVehicle(q,dt);
   if(q.loose)vehicleWall(q,false);
   for(const r of bikes)collide(q,r);
   for(const t of traffic)carContact(q,t);
  }
  for(const w of walkers)walk(w,dt,bikes);
 }

 function drawOfficer(m,r){
  box(m,'ebf1f4',0,.91,.84,.85,.43,.42);
  for(const side of [-1,1]){
   const lit=Math.sin(elapsed*19)*side>0;
   box(m,lit?(side>0?'ff273b':'33caff'):'263861',side*.32,1.2,.84,.24,.18,.28);
  }
  if(!r.body)return;
  const n=r.body.doll.points,i=r.swing?.side<0?5:11;
  const hand=n[i].pos,dir=norm(hand.map((v,j)=>v-n[i-1].pos[j]));
  rod(I,'151923',hand,hand.map((v,j)=>v+.55*dir[j]),.048);
  rod(I,'edc960',hand,hand.map((v,j)=>v+.09*dir[j]),.058);
 }

 function drawWalker(w){
  let m;
  if(w.points){
   const pos=n=>[n.x,n.y,-n.d];
   for(const {a,b,color,width} of w.links)if(width)rod(I,color,pos(a),pos(b),width);
   const hip=pos(w.points[0]),head=pos(w.points[2]);
   const up=norm(head.map((v,i)=>v-hip[i]));
   const axis=[Math.cos(w.facing),0,Math.sin(w.facing)];
   const back=norm(cross(Math.abs(dot(axis,up))>.99?[0,1,0]:axis,up));
   m=new Float32Array([...cross(up,back),0,...up,0,...back,0,...hip,1]);
  }else m=model(w.x,.9+(w.alt||0),-w.d,1,1,1,-w.facing);
  const stride=w.escape?.93*Math.sin(elapsed*16):!w.sidewalk&&phase(w.b)>=7.5?0:.55*Math.sin(elapsed*8+w.d);
  const glam=w.look==='glam',strong=w.look==='strong';
  const shirt=glam?'d82f63':strong?'203144':w.color;
  if(glam){
   ball(m,shirt,0,.42,0,.23,.21,.175);
   box(m,shirt,0,.24,0,.34,.31,.28);
   ball(m,'22243e',0,.03,0,.255,.19,.18);
   box(m,'ffcf70',0,.14,0,.39,.046,.31);
   ball(m,w.hair,0,.69,.14,.21,.32,.105);
   ball(m,w.hair,0,.94,.19,.11,.13,.14);
   box(m,'231e32',0,.8,-.168,.32,.072,.035);
  }else if(strong){
   box(m,shirt,0,.3,0,.56,.64,.36);
   box(m,w.color,0,.37,-.19,.42,.08,.03);
   ball(m,w.hair,0,.685,-.07,.174,.135,.154);
   for(const s of [-1,1])ball(m,w.skin,s*.33,.48,0,.15,.18,.15);
  }else box(m,shirt,0,.28,0,.45,.65,.29);
  ball(m,w.skin,0,.78,0,.175,.205,.18);
  ball(m,w.hair,0,.89,.025,.18,.12,.18);
  for(const s of [-1,1]){
   if(glam)ball(m,'ffe075',s*.178,.73,0,.027,.048,.027);
   if(w.points)continue;
   const k=s*stride;
   rod(m,glam?'242138':'293853',[s*.12,0,0],[s*.14,-.85*Math.cos(k),.82*Math.sin(k)],strong?.115:.095);
   rod(m,strong||glam?w.skin:shirt,[s*(strong?.34:.25),.54,0],[s*(strong?.42:.34),-.05,-.54*Math.sin(k)],strong?.115:.073);
  }
 }

 // Local X follows the vehicle. The bogies and bus wheels sit on the same
 // ground plane, but the train's steel wheels run on the two rails.
 function drawVehicle(q){
  const m=model(q.x,1.65,-q.d,1,1,1,q.yaw,0,q.roll);
  const close=!shadowPass&&Math.abs(q.d-p.d)<85&&Math.abs(q.x)<35;
  if(q.b.rail)drawTrain(m,q,close);
  else drawBus(m,q,close);
  if(q.damage>.15)box(m,'474856',0,-.55,Math.sign(q.vd||1)*-q.width,q.half*q.damage,.55,.19);
 }

 function drawTrain(m,q,close){
  const shell='d5e0e6',teal='009aa8',glass='17354a',trim='243347';
  const cab=q.car===0?q.dir:q.car===2?-q.dir:0;
  box(m,shell,0,.25,0,11.76,2.69,3.04);
  box(m,'9baebf',0,1.63,0,11.64,.21,2.68);
  box(m,trim,0,-1.11,0,11.55,.45,2.48);
  box(m,glass,0,.52,0,11.8,1.14,3.08);
  box(m,teal,0,-.32,0,11.8,.34,3.09);
  for(const end of [-1,1]){
   box(m,'677c90',3.5*end,1.85,0,2.2,.32,1.86);
   box(m,'162331',3.85*end,-1.22,0,2.36,.47,2.48);
   if(end!==cab){
    box(m,'172331',5.84*end,.18,0,.32,2.89,3.13);
    if(close)for(const u of [5.74,5.86,5.98])box(m,'45505d',u*end,.18,0,.046,2.92,3.17);
   }
   for(const side of [-1,1]){
    const z=side*1.56;
    box(m,teal,2.68*end,.15,z,1.52,2.55,.055);
    box(m,trim,2.68*end,.15,z+side*.04,.056,2.55,.035);
    for(const u of [2.33,3.03])box(m,glass,u*end,.53,z+side*.038,.49,1.08,.035);
    if(!close)continue;
    for(const u of [1.72,3.62,5.27]){
     box(m,shell,u*end,.52,z,.15,1.23,.06);
    }
    for(const u of [3.18,4.52]){
     part(cyl,m,'465665',u*end,-1.17,.93*side,.36,.23,.36,0,0,PI/2);
     box(m,'788592',u*end,-1.21,side*1.26,.43,.24,.12);
    }
    for(const u of [1.65,3.13])box(m,'9cabb7',u*end,-.76,z,2.95,.04,.04);
   }
  }
  for(const side of [-1,1]){
   box(m,shell,0,.52,side*1.55,.14,1.15,.05);
   if(close)box(m,'7caabb',0,.96,side*1.56,3.24,.065,.04);
  }
  if(cab){
   box(m,teal,cab*5.62,.1,0,.59,2.72,3.14);
   box(m,trim,cab*5.9,.59,0,.12,1.63,2.82);
   box(m,'40657c',cab*5.99,.48,0,.07,1.04,2.54,0,.1*cab);
   box(m,'ffc448',cab*5.97,1.22,0,.04,.12,1.06);
   box(m,trim,cab*5.98,-.98,0,.36,.25,1);
   for(const side of [-1,1]){
    box(m,q.car===0?'fffacf':'fe392e',cab*5.94,-.56,side*1.02,.09,.19,.53);
    box(m,'ffbd31',cab*5.53,.14,side*1.585,.15,2.47,.04);
   }
  }else{
   // Pantograph and contact shoe above the middle carriage.
   for(const side of [-.49,.49]){
    rod(m,trim,[-.95,1.77,side],[.6,2.5,side],.068);
    rod(m,trim,[.6,2.5,side],[-.44,3.18,side],.06);
   }
   box(m,trim,-.44,3.19,0,.27,.1,2.04);
  }
 }

 function drawBus(m,q,close){
  const l=q.half,dir=q.dir,paint='f4a523',glass='1b3345';
  box(m,paint,0,.04,0,2*l,2.78,2.48);
  box(m,glass,0,.49,0,2*l+.03,1.42,2.51);
  box(m,'ffda68',0,-.29,0,2*l+.04,.13,2.53);
  box(m,'ece9d9',0,1.49,0,2*l,.15,2.46);
  box(m,'929fab',-dir*1.6,1.7,0,3.1,.32,1.84);
  box(m,'313e47',0,-1.28,0,2*l+.09,.19,2.49);
  for(const s of [-1,1]){
   const z=s*1.27;
   for(let i=-4;i<=4;i++)box(m,'26313d',i*1.06,.47,z,.095,1.41,.06);
   for(const u of [3.35,-3.21]){
    part(cyl,m,'141d25',u*dir,-1.12,z,.53,.29,.53,0,0,PI/2);
    part(cyl,m,'a9b5c0',u*dir,-1.12,z+s*.15,.27,.045,.27,0,0,PI/2);
    if(close)part(cyl,m,'364550',u*dir,-1.12,z+s*.18,.13,.046,.13,0,0,PI/2);
   }
   for(const u of [4.3,-1.28]){
    box(m,'202d37',dir*u,.01,z+s*.04,1.11,2.53,.08);
    for(const k of [-1,1])box(m,'476379',dir*u+k*.25,.12,z+s*.09,.4,2.06,.04);
   }
   box(m,'ffedb5',dir*(l+.04),-.91,s*.92,.09,.24,.45);
   box(m,'fc372a',-dir*(l+.04),-.86,s*.99,.09,.41,.23);
   if(!close)continue;
   box(m,'212833',dir*4.86,.65,s*1.48,.19,.48,.16);
   box(m,'162433',dir*4.86,.87,s*1.36,.09,.06,.33);
   box(m,'f6edd4',dir*1.35,-.61,z,2.72,.22,.06);
   box(m,'0e181e',dir*2,.93,z+s*.062,1.55,.39,.05);
   for(let i=0;i<7;i++)box(m,'ffb931',dir*(1.46+.18*i),.94,z+s*.097,.11,i%3?.19:.1,.025);
  }
  box(m,'101d27',dir*(l+.032),1,0,.04,.36,2.15);
  box(m,'ffd13b',dir*(l+.06),1,0,.04,.12,1.46);
  box(m,'233342',dir*(l+.04),-.83,0,.05,.35,1.15);
 }

 // The same assembly supplies the visible parts, impact points and released debris.
 // Index by distance so each physics query visits only nearby lights.
 function addLight(side,d,block=null){
  const x=side*6.6,z=-d,signal=!!block;
  const f={parts:[],points:[],mid:[x,2.85,z],len:5.7,mass:signal?112:78,
   strength:signal?1500:1150,kind:signal?'TRAFFIC LIGHT':'STREET LIGHT',lenses:[]};
  const bin=Math.floor(d/20);
  if(!lights.has(bin))lights.set(bin,[]);
  lights.get(bin).push(f);
  function piece(col,u,y,w,h,depth,angle=0){
   const m=model(x-side*u,y,z,w,h,depth,0,angle);
   f.parts.push({g:cube,col,m});
   const span=Math.max(w,h),r=Math.min(w,h)*.55,n=Math.ceil(span/(r*1.35));
   for(let i=0;i<=n;i++){
    const k=(i/n-.5)*(1-2*r/span),axis=w>h?0:4;
    f.points.push([m[12]+m[axis]*k,y+m[axis+1]*k,z,r,f]);
   }
  }
  piece('354152',0,2.85,.23,5.7,.23);
  piece('273240',0,.27,.34,.54,.34);
  if(signal){
   piece('354152',1.65,5.65,3.4,.17,.2);
   piece('171e29',3.3,5.08,.74,1.95,.42);
   for(let j=0;j<3;j++){
    const lens={g:sphere,col:'353942',m:model(x-side*3.3,5.69-j*.61,z+.24,.25,.25,.1)};
    f.parts.push(lens);f.lenses.push(lens);
   }
   if(block.rail)for(const a of [-1,1])piece('ffe594',0,3.8,2,.23,.23,a*.78);
  }else{
   piece('354152',1.1,5.64,2.4,.16,.19);
   piece('273240',2.2,5.55,1.1,.23,.58);
   piece('ffe7a1',2.2,5.41,.93,.07,.48);
  }
  return f;
 }

 function roadside(x,d,visit,radius=3){
  if(Math.abs(x)+radius<2.5||Math.abs(x)-radius>8)return;
  for(let bin=Math.floor((d-radius-1)/20);bin<=Math.floor((d+radius+1)/20);bin++){
   const list=lights.get(bin);
   if(!list)continue;
   for(const f of list){
    if(broken.has(f)||Math.abs(d+f.mid[2])>radius+.5||Math.abs(x-f.mid[0])>radius+4)continue;
    for(const a of f.points)if(Math.abs(a[0]-x)<radius+a[3])visit(a);
   }
  }
 }

 function junction(b){
  const d=b.d,t=phase(b);
  box(I,'414851',0,.015,-d,180,.035,16);
  if(b.rail){
   for(const s of [-1,1])box(I,'afb9c3',0,.065,-d+s*.93,180,.09,.16);
   for(let x=-14;x<=14;x+=.85)box(I,'58473e',x,.045,-d,.28,.05,3.2);
  }else{
   for(const s of [-1,1]){
    for(let x=-5;x<=5;x++)box(I,'e9e7d8',x,.054,-d+s*6.5,.55,.035,1.65);
    box(I,'e1b64b',s*46,.05,-d,80,.03,.15);
   }
  }
  const warning=heavy.some(q=>q.b===b&&Math.abs(q.x)<q.half+21);
  const light=b.rail?(warning?0:2):t<7.5?0:t>14.5?1:2;
  for(const f of b.signals){
   if(broken.has(f))continue;
   for(let j=0;j<3;j++)f.lenses[j].col=j===light?['ff3026','ffbb15','22ff98'][j]:'353942';
  }
 }

 function tower(i,s){
  const {d,h,depth,awning,sky,plaza}=towerBounds(i,s);
  const m=model(s*21,0,-d);
  if(plaza){
   box(m,'a2afb6',0,-.08,0,22,.16,30);
   for(const sign of [-1,1])box(m,'ffe383',sign*.9,.03,0,.38,.04,2.8,-.9-sign*.7);
   return;
  }
  const glass=['406480','527f91','30465d','68778e'][Math.abs(i+s)%4];
  box(m,glass,0,h/2,0,19,h,depth);
  if(awning){
   const shade=shadeBounds(i,s);
   const mid=s*((lip+facade)/2-21);
   box(m,'39485b',mid,deck-.19,d-shade.d,facade-lip,.38,shade.depth);
   box(m,i%2?'ffbd46':'53cfc3',s*(lip-21),deck-.16,d-shade.d,.15,.32,shade.depth);
  }
  box(m,'384758',0,h-.22,0,19.3,.44,sky?30:depth);
  if(shadowPass)return;
  if(sky){
   for(const edge of [-1,1])box(m,'69f3eb',edge*8.9,h+.025,0,.19,.05,30);
   for(const sign of [-1,1])box(m,'faf4cd',sign*.88,h+.035,0,.38,.04,2.6,-sign*.8);
  }
  box(m,'1b2c3b',-s*9.55,2,0,.2,4,depth-.6);
  for(let y=6;y<h;y+=3.7)box(m,'93abba',0,y,0,19.24,.46,depth+.25);
  for(let z=-depth/2+1;z<depth/2;z+=4)box(m,'243a51',-s*9.57,h/2,z,.18,h,.27);
 }

 function drawCity(d){
  const range=shadowPass?100:300;
  for(let i=Math.floor((d-80)/30);i<(d+range)/30;i++)for(const s of [-1,1]){
   tower(i,s);
   box(I,'9babae',s*9,-.055,-i*30-15,6.2,.12,30);
  }
  for(const b of blocks)if(b.d>d-55&&b.d<d+range)junction(b);
  for(let bin=Math.floor((d-65)/20);bin<=Math.floor((d+range)/20);bin++){
   const list=lights.get(bin);
   if(list)for(const f of list)if(!broken.has(f))for(const a of f.parts)draw(a.g,a.m,a.col);
  }
  for(const a of ramps)if(Math.abs(a.d-d)<range){
   for(let i=0;i<a.run;i++){
    const at=a.d-a.run+i,h=height(a.x,at),next=height(a.x,at+1);
    const paint=a===skyRamp?(i%5?'087baf':'68ffee'):(i%2?'262f39':'ffb326');
    box(I,paint,a.x,(h+next)/2-.07,-at-.5,a.half*2,.16,Math.hypot(1,next-h)+.04,0,0,Math.atan(next-h));
    if(a===skyRamp&&h>.1)for(const s of [-1,1])box(I,'263a52',a.x+s*(a.half-.1),h/2,-at-.5,.2,h,1);
   }
   box(I,'d78723',a.x,a.rise/2,-a.d,a.half*2,a.rise,.12);
  }
  for(const q of heavy)if(Math.abs(q.d-d)<range&&Math.abs(q.x)<65)drawVehicle(q);
  for(const w of walkers)if(Math.abs(w.d-d)<Math.min(125,range))drawWalker(w);
  drawHelicopter(helicopter);
  for(const body of wrecks)drawHelicopter(body);
 }

 return {base,install,reset,blast,height,platform,deck,wall,roadside,bikeSurface,rivalJump,rivalLane,cruiserJump,lightBar,step,draw:drawCity,drawOfficer,targetWalkers,hitWalker,targetHelicopter,hitHelicopter,strikeHelicopter,shotBlocked};
})();

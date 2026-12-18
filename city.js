'use strict';

// Distances use the race coordinates: x across the road, d towards the finish.
const City = (() => {
 const base={name:'City Circuit',distance:3000,curves:0,hills:0,crowd:true,cars:false,rails:false,items:[]};
 const blocks=[],heavy=[],walkers=[],ramps=[];
 const facade=11.35,lip=6.25,deck=4.2;
 let patrolAt,officer;

 function install(){
  const menu=document.createElement('div');
  menu.style.cssText='display:flex;gap:8px;margin:20px 0 8px;flex-wrap:wrap';
  function select(route){
   course=route;length=route.distance;path3=null;curveScale=route.curves;hillScale=route.hills;
   jumpCrests.splice(0,jumpCrests.length,...route.items.map(a=>[a.d,a.height,a.width]));
   clearGeometry();fixtures.clear();lastMarker=null;
   $('courseMeta').textContent=route.name+' · 3.0 KM';
   $('finishDist').textContent='3,000 m';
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
  $('desc').textContent='City Circuit: watch the signals, dodge cross traffic and use the striped ramps to clear crossings. Police patrol the avenue.';
  $('start').hidden=true;
 }

 function reset(){
  blocks.length=heavy.length=walkers.length=ramps.length=0;
  patrolAt=215;
  officer={...rivals[0],name:'PATROL',color:'214db5',police:true,flank:1};
  for(let i=1;i<20;i++){
   const d=i*150,rail=i%4===0;
   const b={d,rail,offset:(i*7)%16};
   blocks.push(b);
   if(i%2===0||i===1)ramps.push({d:d-19,x:(i%4===0?-1:1)*4.35});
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
  for(const t of traffic){
   initCar(t);
   t.az=t.cross.dir*PI/2;
  }
  for(const w of walkers)placeWalker(w,0);
 }

 function vehicle(b,dir,lane,car){
  const rail=b.rail;
  return {b,dir,lane,car,d:lane,x:-dir*(42+car*12),half:rail?5.9:5,width:rail?1.55:1.25,
   mass:rail?14500:8200,vx:rail?dir*19:0,vd:0,yaw:0,spin:0,roll:0,rollV:0,damage:0};
 }

 function towerBounds(i,side){
  const edge=((i%5)+5)%5;
  return {d:i*30+15,depth:edge===0||edge===4?12:28,h:22+rand(i*3+side)*64};
 }

 // A continuous canopy joins the shops, but stops at each cross street.
 function canopy(x,d){
  const along=d-150*Math.floor(d/150);
  return Math.abs(x)>=lip&&Math.abs(x)<=facade+.2&&along>=9&&along<=141;
 }

 function height(x,d,y=0){
  if(y>deck-.42&&canopy(x,d))return deck;
  for(const a of ramps)if(d>=a.d-12&&d<=a.d&&Math.abs(x-a.x)<1.45){
   const u=(d-a.d+12)/12;
   return 1.85*u*u;
  }
  return 0;
 }

 // Resolve the nearest face of the expanded building footprint, including
 // the ends exposed to the cross streets. The gaps between blocks stay open.
 function wall(x,d,y,radius){
  if(Math.abs(x)<facade-radius||Math.abs(x)>30.5+radius)return;
  const side=Math.sign(x),a=Math.abs(x),i=Math.floor(d/30);
  for(let j=i-1;j<=i+1;j++){
   const b=towerBounds(j,side);
   const end=b.depth/2+radius-Math.abs(d-b.d);
   if(end<=0||y>b.h+radius)continue;
   const front=a-facade+radius,back=30.5+radius-a;
   if(end<Math.min(front,back))return {nx:0,nd:Math.sign(d-b.d),depth:end};
   return {nx:front<back?-side:side,nd:0,depth:Math.min(front,back)};
  }
 }

 function bikeWall(){
  const s=Math.sin(p.heading),c=Math.cos(p.heading);
  for(const arm of [-.78,0,.83]){
   const h=wall(p.x+arm*s,p.d+arm*c,p.alt,.44);
   if(!h)continue;
   const {nx,nd,depth}=h;
   p.x+=nx*depth;p.worldX=p.x;p.d+=nd*depth;
   const forward=nx*s+nd*c,lateral=nx*c-nd*s;
   const closing=-(p.speed*forward+p.side*lateral);
   if(closing<=0)continue;
   p.speed+=1.12*closing*forward;p.side+=1.12*closing*lateral;
   p.vx=p.speed*s+p.side*c;
   if(closing>3)hit(Math.min(45,closing*1.2),'WALL IMPACT');
   if(closing>19&&p.body){eject(p,Math.sign(lateral)||1,closing);return}
  }
 }

 function vehicleWall(q,car){
  const angle=car?q.az:q.yaw,s=Math.sin(angle),c=Math.cos(angle);
  const radius=car?1:q.width,half=car?2.2:q.half;
  for(const k of [-1,0,1]){
   const x=k*(half-radius)*(car?s:c),d=k*(half-radius)*(car?c:s);
   const h=wall(q.x+x,q.d+d,1,radius);
   if(!h)continue;
   q.x+=h.nx*h.depth;q.d+=h.nd*h.depth;
   const arm=(car?1:-1)*(d*h.nx-x*h.nd);
   const inertia=car?q.inertia:q.mass*(half**2+radius**2)/3;
   const closing=-((car?q.VX:q.vx)*h.nx+(car?q.v:q.vd)*h.nd+arm*q.spin);
   const j=1.1*Math.max(0,closing)/(1/q.mass+arm*arm/inertia);
   q.spin+=j*arm/inertia;
   if(car){
    q.X=q.x;q.VX+=j*h.nx/q.mass;q.v+=j*h.nd/q.mass;stunCar(q,j);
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

 function moveVehicle(q,dt){
  if(!q.loose){
   if(!q.b.rail){
    const goal=speed(q.b,q.dir,q.x,q.half);
    q.vx=q.dir*Math.min(goal,q.dir*q.vx+dt*4);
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

 function impulse(q,h,vx,vd,mass){
  const {nx,nd,arm}=h;
  const closing=(q.vx-vx)*nx+(q.vd-vd)*nd+q.spin*arm;
  if(closing<=0)return 0;
  const inertia=q.mass*(q.half**2+q.width**2)/3;
  const j=1.12*closing/(1/mass+1/q.mass+arm*arm/inertia);
  q.vx-=j*nx/q.mass;q.vd-=j*nd/q.mass;q.spin-=j*arm/inertia;
  q.rollV+=j*nd/q.mass;q.damage=Math.min(1,q.damage+j/32000);
  if(!q.loose&&j>(q.b.rail?7400:3800)){
   q.loose=true;
   // Release the whole train so the following cars brake with the struck carriage.
   if(q.b.rail){
    for(const car of heavy)if(car.b===q.b)car.loose=true;
    if(Math.abs(q.d-p.d)<55)noticeText('TRAIN DERAILED');
   }
  }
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
   if(dv>2)hit(Math.min(45,dv),q.b.rail?'RAIL IMPACT':'BUS IMPACT');
  }
  r.vx+=dv*h.nx;r.speed=Math.max(0,r.speed+dv*(h.nd*C+h.nx*S));
  if(dv>16){
   eject(r,Math.sign(h.nx||q.vx)||1,dv);
   if(!player)r.dead=true;
   else if(q.b.rail&&q.loose)noticeText('TRAIN DERAILED');
  }
 }

 function carContact(q,t){
  if(Math.abs(t.d-q.d)>10||Math.abs(t.X-q.x)>12)return;
  for(const offset of [-1.15,1.15]){
   const x=offset*Math.sin(t.az),d=offset*Math.cos(t.az);
   const h=contact(q,t.X+x,t.d+d,1.05);
   if(!h)continue;
   const dv=impulse(q,h,t.VX+t.spin*d,t.v-t.spin*x,t.mass);
   t.VX+=dv*h.nx;t.v+=dv*h.nd;t.spin+=dv*(d*h.nx-x*h.nd)*t.mass/t.inertia;
   t.X+=h.nx*h.depth;t.d+=h.nd*h.depth;t.x=t.X;
   stunCar(t,dv*t.mass);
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
  const sin=Math.sin(w.facing),cos=Math.cos(w.facing);
  function node(x,y,z,r){
   const spin=kick*(1-y)*.47;
   const n={x:w.x+x*cos-z*sin,y,d:w.d-x*sin-z*cos,r,
    vx:w.vx+nx*spin,vd:w.vd+nd*spin,vy:w.vy+kick*x*.32};
   w.points.push(n);return n;
  }
  function link(a,b,width,color,broken=false){
   if(!broken)w.links.push({a,b,width,color,len:Math.hypot(a.x-b.x,a.y-b.y,a.d-b.d)});
  }
  const hip=node(0,.91,0,.19),neck=node(0,1.47,0,.2),head=node(0,1.7,0,.17);
  link(hip,neck,.21,w.color);link(neck,head,.09,'d6a27e');
  for(const side of [-1,1]){
   const load=j*(1+side*skew*.45);
   const elbow=node(side*.32,1.23,0,.085),hand=node(side*.36,.92,.08,.08);
   const knee=node(side*.14,.5,0,.11),foot=node(side*.15,.11,-.06,.1);
   link(neck,elbow,.085,w.color,load>(side>0?560:710));
   link(elbow,hand,.08,w.color);
   link(hip,knee,.11,'293853',load>(side<0?675:840));
   link(knee,foot,.1,'293853');
   for(const n of [elbow,hand,knee,foot]){
    n.vx+=side*nd*kick*.14;n.vd-=side*nx*kick*.14;
   }
  }
  return {x:-nx*j/mass,d:-nd*j/mass};
 }

 function tumble(w,dt){
  if(w.fall>12)return;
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
    const floor=n.oy>=deck&&canopy(n.x,n.d)?deck:0;
    n.y=Math.max(n.y,floor+n.r);
   }
  }
  for(const n of w.points){
   const grounded=n.y<=n.r+.001||n.y===deck+n.r;
   const friction=grounded?Math.exp(-6*dt):drag;
   n.vx=(n.x-n.ox)/dt*friction;n.vd=(n.d-n.od)/dt*friction;
   n.vy=grounded&&n.vy< -2?-.23*n.vy:(n.y-n.oy)/dt*drag;
  }
  w.x=w.points[0].x;w.d=w.points[0].d;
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
 function walk(w,dt,bikes){
  if(w.points)return tumble(w,dt);
  placeWalker(w,elapsed);
  for(const r of bikes){
   if(r.dead||r.debris||r.alt>1.8||Math.abs(w.d-r.d)>1.6||Math.abs(w.x-r.x)>1.6)continue;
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
  for(const q of heavy)if(contact(q,w.x,w.d,.28)){knock(w,q.vx,q.vd,q.mass);return}
  for(const t of traffic)if(Math.abs(t.X-w.x)<2.45&&Math.abs(t.d-w.d)<1.3){knock(w,t.VX,t.v,t.mass);return}
 }

 function patrol(){
  const cop=rivals.find(r=>r.police);
  if(cop){
   if(!cop.dead||!cop.debris)return;
   // The camera sees 470 m. Wait until every piece is behind that range,
   // including joints that travelled farther than the bike after impact.
   const behind=p.d-500;
   if(cop.debris.some(q=>-q.z>=behind||q.doll?.points.some(n=>-n.pos[2]>=behind)))return;
   rivals.splice(rivals.indexOf(cop),1);
  }
  if(wreck||p.speed<10||p.d<patrolAt||p.d>2800)return;
  const flank=p.x>0?-1:1;
  const r={...officer,d:p.d-14,x:flank*3.8,flank,speed:p.speed+6,nextSwing:elapsed+1,
   frontOmega:p.frontOmega,rearOmega:p.rearOmega,base:35};
  rivals.push(r);patrolAt=p.d+650+Math.random()*350;
  noticeText('POLICE IN PURSUIT');
 }

 function step(dt){
  patrol();
  if(!wreck)bikeWall();
  const bikes=wreck?[...rivals]:[p,...rivals];
  for(const t of traffic){driveCar(t);vehicleWall(t,true)}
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
  if(w.points){
   const pos=n=>[n.x,n.y,-n.d];
   for(const {a,b,color,width} of w.links)rod(I,color,pos(a),pos(b),width);
   const head=w.points[2];
   ball(I,'d6a27e',...pos(head),.175,.205,.18);
   return;
  }
  const m=model(w.x,.9,-w.d,1,1,1,-w.facing);
  const stride=!w.sidewalk&&phase(w.b)>=7.5?0:.55*Math.sin(elapsed*8+w.d);
  box(m,w.color,0,.28,0,.45,.65,.29);
  ball(m,'d6a27e',0,.78,0,.175,.205,.18);
  ball(m,'302532',0,.89,.025,.18,.12,.18);
  for(const s of [-1,1]){
   const k=s*stride;
   rod(m,'293853',[s*.12,0,0],[s*.14,-.85*Math.cos(k),.82*Math.sin(k)],.095);
   rod(m,w.color,[s*.25,.54,0],[s*.34,-.05,-.54*Math.sin(k)],.073);
  }
 }

 function drawVehicle(q){
  const rail=q.b.rail,l=q.half,w=q.width;
  const m=model(q.x,1.65,-q.d,1,1,1,q.yaw,0,q.roll);
  const paint=rail?'bdd2dc':'eea332';
  box(m,paint,0,.14,0,l*2,2.78,w*2);
  box(m,'203548',0,.57,0,l*2+.04,1.13,w*2+.04);
  box(m,rail?'c74737':'f9edc0',0,-.32,0,l*2+.05,.32,w*2+.06);
  box(m,'f2f0de',0,1.58,0,l*2,.14,w*2);
  for(const s of [-1,1]){
   for(let x=-l+.2;x<=l;x+=1.4)box(m,paint,x,.56,s*(w+.03),.10,1.19,.07);
   box(m,'fff7c7',q.dir*l,-.7,s*.85,.08,.26,.47);
   for(const x of [1.5-l,l-1.5]){
    part(cyl,m,'171e29',x,-1.2,s*(w-.14),.46,.33,.46,0,0,PI/2);
    part(cyl,m,'919da3',x,-1.2,s*(w+.035),.23,.05,.23,0,0,PI/2);
   }
   if(!rail)box(m,'324654',q.dir*(l-2),0,s*(w+.06),1.05,2.48,.07);
  }
  if(q.damage>.15)box(m,'474856',0,-.55,Math.sign(q.vd||1)*-w,l*q.damage,.55,.19);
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
  for(const s of [-1,1]){
   const m=model(s*6.6,0,-d-7.6);
   box(m,'354152',0,2.85,0,.2,5.7,.2);
   box(m,'354152',-s*1.65,5.65,0,3.4,.17,.2);
   box(m,'171e29',-s*3.3,5.08,0,.74,1.95,.42);
   for(let j=0;j<3;j++)ball(m,j===light?['ff3026','ffbb15','22ff98'][j]:'353942',-s*3.3,5.69-j*.61,.24,.25,.25,.1);
   if(b.rail)for(const a of [-1,1])box(m,'ffe594',0,3.8,0,2,.23,.23,0,a*.78);
  }
 }

 function tower(i,s){
  const {d,h,depth}=towerBounds(i,s);
  const m=model(s*21,0,-d);
  const glass=['406480','527f91','30465d','68778e'][Math.abs(i+s)%4];
  box(m,glass,0,h/2,0,19,h,depth);
  const block=((i%5)+5)%5;
  const span=block===0||block===4?21:30;
  const shift=block===0?-4.5:block===4?4.5:0;
  const mid=s*((lip+facade)/2-21);
  box(m,'39485b',mid,deck-.19,shift,facade-lip,.38,span);
  box(m,i%2?'ffbd46':'53cfc3',s*(lip-21),deck-.16,shift,.15,.32,span);
  if(shadowPass)return;
  box(m,'839ba7',0,h+1,0,12,2,depth*.68);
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
  for(const a of ramps)if(Math.abs(a.d-d)<range){
   for(let i=0;i<12;i++){
    const at=a.d-12+i,h=height(a.x,at),next=height(a.x,at+1);
    box(I,i%2?'262f39':'ffb326',a.x,(h+next)/2-.07,-at-.5,2.9,.16,1.05,0,0,Math.atan(next-h));
   }
   box(I,'d78723',a.x,.9,-a.d,2.9,1.8,.12);
  }
  for(const q of heavy)if(Math.abs(q.d-d)<range&&Math.abs(q.x)<65)drawVehicle(q);
  for(const w of walkers)if(Math.abs(w.d-d)<Math.min(125,range))drawWalker(w);
 }

 return {base,install,reset,height,canopy,deck,wall,step,draw:drawCity,drawOfficer};
})();

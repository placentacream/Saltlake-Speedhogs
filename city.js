'use strict';

// Distances use the race coordinates: x across the road, d towards the finish.
const City = (() => {
 const base={name:'City Circuit',distance:3000,curves:0,hills:0,crowd:true,cars:false,rails:false,items:[]};
 const blocks=[],heavy=[],walkers=[],ramps=[];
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

 function height(x,d){
  for(const a of ramps)if(d>=a.d-12&&d<=a.d&&Math.abs(x-a.x)<1.45){
   const u=(d-a.d+12)/12;
   return 1.85*u*u;
  }
  return 0;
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

 function knock(w,vx,vd){
  const speed=Math.hypot(vx,vd);
  if(speed<1.2)return;
  w.fall=0;w.y=0;w.vx=.52*vx;w.vd=.52*vd;w.vy=Math.min(5,speed*.17);
  w.angle=0;w.spin=Math.min(10,speed*.36);w.facing=Math.atan2(vx,vd);
 }
 function placeWalker(w,clock){
  const time=clock+w.b.offset;
  if(w.sidewalk){
   w.d=w.b.d-70+48*Math.sin(clock*.033+w.dir*1.3);
   w.facing=Math.cos(clock*.033+w.dir*1.3)>0?0:PI;
  }else{
   const trip=Math.floor(time/16)%2?-w.dir:w.dir;
   w.x=trip*lerp(-8,8,clamp((time%16)/7.5,0,1));w.facing=trip*PI/2;
  }
 }
 function walk(w,dt,bikes){
  if(w.fall!==undefined){
   w.fall+=dt;w.vy-=9.81*dt;w.y+=w.vy*dt;
   if(w.y<0){
    w.y=0;w.vy=w.vy< -1?-w.vy*.26:0;
    const drag=Math.exp(-dt*7);
    w.vx*=drag;w.vd*=drag;w.spin*=drag;
    w.angle=lerp(w.angle,PI/2,1-drag);
   }
   w.x+=w.vx*dt;w.d+=w.vd*dt;w.angle+=dt*w.spin;
   return;
  }
  placeWalker(w,elapsed);
  for(const r of bikes){
   if(r.dead||r.debris||r.alt>1.8||Math.abs(w.d-r.d)>1.3||Math.abs(w.x-r.x)>.74)continue;
   const side=Math.sign(w.x-r.x)||1;
   knock(w,r.vx+side*2,r===p?r.speed*Math.cos(p.heading)-p.side*Math.sin(p.heading):r.speed);
   if(r===p)hit(7,'PEDESTRIAN',.79,-side*1.8);
   else{r.speed*=.79;r.vx-=side*1.8}
   return;
  }
  for(const q of heavy)if(contact(q,w.x,w.d,.28)){knock(w,q.vx,q.vd);return}
  for(const t of traffic)if(Math.abs(t.X-w.x)<2.45&&Math.abs(t.d-w.d)<1.3){knock(w,t.VX,t.v);return}
 }

 function patrol(){
  let cop=rivals.find(r=>r.police);
  if(cop&&(elapsed>cop.until||cop.dead||Math.abs(cop.d-p.d)>90)){
   if(Math.abs(cop.d-p.d)>28)rivals.splice(rivals.indexOf(cop),1);
   else cop.retiring=true;
  }
  if(cop||wreck||p.speed<10||p.d<patrolAt||p.d>2800)return;
  const flank=p.x>0?-1:1;
  const r={...officer,d:p.d-14,x:flank*3.8,flank,speed:p.speed+6,until:elapsed+12,nextSwing:elapsed+1,
   frontOmega:p.frontOmega,rearOmega:p.rearOmega,base:35};
  rivals.push(r);patrolAt=p.d+650+Math.random()*350;
  noticeText('POLICE IN PURSUIT');
 }

 function step(dt){
  patrol();
  if(!wreck&&Math.abs(p.x)>10.6){
   const side=Math.sign(p.x);
   p.x=p.worldX=side*10.6;
   if(p.vx*side>1)hit(8,'KERB',.85,-side*4);
   p.side-=p.vx*Math.cos(p.heading);p.speed=Math.max(0,p.speed-p.vx*Math.sin(p.heading));p.vx=0;
  }
  const bikes=wreck?[...rivals]:[p,...rivals];
  for(const t of traffic)driveCar(t);
  for(const q of heavy){
   moveVehicle(q,dt);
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
  const a=w.angle||0;
  const m=model(w.x,(w.y||0)+.25+.65*Math.abs(Math.cos(a)),-w.d,1,1,1,-(w.facing||0),0,-a);
  const stride=w.fall!==undefined?.38:!w.sidewalk&&phase(w.b)>=7.5?0:.55*Math.sin(elapsed*8+w.d);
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
  const d=i*30+15,h=22+rand(i*3+s)*64,depth=i%5===0||i%5===4?12:28;
  const m=model(s*21,0,-d);
  const glass=['406480','527f91','30465d','68778e'][Math.abs(i+s)%4];
  box(m,glass,0,h/2,0,19,h,depth);
  if(shadowPass)return;
  box(m,'839ba7',0,h+1,0,12,2,depth*.68);
  box(m,'1b2c3b',-s*9.55,2,0,.2,4,depth-.6);
  box(m,i%2?'ffbd46':'53cfc3',-s*9.9,4,0,1.1,.42,depth-.6);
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

 return {base,install,reset,height,step,draw:drawCity,drawOfficer};
})();

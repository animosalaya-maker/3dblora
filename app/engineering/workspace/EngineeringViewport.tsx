"use client";
import { useEffect, useRef } from "react";
import { applyStudioLook } from "@/lib/three-studio";
import * as THREE from "three";
import { getBoltHoleAngles } from "@/lib/engineering";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
type Kind="electronics"|"wheelchair"|"mechanical"|"hydraulic-seat"|"bicycle"|"scooter"|"cup"|"bus-model"|"caravan"|"electric-heater"|"microwave"|"custom-product";type Dimensions={width:number;height:number;depth:number};type CustomPart={code:string;name:string;quantity:number;shape:"box"|"cylinder"|"ring";dimensions:Dimensions;position?:{x:number;y:number;z:number};rotation?:{x:number;y:number;z:number};color?:string};type Parameters={wheelDiameter?:number;seatWidth?:number;casterDiameter?:number;boardThickness?:number;pcbLayers?:number;connectorCount?:number;shaftDiameter?:number;flangeDiameter?:number;boltHoleCount?:number;platformTravel?:number;hydraulicStroke?:number;loadCapacity?:number;wheelbase?:number;frameTube?:number;motorPower?:number;cupVolume?:number;wallThickness?:number;passengerCapacity?:number;doorCount?:number;seatCount?:number;windowCount?:number;sleepingCapacity?:number;axleCount?:number;bedCount?:number;solarPanelCount?:number;waterTankCapacity?:number;heaterPower?:number;heaterLevels?:number;microwavePower?:number;microwaveCapacity?:number;turntableDiameter?:number};
const mat=(c:string,m=.3,r=.5)=>new THREE.MeshStandardMaterial({color:c,metalness:m,roughness:r});
function beam(g:THREE.Group,a:THREE.Vector3,b:THREE.Vector3,r:number,m:THREE.Material){const v=new THREE.Vector3().subVectors(b,a);const o=new THREE.Mesh(new THREE.CylinderGeometry(r,r,v.length(),16),m);o.position.copy(a).add(b).multiplyScalar(.5);o.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),v.normalize());o.castShadow=true;g.add(o);}
function block(g:THREE.Group,w:number,h:number,d:number,x:number,y:number,z:number,m:THREE.Material){const o=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),m);o.position.set(x,y,z);o.castShadow=true;g.add(o);}
export function build(kind:Kind,dim:Dimensions,p:Parameters,customParts:CustomPart[]){const g=new THREE.Group(),gold=mat("#c8a45d",.7,.3),dark=mat("#252a28"),rubber=mat("#101214",0,.9),silver=mat("#aeb5b4",.8,.25),board=mat("#244c3b");const s=1.65/Math.max(dim.width,dim.height,dim.depth,1),w=Math.max(.55,dim.width*s),h=Math.max(.5,dim.height*s),d=Math.max(.5,dim.depth*s);
if(kind==="wheelchair"){const R=Math.max(.12,Math.min((p.wheelDiameter??600)*s/2,h*.36,d*.28)),track=Math.max(.4,Math.min(w*.78,(p.seatWidth??450)*s*1.2)),sy=h*.48,fz=d*.32,rz=-d*.28;for(const side of [-1,1]){const x=side*track/2;const wheel=new THREE.Mesh(new THREE.TorusGeometry(R,.035,12,48),rubber);wheel.position.set(x,R,rz);wheel.rotation.y=Math.PI/2;g.add(wheel);const hub=new THREE.Mesh(new THREE.CylinderGeometry(.055,.055,.12,24),silver);hub.rotation.z=Math.PI/2;hub.position.set(x,R,rz);g.add(hub);for(let i=0;i<12;i++){const a=i*Math.PI*2/12;beam(g,new THREE.Vector3(x,R,rz),new THREE.Vector3(x,R+Math.cos(a)*R*.88,rz+Math.sin(a)*R*.88),.009,silver);}const casterRadius=Math.max(.035,Math.min((p.casterDiameter??100)*s/2,R*.42));const caster=new THREE.Mesh(new THREE.TorusGeometry(casterRadius,.025,10,28),rubber);caster.position.set(x*.86,R*.3,fz);caster.rotation.y=Math.PI/2;g.add(caster);beam(g,new THREE.Vector3(x,sy,rz),new THREE.Vector3(x,h*.9,rz-.08),.025,gold);beam(g,new THREE.Vector3(x,sy,rz),new THREE.Vector3(x,sy,fz),.025,gold);block(g,.07,.045,d*.28,x,sy+.13,(fz+rz)/2,dark);block(g,.07,.045,d*.22,x,h*.72,rz-.08,dark);beam(g,new THREE.Vector3(x,sy+.28,rz),new THREE.Vector3(x,sy+.28,fz*.78),.018,gold);block(g,.07,.035,d*.2,x*.94,sy-.22,fz*.72,dark);}beam(g,new THREE.Vector3(-track/2,sy,rz),new THREE.Vector3(track/2,sy,rz),.025,gold);beam(g,new THREE.Vector3(-track/2,h*.9,rz-.08),new THREE.Vector3(track/2,h*.9,rz-.08),.025,gold);}
else if(kind==="electronics"){block(g,w*.92,Math.max(.012,(p.boardThickness??2)*s),d*.92,0,0,0,board);block(g,w*.3,.09,d*.28,0,.07,0,mat("#171b20",.5,.3));for(let row=0;row<Math.min(4,Math.max(1,(p.pcbLayers??2)/2));row++)for(let i=0;i<8;i++)block(g,w*.035,.025,d*.035,(i-3.5)*w*.065,.055,(row?1:-1)*d*.2,silver);for(let i=0;i<Math.min(12,p.connectorCount??4);i++)block(g,w*.035,.035,d*.08,(i-(Math.min(12,p.connectorCount??4)-1)/2)*w*.07,.055,-d*.34,gold);for(let i=0;i<5;i++){const x=(i-2)*w*.11;beam(g,new THREE.Vector3(x,.03,-d*.12),new THREE.Vector3(x*.65,.03,d*.32),.006,gold);}}
else if(kind==="hydraulic-seat"){
 const seatY=h*.72, baseY=.08, travel=Math.max(.12,Math.min(h*.48,(p.platformTravel??500)*s)), railZ=d*.18;
 block(g,w*.78,.1,d*.62,0,seatY,0,dark);
 block(g,w*.82,.16,d*.66,0,seatY+.1,0,gold);
 for(const side of [-1,1]){
  block(g,.035,seatY-baseY,d*.07,side*w*.38,(seatY+baseY)/2,railZ,silver);
  beam(g,new THREE.Vector3(side*w*.28,baseY,0),new THREE.Vector3(side*w*.28,seatY,0),.035,gold);
  beam(g,new THREE.Vector3(side*w*.28,baseY,-d*.16),new THREE.Vector3(side*w*.28,seatY,d*.16),.028,silver);
  block(g,.09,.12,.12,side*w*.38,baseY+.06,railZ,gold);
 }
 const cyl=new THREE.Mesh(new THREE.CylinderGeometry(.045,.055,Math.max(.15,travel*.75),20),silver);cyl.position.set(0,(seatY+baseY)/2,0);g.add(cyl);
 block(g,w*.3,.12,d*.2,0,baseY+.08,-d*.28,dark);
 block(g,.18,.12,.16,0,baseY+.06,-d*.28,gold);
}
else if(kind==="bicycle"){
 const wheelR=Math.max(.18,Math.min(h*.34,(p.wheelDiameter??700)*s/2)), zFront=d*.34,zRear=-d*.34, axleY=wheelR;
 for(const z of [zFront,zRear]){
  const wheel=new THREE.Mesh(new THREE.TorusGeometry(wheelR,.025,12,48),rubber);wheel.position.set(0,axleY,z);wheel.rotation.y=Math.PI/2;g.add(wheel);
  const hub=new THREE.Mesh(new THREE.CylinderGeometry(.035,.035,.1,20),silver);hub.rotation.z=Math.PI/2;hub.position.set(0,axleY,z);g.add(hub);
  for(let i=0;i<12;i++){const a=i*Math.PI/6;beam(g,new THREE.Vector3(0,axleY,z),new THREE.Vector3(0,axleY+Math.cos(a)*wheelR*.9,z+Math.sin(a)*wheelR*.9),.006,silver);}
 }
 const crank=new THREE.Vector3(0,axleY+h*.08,0),seat=new THREE.Vector3(0,h*.72,-d*.12),head=new THREE.Vector3(0,h*.68,d*.2);
 beam(g,crank,seat,.035,gold);beam(g,seat,head,.035,gold);beam(g,head,crank,.035,gold);beam(g,head,new THREE.Vector3(0,axleY,zFront),.03,silver);beam(g,crank,new THREE.Vector3(0,axleY,zRear),.03,silver);
 beam(g,seat,new THREE.Vector3(0,h*.84,-d*.18),.025,silver);block(g,.22,.035,.12,0,h*.85,-d*.18,dark);
 beam(g,head,new THREE.Vector3(0,h*.86,d*.28),.025,silver);beam(g,new THREE.Vector3(-w*.14,h*.86,d*.28),new THREE.Vector3(w*.14,h*.86,d*.28),.025,gold);
 const crankArm=new THREE.Vector3(0,axleY+h*.08,.1);beam(g,crank,crankArm,.018,silver);block(g,.16,.025,.06,0,crankArm.y,crankArm.z,gold);
}
else if(kind==="scooter"){
 const wheelR=Math.max(.1,Math.min(h*.2,(p.wheelDiameter??250)*s/2)),frontZ=d*.34,rearZ=-d*.34,y=wheelR;
 for(const z of [frontZ,rearZ]){const wheel=new THREE.Mesh(new THREE.TorusGeometry(wheelR,.035,12,36),rubber);wheel.position.set(0,y,z);wheel.rotation.y=Math.PI/2;g.add(wheel);const hub=new THREE.Mesh(new THREE.CylinderGeometry(.04,.04,.12,20),silver);hub.rotation.z=Math.PI/2;hub.position.set(0,y,z);g.add(hub);}
 block(g,w*.72,.08,d*.58,0,y+.13,0,gold);
 beam(g,new THREE.Vector3(0,y+.15,frontZ),new THREE.Vector3(0,h*.78,frontZ-.04),.035,silver);
 beam(g,new THREE.Vector3(-w*.18,h*.78,frontZ-.04),new THREE.Vector3(w*.18,h*.78,frontZ-.04),.025,gold);
 block(g,w*.18,.12,.2,0,h*.78,frontZ-.04,dark);
}
else if(kind==="cup"){
 const radius=Math.max(.12,Math.min(w,d)*.42),cupHeight=Math.max(.3,h*.72),wall=Math.max(.008,Math.min(.05,(p.wallThickness??3)*s));
 const outer=new THREE.Mesh(new THREE.CylinderGeometry(radius*.82,radius,cupHeight,48,1,true),gold);outer.position.y=cupHeight/2;g.add(outer);
 const inner=new THREE.Mesh(new THREE.CylinderGeometry(Math.max(.04,radius*.82-wall),Math.max(.04,radius-wall),cupHeight*.96,48,1,true,0,Math.PI*2),dark);inner.position.y=cupHeight/2+wall*.2;g.add(inner);
 const base=new THREE.Mesh(new THREE.CylinderGeometry(radius*.94,radius*.94,wall*2,48),gold);base.position.y=wall;g.add(base);
 const handle=new THREE.Mesh(new THREE.TorusGeometry(cupHeight*.22,wall*2.2,12,36,Math.PI*1.55),gold);handle.position.set(radius*.95,cupHeight*.55,0);handle.rotation.z=Math.PI/2;g.add(handle);
}
else if(kind==="bus-model"){
 const floorY=.22,bodyH=h*.78,bodyD=d*.9,bodyW=w*.88;
 const shell=new THREE.MeshStandardMaterial({color:"#c8a45d",metalness:.45,roughness:.38,transparent:true,opacity:.3,side:THREE.DoubleSide});
 block(g,bodyW,bodyH,bodyD,0,floorY+bodyH/2,0,shell);
 block(g,bodyW*.96,.12,bodyD*.96,0,floorY,0,dark);
 block(g,bodyW*.96,.08,bodyD*.96,0,floorY+bodyH,0,silver);
 // Panoramic front windscreen and configurable side windows.
 block(g,bodyW*.72,bodyH*.28,.018,0,floorY+bodyH*.76,bodyD*.505,mat("#263b45",.25,.18));
 const windowCount=Math.max(0,Math.min(40,p.windowCount??10));
 for(const side of [-1,1]){
  for(let i=0;i<windowCount;i++){
   const z=windowCount===1?0:-bodyD*.38+i*(bodyD*.76/(windowCount-1));
   block(g,.018,bodyH*.3,bodyD/(windowCount+1)*.72,side*(bodyW/2+.012),floorY+bodyH*.7,z,mat("#263b45",.2,.2));
  }
 }
 // Render exactly the configured number of doors, distributed along the bus sides.
 const doorCount=Math.max(1,Math.min(6,Math.floor(p.doorCount??2)));
 for(let i=0;i<doorCount;i++){
  const side=i%2===0?1:-1;
  const sideIndex=Math.floor(i/2);
  const sideDoorCount=Math.ceil((doorCount-(side===-1?1:0))/2);
  const z=sideDoorCount===1?bodyD*.28:bodyD*.28-sideIndex*(bodyD*.56/Math.max(1,sideDoorCount-1));
  block(g,.025,bodyH*.68,bodyD*.105,side*(bodyW/2+.02),floorY+bodyH*.35,z,dark);
  block(g,.03,bodyH*.56,bodyD*.08,side*(bodyW/2+.04),floorY+bodyH*.37,z,mat("#32464b",.2,.25));
 }
 // Front and rear axles with four concept wheels.
 const wheelR=Math.max(.11,Math.min(.22,h*.14));
 for(const z of [-bodyD*.31,bodyD*.31]){
  for(const side of [-1,1]){
   const wheel=new THREE.Mesh(new THREE.CylinderGeometry(wheelR,wheelR,.11,32),rubber);
   wheel.rotation.z=Math.PI/2;wheel.position.set(side*(bodyW/2+.045),wheelR,z);g.add(wheel);
   const hub=new THREE.Mesh(new THREE.CylinderGeometry(wheelR*.45,wheelR*.45,.12,24),silver);
   hub.rotation.z=Math.PI/2;hub.position.set(side*(bodyW/2+.05),wheelR,z);g.add(hub);
  }
 }
 // Render exactly the configured seat count in two columns.
 const seatCount=Math.max(1,Math.min(100,Math.floor(p.seatCount??40)));
 const seatRows=Math.ceil(seatCount/2);
 for(let i=0;i<seatCount;i++){
  const side=i%2===0?-1:1;
  const row=Math.floor(i/2);
  const z=seatRows===1?0:-bodyD*.35+row*(bodyD*.7/(seatRows-1));
  block(g,bodyW*.22,.07,.16,side*bodyW*.19,floorY+.3,z,gold);
  block(g,bodyW*.22,.2,.045,side*bodyW*.19,floorY+.43,z-bodyD*.035,dark);
 }
 block(g,bodyW*.28,.045,.06,0,floorY+bodyH*.25,bodyD*.515,silver);
}
else if(kind==="caravan"){
 const floorY=.16,bodyH=h*.82,bodyD=d*.9,bodyW=w*.9;
 const bodyMat=new THREE.MeshStandardMaterial({color:"#d8d4c8",metalness:.18,roughness:.38,transparent:true,opacity:.24,side:THREE.DoubleSide}),glass=mat("#263e49",.25,.18),interior=mat("#92744d",.12,.72);
 // Semi-transparent shell keeps the conceptual interior visible in the 3D viewport.
 block(g,.035,bodyH,bodyD,bodyW/2,floorY+bodyH/2,0,bodyMat);
 block(g,.035,bodyH,bodyD,-bodyW/2,floorY+bodyH/2,0,bodyMat);
 block(g,bodyW,.035,bodyD,0,floorY,0,dark);
 block(g,bodyW,.035,bodyD,0,floorY+bodyH,0,silver);
 block(g,bodyW,bodyH,.035,0,floorY+bodyH/2,-bodyD/2,bodyMat);
 block(g,bodyW,bodyH,.035,0,floorY+bodyH/2,bodyD/2,bodyMat);
 // Front towing A-frame and hitch for a towable caravan.
 beam(g,new THREE.Vector3(-bodyW*.34,floorY,-bodyD*.48),new THREE.Vector3(0,floorY,-bodyD*.72),.035,silver);
 beam(g,new THREE.Vector3(bodyW*.34,floorY,-bodyD*.48),new THREE.Vector3(0,floorY,-bodyD*.72),.035,silver);
 block(g,.12,.12,.18,0,floorY,-bodyD*.74,silver);
 // Side windows and entry door.
 const windowCount=Math.max(0,Math.min(40,p.windowCount??4));
 for(const side of [-1,1]){
  for(let i=0;i<windowCount;i++){
   const z=-bodyD*.36+i*(bodyD*.72/Math.max(1,windowCount-1));
   block(g,.018,bodyH*.25,bodyD*.72/Math.max(1,windowCount+1),side*(bodyW/2+.012),floorY+bodyH*.68,z,glass);
  }
  // Configurable entry doors are distributed across both sides.
  const doorCount=Math.max(1,Math.min(6,Math.floor(p.doorCount??1)));
  const sideDoorCount=Math.ceil(doorCount/2);
  for(let door=0;door<doorCount;door++){
   if((door%2===0?1:-1)!==side) continue;
   const index=Math.floor(door/2);
   const doorZ=sideDoorCount===1?bodyD*.05:-bodyD*.2+index*(bodyD*.4/Math.max(1,sideDoorCount-1));
   block(g,.026,bodyH*.72,bodyD*.12,side*(bodyW/2+.02),floorY+bodyH*.38,doorZ,dark);
   block(g,.03,bodyH*.64,bodyD*.105,side*(bodyW/2+.04),floorY+bodyH*.4,doorZ,bodyMat);
  }
 }
 // Interior zones: beds at the rear, kitchen counter, and compact washroom enclosure.
 const beds=Math.max(0,Math.min(10,Math.floor(p.bedCount??2)));
 const sleepingCapacity=Math.max(0,Math.min(20,Math.floor(p.sleepingCapacity??4)));
 for(let i=0;i<beds;i++){
  const z=bodyD*.28-(i%2)*bodyD*.22;
  const x=(i%2===0?1:-1)*bodyW*.22;
  block(g,bodyW*.34,.12,bodyD*.18,x,floorY+.2,z,interior);
  block(g,bodyW*.34,.035,bodyD*.17,x,floorY+.28,z,mat("#e7dfcf",.05,.85));
 }
 // Visible pillows reflect the configured sleeping capacity, distributed over the beds.
 for(let i=0;i<sleepingCapacity;i++){
  if(beds===0) break;
  const bedIndex=i%beds;
  const z=bodyD*.28-(bedIndex%2)*bodyD*.22-bodyD*.055;
  const x=(bedIndex%2===0?1:-1)*bodyW*.22+(i>=beds?((i%2===0)?-1:1)*bodyW*.075:0);
  block(g,bodyW*.075,.035,bodyD*.055,x,floorY+.325,z,mat("#f2eee4",.02,.9));
 }
 block(g,bodyW*.22,.28,bodyD*.34,-bodyW*.32,floorY+.18,-bodyD*.2,interior);
 block(g,bodyW*.24,.08,bodyD*.36,-bodyW*.32,floorY+.36,-bodyD*.2,silver);
 block(g,bodyW*.28,bodyH*.65,bodyD*.2,bodyW*.32,floorY+bodyH*.34,bodyD*.28,mat("#b9b3a5",.05,.8));
 // Fresh-water tank: visible cylindrical vessel sized proportionally to entered capacity.
 const tankCapacity=Math.max(0,Math.min(2000,Math.floor(p.waterTankCapacity??100)));
 if(tankCapacity>0){
  const tankRadius=Math.max(.045,Math.min(bodyW*.11,bodyH*.16)*Math.sqrt(tankCapacity/2000));
  const tankLength=Math.max(.12,Math.min(bodyD*.34,.12+Math.sqrt(tankCapacity/2000)*bodyD*.28));
  const tank=new THREE.Mesh(new THREE.CylinderGeometry(tankRadius,tankRadius,tankLength,32),mat("#6d9eaa",.25,.3));
  tank.rotation.x=Math.PI/2;
  tank.position.set(-bodyW*.32,floorY+tankRadius+.035,-bodyD*.02);
  g.add(tank);
  const tankCap=new THREE.Mesh(new THREE.CylinderGeometry(tankRadius*.22,tankRadius*.22,.025,20),gold);
  tankCap.position.set(-bodyW*.32,floorY+tankRadius*2+.04,-bodyD*.02);
  g.add(tankCap);
 }
 // Axles and wheels on both sides.
 const axleCount=Math.max(1,Math.min(3,p.axleCount??2)),wheelR=Math.max(.12,Math.min(.24,h*.14));
 for(let axle=0;axle<axleCount;axle++){
  const z=-bodyD*.28+axle*(bodyD*.56/Math.max(1,axleCount-1));
  for(const side of [-1,1]){
   const wheel=new THREE.Mesh(new THREE.CylinderGeometry(wheelR,wheelR,.12,32),rubber);
   wheel.rotation.z=Math.PI/2;wheel.position.set(side*(bodyW/2+.055),wheelR,z);g.add(wheel);
   const hub=new THREE.Mesh(new THREE.CylinderGeometry(wheelR*.42,wheelR*.42,.13,24),silver);
   hub.rotation.z=Math.PI/2;hub.position.set(side*(bodyW/2+.06),wheelR,z);g.add(hub);
  }
 }
 // Solar panels on roof.
 const panels=Math.max(0,Math.min(12,p.solarPanelCount??2));
 for(let i=0;i<panels;i++){
  const x=(i-(panels-1)/2)*bodyW*.16;
  block(g,bodyW*.14,.025,bodyD*.2,x,floorY+bodyH+.045,0,mat("#1d3342",.55,.25));
 }
}
else if(kind==="electric-heater"){
 const bodyW=w*.72,bodyH=h*.88,bodyD=d*.42,baseY=.08;
 const casing=mat("#303633",.42,.32),reflector=mat("#b9a16d",.72,.25),glow=mat("#9b3d20",.25,.38);
 block(g,bodyW,bodyH,bodyD,0,baseY+bodyH/2,0,casing);
 block(g,bodyW*.82,bodyH*.68,.025,0,baseY+bodyH*.53,bodyD*.51,reflector);
 const levels=Math.max(1,Math.min(5,p.heaterLevels??3));
 for(let i=0;i<levels;i++){const y=baseY+bodyH*.25+i*(bodyH*.48/Math.max(1,levels-1));block(g,bodyW*.68,.035,.035,0,y,bodyD*.54,glow);}
 for(let i=0;i<9;i++) block(g,bodyW*.86,.012,.025,0,baseY+bodyH*.16+i*bodyH*.075,bodyD*.57,silver);
 block(g,bodyW*.25,.12,.08,0,baseY+bodyH*.9,bodyD*.05,dark);
 for(const side of [-1,1]) block(g,.1,.08,bodyD*.7,side*bodyW*.34,.06,0,silver);
 block(g,bodyW*.22,.06,.12,0,.035,0,gold);
}
else if(kind==="microwave"){
 const caseW=w*.9,caseH=h*.78,caseD=d*.72,doorW=caseW*.62;
 const shell=mat("#b7b9b7",.72,.24),glass=mat("#17252a",.28,.18);
 block(g,caseW,caseH,caseD,0,caseH/2+.08,0,shell);
 block(g,doorW,caseH*.78,.035,-caseW*.12,caseH*.52+.08,caseD*.51,glass);
 block(g,doorW*.88,caseH*.68,.012,-caseW*.12,caseH*.52+.08,caseD*.535,dark);
 block(g,.045,caseH*.74,.055,caseW*.31,caseH*.52+.08,caseD*.54,gold);
 const cavityW=caseW*.68,cavityH=caseH*.62,cavityD=caseD*.68;
 block(g,cavityW,cavityH,cavityD,0,cavityH/2+.12,0,dark);
 const plateR=Math.max(.08,Math.min(cavityW*.38,(p.turntableDiameter??270)*s/2));
 const plate=new THREE.Mesh(new THREE.CylinderGeometry(plateR,plateR,.025,48),silver);plate.position.set(0,.16,0);g.add(plate);
 const controlW=caseW*.22;block(g,controlW,caseH*.7,.04,caseW*.38,caseH*.52+.08,caseD*.51,dark);
 for(let i=0;i<2;i++){const knob=new THREE.Mesh(new THREE.CylinderGeometry(.055,.055,.035,24),gold);knob.rotation.x=Math.PI/2;knob.position.set(caseW*.38,caseH*(.7-i*.18)+.08,caseD*.55);g.add(knob);}
 block(g,caseW*.28,.035,.08,0,.08,0,dark);
}
else if(kind==="custom-product"){
 // Universal blank product base: users add and size their own components in the parts editor.
 block(g,w,.06,d,0,.03,0,dark);
 block(g,w*.92,.025,d*.92,0,.075,0,gold);
}
else{const flangeR=Math.max(.08,Math.min(w*.46,(p.flangeDiameter??90)*s/2));const shaftR=Math.max(.025,Math.min(w*.3,(p.shaftDiameter??24)*s/2));const holeRadius=Math.max(.012,Math.min(.035,flangeR*.045));const pitchRadius=Math.min(flangeR-holeRadius*1.5,Math.max(shaftR+holeRadius*2,flangeR*.72));const flangeShape=new THREE.Shape();flangeShape.absarc(0,0,flangeR,0,Math.PI*2,false);for(const a of getBoltHoleAngles(p.boltHoleCount??4)){const holePath=new THREE.Path();holePath.absarc(Math.cos(a)*pitchRadius,Math.sin(a)*pitchRadius,holeRadius,0,Math.PI*2,true);flangeShape.holes.push(holePath);}const flangeGeometry=new THREE.ExtrudeGeometry(flangeShape,{depth:.12,bevelEnabled:false,curveSegments:48});flangeGeometry.rotateX(Math.PI/2);const flange=new THREE.Mesh(flangeGeometry,new THREE.MeshStandardMaterial({color:"#aeb5b4",metalness:.8,roughness:.25,side:THREE.DoubleSide}));flange.position.y=.02;g.add(flange);const shaft=new THREE.Mesh(new THREE.CylinderGeometry(shaftR,shaftR,h*.8,32),gold);shaft.position.y=h*.4;g.add(shaft);const cap=new THREE.Mesh(new THREE.CylinderGeometry(w*.2,w*.2,.12,40),dark);cap.position.y=h*.82;g.add(cap);}
const customMaterial=mat("#c8a45d",.68,.32);const colorMaterials=new Map<string,THREE.MeshStandardMaterial>();const partMaterial=(color?:string)=>{if(!color)return customMaterial;let material=colorMaterials.get(color);if(!material){material=mat(color,.35,.45);colorMaterials.set(color,material);}return material;};g.userData.mmScale=s;
let customPartOffsetZ=-d/2;
customParts.forEach((part)=>{
 const count=Math.min(8,Math.max(0,part.quantity));
 const pw=Math.max(.025,part.dimensions.width*s),ph=Math.max(.025,part.dimensions.height*s),pd=Math.max(.025,part.dimensions.depth*s);
 const spacing=Math.max(pw,pd)+.1;
 for(let instance=0;instance<count;instance++){
  const column=instance%4,row=Math.floor(instance/4);
  const x=w/2+.35+column*spacing;
  const z=customPartOffsetZ+row*spacing;
  // Each instance is a pivot (position, user rotation, Studio scale) holding a mesh in its base orientation.
  const material=partMaterial(part.color);
  let mesh:THREE.Mesh;
  if(part.shape==="cylinder"){
   mesh=new THREE.Mesh(new THREE.CylinderGeometry(pw/2,pw/2,ph,32),material);mesh.scale.z=pd/pw;
  }else if(part.shape==="ring"){
   const outer=pw/2;
   const inner=pd/2;
   const tube=Math.max(.004,(outer-inner)/2);
   mesh=new THREE.Mesh(new THREE.TorusGeometry((outer+inner)/2,tube,12,40),material);
   mesh.rotation.x=Math.PI/2;
   mesh.scale.z=ph/Math.max(.008,2*tube);
  }else{
   mesh=new THREE.Mesh(new THREE.BoxGeometry(pw,ph,pd),material);
  }
  const pivot=new THREE.Group();
  if(part.position){pivot.position.set((part.position.x+column*(part.dimensions.width+10))*s,part.position.y*s,(part.position.z+row*(part.dimensions.depth+10))*s);}else{pivot.position.set(x,ph/2,z);}
  if(part.rotation)pivot.rotation.set(THREE.MathUtils.degToRad(part.rotation.x),THREE.MathUtils.degToRad(part.rotation.y),THREE.MathUtils.degToRad(part.rotation.z));
  const outline=new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry),new THREE.LineBasicMaterial({color:"#f0d28b",transparent:true,opacity:.72}));
  mesh.add(outline);
  mesh.castShadow=true;mesh.receiveShadow=true;
  mesh.userData.partCode=part.code;
  mesh.userData.partName=part.name;
  pivot.userData.partCode=part.code;
  pivot.userData.partInstance=instance;
  pivot.userData.autoPlaced=!part.position;
  pivot.add(mesh);
  g.add(pivot);
 }
 customPartOffsetZ+=spacing*2+.25;
});
return g;}

/** Draft drawing shown in 3D: closed shapes extruded by the CAD thickness, everything else as lines. 1 unit = 1 m, Draft (500,310) at the origin. */
export function buildCadOverlay(cadShapes:Array<{id:number;type:string;points:{x:number;y:number}[];layer:string}>,cadThickness:number):THREE.Group{
const cadOverlay=new THREE.Group();cadOverlay.name="BELORA 2D drawing overlay";
 const cadMaterial=new THREE.LineBasicMaterial({color:"#d8b56c"});
 const addCadPath=(points:{x:number;y:number}[],closed=false)=>{if(points.length<2)return;const vertices=points.map(p=>new THREE.Vector3((p.x-500)/1000,.012,-(p.y-310)/1000));if(closed)vertices.push(vertices[0].clone());const geometry=new THREE.BufferGeometry().setFromPoints(vertices);cadOverlay.add(new THREE.Line(geometry,cadMaterial));};
 for(const shape of cadShapes){
  const pts=shape.points;if(pts.length<2)continue;
  if(shape.type==="rect"){
   const [a,b]=pts,x1=Math.min(a.x,b.x),x2=Math.max(a.x,b.x),y1=Math.min(a.y,b.y),y2=Math.max(a.y,b.y);
   const width=(x2-x1)/1000,depth=(y2-y1)/1000,thickness=Math.max(1,Math.min(300,cadThickness))/1000;
   if(width>0&&depth>0){
    const panel=new THREE.Mesh(new THREE.BoxGeometry(width,thickness,depth),new THREE.MeshStandardMaterial({color:"#c8a45d",metalness:.55,roughness:.34}));
    panel.position.set(((x1+x2)/2-500)/1000,thickness/2, -((y1+y2)/2-310)/1000);
    panel.castShadow=true;panel.receiveShadow=true;panel.userData.cadShapeId=shape.id;cadOverlay.add(panel);
   }
   addCadPath([{x:x1,y:y1},{x:x2,y:y1},{x:x2,y:y2},{x:x1,y:y2}],true);
  }
  else if(shape.type==="circle"){
   const [a,b]=pts,r=Math.hypot(b.x-a.x,b.y-a.y),radius=r/1000,thickness=Math.max(1,Math.min(300,cadThickness))/1000;
   if(radius>0){
    const cylinder=new THREE.Mesh(new THREE.CylinderGeometry(radius,radius,thickness,64),new THREE.MeshStandardMaterial({color:"#c8a45d",metalness:.55,roughness:.34}));
    cylinder.position.set((a.x-500)/1000,thickness/2,-(a.y-310)/1000);
    cylinder.castShadow=true;cylinder.receiveShadow=true;cylinder.userData.cadShapeId=shape.id;cadOverlay.add(cylinder);
   }
   addCadPath(Array.from({length:65},(_,i)=>({x:a.x+Math.cos(i/64*Math.PI*2)*r,y:a.y+Math.sin(i/64*Math.PI*2)*r})),false);
  }
  else if(shape.type==="poly"){
   const thickness=Math.max(1,Math.min(300,cadThickness))/1000;
   const clean=pts.filter((p,i)=>Number.isFinite(p.x)&&Number.isFinite(p.y)&&(!i||Math.hypot(p.x-pts[i-1].x,p.y-pts[i-1].y)>.001));
   if(clean.length>=3){
    const polygon=new THREE.Shape();
    polygon.moveTo((clean[0].x-500)/1000,-(clean[0].y-310)/1000);
    for(const p of clean.slice(1))polygon.lineTo((p.x-500)/1000,-(p.y-310)/1000);
    polygon.closePath();
    if(Math.abs(THREE.ShapeUtils.area(polygon.getPoints()))>1e-8){
     const geometry=new THREE.ExtrudeGeometry(polygon,{depth:thickness,bevelEnabled:false,curveSegments:1});
     geometry.rotateX(Math.PI/2);
     const solid=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({color:"#c8a45d",metalness:.55,roughness:.34}));
     solid.position.y=thickness/2;solid.castShadow=true;solid.receiveShadow=true;solid.userData.cadShapeId=shape.id;cadOverlay.add(solid);
    }
   }
   addCadPath(clean,true);
  }
  else if(shape.type!=="text")addCadPath(pts,false);
 }
  return cadOverlay;
}

export default function EngineeringViewport({kind,dimensions,parameters,customParts,cadShapes,cadThickness}:{kind:Kind;dimensions:Dimensions;parameters:Parameters;customParts:CustomPart[];cadShapes:Array<{id:number;type:string;points:{x:number;y:number}[];layer:string}>;cadThickness:number}){const host=useRef<HTMLDivElement>(null);useEffect(()=>{const node=host.current;if(!node)return;const scene=new THREE.Scene();scene.background=new THREE.Color("#101310");const camera=new THREE.PerspectiveCamera(38,1,.01,100);camera.position.set(3.2,2.4,3.8);const renderer=new THREE.WebGLRenderer({antialias:true});applyStudioLook(renderer,scene);renderer.setPixelRatio(Math.min(window.devicePixelRatio,2));renderer.shadowMap.enabled=true;renderer.outputColorSpace=THREE.SRGBColorSpace;node.appendChild(renderer.domElement);scene.add(new THREE.HemisphereLight("#e8e5dc","#34382f",2));const key=new THREE.DirectionalLight("#fff1cf",3);key.position.set(4,6,5);scene.add(key);const fill=new THREE.DirectionalLight("#a7b6c8",1.1);fill.position.set(-4,2,-3);scene.add(fill);const grid=new THREE.GridHelper(4,32,"#625638","#30352e");grid.position.y=-.03;scene.add(grid);const assembly=build(kind,dimensions,parameters,customParts);scene.add(assembly);
 const cadOverlay=buildCadOverlay(cadShapes,cadThickness);
 scene.add(cadOverlay);const bounds=new THREE.Box3().setFromObject(assembly).union(new THREE.Box3().setFromObject(cadOverlay));const center=bounds.getCenter(new THREE.Vector3());const sphere=bounds.getBoundingSphere(new THREE.Sphere());const fitDistance=Math.max(2,sphere.radius/Math.sin(THREE.MathUtils.degToRad(camera.fov/2))*1.25);camera.position.copy(center).add(new THREE.Vector3(1,.75,1).normalize().multiplyScalar(fitDistance));camera.near=Math.max(.01,fitDistance/1000);camera.far=Math.max(100,fitDistance*20);camera.updateProjectionMatrix();const controls=new OrbitControls(camera,renderer.domElement);controls.enableDamping=true;controls.target.copy(center);controls.update();const resize=()=>{if(!node.clientWidth||!node.clientHeight)return;camera.aspect=node.clientWidth/node.clientHeight;camera.updateProjectionMatrix();renderer.setSize(node.clientWidth,node.clientHeight);};const observer=new ResizeObserver(resize);observer.observe(node);resize();let active=true,frame=0;const draw=()=>{if(!active)return;frame=requestAnimationFrame(draw);controls.update();renderer.render(scene,camera);};draw();return()=>{active=false;cancelAnimationFrame(frame);observer.disconnect();controls.dispose();scene.traverse(o=>{if(o instanceof THREE.Mesh||o instanceof THREE.Line){o.geometry.dispose();(Array.isArray(o.material)?o.material:[o.material]).forEach(m=>m.dispose());}});renderer.dispose();renderer.domElement.remove();};},[kind,dimensions.width,dimensions.height,dimensions.depth,parameters.wheelDiameter,parameters.seatWidth,parameters.casterDiameter,parameters.boardThickness,parameters.pcbLayers,parameters.connectorCount,parameters.shaftDiameter,parameters.flangeDiameter,parameters.boltHoleCount,dimensions,parameters,customParts,cadShapes,cadThickness]);return <div className="engineering-viewport-wrap"><div className="engineering-viewport-heading"><b>نموذج ثلاثي الأبعاد تفاعلي</b><small>اسحب للتدوير · مرّر للتقريب · خطوط CAD تعرض الرسم على أرضية المشهد · معاينة حتى 8 نسخ لكل مكوّن</small></div><div className="engineering-viewport" ref={host}/><p className="engineering-viewport-foot">نموذج تصوري أولي، وليس مخطط تصنيع أو اعتماد سلامة.</p></div>;}

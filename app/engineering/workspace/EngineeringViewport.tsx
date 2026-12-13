"use client";
import { useEffect, useRef } from "react";
import * as THREE from "three";
import { getBoltHoleAngles } from "@/lib/engineering";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
type Kind="electronics"|"wheelchair"|"mechanical";type Dimensions={width:number;height:number;depth:number};type CustomPart={code:string;name:string;quantity:number;shape:"box"|"cylinder"|"ring";dimensions:Dimensions};type Parameters={wheelDiameter?:number;seatWidth?:number;casterDiameter?:number;boardThickness?:number;pcbLayers?:number;connectorCount?:number;shaftDiameter?:number;flangeDiameter?:number;boltHoleCount?:number};
const mat=(c:string,m=.3,r=.5)=>new THREE.MeshStandardMaterial({color:c,metalness:m,roughness:r});
function beam(g:THREE.Group,a:THREE.Vector3,b:THREE.Vector3,r:number,m:THREE.Material){const v=new THREE.Vector3().subVectors(b,a);const o=new THREE.Mesh(new THREE.CylinderGeometry(r,r,v.length(),16),m);o.position.copy(a).add(b).multiplyScalar(.5);o.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),v.normalize());o.castShadow=true;g.add(o);}
function block(g:THREE.Group,w:number,h:number,d:number,x:number,y:number,z:number,m:THREE.Material){const o=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),m);o.position.set(x,y,z);o.castShadow=true;g.add(o);}
function build(kind:Kind,dim:Dimensions,p:Parameters,customParts:CustomPart[]){const g=new THREE.Group(),gold=mat("#c8a45d",.7,.3),dark=mat("#252a28"),rubber=mat("#101214",0,.9),silver=mat("#aeb5b4",.8,.25),board=mat("#244c3b");const s=1.65/Math.max(dim.width,dim.height,dim.depth,1),w=Math.max(.55,dim.width*s),h=Math.max(.5,dim.height*s),d=Math.max(.5,dim.depth*s);
if(kind==="wheelchair"){const R=Math.max(.12,Math.min((p.wheelDiameter??600)*s/2,h*.36,d*.28)),track=Math.max(.4,Math.min(w*.78,(p.seatWidth??450)*s*1.2)),sy=h*.48,fz=d*.32,rz=-d*.28;for(const side of [-1,1]){const x=side*track/2;const wheel=new THREE.Mesh(new THREE.TorusGeometry(R,.035,12,48),rubber);wheel.position.set(x,R,rz);wheel.rotation.y=Math.PI/2;g.add(wheel);const hub=new THREE.Mesh(new THREE.CylinderGeometry(.055,.055,.12,24),silver);hub.rotation.z=Math.PI/2;hub.position.set(x,R,rz);g.add(hub);for(let i=0;i<12;i++){const a=i*Math.PI*2/12;beam(g,new THREE.Vector3(x,R,rz),new THREE.Vector3(x,R+Math.cos(a)*R*.88,rz+Math.sin(a)*R*.88),.009,silver);}const casterRadius=Math.max(.035,Math.min((p.casterDiameter??100)*s/2,R*.42));const caster=new THREE.Mesh(new THREE.TorusGeometry(casterRadius,.025,10,28),rubber);caster.position.set(x*.86,R*.3,fz);caster.rotation.y=Math.PI/2;g.add(caster);beam(g,new THREE.Vector3(x,sy,rz),new THREE.Vector3(x,h*.9,rz-.08),.025,gold);beam(g,new THREE.Vector3(x,sy,rz),new THREE.Vector3(x,sy,fz),.025,gold);block(g,.07,.045,d*.28,x,sy+.13,(fz+rz)/2,dark);block(g,.07,.045,d*.22,x,h*.72,rz-.08,dark);beam(g,new THREE.Vector3(x,sy+.28,rz),new THREE.Vector3(x,sy+.28,fz*.78),.018,gold);block(g,.07,.035,d*.2,x*.94,sy-.22,fz*.72,dark);}beam(g,new THREE.Vector3(-track/2,sy,rz),new THREE.Vector3(track/2,sy,rz),.025,gold);beam(g,new THREE.Vector3(-track/2,h*.9,rz-.08),new THREE.Vector3(track/2,h*.9,rz-.08),.025,gold);}
else if(kind==="electronics"){block(g,w*.92,Math.max(.012,(p.boardThickness??2)*s),d*.92,0,0,0,board);block(g,w*.3,.09,d*.28,0,.07,0,mat("#171b20",.5,.3));for(let row=0;row<Math.min(4,Math.max(1,(p.pcbLayers??2)/2));row++)for(let i=0;i<8;i++)block(g,w*.035,.025,d*.035,(i-3.5)*w*.065,.055,(row?1:-1)*d*.2,silver);for(let i=0;i<Math.min(12,p.connectorCount??4);i++)block(g,w*.035,.035,d*.08,(i-(Math.min(12,p.connectorCount??4)-1)/2)*w*.07,.055,-d*.34,gold);for(let i=0;i<5;i++){const x=(i-2)*w*.11;beam(g,new THREE.Vector3(x,.03,-d*.12),new THREE.Vector3(x*.65,.03,d*.32),.006,gold);}}
else{const flangeR=Math.max(.08,Math.min(w*.46,(p.flangeDiameter??90)*s/2));const shaftR=Math.max(.025,Math.min(w*.3,(p.shaftDiameter??24)*s/2));const holeRadius=Math.max(.012,Math.min(.035,flangeR*.045));const pitchRadius=Math.min(flangeR-holeRadius*1.5,Math.max(shaftR+holeRadius*2,flangeR*.72));const flangeShape=new THREE.Shape();flangeShape.absarc(0,0,flangeR,0,Math.PI*2,false);for(const a of getBoltHoleAngles(p.boltHoleCount??4)){const holePath=new THREE.Path();holePath.absarc(Math.cos(a)*pitchRadius,Math.sin(a)*pitchRadius,holeRadius,0,Math.PI*2,true);flangeShape.holes.push(holePath);}const flangeGeometry=new THREE.ExtrudeGeometry(flangeShape,{depth:.12,bevelEnabled:false,curveSegments:48});flangeGeometry.rotateX(Math.PI/2);const flange=new THREE.Mesh(flangeGeometry,new THREE.MeshStandardMaterial({color:"#aeb5b4",metalness:.8,roughness:.25,side:THREE.DoubleSide}));flange.position.y=.02;g.add(flange);const shaft=new THREE.Mesh(new THREE.CylinderGeometry(shaftR,shaftR,h*.8,32),gold);shaft.position.y=h*.4;g.add(shaft);const cap=new THREE.Mesh(new THREE.CylinderGeometry(w*.2,w*.2,.12,40),dark);cap.position.y=h*.82;g.add(cap);}
const customMaterial=mat("#c8a45d",.68,.32);
let customPartOffsetZ=-d/2;
customParts.forEach((part)=>{
 const count=Math.min(8,Math.max(0,part.quantity));
 const pw=Math.max(.025,part.dimensions.width*s),ph=Math.max(.025,part.dimensions.height*s),pd=Math.max(.025,part.dimensions.depth*s);
 const spacing=Math.max(pw,pd)+.1;
 for(let instance=0;instance<count;instance++){
  const column=instance%4,row=Math.floor(instance/4);
  const x=w/2+.35+column*spacing;
  const z=customPartOffsetZ+row*spacing;
  let mesh:THREE.Mesh;
  if(part.shape==="cylinder"){
   mesh=new THREE.Mesh(new THREE.CylinderGeometry(pw/2,pw/2,ph,32),customMaterial);
  }else if(part.shape==="ring"){
   const outer=pw/2;
   const inner=pd/2;
   const tube=Math.max(.004,(outer-inner)/2);
   mesh=new THREE.Mesh(new THREE.TorusGeometry((outer+inner)/2,tube,12,40),customMaterial);
   mesh.rotation.x=Math.PI/2;
   mesh.scale.y=Math.max(.2,Math.min(2,ph/Math.max(.01,pw)));
  }else{
   mesh=new THREE.Mesh(new THREE.BoxGeometry(pw,ph,pd),customMaterial);
  }
  mesh.position.set(x,ph/2,z);
  mesh.castShadow=true;mesh.receiveShadow=true;
  mesh.userData.partCode=part.code;
  mesh.userData.partName=part.name;
  g.add(mesh);
 }
 customPartOffsetZ+=spacing*2+.25;
});
return g;}
export default function EngineeringViewport({kind,dimensions,parameters,customParts}:{kind:Kind;dimensions:Dimensions;parameters:Parameters;customParts:CustomPart[]}){const host=useRef<HTMLDivElement>(null);useEffect(()=>{const node=host.current;if(!node)return;const scene=new THREE.Scene();scene.background=new THREE.Color("#101310");const camera=new THREE.PerspectiveCamera(38,1,.01,100);camera.position.set(3.2,2.4,3.8);const renderer=new THREE.WebGLRenderer({antialias:true});renderer.setPixelRatio(Math.min(window.devicePixelRatio,2));renderer.shadowMap.enabled=true;renderer.outputColorSpace=THREE.SRGBColorSpace;node.appendChild(renderer.domElement);scene.add(new THREE.HemisphereLight("#e8e5dc","#34382f",2));const key=new THREE.DirectionalLight("#fff1cf",3);key.position.set(4,6,5);scene.add(key);const fill=new THREE.DirectionalLight("#a7b6c8",1.1);fill.position.set(-4,2,-3);scene.add(fill);const grid=new THREE.GridHelper(4,32,"#625638","#30352e");grid.position.y=-.03;scene.add(grid);const assembly=build(kind,dimensions,parameters,customParts);scene.add(assembly);const bounds=new THREE.Box3().setFromObject(assembly);const center=bounds.getCenter(new THREE.Vector3());const sphere=bounds.getBoundingSphere(new THREE.Sphere());const fitDistance=Math.max(2,sphere.radius/Math.sin(THREE.MathUtils.degToRad(camera.fov/2))*1.25);camera.position.copy(center).add(new THREE.Vector3(1,.75,1).normalize().multiplyScalar(fitDistance));camera.near=Math.max(.01,fitDistance/1000);camera.far=Math.max(100,fitDistance*20);camera.updateProjectionMatrix();const controls=new OrbitControls(camera,renderer.domElement);controls.enableDamping=true;controls.target.copy(center);controls.update();const resize=()=>{if(!node.clientWidth||!node.clientHeight)return;camera.aspect=node.clientWidth/node.clientHeight;camera.updateProjectionMatrix();renderer.setSize(node.clientWidth,node.clientHeight);};const observer=new ResizeObserver(resize);observer.observe(node);resize();let active=true,frame=0;const draw=()=>{if(!active)return;frame=requestAnimationFrame(draw);controls.update();renderer.render(scene,camera);};draw();return()=>{active=false;cancelAnimationFrame(frame);observer.disconnect();controls.dispose();scene.traverse(o=>{if(o instanceof THREE.Mesh){o.geometry.dispose();(Array.isArray(o.material)?o.material:[o.material]).forEach(m=>m.dispose());}});renderer.dispose();renderer.domElement.remove();};},[kind,dimensions.width,dimensions.height,dimensions.depth,parameters.wheelDiameter,parameters.seatWidth,parameters.casterDiameter,parameters.boardThickness,parameters.pcbLayers,parameters.connectorCount,parameters.shaftDiameter,parameters.flangeDiameter,parameters.boltHoleCount,dimensions,parameters,customParts]);return <div className="engineering-viewport-wrap"><div className="engineering-viewport-heading"><b>نموذج ثلاثي الأبعاد تفاعلي</b><small>اسحب للتدوير · مرّر للتقريب</small></div><div className="engineering-viewport" ref={host}/><p className="engineering-viewport-foot">نموذج تصوري أولي، وليس مخطط تصنيع أو اعتماد سلامة.</p></div>;}

import { allXrefShapes, xrefLayerStyles, type CadXref } from "./cad-xref";
import { calculateMechanicalHolePattern, type EngineeringProjectModel } from "./engineering";
import { buildCadDrawingDxf, sanitizeCadLayerName } from "./cad-drawing-export";
import { convertEngineeringModelUnits } from "./engineering-units";
type Entity = string[];
const pair = (code: number, value: string | number) => [String(code), String(value)];
function line(x1:number,y1:number,x2:number,y2:number,layer="OUTLINE"):Entity { return [...pair(0,"LINE"),...pair(8,layer),...pair(10,x1),...pair(20,y1),...pair(30,0),...pair(11,x2),...pair(21,y2),...pair(31,0)]; }
function circle(x:number,y:number,r:number,layer="OUTLINE"):Entity { return [...pair(0,"CIRCLE"),...pair(8,layer),...pair(10,x),...pair(20,y),...pair(30,0),...pair(40,r)]; }
function label(x:number,y:number,value:string,height=12,layer="ANNOTATION"):Entity { return [...pair(0,"TEXT"),...pair(8,layer),...pair(10,x),...pair(20,y),...pair(30,0),...pair(40,height),...pair(1,value.replace(/[^\x20-\x7E]/g,"?"))]; }
function rect(x:number,y:number,w:number,h:number,layer="OUTLINE"):Entity { return [line(x,y,x+w,y,layer),line(x+w,y,x+w,y+h,layer),line(x+w,y+h,x,y+h,layer),line(x,y+h,x,y,layer)].flat(); }
function horizontalDimension(x1:number,x2:number,y:number,referenceY:number,text:string):Entity[] {
 const tick=4, arrow=7;
 return [
  line(x1,referenceY,x1,y,"ANNOTATION"), line(x2,referenceY,x2,y,"ANNOTATION"),
  line(x1,y,x2,y,"ANNOTATION"),
  line(x1,y,x1+arrow,y+tick,"ANNOTATION"), line(x1,y,x1+arrow,y-tick,"ANNOTATION"),
  line(x2,y,x2-arrow,y+tick,"ANNOTATION"), line(x2,y,x2-arrow,y-tick,"ANNOTATION"),
  label((x1+x2)/2-text.length*2.5,y+8,text,8)
 ];
}
export function buildEngineeringDxf(sourceModel: EngineeringProjectModel): string {
 const model = sourceModel.units === "mm" ? sourceModel : convertEngineeringModelUnits(sourceModel, "mm");
 const entities:Entity[]=[];
 entities.push(label(0,model.dimensions.height+80,"BLORA CAD ENGINEERING - "+model.kind.toUpperCase()));
 entities.push(label(0,model.dimensions.height+55,"UNITS: "+model.units.toUpperCase()+" | CONCEPT ONLY"));
 if(model.kind==="wheelchair"){
  const r=(model.parameters.wheelDiameter??600)/2, y=r+35, x1=r+35, x2=x1+Math.max(250,model.parameters.seatWidth??450);
  entities.push(circle(x1,y,r),circle(x2,y,r));
  entities.push(line(x1,y+r,x2,y+r),line(x2,y+r,x2,y+r+180),line(x2,y+r+180,x1,y+r+180),line(x1,y+r+180,x1,y+30),line(x1,y+30,x2,y+30),circle(x2+100,35,Math.max(20,(model.parameters.casterDiameter??100)/2)));
  entities.push(label(x2+145,35,"FRONT CASTER",8));
  entities.push(label(0,-55,"REAR WHEEL DIA: "+(r*2)+" mm"),label(0,-78,"SEAT WIDTH: "+(model.parameters.seatWidth??"N/A")+" mm"),label(0,-95,"CASTER DIA: "+(model.parameters.casterDiameter??"N/A")+" mm"));
 } else if(model.kind==="electronics"){
  const w=model.dimensions.width,d=model.dimensions.depth,pad=Math.min(w,d)*0.12;
  entities.push(rect(0,0,w,d),rect(pad,pad,w*0.28,d*0.28,"COMPONENTS"),rect(w*0.58,pad,w*0.25,d*0.22,"COMPONENTS"));
  const connectorCount=model.parameters.connectorCount??4;
  for(let i=0;i<connectorCount;i++){const cx=w*(0.12+0.76*(i+1)/(connectorCount+1));entities.push(rect(cx-3,-8,6,8,"COMPONENTS"));}
  const thickness=model.parameters.boardThickness??1.6;
  entities.push(rect(0,-Math.max(4,thickness*3)-18,w,Math.max(4,thickness*3),"COMPONENTS"));
  entities.push(label(0,d+25,"PCB "+w+" x "+d+" mm"),label(0,d+5,"THICKNESS: "+thickness+" mm | LAYERS: "+(model.parameters.pcbLayers??"N/A")),label(0,d-15,"CONNECTORS: "+(model.parameters.connectorCount??"N/A")));
  entities.push(label(0,-Math.max(4,thickness*3)-28,"PCB SIDE PROFILE · THICKNESS NOT TO SCALE",8));
 } else {
  const shaft=(model.parameters.shaftDiameter??24)/2, flange=(model.parameters.flangeDiameter??90)/2;
  const pattern=calculateMechanicalHolePattern(shaft*2,flange*2);
  const cx=flange+20,cy=flange+20,boltCount=model.parameters.boltHoleCount??4,boltRadius=pattern.pitchCircleRadius,holeRadius=pattern.holeDiameter/2;
  entities.push(circle(cx,cy,flange),circle(cx,cy,shaft),circle(cx,cy,boltRadius,"ANNOTATION"));
  entities.push(...horizontalDimension(cx-boltRadius,cx+boltRadius,cy-flange-28,cy-flange,"PCD DIMENSION: "+(boltRadius*2).toFixed(1)+" mm"));
  const firstHoleAngle=0, firstHoleX=cx+Math.cos(firstHoleAngle)*boltRadius, firstHoleY=cy+Math.sin(firstHoleAngle)*boltRadius;
  entities.push(line(firstHoleX+holeRadius,firstHoleY,firstHoleX+holeRadius+24,firstHoleY+18,"ANNOTATION"));
  entities.push(label(firstHoleX+holeRadius+27,firstHoleY+18,"HOLE DIA: "+(holeRadius*2).toFixed(1)+" mm",7));
  for(let i=0;i<boltCount;i++){const angle=2*Math.PI*i/Math.max(1,boltCount);entities.push(circle(cx+Math.cos(angle)*boltRadius,cy+Math.sin(angle)*boltRadius,holeRadius,"COMPONENTS"));}
  const sideX=flange*2+80, shaftLength=model.dimensions.height, shaftWidth=shaft*2;
  entities.push(rect(sideX,0,shaftWidth,shaftLength,"COMPONENTS"));
  entities.push(rect(sideX-(flange-shaft),0,flange*2,Math.max(6,flange*.18),"OUTLINE"));
  entities.push(line(sideX+shaftWidth/2,-15,sideX+shaftWidth/2,shaftLength+15,"ANNOTATION"));
  entities.push(label(sideX+shaftWidth+10,shaftLength/2,"LENGTH: "+shaftLength+" mm",9));
  entities.push(label(0,-15,"SHAFT DIA: "+(shaft*2)+" mm"),label(0,-38,"FLANGE DIA: "+(flange*2)+" mm"),label(0,-55,"BOLT HOLES: "+(model.parameters.boltHoleCount??"N/A")),label(0,-72,"HOLE PCD: "+pattern.pitchCircleDiameter.toFixed(1)+" mm | HOLE DIA: "+pattern.holeDiameter.toFixed(1)+" mm",8));
 }
 model.customParts.forEach((part,index)=>{
  const {width,height,depth}=part.dimensions;
  // Saved positions are component centers, matching the 3D viewport and collision analysis.
  // Legacy unpositioned parts keep their separated fallback origin.
  const originX=part.position ? part.position.x-width/2 : 0;
  const originY=part.position ? part.position.y-height/2 : (-180-index*2600);
  const cx=originX+width/2,cy=originY+height/2;
  entities.push(label(originX,originY+Math.max(width,height)+45,part.code+" "+part.name+" x"+part.quantity,10));
  if(part.shape==="ring"){
   entities.push(circle(cx,cy,width/2,"COMPONENTS"),circle(cx,cy,depth/2,"COMPONENTS"));
   entities.push(label(originX,originY-18,"RING OUTER DIA: "+width+" mm | INNER DIA: "+depth+" mm | THICKNESS: "+height+" mm",8));
  }else if(part.shape==="cylinder"){
   entities.push(rect(originX,originY,width,height,"COMPONENTS"));
   entities.push(line(originX+width/2,originY-12,originX+width/2,originY+height+12,"ANNOTATION"));
   entities.push(label(originX,originY-18,"CYLINDER DIA: "+width+" mm | LENGTH: "+height+" mm",8));
  }else{
   entities.push(rect(originX,originY,width,height,"COMPONENTS"));
   entities.push(label(originX,originY-18,"BOX: "+width+" x "+height+" x "+depth+" mm",8));
  }
  const specification=part.specification.slice(0,100);
  if(specification) entities.push(label(originX,originY-36,"SPEC: "+specification,7));
  if(part.position?.z!==undefined) entities.push(label(originX,originY-52,"ASSEMBLY Z: "+part.position.z+" mm",7));
 }); 
 entities.push(label(0,-100,"PRELIMINARY CONCEPT DRAWING - NOT FOR MANUFACTURE",8));
 const drawingLayers=(model.cadDrawing?.layers??[]).map(sanitizeCadLayerName);
 const withRefs=[...(model.cadDrawing?.shapes??[]),...allXrefShapes(model.cadDrawing?.xrefs as CadXref[]|undefined)];
 const shapeLayers=withRefs.map(shape=>sanitizeCadLayerName(shape.layer));
 const layers=[...new Set(["0","OUTLINE","COMPONENTS","ANNOTATION",...drawingLayers,...shapeLayers])];
 const out=[...pair(0,"SECTION"),...pair(2,"HEADER"),...pair(9,"$ACADVER"),...pair(1,"AC1015"),...pair(9,"$INSUNITS"),...pair(70,4),...pair(0,"ENDSEC"),...pair(0,"SECTION"),...pair(2,"TABLES"),...pair(0,"TABLE"),...pair(2,"LAYER"),...pair(70,layers.length)];
 for(const name of layers) out.push(...pair(0,"LAYER"),...pair(2,name),...pair(70,0),...pair(62,name==="ANNOTATION"?3:7),...pair(6,"CONTINUOUS"));
 out.push(...pair(0,"ENDTAB"),...pair(0,"ENDSEC"),...pair(0,"SECTION"),...pair(2,"ENTITIES"));
 for(const entity of entities) out.push(...entity);
 if(model.cadDrawing&&withRefs.length){
  const drawingDxf=buildCadDrawingDxf(withRefs,{layerStyles:{...xrefLayerStyles(model.cadDrawing.xrefs as CadXref[]|undefined),...model.cadDrawing.layerStyles},dimStyle:model.cadDrawing.dimStyle,linetypes:model.cadDrawing.linetypes});
  const entityStart="0\r\nSECTION\r\n2\r\nENTITIES\r\n";
  const entityEnd="0\r\nENDSEC\r\n0\r\nEOF\r\n";
  const start=drawingDxf.indexOf(entityStart);
  const end=drawingDxf.lastIndexOf(entityEnd);
  if(start>=0&&end>start){
   const drawingEntities=drawingDxf.slice(start+entityStart.length,end).split(/\r?\n/).filter(Boolean);
   out.push(...drawingEntities);
  }
 }
 out.push(...pair(0,"ENDSEC"),...pair(0,"EOF"));
 return out.join("\r\n")+"\r\n";
}
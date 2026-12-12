import type { EngineeringProjectModel } from "./engineering";
type Entity = string[];
const pair = (code: number, value: string | number) => [String(code), String(value)];
function line(x1:number,y1:number,x2:number,y2:number,layer="OUTLINE"):Entity { return [...pair(0,"LINE"),...pair(8,layer),...pair(10,x1),...pair(20,y1),...pair(30,0),...pair(11,x2),...pair(21,y2),...pair(31,0)]; }
function circle(x:number,y:number,r:number,layer="OUTLINE"):Entity { return [...pair(0,"CIRCLE"),...pair(8,layer),...pair(10,x),...pair(20,y),...pair(30,0),...pair(40,r)]; }
function label(x:number,y:number,value:string,height=12,layer="ANNOTATION"):Entity { return [...pair(0,"TEXT"),...pair(8,layer),...pair(10,x),...pair(20,y),...pair(30,0),...pair(40,height),...pair(1,value.replace(/[^\\x20-\\x7E]/g,"?"))]; }
function rect(x:number,y:number,w:number,h:number,layer="OUTLINE"):Entity { return [line(x,y,x+w,y,layer),line(x+w,y,x+w,y+h,layer),line(x+w,y+h,x,y+h,layer),line(x,y+h,x,y,layer)].flat(); }
export function buildEngineeringDxf(model: EngineeringProjectModel): string {
 const entities:Entity[]=[];
 entities.push(label(0,model.dimensions.height+80,"BELORA ENGINEERING - "+model.kind.toUpperCase()));
 entities.push(label(0,model.dimensions.height+55,"UNITS: "+model.units.toUpperCase()+" | CONCEPT ONLY"));
 if(model.kind==="wheelchair"){
  const r=(model.parameters.wheelDiameter??600)/2, y=r+35, x1=r+35, x2=x1+Math.max(250,model.parameters.seatWidth??450);
  entities.push(circle(x1,y,r),circle(x2,y,r));
  entities.push(line(x1,y+r,x2,y+r),line(x2,y+r,x2,y+r+180),line(x2,y+r+180,x1,y+r+180),line(x1,y+r+180,x1,y+30),line(x1,y+30,x2,y+30),circle(x2+100,35,35));
  entities.push(label(0,-55,"REAR WHEEL DIA: "+(r*2)+" mm"),label(0,-78,"SEAT WIDTH: "+(model.parameters.seatWidth??"N/A")+" mm"));
 } else if(model.kind==="electronics"){
  const w=model.dimensions.width,d=model.dimensions.depth,pad=Math.min(w,d)*0.12;
  entities.push(...rect(0,0,w,d),...rect(pad,pad,w*0.28,d*0.28,"COMPONENTS"),...rect(w*0.58,pad,w*0.25,d*0.22,"COMPONENTS"));
  entities.push(label(0,d+25,"PCB "+w+" x "+d+" mm"),label(0,d+5,"THICKNESS: "+(model.parameters.boardThickness??"N/A")+" mm | LAYERS: "+(model.parameters.pcbLayers??"N/A")));
 } else {
  const shaft=(model.parameters.shaftDiameter??24)/2, flange=(model.parameters.flangeDiameter??90)/2;
  entities.push(circle(flange+20,flange+20,flange),circle(flange+20,flange+20,shaft));
  entities.push(label(0,-15,"SHAFT DIA: "+(shaft*2)+" mm"),label(0,-38,"FLANGE DIA: "+(flange*2)+" mm"));
 }
 entities.push(label(0,-100,"PRELIMINARY CONCEPT DRAWING - NOT FOR MANUFACTURE",8));
 const layers=["0","OUTLINE","COMPONENTS","ANNOTATION"];
 const out=[...pair(0,"SECTION"),...pair(2,"HEADER"),...pair(9,"$ACADVER"),...pair(1,"AC1009"),...pair(9,"$INSUNITS"),...pair(70,4),...pair(0,"ENDSEC"),...pair(0,"SECTION"),...pair(2,"TABLES"),...pair(0,"TABLE"),...pair(2,"LAYER"),...pair(70,layers.length)];
 for(const name of layers) out.push(...pair(0,"LAYER"),...pair(2,name),...pair(70,0),...pair(62,name==="ANNOTATION"?3:7),...pair(6,"CONTINUOUS"));
 out.push(...pair(0,"ENDTAB"),...pair(0,"ENDSEC"),...pair(0,"SECTION"),...pair(2,"ENTITIES"));
 for(const entity of entities) out.push(...entity);
 out.push(...pair(0,"ENDSEC"),...pair(0,"EOF"));
 return out.join("\\r\\n")+"\\r\\n";
}
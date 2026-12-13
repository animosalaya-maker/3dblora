"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { MousePointer2, Pencil, Minus, Square, Circle, Ruler, Hexagon, Undo2, Redo2, Trash2, ZoomIn, ZoomOut, Download, Layers, FileUp, FileDown, Copy, Eye, EyeOff } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { buildCadDrawingDxf, buildCadDrawingSvg } from "@/lib/cad-drawing-export";
import { createCadLibraryShapes } from "@/lib/cad-library";
import { parseCadDrawingImport } from "@/lib/cad-drawing-import";
import { constrainCadAngle, constrainCadPoint, getCadShapeMetrics, snapCadPoint } from "@/lib/cad-drawing-geometry";

type Tool = "select" | "pen" | "line" | "rect" | "circle" | "arc" | "dimension" | "poly";
type Shape = { id:number; type:"pen"|"line"|"rect"|"circle"|"arc"|"dimension"|"poly"; points:{x:number;y:number}[]; layer:string };
const distanceToSegment=(p:{x:number;y:number},a:{x:number;y:number},b:{x:number;y:number})=>{
 const dx=b.x-a.x,dy=b.y-a.y,len=dx*dx+dy*dy;
 if(!len)return Math.hypot(p.x-a.x,p.y-a.y);
 const t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/len));
 return Math.hypot(p.x-(a.x+t*dx),p.y-(a.y+t*dy));
};
const hitShape=(s:Shape,p:{x:number;y:number})=>{
 const pts=s.points;if(pts.length<2)return false;
 if(s.type==="rect"){
  const [a,b]=pts,inside=p.x>=Math.min(a.x,b.x)&&p.x<=Math.max(a.x,b.x)&&p.y>=Math.min(a.y,b.y)&&p.y<=Math.max(a.y,b.y);
  const edge=[{x:Math.min(a.x,b.x),y:Math.min(a.y,b.y)},{x:Math.max(a.x,b.x),y:Math.min(a.y,b.y)},{x:Math.max(a.x,b.x),y:Math.max(a.y,b.y)},{x:Math.min(a.x,b.x),y:Math.max(a.y,b.y)}];
  return inside||edge.some((a,i)=>distanceToSegment(p,a,edge[(i+1)%4])<10);
 }
 if(s.type==="circle"){const [a,b]=pts;return Math.abs(Math.hypot(p.x-a.x,p.y-a.y)-Math.hypot(b.x-a.x,b.y-a.y))<12;}
 for(let i=1;i<pts.length;i++)if(distanceToSegment(p,pts[i-1],pts[i])<12)return true;
 return s.type==="poly"&&pts.length>=3&&(()=>{let inside=false;for(let i=0,j=pts.length-1;i<pts.length;j=i++){const a=pts[i],b=pts[j];if((a.y>p.y)!==(b.y>p.y)&&p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x)inside=!inside;}return inside;})();
};
export default function CADDrawingBoard({initialShapes=[],initialLayers=["0","Construction","Dimensions"],onDrawingChange}:{initialShapes?:Shape[];initialLayers?:string[];onDrawingChange?:(shapes:Shape[],layers:string[])=>void}){
 const [tool,setTool]=useState<Tool>("select");
 const [shapes,setShapes]=useState<Shape[]>(initialShapes);
 const [past,setPast]=useState<Shape[][]>([]);
 const [future,setFuture]=useState<Shape[][]>([]);
 const [active,setActive]=useState<number|null>(null);
 const [selectedIds,setSelectedIds]=useState<number[]>([]);
 const [layer,setLayer]=useState("0");
 const [layers,setLayers]=useState(initialLayers.length?initialLayers:["0","Construction","Dimensions"]);
 const [hiddenLayers,setHiddenLayers]=useState<string[]>([]);
 const [grid,setGrid]=useState(true);
 const [snap,setSnap]=useState(true);
 const [gridSize,setGridSize]=useState(10);
 const [ortho,setOrtho]=useState(false);
 const [angleSnap,setAngleSnap]=useState(false);
 const [angleStep,setAngleStep]=useState(15);
 const [scale,setScale]=useState(1);
 const [draft,setDraft]=useState<Shape|null>(null);
 const [cursor,setCursor]=useState({x:0,y:0});
 const [rotation,setRotation]=useState(15);
 const [libraryNotice,setLibraryNotice]=useState("");
 const svg=useRef<SVGSVGElement>(null);
 const fileInput=useRef<HTMLInputElement>(null);
 const drag=useRef<{ids:number[];start:{x:number;y:number};before:Shape[];original:Map<number,{x:number;y:number}[]>}|null>(null);
 const all=useMemo(()=>draft?[...shapes,draft]:shapes,[shapes,draft]);
 const selectedShape=useMemo(()=>shapes.find(shape=>selectedIds.includes(shape.id))??null,[shapes,selectedIds]);
 const selectedMetrics=useMemo(()=>selectedShape?getCadShapeMetrics(selectedShape):{},[selectedShape]);
 useEffect(()=>{onDrawingChange?.(shapes,layers);},[shapes,layers,onDrawingChange]);
 const point=(e:React.PointerEvent<SVGSVGElement>)=>{const p=svg.current!.createSVGPoint();p.x=e.clientX;p.y=e.clientY;const m=svg.current!.getScreenCTM();if(!m)return{x:0,y:0};const q=p.matrixTransform(m.inverse());return snap?snapCadPoint({x:q.x,y:q.y},gridSize):{x:q.x,y:q.y};};
 const commit=(shape:Shape)=>{setPast(v=>[...v,shapes]);setFuture([]);setShapes(v=>[...v,shape]);setActive(shape.id);setSelectedIds([shape.id]);};
 const down=(e:React.PointerEvent<SVGSVGElement>)=>{if(tool==="poly"){const p=point(e);setDraft(v=>v?{...v,points:[...v.points.slice(0,-1),p,p]}:{id:Date.now(),type:"poly",points:[p,p],layer});return;}if(tool==="select"){const p=point(e);const hit=[...shapes].reverse().find(s=>s.layer===layer&&!hiddenLayers.includes(s.layer)&&hitShape(s,p));if(e.shiftKey){if(hit){const next=selectedIds.includes(hit.id)?selectedIds.filter(id=>id!==hit.id):[...selectedIds,hit.id];setSelectedIds(next);setActive(hit.id);}}else if(hit){const ids=selectedIds.includes(hit.id)?selectedIds:[hit.id];setSelectedIds(ids);setActive(hit.id);drag.current={ids,start:p,before:shapes,original:new Map(shapes.filter(s=>ids.includes(s.id)).map(s=>[s.id,s.points]))};e.currentTarget.setPointerCapture(e.pointerId);}else{setSelectedIds([]);setActive(null);}return;}const p=point(e);setDraft({id:Date.now(),type:tool==="dimension"?"dimension":tool,points:[p,p],layer});(e.currentTarget as SVGSVGElement).setPointerCapture(e.pointerId);};
 const move=(e:React.PointerEvent<SVGSVGElement>)=>{const p=point(e);setCursor(p);if(drag.current){const d=drag.current,dx=p.x-d.start.x,dy=p.y-d.start.y;setShapes(d.before.map(s=>{const original=d.original.get(s.id);return original?{...s,points:original.map(v=>({x:v.x+dx,y:v.y+dy}))}:s;}));return;}if(draft){setDraft(v=>{if(!v)return null;const endpoint=ortho&&(tool==="line"||tool==="rect"||tool==="dimension")?constrainCadPoint(v.points[0],p):angleSnap&&(tool==="line"||tool==="dimension")?constrainCadAngle(v.points[0],p,angleStep):p;return{...v,points:tool==="pen"?[...v.points,p]:tool==="poly"?[...v.points.slice(0,-1),p]:tool==="arc"?Array.from({length:33},(_,i)=>{const a=Math.atan2(p.y-v.points[0].y,p.x-v.points[0].x)+Math.PI*i/32,r=Math.hypot(p.x-v.points[0].x,p.y-v.points[0].y);return{x:v.points[0].x+Math.cos(a)*r,y:v.points[0].y+Math.sin(a)*r};}):[v.points[0],endpoint]};});}};
 const up=()=>{if(tool==="poly")return;if(drag.current){const d=drag.current;drag.current=null;setPast(v=>[...v,d.before]);setFuture([]);}if(draft){const d=draft;setDraft(null);if(d.points.length>1&&Math.hypot(d.points[0].x-d.points[d.points.length-1].x,d.points[0].y-d.points[d.points.length-1].y)>2)commit(d);}};
 const finishPolygon=()=>{if(tool!=="poly"||!draft)return;const points=draft.points.slice(0,-1).filter((p,i,a)=>!i||Math.hypot(p.x-a[i-1].x,p.y-a[i-1].y)>.001);if(points.length>2&&Math.hypot(points[0].x-points[points.length-1].x,points[0].y-points[points.length-1].y)<.001)points.pop();let area=0;for(let i=0;i<points.length;i++){const a=points[i],b=points[(i+1)%points.length];area+=a.x*b.y-b.x*a.y;}const shape={...draft,points};setDraft(null);if(points.length>=3&&Math.abs(area)>1)commit(shape);};
 const undo=()=>{if(!past.length)return;setFuture(v=>[shapes,...v]);setShapes(past[past.length-1]);setSelectedIds([]);setActive(null);setPast(v=>v.slice(0,-1));};
 const redo=()=>{if(!future.length)return;setPast(v=>[...v,shapes]);setShapes(future[0]);setSelectedIds([]);setActive(null);setFuture(v=>v.slice(1));};
 const remove=()=>{if(!selectedIds.length)return;const ids=new Set(selectedIds);setPast(v=>[...v,shapes]);setFuture([]);setShapes(v=>v.filter(s=>!ids.has(s.id)));setSelectedIds([]);setActive(null);};
 const duplicateSelected=()=>{if(!selectedIds.length)return;const selected=shapes.filter(s=>selectedIds.includes(s.id));if(!selected.length)return;const copies=selected.map((s,i)=>({...s,id:Date.now()+i,points:s.points.map(p=>({x:p.x+20,y:p.y+20}))}));setPast(v=>[...v,shapes]);setFuture([]);setShapes(v=>[...v,...copies]);setSelectedIds(copies.map(s=>s.id));setActive(copies[0].id);};
 const addLibraryComponent=(kind:"plate"|"flange"|"shaft")=>{
  const baseId=Math.max(Date.now(),...shapes.map(shape=>shape.id+1));
  const created=createCadLibraryShapes(kind,baseId,layer);
  setPast(v=>[...v,shapes]);setFuture([]);setShapes(v=>[...v,...created]);
  setSelectedIds(created.map(shape=>shape.id));setActive(created[0]?.id??null);
  setLibraryNotice(kind==="plate"?"تمت إضافة لوح تثبيت مع أربعة ثقوب.":kind==="flange"?"تمت إضافة فلنجة مع ثقب مركزي وأربعة ثقوب ربط.":"تمت إضافة مخطط محور مع خطوط مرجعية.");
 };
 const renameLayer=()=>{const next=window.prompt("اسم الطبقة الجديد",layer)?.trim();if(!next||next===layer||layers.includes(next)||next.length>255)return;setShapes(v=>v.map(shape=>shape.layer===layer?{...shape,layer:next}:shape));setHiddenLayers(v=>v.map(name=>name===layer?next:name));setLayers(v=>v.map(name=>name===layer?next:name));setLayer(next);};
 const toggleLayerVisibility=(name:string)=>{const hiding=!hiddenLayers.includes(name);setHiddenLayers(current=>hiding?[...current,name]:current.filter(item=>item!==name));if(hiding&&name===layer){const next=layers.find(item=>item!==name&&!hiddenLayers.includes(item));if(next)setLayer(next);}};
 const moveSelectionToLayer=()=>{if(!selectedIds.length)return;const ids=new Set(selectedIds);setPast(v=>[...v,shapes]);setFuture([]);setShapes(v=>v.map(shape=>ids.has(shape.id)?{...shape,layer}:shape));};
 const deleteLayer=()=>{if(layer==="0"||shapes.some(shape=>shape.layer===layer))return;if(!window.confirm("حذف الطبقة الفارغة «"+layer+"»؟"))return;setHiddenLayers(v=>v.filter(name=>name!==layer));setLayers(v=>v.filter(name=>name!==layer));setLayer(layers.find(name=>name!==layer)??"0");};
 const rotateSelected=()=>{if(active===null)return;const targets=shapes.filter(s=>selectedIds.includes(s.id));if(!targets.length)return;const points=targets.flatMap(s=>s.points),cx=points.reduce((n,p)=>n+p.x,0)/points.length,cy=points.reduce((n,p)=>n+p.y,0)/points.length,rad=rotation*Math.PI/180,ids=new Set(selectedIds);setPast(v=>[...v,shapes]);setFuture([]);setShapes(v=>v.map(s=>!ids.has(s.id)?s:{...s,points:s.points.map(p=>({x:cx+(p.x-cx)*Math.cos(rad)-(p.y-cy)*Math.sin(rad),y:cy+(p.x-cx)*Math.sin(rad)+(p.y-cy)*Math.cos(rad)}))}));};
 useEffect(()=>{const onKey=(e:KeyboardEvent)=>{if(e.key==="Escape"){if(draft){e.preventDefault();setDraft(null);}setTool("select");return;}if((e.target as HTMLElement|null)?.matches("input,textarea,select"))return;if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="d"){e.preventDefault();duplicateSelected();}else if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="z"){e.preventDefault();if(e.shiftKey)redo();else undo();}else if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="y"){e.preventDefault();redo();}else if(e.key==="Delete"||e.key==="Backspace"){remove();}else if(!e.ctrlKey&&!e.metaKey&&!e.altKey){const shortcuts:Record<string,Tool>={v:"select",s:"select",p:"pen",l:"line",r:"rect",c:"circle",a:"arc",g:"poly",d:"dimension"};const next=shortcuts[e.key.toLowerCase()];if(next){e.preventDefault();setTool(next);}}};window.addEventListener("keydown",onKey);return()=>window.removeEventListener("keydown",onKey);});
 const exportProject=()=>{const data=JSON.stringify({format:"BELORA-CAD",version:1,units:"mm",shapes,layers},null,2);const url=URL.createObjectURL(new Blob([data],{type:"application/json"}));const a=document.createElement("a");a.href=url;a.download="belora-drawing.belora.json";a.click();URL.revokeObjectURL(url);};
 const importProject=async(file:File)=>{
  try{
   if(file.size>5*1024*1024)throw new Error("Drawing file is too large");
   const parsed=parseCadDrawingImport(JSON.parse(await file.text()) as unknown);
   if(!parsed)throw new Error("Invalid drawing");
   setPast(v=>[...v,shapes]);setFuture([]);setShapes(parsed.shapes);setLayers(parsed.layers);
   setLayer(parsed.layers.includes(layer)?layer:parsed.layers[0]);setSelectedIds([]);setDraft(null);setActive(null);
  }catch{window.alert("تعذر فتح الملف. تأكد أنه ملف BELORA CAD صالح وألا يتجاوز حجمه 5 MB.");}
 }
 const downloadDrawing=(content:string,mime:string,filename:string)=>{const url=URL.createObjectURL(new Blob([content],{type:mime}));const a=document.createElement("a");a.href=url;a.download=filename;a.click();URL.revokeObjectURL(url);};
 const exportDxf=()=>downloadDrawing(buildCadDrawingDxf(shapes),"application/dxf","belora-drawing.dxf");
 const exportSvg=()=>downloadDrawing(buildCadDrawingSvg(shapes),"image/svg+xml","belora-drawing.svg");
 const render=(s:Shape)=>{const [a,b]=[s.points[0],s.points[s.points.length-1]];const common={fill:"none",stroke:s.type==="dimension"?"#c69d55":"#d7e0e7",strokeWidth:1.8,vectorEffect:"non-scaling-stroke" as const};if(s.type==="pen"||s.type==="arc")return <polyline key={s.id} points={s.points.map(p=>p.x+","+p.y).join(" ")} {...common}/>;if(s.type==="poly")return <polygon key={s.id} points={s.points.map(p=>p.x+","+p.y).join(" ")} {...common}/>;if(s.type==="line"||s.type==="dimension")return <g key={s.id} {...common}><line x1={a.x} y1={a.y} x2={b.x} y2={b.y}/>{s.type==="dimension"&&<text x={(a.x+b.x)/2} y={(a.y+b.y)/2-9} fill="#d9b66e" stroke="none" fontSize="13">{(Math.hypot(b.x-a.x,b.y-a.y)).toFixed(1)} mm</text>}</g>;if(s.type==="rect")return <rect key={s.id} x={Math.min(a.x,b.x)} y={Math.min(a.y,b.y)} width={Math.abs(b.x-a.x)} height={Math.abs(b.y-a.y)} {...common}/>;return <circle key={s.id} cx={a.x} cy={a.y} r={Math.hypot(b.x-a.x,b.y-a.y)} {...common}/>;};
 const tools: Array<[Tool, string, LucideIcon]>=[["select","تحديد",MousePointer2],["pen","قلم حر",Pencil],["line","خط",Minus],["rect","مستطيل",Square],["circle","دائرة",Circle],["arc","قوس",Circle],["poly","مضلّع",Hexagon],["dimension","قياس",Ruler]];
 return <section className="belora-cad">
  <input ref={fileInput} type="file" accept=".json,application/json" hidden onChange={e=>{const input=e.currentTarget;const file=input.files?.[0];if(file)void importProject(file);input.value="";}}/>
  <header className="belora-cad-head"><div><strong>مساحة الرسم الهندسي CAD</strong><small>رسم ثنائي الأبعاد · وحدات mm · التقاط هندسي</small></div><div className="belora-cad-actions"><button onClick={undo} disabled={!past.length} title="تراجع"><Undo2 size={16}/></button><button onClick={redo} disabled={!future.length} title="إعادة"><Redo2 size={16}/></button><button onClick={duplicateSelected} disabled={!selectedIds.length} title="نسخ العناصر المحددة (Ctrl+D)"><Copy size={16}/></button><button onClick={remove} disabled={!selectedIds.length} title="حذف التحديد"><Trash2 size={16}/></button><button onClick={()=>setScale(v=>Math.min(2.5,v*1.2))}><ZoomIn size={16}/></button><button onClick={()=>setScale(v=>Math.max(.4,v/1.2))}><ZoomOut size={16}/></button><button onClick={()=>fileInput.current?.click()}><FileUp size={16}/> فتح ملف</button><button onClick={exportProject}><FileDown size={16}/> تنزيل CAD JSON</button><button onClick={exportDxf}><Download size={16}/> DXF</button><button onClick={exportSvg}><Download size={16}/> SVG</button></div></header>
  <div className="belora-cad-tools">{tools.map(([id,label,Icon])=><button key={id} className={tool===id?"active":""} onClick={()=>setTool(id)}><Icon size={16}/>{label}</button>)}<span className="cad-separator"/><label><input type="checkbox" checked={grid} onChange={e=>setGrid(e.target.checked)}/> الشبكة</label><label><input type="checkbox" checked={snap} onChange={e=>setSnap(e.target.checked)}/> الالتقاط</label><label><input type="checkbox" checked={ortho} onChange={e=>setOrtho(e.target.checked)}/> رسم أفقي/عمودي</label><label><input type="checkbox" checked={angleSnap} onChange={e=>setAngleSnap(e.target.checked)}/> تثبيت الزوايا</label><label>زاوية<input aria-label="خطوة تثبيت الزوايا بالدرجات" type="number" min="1" max="180" step="1" value={angleStep} onChange={e=>setAngleStep(Math.max(1,Math.min(180,Number(e.target.value)||15)))}/></label><label>خطوة الشبكة<input aria-label="خطوة الشبكة بالملليمتر" type="number" min="1" max="1000" step="1" value={gridSize} onChange={e=>setGridSize(Math.max(1,Math.min(1000,Number(e.target.value)||1)))}/></label><select value={layer} onChange={e=>setLayer(e.target.value)}>{layers.map(l=><option key={l}>{l}</option>)}</select><button onClick={()=>{const n=prompt("اسم الطبقة الجديدة");if(n?.trim()&&!layers.includes(n.trim())&&n.trim().length<=255){setLayers(v=>[...v,n.trim()]);setLayer(n.trim());}}}><Layers size={15}/> طبقة جديدة</button><button onClick={renameLayer} disabled={layer==="0"} title="إعادة تسمية الطبقة">إعادة تسمية</button><button onClick={deleteLayer} disabled={layer==="0"||shapes.some(shape=>shape.layer===layer)} title="يمكن حذف الطبقة الفارغة فقط">حذف الطبقة</button><button onClick={moveSelectionToLayer} disabled={!selectedIds.length} title="نقل العناصر المحددة إلى الطبقة الحالية">نقل التحديد للطبقة</button></div>
  <div className="belora-cad-tools cad-layer-visibility" aria-label="إظهار وإخفاء طبقات الرسم">{layers.map(name=><button key={name} type="button" className={hiddenLayers.includes(name)?"":"active"} onClick={()=>toggleLayerVisibility(name)} aria-pressed={!hiddenLayers.includes(name)} title={(hiddenLayers.includes(name)?"إظهار ":"إخفاء ")+name}>{hiddenLayers.includes(name)?<EyeOff size={14}/>:<Eye size={14}/>}<span>{name}</span></button>)}</div>
  <div className="belora-cad-tools cad-library"><strong>مكتبة العناصر</strong><button onClick={()=>addLibraryComponent("plate")}>لوح تثبيت</button><button onClick={()=>addLibraryComponent("flange")}>فلنجة</button><button onClick={()=>addLibraryComponent("shaft")}>محور</button>{libraryNotice&&<span role="status">{libraryNotice}</span>}</div>
  <div className="belora-cad-tools cad-transform"><label>تدوير العنصر المحدد (°)<input type="number" min="-360" max="360" value={rotation} onChange={e=>setRotation(Number(e.target.value))}/></label><button disabled={!selectedIds.length||!Number.isFinite(rotation)||rotation===0} onClick={rotateSelected}>تطبيق التدوير</button><span>{tool==="poly"?"انقر لإضافة رؤوس المضلع، وانقر مرتين لإنهائه.":"Shift+نقر لتحديد عدة عناصر · اسحب لتحريك المجموعة · Ctrl+D لنسخها · Escape للإلغاء."}</span></div><div className="belora-cad-canvas"><svg ref={svg} viewBox="0 0 1000 620" style={{transform:"scale("+scale+")"}} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onDoubleClick={finishPolygon}>{grid&&<defs><pattern id="belora-grid" width={gridSize} height={gridSize} patternUnits="userSpaceOnUse"><path d={`M ${gridSize} 0 L 0 0 0 ${gridSize}`} fill="none" stroke="#26323a" strokeWidth=".7"/></pattern><pattern id="belora-major" width={gridSize*10} height={gridSize*10} patternUnits="userSpaceOnUse"><rect width={gridSize*10} height={gridSize*10} fill="url(#belora-grid)"/><path d={`M ${gridSize*10} 0 L 0 0 0 ${gridSize*10}`} fill="none" stroke="#394751" strokeWidth="1"/></pattern></defs>}{grid&&<rect width="1000" height="620" fill="url(#belora-major)" pointerEvents="none"/>}<line x1="500" y1="0" x2="500" y2="620" stroke="#33414b" strokeWidth="1" pointerEvents="none"/><line x1="0" y1="310" x2="1000" y2="310" stroke="#33414b" strokeWidth="1" pointerEvents="none"/>{all.filter(s=>!hiddenLayers.includes(s.layer)).map(render)}{shapes.filter(s=>selectedIds.includes(s.id)&&!hiddenLayers.includes(s.layer)).map(s=><circle key={"sel"+s.id} cx={s.points[0].x} cy={s.points[0].y} r="5" fill="#d7b56d"/>)}</svg></div>
  <footer className="belora-cad-status"><span>{tool.toUpperCase()}</span><span>X: {cursor.x.toFixed(1)} mm</span><span>Y: {cursor.y.toFixed(1)} mm</span><span>{shapes.length} عنصر</span><span>{Math.round(scale*100)}%</span>{selectedShape&&<span>المحدد: {selectedShape.type==="line"||selectedShape.type==="dimension"?`الطول ${selectedMetrics.length?.toFixed(1)} mm`:selectedShape.type==="rect"?`${selectedMetrics.width?.toFixed(1)} × ${selectedMetrics.height?.toFixed(1)} mm · مساحة ${selectedMetrics.area?.toFixed(1)} mm²`:selectedShape.type==="circle"?`قطر ${selectedMetrics.diameter?.toFixed(1)} mm · مساحة ${selectedMetrics.area?.toFixed(1)} mm²`:selectedShape.type==="poly"?`مساحة ${selectedMetrics.area?.toFixed(1)} mm² · محيط ${selectedMetrics.perimeter?.toFixed(1)} mm`:"قياس هندسي"}</span>}</footer>
 </section>;
}

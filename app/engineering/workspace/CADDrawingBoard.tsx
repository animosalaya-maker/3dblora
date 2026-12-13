"use client";

import { useMemo, useRef, useState } from "react";
import { MousePointer2, Pencil, Minus, Square, Circle, Ruler, Undo2, Redo2, Trash2, ZoomIn, ZoomOut, Download, Layers } from "lucide-react";
import type { LucideIcon } from "lucide-react";

type Tool = "select" | "pen" | "line" | "rect" | "circle" | "dimension";
type Shape = { id:number; type:"pen"|"line"|"rect"|"circle"|"dimension"; points:{x:number;y:number}[]; layer:string };
export default function CADDrawingBoard(){
 const [tool,setTool]=useState<Tool>("select");
 const [shapes,setShapes]=useState<Shape[]>([]);
 const [past,setPast]=useState<Shape[][]>([]);
 const [future,setFuture]=useState<Shape[][]>([]);
 const [active,setActive]=useState<number|null>(null);
 const [layer,setLayer]=useState("0");
 const [layers,setLayers]=useState(["0","Construction","Dimensions"]);
 const [grid,setGrid]=useState(true);
 const [snap,setSnap]=useState(true);
 const [scale,setScale]=useState(1);
 const [draft,setDraft]=useState<Shape|null>(null);
 const [cursor,setCursor]=useState({x:0,y:0});
 const svg=useRef<SVGSVGElement>(null);
 const all=useMemo(()=>draft?[...shapes,draft]:shapes,[shapes,draft]);
 const point=(e:React.PointerEvent<SVGSVGElement>)=>{const p=svg.current!.createSVGPoint();p.x=e.clientX;p.y=e.clientY;const m=svg.current!.getScreenCTM();if(!m)return{x:0,y:0};const q=p.matrixTransform(m.inverse());const step=snap?10:1;return{x:Math.round(q.x/step)*step,y:Math.round(q.y/step)*step};};
 const commit=(shape:Shape)=>{setPast(v=>[...v,shapes]);setFuture([]);setShapes(v=>[...v,shape]);setActive(shape.id);};
 const down=(e:React.PointerEvent<SVGSVGElement>)=>{if(tool==="select"){const p=point(e);const hit=[...shapes].reverse().find(s=>s.points.some(v=>Math.hypot(v.x-p.x,v.y-p.y)<14)|| (s.type==="rect"&&p.x>=Math.min(s.points[0].x,s.points[1].x)&&p.x<=Math.max(s.points[0].x,s.points[1].x)&&p.y>=Math.min(s.points[0].y,s.points[1].y)&&p.y<=Math.max(s.points[0].y,s.points[1].y)));setActive(hit?.id??null);return;}const p=point(e);setDraft({id:Date.now(),type:tool==="dimension"?"dimension":tool,points:[p,p],layer});(e.currentTarget as SVGSVGElement).setPointerCapture(e.pointerId);};
 const move=(e:React.PointerEvent<SVGSVGElement>)=>{const p=point(e);setCursor(p);if(draft){setDraft(v=>v?{...v,points:tool==="pen"?[...v.points,p]:[v.points[0],p]}:null);}};
 const up=()=>{if(draft){const d=draft;setDraft(null);if(d.points.length>1&&Math.hypot(d.points[0].x-d.points[d.points.length-1].x,d.points[0].y-d.points[d.points.length-1].y)>2)commit(d);}};
 const undo=()=>{if(!past.length)return;setFuture(v=>[shapes,...v]);setShapes(past[past.length-1]);setPast(v=>v.slice(0,-1));};
 const redo=()=>{if(!future.length)return;setPast(v=>[...v,shapes]);setShapes(future[0]);setFuture(v=>v.slice(1));};
 const remove=()=>{if(active===null)return;setPast(v=>[...v,shapes]);setShapes(v=>v.filter(s=>s.id!==active));setActive(null);};
 const render=(s:Shape)=>{const [a,b]=[s.points[0],s.points[s.points.length-1]];const common={fill:"none",stroke:s.type==="dimension"?"#c69d55":"#d7e0e7",strokeWidth:1.8,vectorEffect:"non-scaling-stroke" as const};if(s.type==="pen")return <polyline key={s.id} points={s.points.map(p=>p.x+","+p.y).join(" ")} {...common}/>;if(s.type==="line"||s.type==="dimension")return <g key={s.id} {...common}><line x1={a.x} y1={a.y} x2={b.x} y2={b.y}/>{s.type==="dimension"&&<text x={(a.x+b.x)/2} y={(a.y+b.y)/2-9} fill="#d9b66e" stroke="none" fontSize="13">{(Math.hypot(b.x-a.x,b.y-a.y)).toFixed(1)} mm</text>}</g>;if(s.type==="rect")return <rect key={s.id} x={Math.min(a.x,b.x)} y={Math.min(a.y,b.y)} width={Math.abs(b.x-a.x)} height={Math.abs(b.y-a.y)} {...common}/>;return <circle key={s.id} cx={a.x} cy={a.y} r={Math.hypot(b.x-a.x,b.y-a.y)} {...common}/>;};
 const tools: Array<[Tool, string, LucideIcon]>=[["select","تحديد",MousePointer2],["pen","قلم حر",Pencil],["line","خط",Minus],["rect","مستطيل",Square],["circle","دائرة",Circle],["dimension","قياس",Ruler]];
 return <section className="belora-cad">
  <header className="belora-cad-head"><div><strong>مساحة الرسم الهندسي CAD</strong><small>رسم ثنائي الأبعاد · وحدات mm · التقاط هندسي</small></div><div className="belora-cad-actions"><button onClick={undo} disabled={!past.length} title="تراجع"><Undo2 size={16}/></button><button onClick={redo} disabled={!future.length} title="إعادة"><Redo2 size={16}/></button><button onClick={remove} disabled={active===null} title="حذف"><Trash2 size={16}/></button><button onClick={()=>setScale(v=>Math.min(2.5,v*1.2))}><ZoomIn size={16}/></button><button onClick={()=>setScale(v=>Math.max(.4,v/1.2))}><ZoomOut size={16}/></button><button onClick={()=>{const data='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 620">'+shapes.map(s=>{const[a,b]=[s.points[0],s.points.at(-1)!];if(s.type==="line"||s.type==="dimension")return '<line x1="'+a.x+'" y1="'+a.y+'" x2="'+b.x+'" y2="'+b.y+'" stroke="black"/>';if(s.type==="rect")return '<rect x="'+Math.min(a.x,b.x)+'" y="'+Math.min(a.y,b.y)+'" width="'+Math.abs(b.x-a.x)+'" height="'+Math.abs(b.y-a.y)+'" fill="none" stroke="black"/>';if(s.type==="circle")return '<circle cx="'+a.x+'" cy="'+a.y+'" r="'+Math.hypot(b.x-a.x,b.y-a.y)+'" fill="none" stroke="black"/>';return '<polyline points="'+s.points.map(p=>p.x+','+p.y).join(' ')+'" fill="none" stroke="black"/>';}).join('')+'</svg>';const url=URL.createObjectURL(new Blob([data],{type:"image/svg+xml"}));const a=document.createElement("a");a.href=url;a.download="belora-drawing.svg";a.click();URL.revokeObjectURL(url);}}><Download size={16}/> SVG</button></div></header>
  <div className="belora-cad-tools">{tools.map(([id,label,Icon])=><button key={id} className={tool===id?"active":""} onClick={()=>setTool(id)}><Icon size={16}/>{label}</button>)}<span className="cad-separator"/><label><input type="checkbox" checked={grid} onChange={e=>setGrid(e.target.checked)}/> الشبكة</label><label><input type="checkbox" checked={snap} onChange={e=>setSnap(e.target.checked)}/> الالتقاط</label><select value={layer} onChange={e=>setLayer(e.target.value)}>{layers.map(l=><option key={l}>{l}</option>)}</select><button onClick={()=>{const n=prompt("اسم الطبقة الجديدة");if(n?.trim()&&!layers.includes(n.trim())){setLayers(v=>[...v,n.trim()]);setLayer(n.trim());}}}><Layers size={15}/> طبقة جديدة</button></div>
  <div className="belora-cad-canvas"><svg ref={svg} viewBox="0 0 1000 620" style={{transform:"scale("+scale+")"}} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>{grid&&<defs><pattern id="belora-grid" width="10" height="10" patternUnits="userSpaceOnUse"><path d="M 10 0 L 0 0 0 10" fill="none" stroke="#26323a" strokeWidth=".7"/></pattern><pattern id="belora-major" width="100" height="100" patternUnits="userSpaceOnUse"><rect width="100" height="100" fill="url(#belora-grid)"/><path d="M 100 0 L 0 0 0 100" fill="none" stroke="#394751" strokeWidth="1"/></pattern></defs>}{grid&&<rect width="1000" height="620" fill="url(#belora-major)" pointerEvents="none"/>}<line x1="500" y1="0" x2="500" y2="620" stroke="#33414b" strokeWidth="1" pointerEvents="none"/><line x1="0" y1="310" x2="1000" y2="310" stroke="#33414b" strokeWidth="1" pointerEvents="none"/>{all.filter(s=>s.layer===layer).map(render)}{active!==null&&shapes.filter(s=>s.id===active).map(s=><circle key={"sel"+s.id} cx={s.points[0].x} cy={s.points[0].y} r="5" fill="#d7b56d"/> )}</svg></div>
  <footer className="belora-cad-status"><span>{tool.toUpperCase()}</span><span>X: {cursor.x.toFixed(0)} mm</span><span>Y: {cursor.y.toFixed(0)} mm</span><span>{shapes.length} عنصر</span><span>{Math.round(scale*100)}%</span></footer>
 </section>;
}

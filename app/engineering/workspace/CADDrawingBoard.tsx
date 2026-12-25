"use client";

import CadSheetDialog from "./CadSheetDialog";
import { maxOf, minOf } from "@/lib/array-bounds";
import { drawCadShapes } from "./cadCanvas";
import { CadSpatialIndex } from "@/lib/cad-spatial";
import { MAX_INSTANCES, MAX_STATES, MAX_STRETCHES, blockDataCsv, blockDataTable, extractBlockData, instanceShapes, newStretch, type CadBlockInstance, type CadDynamicBlock } from "@/lib/cad-dynamic-blocks";
import { MAX_SCRIPT_BYTES, runCadScript } from "@/lib/cad-script";
import { BUILTIN_HATCHES, MAX_CUSTOM_LINETYPES, MAX_HATCH_PATTERNS, MAX_PATTERN_FILE, parseLin, parsePat, patternHatchLines, type CadHatchPattern } from "@/lib/cad-patterns";
import { MAX_XREFS, MAX_XREF_CACHE_BYTES, MAX_XREF_TOTAL_BYTES, xrefCacheBytes, allXrefShapes, bindXref, drawingFromProject, xrefLayerStyles, xrefName, xrefShapes, type CadXref } from "@/lib/cad-xref";
import { DEFAULT_OSNAP, OSNAP_GLYPH, OSNAP_LABELS, OSNAP_MODES, applyDimAssociations, findCadOsnap, quickSelect, regularPolygon, type CadDimAssoc, type CadOsnapMode, type CadOsnapResult, type CadSnapRef } from "@/lib/cad-osnap";
import { layoutSheets, type CadLayoutSheet, type CadSheet } from "@/lib/cad-layout";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ListFilter, RefreshCw, Combine, X, Waypoints, Cloud, Move, MoveDiagonal, Unlink, Link2, MoveRight, AlignHorizontalJustifyCenter, RefreshCcw, Route, Paintbrush, SplitSquareHorizontal, Ruler as RulerIcon, Radius, Ratio, ListOrdered, Rows3, Spline as SplineIcon, CircleDashed, Slash, MousePointer2, Pencil, Minus, Square, Circle, Ruler, Hexagon, Undo2, Redo2, Trash2, ZoomIn, ZoomOut, Download, Layers, FileUp, FileDown, Copy, Eye, EyeOff, Scissors, CopyPlus, FlipHorizontal2, FlipVertical2, Maximize2, Minimize2, PanelRightClose, PanelRightOpen, Focus, Lock, LockOpen, TerminalSquare, Type, Eraser, Maximize, Hand, Settings2, Library, FolderOpen, Save, RotateCw, Spline, Grid3x3, Magnet, Crosshair, MoveHorizontal, Egg, Grid2x2, Dot, Scaling, CornerDownLeft, CornerUpRight, Bomb, Triangle, CircleDot, MoveUpRight, Table, SquareDashed, Box, Expand, Printer, Search, Sparkle, FileText, ChevronLeft, ChevronRight } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { BookOpen, BrickWall, DoorOpen, AppWindow, LayoutGrid, Columns3, Footprints } from "lucide-react";
import { Flame, ThermometerSun, Zap, Droplets, Lightbulb, Plug, ToggleRight, Server, ArrowDownToLine, Refrigerator, WashingMachine, CookingPot, ShowerHead, Toilet, Heater, Bath, Cuboid, Cable, Waves } from "lucide-react";
import { installationGuideHtml, savingNote } from "@/lib/mep-install";
import { ELECTRICAL_LAYERS, HEATING_LAYERS, MEP_KINDS, MEP_LAYER_COLORS, PLUMBING_LAYERS, decodeRun, floorHeatingAt, mepBoqCsv, mepPoint, mepSummary, routeElectrical, routeHeating, routePlumbing, wallHeatingAt, type MepKind } from "@/lib/cad-mep";
import { MepView3D } from "./MepView3D";
import { CONSTRAINT_LABELS, pruneConstraints, solveConstraints, type CadConstraint, type NewCadConstraint } from "@/lib/cad-constraints";
import { ARCH_LAYER_COLORS, archScheduleCsv, archSummary, columnAt, insertOpening, roomFromCorners, stairFromCorners, wallAt, wallFromAxis } from "@/lib/cad-architecture";
import { buildCadDrawingSvg } from "@/lib/cad-drawing-export";
import { buildCadDrawingDxfFull } from "@/lib/cad-dxf-full";
import { createCadLibraryShapes, type CadLibraryKind } from "@/lib/cad-library";
import { CAD_TEXT_DEFAULT_HEIGHT, cadTextFrame, cadTextPoints, sanitizeCadText } from "@/lib/cad-text";
import { angleAt, angularDimension, arraySelection, cleanDrawing, closedOutline, closedShapeAt, cornerShape, diameterDimension, ellipseFromBox, explodeShape, extendLine, hatchLines, leaderShapes, pointMarker, polygonArea, polygonPerimeter, scaleSelection, tableShapes } from "@/lib/cad-drawing-tools";
import { parseCadDrawingImport, parseCadDxfImport } from "@/lib/cad-drawing-import";
import { DEFAULT_DIM_STYLE, LINETYPES, LINETYPE_LABELS, LINEWEIGHTS, blockAttributes, createBlock, effectiveStyle, explodeGroup, formatDimension, insertBlock, withGroups, type CadBlock, type CadLinetypeDef, type CadDimStyle, type CadLinetype } from "@/lib/cad-styles";
import { alignSelection, arcLengthLabel, breakShape, chainedDimension, constructionLine, divideShape, donutShapes, joinShapes, lengthenShape, linearDimension, matchProperties, measureShape, moveSelection, pathArray, polarArray, polylineShape, radiusDimension, revisionCloud, splineThrough, stretchInBox } from "@/lib/cad-autocad-tools";
import { mirrorCadSelection, offsetCadShape, trimCadShape, CadModifyError } from "@/lib/cad-drawing-modify";
import { parseCadCommand, pointTowards } from "@/lib/cad-command-line";
import { constrainCadAngle, constrainCadPoint, findCadShapeAtPoint, getCadShapeMetrics, rotateCadSelection, snapCadPoint, updateCadShapeProperty } from "@/lib/cad-drawing-geometry";

type Tool = "select" | "pen" | "line" | "rect" | "circle" | "arc" | "dimension" | "poly" | "text" | "offset" | "trim" | "erase" | "ellipse" | "point" | "hatch" | "extend" | "chamfer" | "fillet" | "explode" | "angdim" | "diadim" | "leader" | "table" | "mdist" | "marea" | "mangle" | "mvolume" | "wall" | "door" | "window" | "room" | "column" | "stair" | "mep" | "heatfloor" | "heatwall" | "pline" | "spline" | "xline" | "ray" | "donut" | "cloud" | "movebp" | "copybp" | "stretch" | "break" | "lengthen" | "align" | "polar" | "parray" | "matchprop" | "divide" | "measure" | "raddim" | "dimlin" | "dimcont" | "dimbase" | "arclen" | "blockdef" | "blockins" | "ngon" | "qselect" | "xref" | "datatable";
// AutoCAD-style commands handled by acadPick (see lib/cad-autocad-tools.ts)
const SHAPE_TYPE_LABELS:Record<string,string>={line:"خط",rect:"مستطيل",circle:"دائرة",arc:"قوس",poly:"مضلع",pen:"خط حر / متصل",dimension:"بُعد",text:"نص"};
const ACAD_TOOLS: Tool[] = ["datatable","xref","ngon","blockdef","blockins","pline","spline","xline","ray","donut","cloud","movebp","copybp","stretch","break","lengthen","align","polar","parray","matchprop","divide","measure","raddim","dimlin","dimcont","dimbase","arclen"];
const MULTI_TOOLS: Tool[] = ["pline","spline"];
const PICK_TOOLS: Tool[] = [...ACAD_TOOLS,"mep","heatfloor","heatwall","wall","door","window","column","point","hatch","extend","chamfer","fillet","explode","angdim","diadim","leader","table","mdist","marea","mangle","mvolume"];
type Shape = { id:number; type:"pen"|"line"|"rect"|"circle"|"arc"|"dimension"|"poly"|"text"; points:{x:number;y:number}[]; layer:string; text?:string; linetype?:CadLinetype; lineweight?:number; color?:string; group?:number; assoc?:CadDimAssoc };
type LayerStyles = Record<string,{color?:string;locked?:boolean;linetype?:CadLinetype;lineweight?:number}>;
export type CadDrawingMeta = { blocks?: CadDynamicBlock[]; blockInstances?: CadBlockInstance[]; dimStyle?: CadDimStyle; sheet?: CadSheet; sheets?: CadLayoutSheet[]; xrefs?: CadXref[]; linetypes?: CadLinetypeDef[]; hatchPatterns?: CadHatchPattern[] };
const DEFAULT_STROKE="#d7e0e7";
/** above this many objects the board draws on a canvas instead of SVG elements */
const CANVAS_THRESHOLD=3000;
export default function CADDrawingBoard({initialShapes=[],initialLayers=["0","Construction","Dimensions"],initialLayerStyles={},onDrawingChange,onSave,onOpenAssistant,onSwitchToStudio,architecture=false,services=false,onSelectionChange,initialConstraints=[],initialMeta={},projectId=null}:{projectId?:string|null;initialMeta?:CadDrawingMeta;services?:boolean;initialConstraints?:CadConstraint[];onSelectionChange?:(ids:number[])=>void;architecture?:boolean;onSave?:()=>void;onOpenAssistant?:()=>void;onSwitchToStudio?:()=>void;initialShapes?:Shape[];initialLayers?:string[];initialLayerStyles?:LayerStyles;onDrawingChange?:(shapes:Shape[],layers:string[],layerStyles:LayerStyles,constraints:CadConstraint[],meta:CadDrawingMeta)=>void}){
 const [tool,setTool]=useState<Tool>("select");
 const [shapes,setRawShapes]=useState<Shape[]>(initialShapes);
 // Parametric constraints: every shape update is passed through the solver. Points being dragged are pinned
 // so the rest of the sketch follows them.
 const [constraints,setConstraintsState]=useState<CadConstraint[]>(initialConstraints);
 const constraintsRef=useRef(constraints);constraintsRef.current=constraints;
 const [unsatisfied,setUnsatisfied]=useState<string[]>([]);
 const [constraintValue,setConstraintValue]=useState("");
 const solve=(next:Shape[]):Shape[]=>{
  const list=pruneConstraints(constraintsRef.current,next);
  if(!list.length)return next;
  const moving=drag.current?drag.current.ids:[];
  const pinned=next.filter(shape=>moving.includes(shape.id)).flatMap(shape=>shape.points.map((_,i)=>({id:shape.id,i})));
  const result=solveConstraints(next,list,pinned);
  queueMicrotask(()=>setUnsatisfied(result.unsatisfied));
  return result.shapes;
 };
 const setShapes=(update:Shape[]|((prev:Shape[])=>Shape[]))=>setRawShapes(prev=>applyDimAssociations(solve(typeof update==="function"?update(prev):update)));
 const setConstraints=(next:CadConstraint[])=>{constraintsRef.current=next;setConstraintsState(next);setRawShapes(prev=>solve(prev));};
 const [past,setPast]=useState<Shape[][]>([]);
 const [future,setFuture]=useState<Shape[][]>([]);
 const [,setActive]=useState<number|null>(null);
 const [selectedIds,setSelectedIds]=useState<number[]>([]);const selSet=useMemo(()=>new Set(selectedIds),[selectedIds]);
 const selectionCallback=useRef(onSelectionChange);selectionCallback.current=onSelectionChange;
 useEffect(()=>{selectionCallback.current?.(selectedIds);},[selectedIds]);
 const [layer,setLayer]=useState("0");
 const [layers,setLayers]=useState(initialLayers.length?initialLayers:["0","Construction","Dimensions"]);
 const [hiddenLayers,setHiddenLayers]=useState<string[]>([]);
 const [fullscreen,setFullscreen]=useState(false);
 const [inspectorOpen,setInspectorOpen]=useState(true);
 const [panelsHidden,setPanelsHidden]=useState(false);
 useEffect(()=>{if(!fullscreen)return;const previous=document.body.style.overflow;document.body.style.overflow="hidden";return()=>{document.body.style.overflow=previous;};},[fullscreen]);
 const [layerStyles,setLayerStyles]=useState<LayerStyles>(initialLayerStyles);
 const [blocks,setBlocks]=useState<CadDynamicBlock[]>(initialMeta.blocks??[]);
 const [instances,setInstances]=useState<CadBlockInstance[]>(initialMeta.blockInstances??[]);
 const [dimStyle,setDimStyle]=useState<CadDimStyle>(initialMeta.dimStyle??DEFAULT_DIM_STYLE);
 const [customLinetypes,setCustomLinetypes]=useState<CadLinetypeDef[]>(initialMeta.linetypes??[]);
 const [hatchPatterns,setHatchPatterns]=useState<CadHatchPattern[]>(initialMeta.hatchPatterns??[]);
 const [hatchPattern,setHatchPattern]=useState("");const [hatchScale,setHatchScale]=useState(1);const [hatchAngle,setHatchAngle]=useState(0);
 const linFile=useRef<HTMLInputElement>(null),patFile=useRef<HTMLInputElement>(null);
 const loadPatternFile=async(file:File,kind:"lin"|"pat")=>{try{if(file.size>MAX_PATTERN_FILE)throw new Error("الملف كبير كتير.");const text=await file.text();
  if(kind==="lin"){const got=parseLin(text);setCustomLinetypes(v=>{const map=new Map(v.map(l=>[l.name,l]));for(const l of got)map.set(l.name,l);return [...map.values()].slice(0,MAX_CUSTOM_LINETYPES);});setModifyNotice("تم تحميل "+got.length+" نوع خط من «"+file.name+"». بتلاقيهن بخيار «نوع الخط».");}
  else{const got=parsePat(text);setHatchPatterns(v=>{const map=new Map(v.map(p=>[p.name,p]));for(const p of got)map.set(p.name,p);return [...map.values()].slice(0,MAX_HATCH_PATTERNS);});setHatchPattern(got[0].name);setModifyNotice("تم تحميل "+got.length+" نمط تظليل من «"+file.name+"». اختار النمط من أداة «تهشير».");}}
  catch(error){setModifyNotice(error instanceof Error?error.message:"ما قدرت اقرا الملف.");}};
 const [xrefs,setXrefs]=useState<CadXref[]>(initialMeta.xrefs??[]);
 const xrefDisplay=useMemo(()=>allXrefShapes(xrefs) as Shape[],[xrefs]);
 // big drawings: committed objects are drawn on a canvas (SVG only for the live overlay) and looked up through a grid index
 const canvasMode=shapes.length+xrefDisplay.length>CANVAS_THRESHOLD;
 const spatial=useMemo(()=>new CadSpatialIndex<Shape>([...xrefDisplay.filter(sh=>!hiddenLayers.includes(sh.layer)),...shapes.filter(sh=>!hiddenLayers.includes(sh.layer))]),[shapes,xrefDisplay,hiddenLayers]);
 const raster=useRef<HTMLCanvasElement>(null);const [rasterTick,setRasterTick]=useState(0);
 const [xrefStatus,setXrefStatus]=useState<Record<number,"ok"|"cached"|"loading">>({});
 const [xrefPicker,setXrefPicker]=useState<{loading:boolean;error?:string;projects:{id:string;name:string;count:number}[]}|null>(null);
 const [pendingXref,setPendingXref]=useState<{projectId:string;name:string;cache:CadXref["cache"]}|null>(null);
 const [xrefChoice,setXrefChoice]=useState<number|null>(null);const xrefScale=1,xrefRotation=0;
 const loadXrefDrawing=async(id:string)=>{const r=await fetch("/api/projects/"+encodeURIComponent(id),{credentials:"same-origin",cache:"no-store"});if(!r.ok)throw new Error(String(r.status));const data=await r.json() as {project?:{name?:string}};return {name:data.project?.name??"",cache:drawingFromProject(data.project)};};
 const reloadXrefs=async(only?:number)=>{const targets=xrefs.filter(x=>only===undefined||x.id===only);if(!targets.length)return;setXrefStatus(v=>({...v,...Object.fromEntries(targets.map(x=>[x.id,"loading"]))}));
  const results=await Promise.all(targets.map(async x=>{try{const got=await loadXrefDrawing(x.projectId);return [x.id,got.cache] as const;}catch{return [x.id,null] as const;}}));
  setXrefStatus(v=>({...v,...Object.fromEntries(results.map(([id,c])=>[id,c?"ok":"cached"]))}));
  setXrefs(all=>all.map(x=>{const got=results.find(([id])=>id===x.id)?.[1];if(got&&xrefCacheBytes(got)>MAX_XREF_CACHE_BYTES)return x;return got&&JSON.stringify(got.shapes)!==JSON.stringify(x.cache.shapes)||got&&JSON.stringify(got.layerStyles??{})!==JSON.stringify(x.cache.layerStyles??{})?{...x,cache:got}:x;}));
  if(only!==undefined){const ok=results[0]?.[1];setModifyNotice(ok?"تم تحديث المرجع من مشروعه.":"ما قدرت افتح المشروع المرتبط، عم تنعرض آخر نسخة محفوظة.");}};
 // AutoCAD reloads references when the drawing opens
 const xrefsLoaded=useRef(false);useEffect(()=>{if(xrefsLoaded.current||!xrefs.length||typeof navigator!=="undefined"&&!navigator.onLine)return;xrefsLoaded.current=true;void reloadXrefs();});
 const openXrefPicker=async()=>{setXrefPicker({loading:true,projects:[]});try{const r=await fetch("/api/projects",{credentials:"same-origin",cache:"no-store"});if(!r.ok)throw new Error();const data=await r.json() as {projects?:{id:string;name:string;model?:unknown}[]};
  const projects=(data.projects??[]).filter(p=>p.id!==projectId).map(p=>({id:p.id,name:p.name,count:drawingFromProject(p)?.shapes.length??0})).filter(p=>p.count>0);
  setXrefPicker({loading:false,projects,...(projects.length?{}:{error:"ما في مشاريع تانية فيها رسمة 2D."})});}catch{setXrefPicker({loading:false,projects:[],error:"ما قدرت جيب قائمة المشاريع. تأكد من الإنترنت وجرّب مرة تانية."});}};
 const chooseXrefProject=async(p:{id:string;name:string})=>{try{const got=await loadXrefDrawing(p.id);if(!got.cache)throw new CadModifyError("هالمشروع ما فيه رسمة 2D.");const size=xrefCacheBytes(got.cache),used=xrefs.reduce((sum,x)=>sum+xrefCacheBytes(x.cache),0);if(size>MAX_XREF_CACHE_BYTES||used+size>MAX_XREF_TOTAL_BYTES)throw new CadModifyError("الرسمة كبيرة كتير لحتى تنربط هون. اربط رسمة أصغر أو فك ربط مرجع تاني.");setPendingXref({projectId:p.id,name:xrefName(got.name||p.name,xrefs.map(x=>x.name)),cache:got.cache});setXrefPicker(null);selectTool("xref");setModifyNotice("انقر مكان إدراج الرسمة المرتبطة.");}catch(error){setXrefPicker(v=>v?{...v,error:error instanceof CadModifyError?error.message:"ما قدرت افتح هالمشروع."}:v);}};
 const [sheets,setSheets]=useState<CadLayoutSheet[]|undefined>(initialMeta.sheets??(initialMeta.sheet?layoutSheets({sheet:initialMeta.sheet}):undefined));const [sheetOpen,setSheetOpen]=useState(false);
 const [typedPoints,setTypedPoints]=useState<{x:number;y:number}[]>([]);
 const [commandText,setCommandText]=useState("");
 const [commandMessage,setCommandMessage]=useState("اكتب أمراً أو إحداثيات ثم Enter: L ، REC ، C ، 100,50 ، @200,0 ، @500<90");
 const commandInput=useRef<HTMLInputElement>(null);
 const [grid,setGrid]=useState(true);
 const [snap,setSnap]=useState(true);
 const [objectSnap,setObjectSnap]=useState(true);
 const [osnapModes,setOsnapModes]=useState<CadOsnapMode[]>(()=>{try{const saved=JSON.parse(localStorage.getItem("blora.osnap")??"null");if(Array.isArray(saved))return saved.filter((m:string):m is CadOsnapMode=>(OSNAP_MODES as readonly string[]).includes(m));}catch{}return DEFAULT_OSNAP;});
 useEffect(()=>{try{localStorage.setItem("blora.osnap",JSON.stringify(osnapModes));}catch{}},[osnapModes]);
 const lastSnap=useRef<CadOsnapResult|null>(null);const dimStart=useRef<({id:number}&CadSnapRef)|undefined>(undefined);const [dimAssocOn,setDimAssocOn]=useState(true);const [snapHint,setSnapHint]=useState<CadOsnapResult|null>(null);
 const [ngonMode,setNgonMode]=useState<"inscribed"|"circumscribed">("inscribed");
 const [qsel,setQsel]=useState<{type:string;layer:string;color:string}>({type:"",layer:"",color:""});
 const [gridSize,setGridSize]=useState(10);
 const [ortho,setOrtho]=useState(false);
 const [angleSnap,setAngleSnap]=useState(false);
 const [angleStep,setAngleStep]=useState(15);
 const [viewBox,setViewBox]=useState({x:0,y:0,width:1000,height:620});
 // the drawing always fills its box: the view keeps the box's proportions (no empty bands at the sides)
 const [boxAspect,setBoxAspect]=useState(0);
 useEffect(()=>{const el=svg.current;if(!el||typeof ResizeObserver==="undefined")return;const ro=new ResizeObserver(([entry])=>{const {width,height}=entry.contentRect;if(width>20&&height>20)setBoxAspect(height/width);});ro.observe(el);return()=>ro.disconnect();},[]);
 useEffect(()=>{if(!boxAspect)return;const want=viewBox.width*boxAspect;if(Math.abs(want-viewBox.height)/viewBox.height<0.002)return;// keep the top edge where it is, so the drawing does not jump when a tool's option row opens or closes
 setViewBox(v=>({x:v.x,y:v.y,width:v.width,height:v.width*boxAspect}));},[boxAspect,viewBox.width,viewBox.height]);
 const [draft,setDraft]=useState<Shape|null>(null);
 const [cursor,setCursor]=useState({x:0,y:0});
 const [rotation,setRotation]=useState(15);
 const [libraryNotice,setLibraryNotice]=useState("");
 const [offsetDistance,setOffsetDistance]=useState(10);const [textValue,setTextValue]=useState("نص");const [ribbonTab,setRibbonTab]=useState<"home"|"insert"|"annotate"|"params"|"view"|"manage"|"output"|"library"|"ai"|"arch"|"mep">(services?"mep":architecture?"arch":"home");const [textHeight,setTextHeight]=useState(CAD_TEXT_DEFAULT_HEIGHT);
 // The ribbon scrolls sideways when a tab has more tools than fit; arrows show there is more, and the mouse wheel scrolls it.
 const ribbonRef=useRef<HTMLDivElement>(null);const [ribbonScroll,setRibbonScroll]=useState({start:false,end:false});
 const updateRibbonScroll=useCallback(()=>{const el=ribbonRef.current;if(!el)return;const past=Math.abs(el.scrollLeft);const next={start:past>2,end:past+el.clientWidth<el.scrollWidth-2};setRibbonScroll(current=>current.start===next.start&&current.end===next.end?current:next);},[]);
 const scrollRibbon=useCallback((direction:1|-1)=>{const el=ribbonRef.current;if(!el)return;const rtl=getComputedStyle(el).direction==="rtl";el.scrollBy({left:direction*(rtl?-1:1)*Math.max(120,el.clientWidth*0.8),behavior:"smooth"});},[]);
 useEffect(()=>{const el=ribbonRef.current;if(!el)return;updateRibbonScroll();const observer=typeof ResizeObserver==="undefined"?null:new ResizeObserver(updateRibbonScroll);observer?.observe(el);const wheel=(event:WheelEvent)=>{if(el.scrollWidth<=el.clientWidth+2||Math.abs(event.deltaY)<=Math.abs(event.deltaX))return;if((event.target as HTMLElement|null)?.closest("select,textarea,input"))return;event.preventDefault();const rtl=getComputedStyle(el).direction==="rtl";el.scrollLeft+=(rtl?-1:1)*event.deltaY;};el.addEventListener("wheel",wheel,{passive:false});return()=>{observer?.disconnect();el.removeEventListener("wheel",wheel);};},[ribbonTab,updateRibbonScroll]);
 const [offsetSource,setOffsetSource]=useState<number|null>(null);
 const [mirrorKeep,setMirrorKeep]=useState(true);
 const [modifyNotice,setModifyNotice]=useState("");
 const svg=useRef<SVGSVGElement>(null);
 const fileInput=useRef<HTMLInputElement>(null);
 const drag=useRef<{ids:number[];start:{x:number;y:number};before:Shape[];original:Map<number,{x:number;y:number}[]>}|null>(null);
 const pan=useRef<{clientX:number;clientY:number;viewBox:{x:number;y:number;width:number;height:number}}|null>(null);
 const all=useMemo(()=>draft?[...shapes,draft]:shapes,[shapes,draft]);
 const selectedShape=useMemo(()=>shapes.find(shape=>selSet.has(shape.id))??null,[shapes,selectedIds]);
 const selectedMetrics=useMemo(()=>selectedShape?getCadShapeMetrics(selectedShape):{},[selectedShape]);
 const selectedOrigin=useMemo(()=>selectedShape?{x:minOf(selectedShape.points.map(p=>p.x)),y:minOf(selectedShape.points.map(p=>p.y))}:null,[selectedShape]);
 useEffect(()=>{onDrawingChange?.(shapes,layers,layerStyles,pruneConstraints(constraints,shapes),{...(blocks.length?{blocks}:{}),...(instances.length?{blockInstances:instances}:{}),...(dimStyle!==DEFAULT_DIM_STYLE?{dimStyle}:{}),...(sheets?{sheets}:{}),...(xrefs.length?{xrefs}:{}),...(customLinetypes.length?{linetypes:customLinetypes}:{}),...(hatchPatterns.length?{hatchPatterns}:{})});},[shapes,layers,layerStyles,constraints,blocks,instances,dimStyle,sheets,xrefs,customLinetypes,hatchPatterns,onDrawingChange]);
 const lockedLayers=useMemo(()=>layers.filter(name=>layerStyles[name]?.locked),[layers,layerStyles]);
 const blockedLayers=useMemo(()=>[...hiddenLayers,...lockedLayers],[hiddenLayers,lockedLayers]);
 const point=(e:React.PointerEvent<SVGSVGElement>,applySnap=true)=>{const p=svg.current!.createSVGPoint();p.x=e.clientX;p.y=e.clientY;const m=svg.current!.getScreenCTM();if(!m)return{x:0,y:0};const q=p.matrixTransform(m.inverse()),raw={x:q.x,y:q.y};if(!applySnap)return raw;lastSnap.current=null;if(objectSnap){const rect=svg.current!.getBoundingClientRect(),tolerance=rect.width?10*viewBox.width/rect.width:10,matched=findCadOsnap(spatial.near(raw,tolerance*1.5),raw,tolerance,{modes:osnapModes,hiddenLayers,from:draft?.points[0]??picks[picks.length-1]??null});lastSnap.current=matched;if(matched)return matched.point;}else lastSnap.current=null;return snap?snapCadPoint(raw,gridSize):raw;};
 const commit=(shape:Shape)=>{setPast(v=>[...v,shapes]);setFuture([]);setShapes(v=>[...v,shape]);setActive(shape.id);setSelectedIds([shape.id]);};
 const [picks,setPicks]=useState<{x:number;y:number}[]>([]);
 // numeric value used by the AutoCAD-style commands (lengthen delta, divide parts, measure step, array count, donut inner %)
 const [toolValues,setToolValues]=useState<Record<string,number>>({ngon:6,lengthen:50,divide:4,measure:100,polar:6,parray:5,donut:50,polarAngle:360});
 const [scaleFactor,setScaleFactor]=useState(2);const [arrayRows,setArrayRows]=useState(2);const [arrayCols,setArrayCols]=useState(3);const [arrayDx,setArrayDx]=useState(50);const [arrayDy,setArrayDy]=useState(50);
 const [cornerSize,setCornerSize]=useState(10);const [hatchSpacing,setHatchSpacing]=useState(8);const [volumeThickness,setVolumeThickness]=useState(18);
 const [tableRows,setTableRows]=useState(3);const [tableCols,setTableCols]=useState(4);const [commandSearch,setCommandSearch]=useState("");
 const replaceShapes=(next:Shape[],notice:string,select:number[]=[])=>{setPast(v=>[...v,shapes]);setFuture([]);setShapes(next);setSelectedIds(select);setModifyNotice(notice);};
 useEffect(()=>{if(services)setRibbonTab("mep");else if(architecture)setRibbonTab("arch");},[services,architecture]);
 const [heatSpacing,setHeatSpacing]=useState(150);const [heatFrom,setHeatFrom]=useState(300);const [heatTo,setHeatTo]=useState(1800);
 const [mepKind,setMepKind]=useState<MepKind>("socket");const [mep3d,setMep3d]=useState(false);const [mepWarnings,setMepWarnings]=useState<string[]>([]);const [mepPrices,setMepPrices]=useState<Record<string,number>>(()=>{try{return JSON.parse(localStorage.getItem("blora-mep-prices")||"{}") as Record<string,number>;}catch{return {};}});
 const [wallThickness,setWallThickness]=useState(200);const [doorWidth,setDoorWidth]=useState(900);const [windowWidth,setWindowWidth]=useState(1200);const [columnSize,setColumnSize]=useState(300);const [stairTread,setStairTread]=useState(280);const [roomName,setRoomName]=useState("غرفة");const [doorSwing,setDoorSwing]=useState<1|-1>(1);
 // Architectural shapes live on their own A-* layers; add any missing layer with its standard colour.
 const withArchLayers=(added:Shape[])=>{const names=[...new Set(added.map(shape=>shape.layer))].filter(name=>!layers.includes(name));if(names.length){setLayers(v=>[...v,...names.filter(name=>!v.includes(name))]);setLayerStyles(v=>{const next={...v};for(const name of names){const color=ARCH_LAYER_COLORS[name]??MEP_LAYER_COLORS[name];if(color&&!next[name])next[name]={color};}return next;});}};
 const runTool=(fn:()=>void)=>{try{fn();}catch(error){setModifyNotice(error instanceof CadModifyError?error.message:"تعذر تنفيذ الأداة.");}};
 const visibleShapes=()=>shapes.filter(shape=>!blockedLayers.includes(shape.layer));
 const ACAD_HINTS:Partial<Record<Tool,string[]>>={
  datatable:["انقر مكان الزاوية العليا لجدول البيانات."],xref:["انقر مكان إدراج الرسمة المرتبطة."],ngon:["انقر مركز المضلع.","انقر رأس المضلع (أو منتصف ضلعه إذا اخترت «حول دائرة»)."],blockdef:["انقر نقطة الأساس للبلوك."],blockins:["انقر مكان إدراج البلوك."],
  pline:["انقر النقاط بالترتيب. دبل كليك أو Enter للإنهاء، وارجع لأول نقطة لتسكّره."],spline:["انقر النقاط اللي بدك المنحنى يمر فيها. دبل كليك أو Enter للإنهاء."],
  xline:["انقر نقطة على الخط.","انقر نقطة تانية تحدد الاتجاه."],ray:["انقر نقطة البداية.","انقر نقطة تحدد الاتجاه."],donut:["انقر المركز.","انقر على المحيط الخارجي."],cloud:["انقر زاوية المنطقة.","انقر الزاوية المقابلة."],
  movebp:["انقر نقطة الأساس.","انقر مكان الوصول."],copybp:["انقر نقطة الأساس.","انقر مكان النسخة."],stretch:["انقر زاوية مستطيل المطّ.","انقر الزاوية المقابلة.","انقر نقطة الأساس.","انقر مكان الوصول."],
  break:["انقر على الخط عند أول نقطة كسر.","انقر نقطة الكسر التانية."],lengthen:["انقر قرب طرف الخط اللي بدك تطوّله."],align:["انقر نقطة المصدر الأولى.","انقر وين بدها توصل.","انقر نقطة المصدر التانية.","انقر وين بدها توصل."],
  polar:["انقر مركز الصفّ الدائري."],parray:["انقر على المسار (خط، قوس، خط متصل)."],matchprop:["انقر العنصر المصدر.","انقر العنصر اللي بياخد خصائصه."],divide:["انقر على العنصر اللي بدك تقسمه."],measure:["انقر على العنصر."],
  raddim:["انقر على الدائرة أو القوس من الجهة اللي بدك البُعد فيها."],dimlin:["انقر النقطة الأولى.","انقر النقطة التانية.","انقر مكان خط البُعد."],dimcont:["انقر نهاية البُعد التالي."],dimbase:["انقر نهاية البُعد التالي."],arclen:["انقر على القوس."]
 };
 const NEED_SELECTION:Tool[]=["movebp","copybp","align","polar","parray","blockdef"];
 const [blockName,setBlockName]=useState("");
 const scrFile=useRef<HTMLInputElement>(null);const [scriptText,setScriptText]=useState("");
 const runScript=(text:string,label:string)=>runTool(()=>{const r=runCadScript(text,layer);if(!r.shapes.length&&r.errors.length)throw new CadModifyError(r.errors.slice(0,3).join(" · "));
  const added=r.shapes.map(sh=>({...sh,id:nextShapeId()})) as Shape[];const missing=r.layers.filter(name=>!layers.includes(name));if(missing.length)setLayers(v=>[...v,...missing.filter(name=>!v.includes(name))]);
  replaceShapes([...shapes,...added],"شغّلت "+label+": "+r.commands+" أمر، "+added.length+" عنصر"+(r.errors.length?". أخطاء: "+r.errors.slice(0,3).join(" · ")+(r.errors.length>3?" …":""):"."),added.map(sh=>sh.id));});
 const [stretchAxis,setStretchAxis]=useState<"x"|"y">("x");const [stretchName,setStretchName]=useState("");const [stateName,setStateName]=useState("");const [stateHidden,setStateHidden]=useState<number[]>([]);
 const [blockChoice,setBlockChoice]=useState("");
 const [blockValues,setBlockValues]=useState<Record<string,string>>({});
 const [blockScale,setBlockScale]=useState(1);
 const [blockRotation,setBlockRotation]=useState(0);
 const chosenBlock=blocks.find(b=>b.name===blockChoice)??blocks[0];
 const explodeBlocks=()=>runTool(()=>{const groups=[...new Set(shapes.filter(sh=>selSet.has(sh.id)&&sh.group!==undefined).map(sh=>sh.group as number))];if(!groups.length)throw new CadModifyError("حدد بلوك مُدرج أولاً.");setInstances(v=>v.filter(i=>!groups.includes(i.group)));replaceShapes(groups.reduce((acc,g)=>explodeGroup(acc,g) as Shape[],shapes),"تم تفكيك البلوك لعناصر عادية.",selectedIds);});
 const acadPick=(p:{x:number;y:number},raw:{x:number;y:number},hit:()=>Shape|null)=>{
  const next=[...picks,p],hints=ACAD_HINTS[tool]??[""],need=MULTI_TOOLS.includes(tool)?Infinity:hints.length;
  const target=()=>{const h=hit();if(!h)throw new CadModifyError("ما في عنصر هون. انقر على العنصر نفسه.");return h;};
  if(NEED_SELECTION.includes(tool)&&!selectedIds.length)throw new CadModifyError("حدد العناصر أولاً بأداة التحديد، وبعدين اختار الأمر.");
  if(tool==="blockdef"&&!blockName.trim())throw new CadModifyError("اكتب اسم البلوك أولاً.");
  if(tool==="matchprop"&&next.length===1){const h=target();setMatchSource(h.id);}
  if(tool==="break"&&next.length===1){const h=target();if(!["line","pen","arc"].includes(h.type))throw new CadModifyError("الكسر يعمل على الخطوط والخطوط المتصلة والأقواس.");setBreakTarget(h.id);}
  if(next.length<need){setPicks(next);setModifyNotice(hints[Math.min(next.length,hints.length-1)]+(MULTI_TOOLS.includes(tool)?" ("+next.length+" نقاط)":""));return;}
  setPicks([]);
  const add=(added:Shape[],msg:string)=>replaceShapes([...shapes,...added],msg);
  const v=(k:string)=>toolValues[k];
  switch(tool){
   case "xline":case "ray":add([{id:nextShapeId(),type:"line",points:constructionLine(next[0],next[1],tool==="ray"),layer:tool==="xline"&&layers.includes("Construction")?"Construction":layer}],tool==="xline"?"تم رسم خط بناء.":"تم رسم شعاع.");return;
   case "datatable":{const data=extractBlockData(instances,new Set(shapes.flatMap(sh=>sh.group!==undefined?[sh.group]:[])),blocks);if(!data.rows.length)throw new CadModifyError("ما في بلوكات مُدرجة بالرسمة.");add(blockDataTable(data,next[0],layer,nextShapeId,Math.max(4,textHeight/2)) as Shape[],"تم إدراج جدول بيانات البلوكات ("+data.rows.length+" صف).");setTool("select");return;}
   case "xref":{if(!pendingXref)throw new CadModifyError("اختار المشروع أولاً من «ربط رسمة».");if(xrefs.length>=MAX_XREFS)throw new CadModifyError("وصلت لحد "+MAX_XREFS+" مراجع.");const id=Math.max(0,...xrefs.map(x=>x.id))+1;setXrefs(v=>[...v,{id,projectId:pendingXref.projectId,name:pendingXref.name,x:next[0].x,y:next[0].y,scale:xrefScale>0?xrefScale:1,rotation:xrefRotation,visible:true,fade:true,cache:pendingXref.cache}]);setXrefStatus(v=>({...v,[id]:"ok"}));setXrefChoice(id);setPendingXref(null);setTool("select");setModifyNotice("تم ربط «"+pendingXref.name+"». أي تعديل بمشروعها بيبيّن هون لما تحدّث المرجع.");return;}
   case "ngon":add([{id:nextShapeId(),type:"poly",points:regularPolygon(next[0],next[1],v("ngon"),ngonMode),layer}],"تم رسم مضلع منتظم بـ "+Math.round(Math.max(3,v("ngon")))+" أضلاع.");return;
   case "donut":add(donutShapes(next[0],next[1],v("donut")/100,layer,nextShapeId) as Shape[],"تم رسم حلقة.");return;
   case "cloud":add([{id:nextShapeId(),type:"pen",points:revisionCloud(next[0],next[1]),layer}],"تمت إضافة غيمة تعديل.");return;
   case "movebp":case "copybp":{const r=moveSelection(shapes,selectedIds,next[0],next[1],tool==="copybp",nextShapeId);replaceShapes(r.shapes as Shape[],tool==="copybp"?"تم النسخ.":"تم التحريك "+Math.hypot(next[1].x-next[0].x,next[1].y-next[0].y).toFixed(1)+" mm.",r.ids);return;}
   case "stretch":{const r=stretchInBox(shapes,next[0],next[1],next[2],next[3],blockedLayers);replaceShapes(r.shapes as Shape[],"تم مطّ "+r.changed+" عنصر.");return;}
   case "break":{const t=shapes.find(sh=>sh.id===breakTarget);setBreakTarget(null);if(!t)return;const pieces=breakShape(t,next[0],next[1],nextShapeId) as Shape[];replaceShapes(shapes.flatMap(sh=>sh.id===t.id?pieces:[sh]),"تم الكسر.");return;}
   case "lengthen":{const t=target();replaceShapes(shapes.map(sh=>sh.id===t.id?lengthenShape(t,raw,v("lengthen")) as Shape:sh),"تم التطويل "+v("lengthen")+" mm.");return;}
   case "align":replaceShapes(alignSelection(shapes,selectedIds,next[0],next[1],next[2],next[3],alignScale) as Shape[],"تمت المحاذاة.",selectedIds);return;
   case "polar":replaceShapes(polarArray(shapes,selectedIds,next[0],v("polar"),v("polarAngle"),nextShapeId) as Shape[],"تم الصفّ الدائري: "+v("polar")+" نسخ.",selectedIds);return;
   case "parray":{const t=target();replaceShapes(pathArray(shapes,selectedIds,t,v("parray"),nextShapeId) as Shape[],"تم الصفّ على المسار: "+v("parray")+" نسخ.",selectedIds);return;}
   case "matchprop":{const src=shapes.find(sh=>sh.id===matchSource);setMatchSource(null);const t=target();if(!src)return;replaceShapes(shapes.map(sh=>sh.id===t.id?matchProperties(src,t) as Shape:sh),"العنصر أخد خصائص المصدر (الطبقة «"+src.layer+"»).");return;}
   case "divide":add(divideShape(target(),v("divide"),layer,nextShapeId) as Shape[],"تم التقسيم لـ "+v("divide")+" أقسام.");return;
   case "measure":{const marks=measureShape(target(),v("measure"),layer,nextShapeId) as Shape[];add(marks,"تم وضع "+marks.length+" نقطة كل "+v("measure")+" mm.");return;}
   case "raddim":add(radiusDimension(target(),raw,dimLayer(),nextShapeId) as Shape[],"تمت إضافة بُعد نصف القطر.");return;
   case "dimlin":add(linearDimension(next[0],next[1],next[2],dimLayer(),nextShapeId) as Shape[],"تمت إضافة بُعد أفقي/عمودي.");return;
   case "dimcont":case "dimbase":{const last=[...shapes].reverse().find(sh=>sh.type==="dimension");if(!last)throw new CadModifyError("ارسم بُعد أول، وبعدين كمّل منه.");add(chainedDimension(last,next[0],tool==="dimbase",dimLayer(),nextShapeId) as Shape[],"تمت إضافة البُعد التالي.");setPicks([]);return;}
   case "arclen":add([arcLengthLabel(target(),dimLayer(),nextShapeId) as Shape],"تمت كتابة الطول.");return;
   case "blockdef":{if(blocks.some(b=>b.name===blockName.trim()))throw new CadModifyError("في بلوك بنفس الاسم. اختار اسم تاني.");if(blocks.length>=200)throw new CadModifyError("وصلت لحد 200 بلوك.");const group=nextShapeId(),r=createBlock(shapes,selectedIds,blockName,next[0],group);setBlocks(v=>[...v,r.block]);setInstances(v=>[...v,{group,block:r.block.name,x:next[0].x,y:next[0].y,scale:1,rotation:0}].slice(-MAX_INSTANCES));setBlockChoice(r.block.name);replaceShapes(r.shapes as Shape[],"تم إنشاء البلوك «"+r.block.name+"» ("+r.block.shapes.length+" عنصر).",selectedIds);setTool("select");return;}
   case "blockins":{if(!chosenBlock)throw new CadModifyError("ما في بلوكات. اعمل بلوك أول.");const inst:CadBlockInstance={group:nextShapeId(),block:chosenBlock.name,x:next[0].x,y:next[0].y,scale:blockScale>0?blockScale:1,rotation:blockRotation,...(Object.keys(blockValues).length?{values:blockValues}:{})};const added=instanceShapes(chosenBlock,inst,nextShapeId) as Shape[];setInstances(v=>[...v,inst].slice(-MAX_INSTANCES));replaceShapes([...shapes,...added],"تم إدراج «"+chosenBlock.name+"». انقر لإدراج نسخة تانية أو Esc.",added.map(sh=>sh.id));return;}
  }
 };
 const dimLayer=()=>layers.includes("Dimensions")?"Dimensions":layer;
 const [matchSource,setMatchSource]=useState<number|null>(null);
 const [breakTarget,setBreakTarget]=useState<number|null>(null);
 const [alignScale,setAlignScale]=useState(false);
 /** Ends a polyline or spline (double-click or Enter). */
 const finishMulti=()=>{if(!MULTI_TOOLS.includes(tool)||picks.length<2)return false;runTool(()=>{const pts=picks.filter((q,i)=>!i||Math.hypot(q.x-picks[i-1].x,q.y-picks[i-1].y)>1e-6);const shape=tool==="spline"?{id:nextShapeId(),type:"pen" as const,points:splineThrough(pts),layer}:polylineShape(pts,layer,nextShapeId(),hitTolerance());replaceShapes([...shapes,shape as Shape],tool==="spline"?"تم رسم المنحنى.":"تم رسم الخط المتصل.");});setPicks([]);return true;};
 const joinSelected=()=>runTool(()=>{const r=joinShapes(shapes,selectedIds,nextShapeId);replaceShapes(r.shapes as Shape[],"تم دمج الخطوط بخط واحد.",[r.id]);});
 const handlePick=(p:{x:number;y:number},raw:{x:number;y:number})=>runTool(()=>{
  const hit=()=>findCadShapeAtPoint(shapes,raw,blockedLayers,hitTolerance());
  const closed=()=>{const target=closedShapeAt(shapes,raw,blockedLayers);if(!target)throw new CadModifyError("انقر داخل مستطيل أو دائرة أو مضلع مغلق.");return target;};
  if(ACAD_TOOLS.includes(tool)){acadPick(p,raw,hit);return;}
  if(tool==="wall"){
   const start=picks[0];
   if(!start){setPicks([p]);setModifyNotice("انقر نهاية الجدار. تابع النقر لرسم جدران متصلة، وEsc للإنهاء.");return;}
   const end=ortho?constrainCadPoint(start,p):p;
   const wall=wallFromAxis(start,end,wallThickness,nextShapeId) as Shape;
   withArchLayers([wall]);replaceShapes([...shapes,wall],"تم رسم جدار بطول "+Math.round(Math.hypot(end.x-start.x,end.y-start.y))+" mm. انقر النقطة التالية أو Esc.");setPicks([end]);return;
  }
  if(tool==="door"||tool==="window"){
   const hit=wallAt(shapes.filter(shape=>!blockedLayers.includes(shape.layer)),raw,Math.max(100,hitTolerance()*2));
   if(!hit)throw new CadModifyError("انقر على جدار لإضافة "+(tool==="door"?"باب":"نافذة")+".");
   const result=insertOpening(hit.wall,hit.along,tool==="door"?doorWidth:windowWidth,tool,nextShapeId,doorSwing);
   const added=result.add as Shape[];withArchLayers(added);
   replaceShapes([...shapes.filter(shape=>shape.id!==result.remove),...added],tool==="door"?"تمت إضافة باب بعرض "+doorWidth+" mm.":"تمت إضافة نافذة بعرض "+windowWidth+" mm.");return;
  }
  if(tool==="heatfloor"){const result=floorHeatingAt(visibleShapes() as Parameters<typeof floorHeatingAt>[0],p,nextShapeId,heatSpacing);const added=result.add as Shape[];withArchLayers(added);replaceShapes([...shapes,...added],"تمت إضافة تدفئة أرضية: "+result.loops+" حلقة، "+(result.length/1000).toFixed(1)+" م أنابيب.");return;}
  if(tool==="heatwall"){const added=wallHeatingAt(visibleShapes() as Parameters<typeof wallHeatingAt>[0],raw,nextShapeId,heatFrom,heatTo,heatSpacing) as Shape[];withArchLayers(added);replaceShapes([...shapes,...added],"تمت إضافة تدفئة جدارية.");return;}
  if(tool==="mep"){const added=mepPoint(mepKind,p,nextShapeId,visibleShapes() as Parameters<typeof mepPoint>[3]) as Shape[];withArchLayers(added);replaceShapes([...shapes,...added],"تمت إضافة "+MEP_KINDS[mepKind].label+". انقر لإضافة غيره أو Esc.");return;}
  if(tool==="column"){const added=columnAt(p,columnSize,nextShapeId) as Shape[];withArchLayers(added);replaceShapes([...shapes,...added],"تمت إضافة عمود "+columnSize+" × "+columnSize+" mm.");return;}
  if(tool==="point"){commit({id:nextShapeId(),type:"circle",points:pointMarker(p),layer});setModifyNotice("تمت إضافة نقطة مرجعية.");return;}
  if(tool==="hatch"&&hatchPattern){const target=closed();const pattern=[...hatchPatterns,...BUILTIN_HATCHES].find(p=>p.name===hatchPattern);if(!pattern)throw new CadModifyError("النمط مش موجود.");let lines;try{lines=patternHatchLines(closedOutline(target)!,pattern,hatchScale,hatchAngle);}catch(error){throw new CadModifyError(error instanceof Error?error.message:"تعذر التظليل.");}if(!lines.length)throw new CadModifyError("الشكل أصغر من النمط. صغّر المقياس.");const group=nextShapeId();const added=lines.map(([a,b])=>({id:nextShapeId(),type:"line" as const,points:[a,b],layer,group}));replaceShapes([...shapes,...added],"تم تظليل الشكل بنمط "+pattern.name+" ("+added.length+" خط). تحديد أي خط منه بيحدد التظليل كله.");return;}
  if(tool==="hatch"){const target=closed();const lines=hatchLines(closedOutline(target)!,hatchSpacing,45);if(!lines.length)throw new CadModifyError("الشكل أصغر من مسافة التهشير.");const added=lines.map(([a,b])=>({id:nextShapeId(),type:"line" as const,points:[a,b],layer}));replaceShapes([...shapes,...added],"تم تهشير الشكل بـ "+added.length+" خطاً.");return;}
  if(tool==="extend"){const target=hit();if(!target)throw new CadModifyError("انقر قرب طرف الخط الذي تريد تمديده.");const points=extendLine(target,raw,visibleShapes());replaceShapes(shapes.map(shape=>shape.id===target.id?{...shape,points}:shape),"تم تمديد الخط.",[target.id]);return;}
  if(tool==="chamfer"||tool==="fillet"){const target=hit();if(!target)throw new CadModifyError("انقر على مستطيل أو مضلع.");const points=cornerShape(target,cornerSize,tool);replaceShapes(shapes.map(shape=>shape.id===target.id?{...shape,type:"poly" as const,points}:shape),tool==="chamfer"?"تم شطف الزوايا.":"تم تدوير الزوايا.",[target.id]);return;}
  if(tool==="explode"){const target=hit();if(!target)throw new CadModifyError("انقر على مستطيل أو مضلع أو خط متعدد.");const parts=explodeShape(target,nextShapeId) as Shape[];replaceShapes([...shapes.filter(shape=>shape.id!==target.id),...parts],"تم تفجير العنصر إلى "+parts.length+" خطوط.",parts.map(part=>part.id));return;}
  if(tool==="diadim"){const target=hit();if(!target||target.type!=="circle")throw new CadModifyError("انقر على دائرة.");replaceShapes([...shapes,...diameterDimension(target,layer,nextShapeId) as Shape[]],"تمت إضافة بُعد القطر.");return;}
  if(tool==="marea"||tool==="mvolume"){const target=closed();const outline=closedOutline(target)!;const area=target.type==="circle"?Math.PI*Math.hypot(target.points[1].x-target.points[0].x,target.points[1].y-target.points[0].y)**2:polygonArea(outline);setSelectedIds([target.id]);setModifyNotice(tool==="marea"?"المساحة: "+area.toFixed(1)+" mm² ("+(area/1e6).toFixed(4)+" m²) · المحيط: "+polygonPerimeter(outline).toFixed(1)+" mm":"الحجم بسماكة "+volumeThickness+" mm: "+(area*volumeThickness/1000).toFixed(1)+" cm³ ("+(area*volumeThickness/1e6).toFixed(3)+" L)");return;}
  if(tool==="table"){replaceShapes([...shapes,...tableShapes(p,tableRows,tableCols,60,15,layer,nextShapeId) as Shape[]],"تمت إضافة جدول "+tableRows+" × "+tableCols+".");return;}
  const next=[...picks,p];
  const need=tool==="angdim"||tool==="mangle"?3:2;
  if(next.length<need){setPicks(next);setModifyNotice(tool==="leader"?"الآن انقر مكان النص.":tool==="mdist"?"انقر النقطة الثانية.":next.length===1?"انقر نقطة على الضلع الأول.":"انقر نقطة على الضلع الثاني.");return;}
  setPicks([]);
  if(tool==="mdist"){const [a,b]=next;setModifyNotice("المسافة: "+Math.hypot(b.x-a.x,b.y-a.y).toFixed(2)+" mm · ΔX "+(b.x-a.x).toFixed(2)+" · ΔY "+(a.y-b.y).toFixed(2));return;}
  if(tool==="mangle"){setModifyNotice("الزاوية: "+angleAt(next[0],next[1],next[2]).toFixed(2)+"°");return;}
  if(tool==="angdim"){replaceShapes([...shapes,...angularDimension(next[0],next[1],next[2],layer,nextShapeId) as Shape[]],"تمت إضافة بُعد زاوي.");return;}
  if(tool==="leader"){const label=sanitizeCadText(textValue)??"ملاحظة";replaceShapes([...shapes,...leaderShapes(next[0],next[1],label,layer,nextShapeId) as Shape[]],"تمت إضافة سهم توضيحي.");return;}
 });
 const scaleSelected=()=>runTool(()=>{replaceShapes(scaleSelection(shapes,selectedIds,scaleFactor) as Shape[],"تم التحجيم بمعامل "+scaleFactor+".",selectedIds);});
 const arraySelected=()=>runTool(()=>{const copies=arraySelection(shapes,selectedIds,arrayRows,arrayCols,arrayDx,arrayDy,nextShapeId) as Shape[];replaceShapes([...shapes,...copies],"تم إنشاء "+copies.length+" نسخة في صفّ "+arrayRows+" × "+arrayCols+".",selectedIds);});
 const cleanUp=()=>{const result=cleanDrawing(shapes);const empty=layers.filter(name=>!["0","Construction","Dimensions"].includes(name)&&!result.shapes.some(shape=>shape.layer===name));if(!result.removed&&!empty.length){setModifyNotice("الرسم نظيف: لا توجد عناصر فارغة أو طبقات غير مستخدمة.");return;}replaceShapes(result.shapes as Shape[],"تم حذف "+result.removed+" عنصر فارغ و"+empty.length+" طبقة غير مستخدمة.");setLayers(v=>v.filter(name=>!empty.includes(name)));if(empty.includes(layer))setLayer("0");};
 const placeText=(p:{x:number;y:number}):boolean=>{const value=sanitizeCadText(textValue);if(!value){setModifyNotice("اكتب النص أولاً في حقل «النص».");return false;}const height=Number.isFinite(textHeight)&&textHeight>0?Math.min(textHeight,100000):CAD_TEXT_DEFAULT_HEIGHT;commit({id:nextShapeId(),type:"text",points:cadTextPoints(p,height),layer,text:value});setModifyNotice("");return true;};
 const applySelectedText=(raw:string)=>{if(selectedIds.length!==1)return;const target=shapes.find(shape=>shape.id===selectedIds[0]);if(!target||target.type!=="text")return;const value=sanitizeCadText(raw);if(!value){window.alert("النص لا يمكن أن يكون فارغاً.");return;}if(value===target.text)return;setPast(v=>[...v,shapes]);setFuture([]);setShapes(v=>v.map(shape=>shape.id===target.id?{...shape,text:value}:shape));};
 // Ids must stay unique when one action creates several shapes in the same millisecond (hatch, array, room…).
 const lastShapeId=useRef(0);
 const nextShapeId=()=>{const id=Math.max(Date.now(),lastShapeId.current+1,...shapes.map(shape=>shape.id+1));lastShapeId.current=id;return id;};
 const hitTolerance=()=>{const rect=svg.current?.getBoundingClientRect();return rect?.width?8*viewBox.width/rect.width:8;};
 const modifyFailed=(error:unknown)=>setModifyNotice(error instanceof CadModifyError?error.message:"تعذر تنفيذ الأمر على هذا العنصر.");
 const handleOffsetClick=(p:{x:number;y:number})=>{
  if(offsetSource===null){const hit=findCadShapeAtPoint(shapes,p,blockedLayers,hitTolerance());if(!hit){setModifyNotice("انقر على العنصر الذي تريد إزاحته.");return;}setOffsetSource(hit.id);setSelectedIds([hit.id]);setActive(hit.id);setModifyNotice("الآن انقر على الجهة التي تريد الإزاحة نحوها.");return;}
  const source=shapes.find(shape=>shape.id===offsetSource);setOffsetSource(null);if(!source)return;
  try{const created=offsetCadShape(source,offsetDistance,p,nextShapeId()) as Shape;setPast(v=>[...v,shapes]);setFuture([]);setShapes(v=>[...v,created]);setSelectedIds([created.id]);setActive(created.id);setModifyNotice("تمت الإزاحة "+offsetDistance+" mm. انقر على عنصر آخر للإزاحة مرة أخرى.");}catch(error){modifyFailed(error);}
 };
 const handleTrimClick=(p:{x:number;y:number})=>{
  const target=findCadShapeAtPoint(shapes,p,blockedLayers,hitTolerance());if(!target){setModifyNotice("انقر على الجزء الذي تريد قصّه من خط أو قوس.");return;}
  try{const cutters=shapes.filter(shape=>shape.id!==target.id&&!hiddenLayers.includes(shape.layer));const pieces=trimCadShape(target,cutters,p,nextShapeId()) as Shape[];setPast(v=>[...v,shapes]);setFuture([]);setShapes(v=>v.flatMap(shape=>shape.id===target.id?pieces:[shape]));setSelectedIds([]);setActive(null);setModifyNotice(pieces.length?"تم قص الجزء المحدد.":"تم حذف الخط بالكامل لأنه لا يتقاطع إلا عند طرفيه.");}catch(error){modifyFailed(error);}
 };
 const mirrorSelected=(axis:"vertical"|"horizontal")=>{if(!selectedIds.length)return;try{const result=mirrorCadSelection(shapes,selectedIds,axis,{keepOriginal:mirrorKeep,nextId:nextShapeId()});setPast(v=>[...v,shapes]);setFuture([]);setShapes(result.shapes as Shape[]);setSelectedIds(result.resultIds);setActive(result.resultIds[0]??null);setModifyNotice(mirrorKeep?"تم إنشاء نسخة معكوسة.":"تم عكس العناصر المحددة.");}catch(error){modifyFailed(error);}};
 const down=(e:React.PointerEvent<SVGSVGElement>)=>{if(e.button!==1&&PICK_TOOLS.includes(tool)){handlePick(point(e),point(e,false));return;}if(e.button!==1&&tool==="erase"){const target=findCadShapeAtPoint(shapes,point(e,false),blockedLayers,hitTolerance());if(target){setPast(v=>[...v,shapes]);setFuture([]);setShapes(v=>v.filter(shape=>shape.id!==target.id));setSelectedIds(ids=>ids.filter(id=>id!==target.id));setModifyNotice("تم مسح العنصر. Ctrl+Z للتراجع.");}else setModifyNotice("انقر على عنصر لمسحه.");return;}if(e.button!==1&&tool==="text"){placeText(point(e));return;}if(e.button!==1&&tool==="offset"){handleOffsetClick(point(e,false));return;}if(e.button!==1&&tool==="trim"){handleTrimClick(point(e,false));return;}if(e.button===1){pan.current={clientX:e.clientX,clientY:e.clientY,viewBox};e.currentTarget.setPointerCapture(e.pointerId);e.preventDefault();return;}if(tool==="poly"){const p=point(e);setDraft(v=>v?{...v,points:[...v.points.slice(0,-1),p,p]}:{id:Date.now(),type:"poly",points:[p,p],layer});return;}if(tool==="select"){const p=point(e,false);const rect=svg.current?.getBoundingClientRect();const tolerance=rect?.width?8*viewBox.width/rect.width:8;const hit=findCadShapeAtPoint(shapes,p,blockedLayers,tolerance);if(e.shiftKey){if(hit){const next=selSet.has(hit.id)?selectedIds.filter(id=>!withGroups(shapes,[hit.id]).includes(id)):withGroups(shapes,[...selectedIds,hit.id]);setSelectedIds(next);setActive(hit.id);}}else if(hit){const ids=selSet.has(hit.id)?selectedIds:withGroups(shapes,[hit.id]);setSelectedIds(ids);setActive(hit.id);drag.current={ids,start:p,before:shapes,original:new Map(shapes.filter(s=>ids.includes(s.id)).map(s=>[s.id,s.points]))};e.currentTarget.setPointerCapture(e.pointerId);}else{setSelectedIds([]);setActive(null);}return;}const p=point(e);dimStart.current=tool==="dimension"&&lastSnap.current?.ref?{id:lastSnap.current.shapeId,...lastSnap.current.ref}:undefined;setDraft({id:Date.now(),type:(tool==="dimension"?"dimension":tool==="ellipse"||tool==="room"||tool==="stair"?"rect":tool) as Shape["type"],points:[p,p],layer});(e.currentTarget as SVGSVGElement).setPointerCapture(e.pointerId);};
 const move=(e:React.PointerEvent<SVGSVGElement>)=>{const p=point(e);setCursor(p);{const h=lastSnap.current;setSnapHint(v=>v?.point.x===h?.point.x&&v?.point.y===h?.point.y&&v?.kind===h?.kind?v:h);}if(pan.current){const rect=e.currentTarget.getBoundingClientRect(),start=pan.current;setViewBox({...start.viewBox,x:start.viewBox.x-(e.clientX-start.clientX)*start.viewBox.width/rect.width,y:start.viewBox.y-(e.clientY-start.clientY)*start.viewBox.height/rect.height});return;}if(drag.current){const d=drag.current,raw=point(e,false),delta={x:raw.x-d.start.x,y:raw.y-d.start.y},snapped=snap?snapCadPoint(delta,gridSize):delta,dx=snapped.x,dy=snapped.y;setShapes(d.before.map(s=>{const original=d.original.get(s.id);if(!original)return s;const moved={...s,points:original.map(v=>({x:v.x+dx,y:v.y+dy}))};if(s.assoc&&![s.assoc.a?.id,s.assoc.b?.id].every(id=>id===undefined||d.ids.includes(id))){delete moved.assoc;}return moved;}));return;}if(draft){setDraft(v=>{if(!v)return null;const endpoint=ortho&&(tool==="line"||tool==="rect"||tool==="dimension")?constrainCadPoint(v.points[0],p):angleSnap&&(tool==="line"||tool==="dimension")?constrainCadAngle(v.points[0],p,angleStep):p;return{...v,points:tool==="pen"?[...v.points,p]:tool==="poly"?[...v.points.slice(0,-1),p]:tool==="arc"?Array.from({length:33},(_,i)=>{const a=Math.atan2(p.y-v.points[0].y,p.x-v.points[0].x)+Math.PI*i/32,r=Math.hypot(p.x-v.points[0].x,p.y-v.points[0].y);return{x:v.points[0].x+Math.cos(a)*r,y:v.points[0].y+Math.sin(a)*r};}):[v.points[0],endpoint]};});}};
 const up=()=>{if(pan.current){pan.current=null;return;}if(tool==="poly")return;if(drag.current){const d=drag.current;drag.current=null;setPast(v=>[...v,d.before]);setFuture([]);}if(draft){const d=draft;setDraft(null);if(d.points.length>1&&Math.hypot(d.points[0].x-d.points[d.points.length-1].x,d.points[0].y-d.points[d.points.length-1].y)>2){if(tool==="ellipse")runTool(()=>commit({...d,type:"poly",points:ellipseFromBox(d.points[0],d.points[d.points.length-1])}));
   else if(tool==="room")runTool(()=>{const added=roomFromCorners(d.points[0],d.points[d.points.length-1],wallThickness,roomName,nextShapeId) as Shape[];withArchLayers(added);replaceShapes([...shapes,...added],"تمت إضافة غرفة بأربعة جدران.");});
   else if(tool==="stair")runTool(()=>{const result=stairFromCorners(d.points[0],d.points[d.points.length-1],stairTread,nextShapeId);const added=result.shapes as Shape[];withArchLayers(added);replaceShapes([...shapes,...added],"تمت إضافة درج من "+result.steps+" درجة.");});
   else if(d.type==="dimension"&&dimAssocOn){const end=lastSnap.current?.ref?{id:lastSnap.current.shapeId,...lastSnap.current.ref}:undefined,assoc={...(dimStart.current?{a:dimStart.current}:{}),...(end?{b:end}:{})};commit(assoc.a||assoc.b?{...d,assoc}:d);if(assoc.a||assoc.b)setModifyNotice("البُعد مربوط بالعناصر: إذا تحركت أو تغيّر حجمها، البُعد بيتعدّل لحاله.");}
   else commit(d);}}};
 const finishPolygon=()=>{if(tool!=="poly"||!draft)return;const points=draft.points.slice(0,-1).filter((p,i,a)=>!i||Math.hypot(p.x-a[i-1].x,p.y-a[i-1].y)>.001);if(points.length>2&&Math.hypot(points[0].x-points[points.length-1].x,points[0].y-points[points.length-1].y)<.001)points.pop();let area=0;for(let i=0;i<points.length;i++){const a=points[i],b=points[(i+1)%points.length];area+=a.x*b.y-b.x*a.y;}const shape={...draft,points};setDraft(null);if(points.length>=3&&Math.abs(area)>1)commit(shape);};
 const undo=()=>{if(!past.length)return;setFuture(v=>[shapes,...v]);setShapes(past[past.length-1]);setSelectedIds([]);setActive(null);setPast(v=>v.slice(0,-1));};
 const redo=()=>{if(!future.length)return;setPast(v=>[...v,shapes]);setShapes(future[0]);setSelectedIds([]);setActive(null);setFuture(v=>v.slice(1));};
 const remove=()=>{if(!selectedIds.length)return;const ids=new Set(selectedIds);setPast(v=>[...v,shapes]);setFuture([]);setShapes(v=>v.filter(s=>!ids.has(s.id)));setSelectedIds([]);setActive(null);};
 const duplicateSelected=()=>{if(!selectedIds.length)return;const selected=shapes.filter(s=>selSet.has(s.id));if(!selected.length)return;const copies=selected.map((s,i)=>({...s,id:Date.now()+i,points:s.points.map(p=>({x:p.x+20,y:p.y+20}))}));setPast(v=>[...v,shapes]);setFuture([]);setShapes(v=>[...v,...copies]);setSelectedIds(copies.map(s=>s.id));setActive(copies[0].id);};
 const addLibraryComponent=(kind:CadLibraryKind)=>{
  const baseId=Math.max(Date.now(),...shapes.map(shape=>shape.id+1));
  const created=createCadLibraryShapes(kind,baseId,layer);
  setPast(v=>[...v,shapes]);setFuture([]);setShapes(v=>[...v,...created]);
  setSelectedIds(created.map(shape=>shape.id));setActive(created[0]?.id??null);
  const labels:Record<CadLibraryKind,string>={plate:"لوح تثبيت",flange:"فلنجة",shaft:"محور",bolt:"برغي",washer:"وردة",bearing:"محمل",gear:"ترس",pulley:"بكرة",bracket:"حامل زاوية",spring:"نابض",key:"مفتاح محور"};setLibraryNotice("تمت إضافة عنصر "+labels[kind]+" إلى الرسم.");
 };
 const renameLayer=()=>{const next=window.prompt("اسم الطبقة الجديد",layer)?.trim();if(!next||next===layer||layers.includes(next)||next.length>255)return;setShapes(v=>v.map(shape=>shape.layer===layer?{...shape,layer:next}:shape));setHiddenLayers(v=>v.map(name=>name===layer?next:name));setLayerStyles(v=>{if(!v[layer])return v;const {[layer]:style,...rest}=v;return {...rest,[next]:style};});setLayers(v=>v.map(name=>name===layer?next:name));setLayer(next);};
 const toggleLayerVisibility=(name:string)=>{const hiding=!hiddenLayers.includes(name);setHiddenLayers(current=>hiding?[...current,name]:current.filter(item=>item!==name));if(hiding&&name===layer){const next=layers.find(item=>item!==name&&!hiddenLayers.includes(item));if(next)setLayer(next);}};
 const moveSelectionToLayer=()=>{if(!selectedIds.length)return;const ids=new Set(selectedIds);setPast(v=>[...v,shapes]);setFuture([]);setShapes(v=>v.map(shape=>ids.has(shape.id)?{...shape,layer}:shape));};
 const deleteLayer=()=>{if(layer==="0"||shapes.some(shape=>shape.layer===layer))return;if(!window.confirm("حذف الطبقة الفارغة «"+layer+"»؟"))return;setHiddenLayers(v=>v.filter(name=>name!==layer));setLayerStyles(v=>{if(!v[layer])return v;const rest={...v};delete rest[layer];return rest;});setLayers(v=>v.filter(name=>name!==layer));setLayer(layers.find(name=>name!==layer)??"0");};
 const setLayerStyle=(name:string,patch:{color?:string;locked?:boolean})=>{setLayerStyles(v=>{const next={...(v[name]??{}),...patch};if(!next.locked)delete next.locked;if(!next.color||next.color===DEFAULT_STROKE)delete next.color;const rest={...v};if(Object.keys(next).length)rest[name]=next;else delete rest[name];return rest;});if(patch.locked){const lockedIds=new Set(shapes.filter(shape=>shape.layer===name).map(shape=>shape.id));setSelectedIds(ids=>ids.filter(id=>!lockedIds.has(id)));}};
 const resetTyped=()=>setTypedPoints([]);
 const arcPoints=(center:{x:number;y:number},edge:{x:number;y:number})=>Array.from({length:33},(_,i)=>{const a=Math.atan2(edge.y-center.y,edge.x-center.x)+Math.PI*i/32,r=Math.hypot(edge.x-center.x,edge.y-center.y);return{x:center.x+Math.cos(a)*r,y:center.y+Math.sin(a)*r};});
 const commitTyped=(type:Shape["type"],points:{x:number;y:number}[])=>{const shape:Shape={id:nextShapeId(),type,points,layer};commit(shape);};
 const addTypedPoint=(p:{x:number;y:number})=>{
  const first=typedPoints[0],last=typedPoints[typedPoints.length-1];
  if(tool==="line"){if(!last){setTypedPoints([p]);setCommandMessage("خط: أدخل النقطة التالية، أو Enter للإنهاء.");return;}if(Math.hypot(p.x-last.x,p.y-last.y)<1e-6){setCommandMessage("النقطة التالية مطابقة للسابقة.");return;}commitTyped("line",[last,p]);setTypedPoints([p]);setCommandMessage("تم رسم خط. أدخل النقطة التالية، أو Enter للإنهاء.");return;}
  if(tool==="dimension"||tool==="rect"||tool==="circle"||tool==="arc"){if(!first){setTypedPoints([p]);setCommandMessage(tool==="circle"?"دائرة: أدخل نقطة على المحيط أو نصف القطر بالأرقام.":tool==="arc"?"قوس: أدخل نقطة البداية على القوس.":tool==="rect"?"مستطيل: أدخل الزاوية المقابلة، مثل @600,400.":"قياس: أدخل النقطة الثانية.");return;}if(Math.hypot(p.x-first.x,p.y-first.y)<1e-6){setCommandMessage("النقطة الثانية مطابقة للأولى.");return;}commitTyped(tool,tool==="arc"?arcPoints(first,p):[first,p]);resetTyped();setCommandMessage("تم. أدخل نقطة جديدة أو أمراً آخر.");return;}
  if(tool==="text"){if(placeText(p))setCommandMessage("تم وضع النص. أدخل نقطة أخرى لنسخة جديدة، أو Escape.");return;}
  if(tool==="poly"){const next=[...typedPoints,p];setTypedPoints(next);setCommandMessage("مضلع: "+next.length+" نقاط. أدخل نقطة أخرى، أو Enter للإغلاق.");return;}
  setCommandMessage("اختر أداة رسم أولاً، مثل L أو REC أو C أو PL.");
 };
 const finishTyped=()=>{if(tool==="poly"&&typedPoints.length>=3){commitTyped("poly",typedPoints);setCommandMessage("تم إغلاق المضلع.");}else if(typedPoints.length){setCommandMessage("انتهى الأمر.");}resetTyped();};
 const rotateBy=(degrees:number)=>{if(!selectedIds.length){setCommandMessage("حدد عنصراً أولاً ثم RO ومعه الزاوية، مثل RO 90.");return;}try{const updated=rotateCadSelection(shapes,selectedIds,degrees);if(updated===shapes)return;setPast(v=>[...v,shapes]);setFuture([]);setShapes(updated);setCommandMessage("تم التدوير "+degrees+"°.");}catch{setCommandMessage("نتيجة التدوير تتجاوز حدود إحداثيات CAD المسموحة.");}};
 const runCommand=(raw:string)=>{
  const action=parseCadCommand(raw,typedPoints[typedPoints.length-1]??null);
  if(action.kind==="error"){setCommandMessage(action.message);return;}
  if(action.kind==="tool"){setTool(action.tool);resetTyped();setOffsetSource(null);setModifyNotice("");setCommandMessage(action.tool==="offset"?"إزاحة: اكتب المسافة ثم انقر العنصر ثم الجهة.":action.tool==="trim"?"قص: انقر الجزء المراد حذفه.":action.tool==="select"?"تحديد.":action.tool==="text"?"نص: اكتب النص في الحقل، ثم أدخل نقطة الإدراج مثل 0,0 أو انقر على الرسم.":"أدخل النقطة الأولى، مثل 0,0.");return;}
  if(action.kind==="point"){addTypedPoint(action.point);return;}
  if(action.kind==="rotate"){rotateBy(action.degrees);return;}
  if(action.kind==="number"){const last=typedPoints[typedPoints.length-1];if(tool==="offset"){if(action.value>0){setOffsetDistance(action.value);setCommandMessage("مسافة الإزاحة "+action.value+" mm. انقر العنصر ثم الجهة.");}else setCommandMessage("مسافة الإزاحة يجب أن تكون أكبر من صفر.");return;}if(tool==="circle"&&typedPoints.length===1){if(action.value<=0){setCommandMessage("نصف القطر يجب أن يكون أكبر من صفر.");return;}commitTyped("circle",[typedPoints[0],{x:typedPoints[0].x+action.value,y:typedPoints[0].y}]);resetTyped();setCommandMessage("تم رسم دائرة نصف قطرها "+action.value+" mm.");return;}if((tool==="line"||tool==="dimension")&&last){const next=pointTowards(last,cursor,action.value);if(!next){setCommandMessage("حرّك المؤشر باتجاه الرسم ثم اكتب الطول.");return;}addTypedPoint(next);return;}setCommandMessage("الرقم وحده يُستخدم لنصف قطر الدائرة، أو لطول الخط باتجاه المؤشر، أو لمسافة الإزاحة.");return;}
  switch(action.name){case "finish":finishTyped();return;case "undo":undo();return;case "redo":redo();return;case "delete":remove();return;case "fit":fitDrawing();return;case "duplicate":duplicateSelected();return;case "mirror":mirrorSelected("vertical");return;}
 };
 const rotateSelected=()=>{if(!selectedIds.length||!Number.isFinite(rotation)||rotation===0)return;try{const updated=rotateCadSelection(shapes,selectedIds,rotation);if(updated===shapes)return;setPast(v=>[...v,shapes]);setFuture([]);setShapes(updated);}catch{window.alert("نتيجة التدوير تتجاوز حدود إحداثيات CAD المسموحة.");}};
 const applySelectedEdit=(property:"x"|"y"|"width"|"height"|"diameter"|"length",raw:string)=>{if(selectedIds.length!==1)return;const value=Number(raw);if(!Number.isFinite(value))return;const target=shapes.find(shape=>shape.id===selectedIds[0]);if(!target)return;try{const updated=updateCadShapeProperty(target,property,value);if(updated.points.every((point,index)=>point.x===target.points[index]?.x&&point.y===target.points[index]?.y))return;setPast(v=>[...v,shapes]);setFuture([]);setShapes(v=>v.map(shape=>shape.id===target.id?updated:shape));}catch{window.alert("القيمة غير صالحة لهذا النوع من العناصر.");}};
 useEffect(()=>{const onKey=(e:KeyboardEvent)=>{if((e.ctrlKey||e.metaKey)&&e.shiftKey&&e.key.toLowerCase()==="f"){e.preventDefault();setFullscreen(v=>!v);return;}if(e.key==="Escape"&&fullscreen&&!draft&&tool==="select"&&!typedPoints.length){e.preventDefault();setFullscreen(false);return;}if(e.key==="Escape"){if(draft){e.preventDefault();setDraft(null);}setPicks([]);setTool("select");setOffsetSource(null);setModifyNotice("");setTypedPoints([]);return;}if((e.target as HTMLElement|null)?.matches("input,textarea,select"))return;if(e.key==="Enter"&&MULTI_TOOLS.includes(tool)&&picks.length>1){e.preventDefault();finishMulti();return;}if(!e.ctrlKey&&!e.metaKey&&!e.altKey&&(/^[0-9@.\-]$/.test(e.key)||e.key==="Enter")){e.preventDefault();commandInput.current?.focus();if(e.key!=="Enter")setCommandText(e.key);return;}if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="d"){e.preventDefault();duplicateSelected();}else if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="z"){e.preventDefault();if(e.shiftKey)redo();else undo();}else if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="y"){e.preventDefault();redo();}else if(e.key==="Delete"||e.key==="Backspace"){remove();}else if(!e.ctrlKey&&!e.metaKey&&!e.altKey){const shortcuts:Record<string,Tool>={v:"select",s:"select",p:"pen",l:"line",r:"rect",c:"circle",a:"arc",g:"poly",d:"dimension",o:"offset",t:"trim",x:"text",e:"erase"};const next=shortcuts[e.key.toLowerCase()];if(next){e.preventDefault();setTool(next);setTypedPoints([]);setOffsetSource(null);setModifyNotice(next==="offset"?"انقر على العنصر الذي تريد إزاحته.":next==="trim"?"انقر على الجزء الذي تريد قصّه.":next==="text"?"اكتب النص ثم انقر مكان إدراجه.":"");}else if(e.key.toLowerCase()==="m"&&selectedIds.length){e.preventDefault();mirrorSelected(e.shiftKey?"horizontal":"vertical");}}};window.addEventListener("keydown",onKey);return()=>window.removeEventListener("keydown",onKey);});
 const zoomAtCursor=(e:WheelEvent|React.WheelEvent<SVGSVGElement>)=>{e.preventDefault();const rect=(e.currentTarget as SVGSVGElement).getBoundingClientRect(),cx=viewBox.x+(e.clientX-rect.left)/rect.width*viewBox.width,cy=viewBox.y+(e.clientY-rect.top)/rect.height*viewBox.height,factor=e.deltaY>0?1.12:0.89,width=Math.max(100,Math.min(4000,viewBox.width*factor)),height=Math.max(62,Math.min(2480,viewBox.height*factor)),ratio=width/viewBox.width;setViewBox({x:cx-(cx-viewBox.x)*ratio,y:cy-(cy-viewBox.y)*ratio,width,height});};
 // wheel zoom through a non-passive listener, so zooming never scrolls the page or the panels around the drawing
 const zoomRef=useRef(zoomAtCursor);zoomRef.current=zoomAtCursor;
 useEffect(()=>{const el=svg.current;if(!el)return;const onWheel=(e:WheelEvent)=>zoomRef.current(e);el.addEventListener("wheel",onWheel,{passive:false});return()=>el.removeEventListener("wheel",onWheel);},[]);
 const zoomCenter=(factor:number)=>setViewBox(current=>{const width=Math.max(100,Math.min(4000,current.width*factor)),height=Math.max(62,Math.min(2480,current.height*factor));return{x:current.x+(current.width-width)/2,y:current.y+(current.height-height)/2,width,height};});
 const fitDrawing=()=>{const points=shapes.flatMap(shape=>shape.points);if(!points.length){setViewBox({x:0,y:0,width:1000,height:620});return;}const xs=points.map(point=>point.x),ys=points.map(point=>point.y),minX=minOf(xs),maxX=maxOf(xs),minY=minOf(ys),maxY=maxOf(ys),width=Math.max(100,maxX-minX),height=Math.max(62,maxY-minY),padding=Math.max(24,Math.max(width,height)*.12);setViewBox({x:minX-padding,y:minY-padding,width:width+padding*2,height:height+padding*2});};
 const exportProject=()=>{const data=JSON.stringify({format:"BELORA-CAD",version:1,units:"mm",shapes,layers},null,2);const url=URL.createObjectURL(new Blob([data],{type:"application/json"}));const a=document.createElement("a");a.href=url;a.download="belora-drawing.belora.json";a.click();URL.revokeObjectURL(url);};
 const importProject=async(file:File)=>{
  try{
   if(file.size>60*1024*1024)throw new Error("Drawing file is too large");
   const lower=file.name.toLowerCase(),isDwg=lower.endsWith(".dwg"),isDxf=isDwg||lower.endsWith(".dxf");
   // DWG is converted to DXF on the server (GNU LibreDWG), then imported like any DXF
   let content:string;
   if(isDwg){
    if(typeof navigator!=="undefined"&&!navigator.onLine)throw new Error("فتح ملفات DWG بيحتاج إنترنت. افتح ملف DXF بدون إنترنت.");
    setModifyNotice("عم يحوّل ملف DWG…");
    const r=await fetch("/api/cad/dwg?to=dxf",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/octet-stream"},body:file});
    if(!r.ok){const e=await r.json().catch(()=>null) as {error?:string}|null;throw new Error(e?.error??"ما قدرت حوّل ملف DWG.");}
    content=await r.text();
   }else content=await file.text();const parsed=isDxf?parseCadDxfImport(content):parseCadDrawingImport(JSON.parse(content) as unknown);
   if(!parsed)throw new Error("تعذر قراءة الملف. تأكد من صحة تنسيق BLORA CAD JSON أو ASCII DXF.");
   if(!parsed.shapes.length)throw new Error(parsed.warnings?.join("\n")||"لم يتم العثور على عناصر هندسية مدعومة في الملف.");
   setPast(v=>[...v,shapes]);setFuture([]);setShapes(parsed.shapes);setLayers(parsed.layers);
   setLayer(parsed.layers.includes(layer)?layer:parsed.layers[0]);setSelectedIds([]);setDraft(null);setActive(null);
   if(parsed.warnings?.length)window.alert("تم استيراد "+parsed.shapes.length+" عنصر، لكن توجد ملاحظات مهمة:\n\n"+parsed.warnings.join("\n"));
  }catch(error){window.alert(error instanceof Error?error.message:"تعذر فتح الملف. تأكد من صحة الملف وألا يتجاوز حجمه 60 MB.");}
 }
 const downloadDrawing=(content:string,mime:string,filename:string)=>{const url=URL.createObjectURL(new Blob([content],{type:mime}));const a=document.createElement("a");a.href=url;a.download=filename;a.click();URL.revokeObjectURL(url);};
 const exportDxf=()=>downloadDrawing(buildCadDrawingDxfFull([...shapes,...xrefDisplay],{layerStyles:{...xrefLayerStyles(xrefs),...layerStyles},dimStyle,linetypes:customLinetypes}),"application/dxf","belora-drawing.dxf");
 const exportSvg=()=>downloadDrawing(buildCadDrawingSvg([...shapes,...xrefDisplay],{layerStyles:{...xrefLayerStyles(xrefs),...layerStyles},dimStyle,linetypes:customLinetypes}),"image/svg+xml","belora-drawing.svg");
 // canvas layer: redraw when the drawing, the view or the selection changes (one frame at a time)
 useEffect(()=>{if(!canvasMode)return;const c=raster.current,host=c?.parentElement;if(!c||!host)return;const ro=new ResizeObserver(()=>setRasterTick(t=>t+1));ro.observe(host);return()=>ro.disconnect();},[canvasMode]);
 // drawing content identity: when only the view moves on a huge drawing, the last full frame is moved/scaled at once
 // (like AutoCAD during pan/zoom) and the full redraw follows when the view stops changing
 const rasterContent=useMemo(()=>({}),[spatial,selSet,layerStyles,customLinetypes,dimStyle,xrefs,rasterTick]);
 const lastFrame=useRef<{bmp:HTMLCanvasElement;a:number;e:number;f:number;content:object}|null>(null);
 useEffect(()=>{if(!canvasMode)return;let timer=0;
  const full=()=>{const c=raster.current,el=svg.current;if(!c||!el)return;const host=c.parentElement!.getBoundingClientRect(),dpr=window.devicePixelRatio||1;
   const w=Math.round(host.width*dpr),h=Math.round(host.height*dpr);if(c.width!==w||c.height!==h){c.width=w;c.height=h;}
   const ctx=c.getContext("2d");const m=el.getScreenCTM();if(!ctx||!m)return;ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,w,h);
   ctx.setTransform(m.a*dpr,m.b*dpr,m.c*dpr,m.d*dpr,(m.e-host.left)*dpr,(m.f-host.top)*dpr);
   const vis=spatial.query({minX:viewBox.x,minY:viewBox.y,maxX:viewBox.x+viewBox.width,maxY:viewBox.y+viewBox.height});
   const fadeOf=(id:number)=>{const xid=Math.floor(-id/1_000_000)-1;return xrefs.find(x=>x.id===xid)?.fade;};
   const own=vis.filter(sh=>sh.id>=0),refs=vis.filter(sh=>sh.id<0);
   const opts={scale:m.a*dpr,layerStyles,linetypes:customLinetypes,dimStyle,defaultStroke:DEFAULT_STROKE,boxes:spatial.boxes};
   if(refs.length){drawCadShapes(ctx,refs.filter(sh=>fadeOf(sh.id)),{...opts,alpha:.5});drawCadShapes(ctx,refs.filter(sh=>!fadeOf(sh.id)),opts);}
   drawCadShapes(ctx,own,{...opts,highlight:selSet.size?selSet:undefined});
   const bmp=lastFrame.current?.bmp??document.createElement("canvas");bmp.width=w;bmp.height=h;bmp.getContext("2d")?.drawImage(c,0,0);
   lastFrame.current={bmp,a:m.a,e:m.e-host.left,f:m.f-host.top,content:rasterContent};};
  const id=requestAnimationFrame(()=>{const prev=lastFrame.current,c=raster.current,el=svg.current;
   if(prev&&prev.content===rasterContent&&c&&el&&spatial.boxes.size>20000){const m=el.getScreenCTM(),host=c.parentElement!.getBoundingClientRect(),ctx=c.getContext("2d");
    if(m&&ctx){const k=m.a/prev.a,dpr=window.devicePixelRatio||1;ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,c.width,c.height);
     ctx.setTransform(k,0,0,k,((m.e-host.left)-k*prev.e)*dpr,((m.f-host.top)-k*prev.f)*dpr);ctx.drawImage(prev.bmp,0,0);timer=window.setTimeout(full,140);return;}}
   full();});
  return()=>{cancelAnimationFrame(id);window.clearTimeout(timer);};},[canvasMode,spatial,viewBox,selSet,layerStyles,customLinetypes,dimStyle,xrefs,rasterTick,rasterContent]);
 const render=(s:Shape)=>{const [a,b]=[s.points[0],s.points[s.points.length-1]];if(s.type==="text"){const frame=cadTextFrame(s.points);const lines=(s.text??"").split("\n");return <text key={s.id} x={a.x} y={a.y} fontSize={frame.height} fill={s.color??layerStyles[s.layer]?.color??DEFAULT_STROKE} direction="ltr" transform={frame.rotation?`rotate(${-frame.rotation} ${a.x} ${a.y})`:undefined} className="cad-text-shape">{lines.map((line,index)=><tspan key={index} x={a.x} dy={index?frame.height*1.4:0}>{line}</tspan>)}</text>;}const st=effectiveStyle(s,layerStyles[s.layer],DEFAULT_STROKE,customLinetypes);const common={fill:"none",stroke:s.type==="dimension"&&!s.color?"#c69d55":st.color,strokeWidth:st.width,strokeDasharray:s.type==="dimension"?undefined:st.dash,vectorEffect:"non-scaling-stroke" as const};if(s.type==="pen"||s.type==="arc")return <polyline key={s.id} points={s.points.map(p=>p.x+","+p.y).join(" ")} {...common}/>;if(s.type==="poly")return <polygon key={s.id} points={s.points.map(p=>p.x+","+p.y).join(" ")} {...common}/>;if(s.type==="line"||s.type==="dimension")return <g key={s.id} {...common}><line x1={a.x} y1={a.y} x2={b.x} y2={b.y}/>{s.type==="dimension"&&dimStyle.ticks&&(()=>{const l=Math.hypot(b.x-a.x,b.y-a.y)||1,ux=(b.x-a.x)/l,uy=(b.y-a.y)/l,t=Math.min(6,l/6);return [a,b].map((q,i)=><line key={i} x1={q.x-(ux+uy)*t/1.4} y1={q.y-(uy-ux)*t/1.4} x2={q.x+(ux+uy)*t/1.4} y2={q.y+(uy-ux)*t/1.4}/>);})()}{s.type==="dimension"&&<text x={(a.x+b.x)/2} y={(a.y+b.y)/2-9} fill="#d9b66e" stroke="none" fontSize={dimStyle.textHeight} direction="ltr" textAnchor="middle">{formatDimension(Math.hypot(b.x-a.x,b.y-a.y),dimStyle)}</text>}</g>;if(s.type==="rect")return <rect key={s.id} x={Math.min(a.x,b.x)} y={Math.min(a.y,b.y)} width={Math.abs(b.x-a.x)} height={Math.abs(b.y-a.y)} {...common}/>;return <circle key={s.id} cx={a.x} cy={a.y} r={Math.hypot(b.x-a.x,b.y-a.y)} {...common}/>;};

 const toolHints:Partial<Record<Tool,string>>={...Object.fromEntries(Object.entries(ACAD_HINTS).map(([k,v])=>[k,v?.[0]??""])),wall:"انقر بداية الجدار.",room:"اسحب مستطيل المساحة الداخلية للغرفة.",door:"انقر على جدار لإضافة باب.",window:"انقر على جدار لإضافة نافذة.",column:"انقر مكان العمود.",stair:"اسحب مستطيل الدرج.",ellipse:"اسحب مستطيلاً ليُرسم القطع الناقص داخله.",point:"انقر مكان النقطة.",hatch:"انقر داخل شكل مغلق لتهشيره.",extend:"انقر قرب طرف الخط الذي تريد تمديده.",chamfer:"انقر على مستطيل أو مضلع لشطف زواياه.",fillet:"انقر على مستطيل أو مضلع لتدوير زواياه.",explode:"انقر على مستطيل أو مضلع لتفجيره.",angdim:"انقر رأس الزاوية.",diadim:"انقر على دائرة.",leader:"انقر المكان المشار إليه.",table:"انقر مكان الزاوية العلوية للجدول.",mdist:"انقر النقطة الأولى.",marea:"انقر داخل شكل مغلق.",mangle:"انقر رأس الزاوية.",mvolume:"انقر داخل شكل مغلق."};
 const rbTool=(id:Tool,label:string,Icon:LucideIcon,hint:string,big=false)=><button key={id} type="button" className={(big?"cad-rb-big":"cad-rb-small")+(tool===id?" active":"")} aria-pressed={tool===id} title={label+": "+hint} onClick={()=>{selectTool(id);setModifyNotice(id==="offset"?"انقر على العنصر الذي تريد إزاحته.":id==="trim"?"انقر على الجزء الذي تريد قصّه.":id==="erase"?"انقر على أي عنصر لمسحه.":toolHints[id]??"");}}><Icon size={big?22:15} strokeWidth={1.7}/><span>{label}</span></button>;
 const rbAction=(label:string,Icon:LucideIcon,onClick:()=>void,hint:string,disabled=false,big=false)=><button key={label} type="button" className={big?"cad-rb-big":"cad-rb-small"} disabled={disabled} title={label+": "+hint} onClick={onClick}><Icon size={big?22:15} strokeWidth={1.7}/><span>{label}</span></button>;
 const rbInfo=(label:string,Icon:LucideIcon,hint:string)=><span key={label} className="cad-rb-small cad-rb-info" title={hint}><Icon size={15} strokeWidth={1.7}/><span>{label}</span></span>;
 const selectTool=(id:Tool)=>{setTool(id);setTypedPoints([]);setPicks([]);setOffsetSource(null);};
 const commandCatalog:Array<[string,()=>void]>=[["خط",()=>selectTool("line")],["مستطيل",()=>selectTool("rect")],["دائرة",()=>selectTool("circle")],["قوس",()=>selectTool("arc")],["جدار",()=>selectTool("wall")],["غرفة",()=>selectTool("room")],["باب",()=>selectTool("door")],["نافذة",()=>selectTool("window")],["عمود",()=>selectTool("column")],["درج",()=>selectTool("stair")],["مضلّع",()=>selectTool("poly")],["قطع ناقص",()=>selectTool("ellipse")],["تهشير",()=>selectTool("hatch")],["نقطة",()=>selectTool("point")],["قلم حر",()=>selectTool("pen")],["نص",()=>selectTool("text")],["قياس",()=>selectTool("dimension")],["بُعد زاوي",()=>selectTool("angdim")],["قطر",()=>selectTool("diadim")],["سهم توضيحي",()=>selectTool("leader")],["جدول",()=>selectTool("table")],["تحديد",()=>selectTool("select")],["إزاحة موازية",()=>selectTool("offset")],["قص",()=>selectTool("trim")],["تمديد",()=>selectTool("extend")],["شطف",()=>selectTool("chamfer")],["تدوير الزوايا",()=>selectTool("fillet")],["تفجير",()=>selectTool("explode")],["ممحاة",()=>selectTool("erase")],["مسافة",()=>selectTool("mdist")],["مساحة",()=>selectTool("marea")],["زاوية",()=>selectTool("mangle")],["حجم",()=>selectTool("mvolume")],["تحجيم",scaleSelected],["صفّ",arraySelected],["تراجع",undo],["إعادة",redo],["ملاءمة",fitDrawing],["تصدير DXF",exportDxf],["تنظيف الرسم",cleanUp]];
 const quickTools:Array<[Tool,string,LucideIcon]>=[["select","تحديد",MousePointer2],["line","خط",Minus],["rect","مستطيل",Square],["circle","دائرة",Circle],["text","نص",Type],["dimension","قياس",Ruler],["trim","قص",Scissors],["erase","ممحاة",Eraser]];
 return <section className={"belora-cad"+(fullscreen?" is-fullscreen":"")+(inspectorOpen?"":" inspector-closed")+(panelsHidden?" panels-hidden":"")} aria-label="مساحة الرسم Draft">
  <input ref={fileInput} type="file" accept=".json,.dxf,.dwg,application/json,text/plain" hidden onChange={e=>{const input=e.currentTarget;const file=input.files?.[0];if(file)void importProject(file);input.value="";}}/>
  <header className="cad-titlebar">
   <nav className="cad-ribbon-tabs" role="tablist" aria-label="أقسام شريط الأدوات">{([["home","الرئيسية"],["arch","عمارة"],["mep","تمديدات"],["insert","إدراج"],["annotate","تعليقات وأبعاد"],["params","معلمات"],["view","عرض"],["manage","إدارة"],["output","إخراج"],["library","المكتبة"],["ai","الذكاء"]] as Array<[typeof ribbonTab,string]>).map(([id,label])=><button key={id} type="button" role="tab" aria-selected={ribbonTab===id} onClick={()=>setRibbonTab(id)}>{label}</button>)}</nav>
   <div className="cad-quick" role="toolbar" aria-label="الوصول السريع">
    {/* file actions live in one small menu */}
    <details className="cad-file-menu" onClick={e=>{if((e.target as HTMLElement).closest(".cad-file-list button"))(e.currentTarget as HTMLDetailsElement).open=false;}}>
     <summary title="فتح وتنزيل وطباعة"><FileUp size={15}/> ملف ▾</summary>
     <div className="cad-file-list">
      <button type="button" onClick={()=>fileInput.current?.click()} title="فتح ملف DXF أو CAD JSON"><FileUp size={15}/> فتح ملف</button>
      <button type="button" onClick={exportProject} title="تنزيل الرسم كملف CAD JSON"><FileDown size={15}/> تنزيل CAD JSON</button>
      <button type="button" onClick={()=>window.print()} title="طباعة الصفحة"><Printer size={15}/> طباعة</button>
     </div>
    </details>
    {onSave&&<button type="button" onClick={onSave} aria-label="حفظ" title="حفظ المشروع (نسخة جديدة)"><Save size={15}/></button>}
    <button type="button" onClick={undo} disabled={!past.length} aria-label="تراجع سريع" title="تراجع (Ctrl+Z)"><Undo2 size={15}/></button>
    <button type="button" onClick={redo} disabled={!future.length} aria-label="إعادة سريعة" title="إعادة (Ctrl+Y)"><Redo2 size={15}/></button>
   </div>
   <form className="cad-command-search" onSubmit={e=>{e.preventDefault();const match=commandCatalog.find(([label])=>label===commandSearch.trim())??commandCatalog.find(([label])=>label.includes(commandSearch.trim())&&commandSearch.trim().length>0);if(match){match[1]();setCommandSearch("");}else setModifyNotice("لم أجد أمراً بهذا الاسم.");}}>
    <Search size={14}/><input aria-label="ابحث عن أمر" list="cad-command-list" placeholder="ابحث عن أمر…" value={commandSearch} onChange={e=>setCommandSearch(e.target.value)}/>
    <datalist id="cad-command-list">{commandCatalog.map(([label])=><option key={label} value={label}/>)}</datalist>
   </form>
   {/* Draft/Studio switching is the workspace's own mode switch above the board */}
   <span className="cad-view-toggles">
    <button type="button" onClick={()=>setFullscreen(v=>!v)} aria-pressed={fullscreen} aria-label={fullscreen?"تصغير":"ملء الشاشة"} title={fullscreen?"الخروج من ملء الشاشة (Ctrl+Shift+F)":"ملء الشاشة (Ctrl+Shift+F)"}>{fullscreen?<Minimize2 size={15}/>:<Maximize2 size={15}/>}</button>
    <button type="button" onClick={()=>setInspectorOpen(v=>!v)} aria-pressed={!inspectorOpen} aria-label="الخصائص" title={inspectorOpen?"إغلاق لوحة الخصائص":"فتح لوحة الخصائص"}>{inspectorOpen?<PanelRightClose size={15}/>:<PanelRightOpen size={15}/>}</button>
    <button type="button" onClick={()=>setPanelsHidden(v=>!v)} aria-pressed={panelsHidden} aria-label={panelsHidden?"إظهار الأشرطة":"تركيز"} title="إخفاء الأشرطة الإضافية لتكبير مساحة الرسم"><Focus size={15}/></button>
   </span>
  </header>
  {mep3d&&<MepView3D shapes={shapes} onClose={()=>setMep3d(false)}/>}
  <div className="cad-ribbon-wrap"><button type="button" className="cad-ribbon-scroll is-start" aria-label="مرّر الشريط للبداية" title="مرّر الشريط للبداية" hidden={!ribbonScroll.start} onClick={()=>scrollRibbon(-1)}><ChevronLeft size={18} aria-hidden="true"/></button><div ref={ribbonRef} onScroll={updateRibbonScroll} className="belora-cad-tools cad-main-tools cad-ribbon">{ribbonTab==="home"&&<>
   <section className="cad-rb-panel"><div className="cad-rb-row">
    {rbTool("line","خط",Minus,"خط مستقيم بين نقطتين (L)",true)}{rbTool("poly","مضلّع",Hexagon,"مضلّع مغلق: انقر الرؤوس وانقر مرتين للإنهاء (PL)",true)}{rbTool("circle","دائرة",Circle,"دائرة بالمركز ونصف القطر (C)",true)}{rbTool("arc","قوس",Spline,"قوس (A)",true)}
    <div className="cad-rb-smalls">{rbTool("rect","مستطيل",Square,"مستطيل من زاويتين (REC)")}{rbTool("ellipse","قطع ناقص",Egg,"قطع ناقص داخل مستطيل تسحبه (EL)")}{rbTool("hatch","تهشير",Grid2x2,"انقر داخل شكل مغلق لتهشيره (H)")}{rbTool("point","نقطة",Dot,"نقطة مرجعية (PO)")}{rbTool("pen","قلم حر",Pencil,"رسم حر بالفأرة")}</div>
   </div><footer>رسم</footer></section>
   <section className="cad-rb-panel"><div className="cad-rb-row"><div className="cad-rb-smalls">
    {rbTool("pline","خط متصل",Waypoints,"خط متصل من عدة نقاط (PLINE)")}{rbTool("spline","منحنى",SplineIcon,"منحنى ناعم يمر بالنقاط (SPLINE)")}{rbTool("xline","خط بناء",Slash,"خط بناء لا نهائي (XLINE)")}
    {rbTool("ray","شعاع",MoveRight,"خط من نقطة باتجاه واحد (RAY)")}{rbTool("donut","حلقة",CircleDashed,"حلقة من دائرتين (DONUT)")}{rbTool("ngon","مضلع منتظم",Hexagon,"مضلع منتظم بعدد أضلاع (POLYGON)")}{rbTool("cloud","غيمة تعديل",Cloud,"غيمة حول منطقة معدّلة (REVCLOUD)")}
   </div></div><footer>رسم +</footer></section>
   <section className="cad-rb-panel"><div className="cad-rb-row">
    {rbTool("select","تحديد",MousePointer2,"تحديد العناصر وتحريكها بالسحب (V)",true)}
    {rbAction("نسخ",Copy,duplicateSelected,"نسخ العناصر المحددة (Ctrl+D)",!selectedIds.length,true)}
    {rbAction("تدوير",RotateCw,rotateSelected,"تدوير المحدد بالزاوية المكتوبة في شريط التحويل",!selectedIds.length||!Number.isFinite(rotation)||rotation===0,true)}
    <div className="cad-rb-smalls">
     {rbAction("عكس أفقي",FlipHorizontal2,()=>mirrorSelected("vertical"),"عكس حول محور عمودي (M)",!selectedIds.length)}
     {rbAction("عكس عمودي",FlipVertical2,()=>mirrorSelected("horizontal"),"عكس حول محور أفقي (Shift+M)",!selectedIds.length)}
     {rbTool("offset","إزاحة موازية",CopyPlus,"نسخة موازية على مسافة محددة (O)")}
     {rbTool("trim","قص",Scissors,"قص الجزء بين خطين متقاطعين (TR)")}
     {rbTool("extend","تمديد",MoveHorizontal,"انقر قرب طرف خط لتمديده حتى أقرب عنصر (EX)")}
     {rbAction("تحجيم",Scaling,scaleSelected,"تكبير/تصغير المحدد بالمعامل المكتوب في شريط التحويل (SC)",!selectedIds.length)}
     {rbAction("صفّ",Grid3x3,arraySelected,"نسخ المحدد في صفوف وأعمدة حسب شريط التحويل (AR)",!selectedIds.length)}
     {rbTool("chamfer","شطف",CornerDownLeft,"انقر مستطيلاً أو مضلعاً لشطف زواياه (CHA)")}
     {rbTool("fillet","تدوير الزوايا",CornerUpRight,"انقر مستطيلاً أو مضلعاً لتدوير زواياه (F)")}
     {rbTool("explode","تفجير",Bomb,"انقر مستطيلاً أو مضلعاً لتحويله إلى خطوط منفصلة (X)")}
     {rbTool("erase","ممحاة",Eraser,"انقر على عنصر لمسحه (E)")}
     {rbAction("حذف",Trash2,remove,"حذف العناصر المحددة (Delete)",!selectedIds.length)}
    </div>
   </div><footer>تعديل</footer></section>
   <section className="cad-rb-panel"><div className="cad-rb-row"><div className="cad-rb-smalls">
    {rbTool("movebp","تحريك",Move,"تحريك المحدد من نقطة أساس لنقطة (MOVE)")}{rbTool("copybp","نسخ بنقطة",CopyPlus,"نسخ المحدد من نقطة أساس (COPY)")}{rbTool("stretch","مطّ",MoveDiagonal,"مطّ الأطراف داخل مستطيل (STRETCH)")}
    {rbTool("break","كسر",Unlink,"كسر خط بين نقطتين (BREAK)")}{rbAction("دمج",Link2,joinSelected,"دمج الخطوط المحددة المتلاقية (JOIN)",selectedIds.length<2)}{rbTool("lengthen","تطويل",RulerIcon,"تطويل أو تقصير طرف خط (LENGTHEN)")}
   </div><div className="cad-rb-smalls">
    {rbTool("align","محاذاة",AlignHorizontalJustifyCenter,"محاذاة المحدد بزوجين من النقاط (ALIGN)")}{rbTool("polar","صفّ دائري",RefreshCcw,"نسخ حول مركز (ARRAYPOLAR)")}{rbTool("parray","صفّ على مسار",Route,"نسخ على طول مسار (ARRAYPATH)")}
    {rbTool("matchprop","نسخ الخصائص",Paintbrush,"عنصر ياخد خصائص عنصر تاني (MATCHPROP)")}{rbTool("divide","تقسيم",SplitSquareHorizontal,"تقسيم عنصر لأقسام متساوية بنقاط (DIVIDE)")}{rbTool("measure","نقاط كل مسافة",ListOrdered,"نقاط على مسافات ثابتة (MEASURE)")}
   </div></div><footer>تعديل +</footer></section>
   <section className="cad-rb-panel"><div className="cad-rb-row">
    {rbTool("text","نص",Type,"إضافة نص (T)",true)}{rbTool("dimension","قياس",Ruler,"بُعد خطي بين نقطتين (DIM)",true)}
    <div className="cad-rb-smalls">{rbTool("angdim","بُعد زاوي",Triangle,"انقر رأس الزاوية ثم نقطة على كل ضلع")}{rbTool("diadim","قطر",CircleDot,"انقر دائرة لإضافة بُعد قطرها")}{rbTool("leader","سهم توضيحي",MoveUpRight,"انقر المكان المشار إليه ثم مكان النص")}{rbTool("table","جدول",Table,"انقر لإدراج جدول")}</div>
   </div><footer>تعليقات</footer></section>
   <section className="cad-rb-panel"><div className="cad-rb-row"><div className="cad-rb-form cad-rb-layer"><label><Layers size={15}/> الطبقة<select value={layer} onChange={e=>setLayer(e.target.value)}>{layers.map(l=><option key={l}>{l}</option>)}</select></label>
    <div className="cad-rb-smalls">
     <button type="button" className="cad-rb-small" onClick={()=>{const n=prompt("اسم الطبقة الجديدة");if(n?.trim()&&!layers.includes(n.trim())&&n.trim().length<=255){setLayers(v=>[...v,n.trim()]);setLayer(n.trim());}}} title="إنشاء طبقة جديدة"><Layers size={14}/> طبقة جديدة</button>
     <button type="button" className="cad-rb-small" onClick={renameLayer} disabled={layer==="0"} title="إعادة تسمية الطبقة الحالية">إعادة تسمية</button>
     <button type="button" className="cad-rb-small" onClick={deleteLayer} disabled={layer==="0"||shapes.some(shape=>shape.layer===layer)} title="يمكن حذف الطبقة الفارغة فقط">حذف الطبقة</button>
     <button type="button" className="cad-rb-small" onClick={moveSelectionToLayer} disabled={!selectedIds.length} title="نقل العناصر المحددة إلى الطبقة الحالية">نقل التحديد للطبقة</button>
    </div></div></div><footer>طبقات</footer></section>
   <section className="cad-rb-panel"><div className="cad-rb-row">
    {rbTool("mdist","مسافة",Ruler,"انقر نقطتين لقياس المسافة بينهما (DI)",true)}
    <div className="cad-rb-smalls">{rbTool("marea","مساحة",SquareDashed,"انقر داخل شكل مغلق لقياس مساحته ومحيطه")}{rbTool("mangle","زاوية",Triangle,"انقر الرأس ثم نقطة على كل ضلع")}{rbTool("mvolume","حجم",Box,"المساحة × السماكة المكتوبة في شريط التحويل")}</div>
   </div><footer>قياس</footer></section>
   <section className="cad-rb-panel"><div className="cad-rb-row">
    {rbAction("ملاءمة",Maximize,fitDrawing,"إظهار الرسم كاملاً",false,true)}
    <div className="cad-rb-smalls">{rbAction("تكبير",ZoomIn,()=>zoomCenter(.8),"تكبير العرض (عجلة الفأرة)")}{rbAction("تصغير",ZoomOut,()=>zoomCenter(1.25),"تصغير العرض (عجلة الفأرة)")}{rbAction("شاشة كاملة",Expand,()=>setFullscreen(v=>!v),"ملء الشاشة / تصغير (Ctrl+Shift+F)")}</div>
   </div><footer>عرض</footer></section>
  </>}{ribbonTab==="insert"&&<>
   <section className="cad-rb-panel"><div className="cad-rb-row">{rbAction("فتح DXF / DWG",FolderOpen,()=>fileInput.current?.click(),"استيراد مخطط DXF أو DWG (أوتوكاد) أو CAD JSON",false,true)}{rbTool("table","جدول",Table,"انقر لإدراج جدول",true)}{rbTool("point","نقطة",Dot,"نقطة مرجعية",true)}</div><footer>إدراج</footer></section>
   <section className="cad-rb-panel cad-blocks"><div className="cad-rb-row"><div className="cad-rb-form">
    <label>اسم بلوك جديد<input value={blockName} maxLength={60} onChange={e=>setBlockName(e.target.value)} placeholder="مثلاً: باب 90"/></label>
    <div className="cad-rb-smalls">{rbTool("blockdef","إنشاء بلوك",Box,"حدد العناصر واكتب الاسم ثم انقر نقطة الأساس (BLOCK)")}{rbAction("تفكيك البلوك",Bomb,explodeBlocks,"البلوك المحدد يرجع عناصر عادية (EXPLODE)",!shapes.some(sh=>selSet.has(sh.id)&&sh.group!==undefined))}</div>
   </div><div className="cad-rb-form">
    <label>البلوك<select value={chosenBlock?.name??""} onChange={e=>{setBlockChoice(e.target.value);setBlockValues({});}} disabled={!blocks.length}>{blocks.length?blocks.map(b=><option key={b.name} value={b.name}>{b.name}</option>):<option value="">— ما في بلوكات —</option>}</select></label>
    <span className="cad-inline"><label>مقياس<input type="number" lang="en" min="0.01" step="0.1" value={blockScale} onChange={e=>setBlockScale(Number(e.target.value)||1)}/></label><label>دوران°<input type="number" lang="en" step="15" value={blockRotation} onChange={e=>setBlockRotation(Number(e.target.value)||0)}/></label></span>
    {chosenBlock&&blockAttributes(chosenBlock).map(key=><label key={key}>{key}<input value={blockValues[key]??""} onChange={e=>setBlockValues(v=>({...v,[key]:e.target.value}))}/></label>)}
    {rbTool("blockins","إدراج بلوك",Library,"انقر مكان البلوك المختار (INSERT)")}
   </div></div><footer>بلوكات (اكتب {"{{اسم}}"} بنص البلوك ليصير خاصية)</footer></section>
   {(()=>{const groupsSel=new Set(shapes.filter(sh=>selSet.has(sh.id)&&sh.group!==undefined).map(sh=>sh.group as number));const inst=instances.find(i=>groupsSel.has(i.group));const iblock=inst?blocks.find(b=>b.name===inst.block):undefined;const def=chosenBlock;
    const applyInstance=(next:CadBlockInstance)=>runTool(()=>{const block=blocks.find(b=>b.name===next.block);if(!block)throw new CadModifyError("تعريف البلوك مش موجود.");const fresh=instanceShapes(block,next,nextShapeId) as Shape[];setInstances(v=>v.map(i=>i.group===next.group?next:i));replaceShapes([...shapes.filter(sh=>sh.group!==next.group),...fresh],"تم تحديث البلوك «"+block.name+"».",fresh.map(sh=>sh.id));});
    const updateDef=(patch:Partial<CadDynamicBlock>)=>def&&setBlocks(v=>v.map(b=>b.name===def.name?{...b,...patch}:b));
    return <section className="cad-rb-panel cad-blocks cad-dynblocks"><div className="cad-rb-row">
    {def&&<div className="cad-rb-form"><strong className="cad-mini-title">تعريف «{def.name}»</strong>
     <span className="cad-inline"><select aria-label="اتجاه المقاس" value={stretchAxis} onChange={e=>setStretchAxis(e.target.value as "x"|"y")}><option value="x">أفقي</option><option value="y">عمودي</option></select><input aria-label="اسم المقاس" value={stretchName} maxLength={40} placeholder="العرض" onChange={e=>setStretchName(e.target.value)}/><button type="button" disabled={(def.stretches?.length??0)>=MAX_STRETCHES} onClick={()=>runTool(()=>{const st=newStretch(def,stretchAxis,stretchName||(stretchAxis==="x"?"العرض":"الارتفاع"));if(def.stretches?.some(x=>x.name===st.name))throw new CadModifyError("في مقاس بنفس الاسم.");updateDef({stretches:[...(def.stretches??[]),st]});setModifyNotice("صار للبلوك مقاس «"+st.name+"» = "+st.size+" mm. اللي بعد نصّه بيتمدد لما تغيّره.");})}>+ مقاس</button></span>
     {(def.stretches??[]).map(st=><span key={st.name} className="cad-chip">{st.name}: {st.size} ({st.axis==="x"?"أفقي":"عمودي"})<button type="button" aria-label={"حذف "+st.name} onClick={()=>updateDef({stretches:def.stretches!.filter(x=>x!==st)})}>×</button></span>)}
     <details><summary>حالات الظهور ({def.states?.length??0})</summary>
      <span className="cad-inline"><input aria-label="اسم الحالة" value={stateName} maxLength={40} placeholder="مفتوح" onChange={e=>setStateName(e.target.value)}/><button type="button" disabled={!stateName.trim()||(def.states?.length??0)>=MAX_STATES} onClick={()=>{const name=stateName.trim();updateDef({states:[...(def.states??[]).filter(x=>x.name!==name),{name,hidden:stateHidden}]});setModifyNotice("انحفظت الحالة «"+name+"».");}}>حفظ الحالة</button></span>
      <div className="cad-state-list">{def.shapes.slice(0,60).map((sh,i)=><label key={i} className="cad-check"><input type="checkbox" checked={!stateHidden.includes(i)} onChange={e=>setStateHidden(v=>e.target.checked?v.filter(x=>x!==i):[...v,i])}/>{i+1}. {SHAPE_TYPE_LABELS[sh.type]??sh.type}{sh.text?" «"+sh.text.slice(0,12)+"»":""}</label>)}</div>
      {(def.states??[]).map(st=><span key={st.name} className="cad-chip">{st.name} ({st.hidden.length} مخفي)<button type="button" aria-label={"حذف "+st.name} onClick={()=>updateDef({states:def.states!.filter(x=>x!==st)})}>×</button></span>)}
     </details>
    </div>}
    {inst&&iblock?<div className="cad-rb-form"><strong className="cad-mini-title">البلوك المحدد «{inst.block}»</strong>
     {(iblock.stretches??[]).map(st=><label key={st.name}>{st.name}<input type="number" lang="en" min="0.1" step="10" defaultValue={inst.sizes?.[st.name]??st.size} key={inst.group+st.name+(inst.sizes?.[st.name]??st.size)} onBlur={e=>{const n=Number(e.target.value);if(n>0&&n!==(inst.sizes?.[st.name]??st.size))applyInstance({...inst,sizes:{...inst.sizes,[st.name]:n}});}} onKeyDown={e=>{if(e.key==="Enter")(e.target as HTMLInputElement).blur();}}/></label>)}
     {(iblock.states?.length??0)>0&&<label>الحالة<select value={inst.state??""} onChange={e=>applyInstance({...inst,state:e.target.value||undefined})}><option value="">الكل ظاهر</option>{iblock.states!.map(st=><option key={st.name} value={st.name}>{st.name}</option>)}</select></label>}
     <span className="cad-inline"><label className="cad-check"><input type="checkbox" checked={Boolean(inst.flipX)} onChange={e=>applyInstance({...inst,flipX:e.target.checked})}/> قلب أفقي</label><label className="cad-check"><input type="checkbox" checked={Boolean(inst.flipY)} onChange={e=>applyInstance({...inst,flipY:e.target.checked})}/> قلب عمودي</label></span>
     {blockAttributes(iblock).map(key=><label key={key}>{key}<input defaultValue={inst.values?.[key]??""} key={inst.group+key+(inst.values?.[key]??"")} maxLength={200} onBlur={e=>{if(e.target.value!==(inst.values?.[key]??""))applyInstance({...inst,values:{...inst.values,[key]:e.target.value}});}}/></label>)}
    </div>:<div className="cad-rb-stats">حدد بلوك مُدرج لتغيّر مقاساته وحالته وقلبه وخصائصه.</div>}
    <div className="cad-rb-smalls">{rbAction("تنزيل بيانات البلوكات",FileDown,()=>{const data=extractBlockData(instances,new Set(shapes.flatMap(sh=>sh.group!==undefined?[sh.group]:[])),blocks);if(!data.rows.length){setModifyNotice("ما في بلوكات مُدرجة بالرسمة.");return;}downloadDrawing(blockDataCsv(data),"text/csv;charset=utf-8","blora-blocks.csv");},"عدد كل بلوك وخصائصه ومقاساته كملف CSV (DATAEXTRACTION)",!instances.length)}{rbTool("datatable","جدول البيانات",Table,"جدول بالرسمة فيه عدد البلوكات وخصائصها")}</div>
   </div><footer>بلوكات ذكية واستخراج البيانات</footer></section>;})()}
   <section className="cad-rb-panel cad-blocks"><div className="cad-rb-row"><div className="cad-rb-form">
    <div className="cad-rb-smalls">{rbAction("ربط رسمة",Link2,()=>void openXrefPicker(),"ربط رسمة 2D من مشروع تاني (XREF). التعديل بالمشروع الأصلي بيبيّن هون.",xrefs.length>=MAX_XREFS)}{rbAction("تحديث المراجع",RefreshCw,()=>void reloadXrefs(),"جيب آخر نسخة من كل المشاريع المرتبطة (RELOAD)",!xrefs.length)}</div>
   </div>{xrefs.length>0&&(()=>{const x=xrefs.find(r=>r.id===xrefChoice)??xrefs[0];const upd=(patch:Partial<CadXref>)=>setXrefs(v=>v.map(r=>r.id===x.id?{...r,...patch}:r));return <div className="cad-rb-form">
    <label>المرجع<select value={x.id} onChange={e=>setXrefChoice(Number(e.target.value))}>{xrefs.map(r=><option key={r.id} value={r.id}>{r.name}{xrefStatus[r.id]==="cached"?" (نسخة محفوظة)":xrefStatus[r.id]==="loading"?" …":""}</option>)}</select></label>
    <span className="cad-inline"><label>X<input type="number" lang="en" value={x.x} onChange={e=>{const n=Number(e.target.value);if(Number.isFinite(n))upd({x:n});}}/></label><label>Y<input type="number" lang="en" value={x.y} onChange={e=>{const n=Number(e.target.value);if(Number.isFinite(n))upd({y:n});}}/></label></span>
    <span className="cad-inline"><label>مقياس<input type="number" lang="en" min="0.001" step="0.1" value={x.scale} onChange={e=>{const n=Number(e.target.value);if(n>0)upd({scale:n});}}/></label><label>دوران°<input type="number" lang="en" step="15" value={x.rotation} onChange={e=>{const n=Number(e.target.value);if(Number.isFinite(n))upd({rotation:n});}}/></label></span>
    <span className="cad-inline"><label className="cad-check"><input type="checkbox" checked={x.visible} onChange={e=>upd({visible:e.target.checked})}/> ظاهر</label><label className="cad-check"><input type="checkbox" checked={x.fade} onChange={e=>upd({fade:e.target.checked})}/> باهت</label></span>
    <div className="cad-rb-smalls">{rbAction("تحديث",RefreshCw,()=>void reloadXrefs(x.id),"جيب آخر نسخة من مشروع «"+x.name+"»")}{rbAction("دمج",Combine,()=>{const added=bindXref(x,nextShapeId) as Shape[];const names=[...new Set(added.map(sh=>sh.layer))];setLayers(v=>[...v,...names.filter(n=>!v.includes(n))]);replaceShapes([...shapes,...added],"صارت «"+x.name+"» جزء من الرسمة (BIND) وانفكّ الربط.");setXrefs(v=>v.filter(r=>r.id!==x.id));},"تحويل المرجع لعناصر عادية بهالرسمة (BIND)")}{rbAction("فك الربط",Unlink,()=>{setXrefs(v=>v.filter(r=>r.id!==x.id));setModifyNotice("انشال المرجع «"+x.name+"». المشروع الأصلي ما تغيّر.");},"إزالة المرجع من هالرسمة (DETACH)")}</div>
   </div>;})()}</div><footer>مراجع خارجية (XREF)</footer></section>
   <section className="cad-rb-panel"><div className="cad-rb-row">{rbAction("مكتبة العناصر",Library,()=>setRibbonTab("library"),"قطع جاهزة: لوح، فلنجة، محور، برغي…",false,true)}</div><footer>مكتبة</footer></section>
  </>}{ribbonTab==="library"&&<>
   <section className="cad-rb-panel"><div className="cad-rb-row"><Library size={22} className="cad-rb-icon"/><div className="cad-rb-library">{([["plate","لوح تثبيت"],["flange","فلنجة"],["shaft","محور"],["bolt","برغي"],["washer","وردة"],["bearing","محمل"],["gear","ترس"],["pulley","بكرة"],["bracket","حامل زاوية"],["spring","نابض"],["key","مفتاح محور"]] as Array<[CadLibraryKind,string]>).map(([kind,label])=><button key={kind} type="button" className="cad-rb-small" onClick={()=>addLibraryComponent(kind)} title={"إدراج "+label+" في منتصف الرسم"}>{label}</button>)}</div></div><footer>مكتبة العناصر</footer></section>
   {libraryNotice&&<span role="status" className="cad-modify-notice">{libraryNotice}</span>}
  </>}{ribbonTab==="arch"&&<>
   <section className="cad-rb-panel"><div className="cad-rb-row">
    {rbTool("wall","جدار",BrickWall,"انقر بداية الجدار ثم نهايته؛ تابع النقر لجدران متصلة (W)",true)}
    {rbTool("room","غرفة",LayoutGrid,"اسحب مستطيل المساحة الداخلية لإنشاء غرفة بأربعة جدران ومساحتها",true)}
    {rbTool("door","باب",DoorOpen,"انقر على جدار لفتح باب فيه",true)}
    {rbTool("window","نافذة",AppWindow,"انقر على جدار لفتح نافذة فيه",true)}
    {rbTool("column","عمود",Columns3,"انقر لإضافة عمود مربع",true)}
    {rbTool("stair","درج",Footprints,"اسحب مستطيل الدرج؛ تُرسم الدرجات على الضلع الأطول",true)}
   </div><footer>عناصر معمارية</footer></section>
   <section className="cad-rb-panel"><div className="cad-rb-row"><div className="cad-rb-form">
    <label>سماكة الجدار (mm)<input aria-label="سماكة الجدار بالملليمتر" type="number" min="10" max="2000" step="10" value={wallThickness} onChange={e=>setWallThickness(Number(e.target.value))}/></label>
    <label>عرض الباب (mm)<input aria-label="عرض الباب بالملليمتر" type="number" min="300" max="6000" step="50" value={doorWidth} onChange={e=>setDoorWidth(Number(e.target.value))}/></label>
    <label>اتجاه فتح الباب<select aria-label="اتجاه فتح الباب" value={doorSwing} onChange={e=>setDoorSwing(Number(e.target.value) as 1|-1)}><option value={1}>للداخل</option><option value={-1}>للخارج</option></select></label>
    <label>عرض النافذة (mm)<input aria-label="عرض النافذة بالملليمتر" type="number" min="300" max="6000" step="50" value={windowWidth} onChange={e=>setWindowWidth(Number(e.target.value))}/></label>
    <label>مقاس العمود (mm)<input aria-label="مقاس العمود بالملليمتر" type="number" min="100" max="3000" step="50" value={columnSize} onChange={e=>setColumnSize(Number(e.target.value))}/></label>
    <label>عمق الدرجة (mm)<input aria-label="عمق الدرجة بالملليمتر" type="number" min="150" max="500" step="10" value={stairTread} onChange={e=>setStairTread(Number(e.target.value))}/></label>
    <label>اسم الغرفة<input aria-label="اسم الغرفة" type="text" maxLength={60} value={roomName} onChange={e=>setRoomName(e.target.value)}/></label>
   </div></div><footer>قياسات معمارية</footer></section>
   {(()=>{const summary=archSummary(shapes);return <section className="cad-rb-panel cad-arch-schedule" aria-label="جدول المساحات"><div className="cad-rb-row"><div className="cad-rb-stats">
    {summary.rooms.length?summary.rooms.map((room,index)=><div key={index}><b data-no-translate>{room.name}</b> · {room.area.toFixed(2)} m²</div>):<div>لا توجد غرف بعد.</div>}
    <div><b>المجموع</b> · {summary.totalArea.toFixed(2)} m²</div>
    <div>جدران: {summary.wallCount} · {(summary.wallLength/1000).toFixed(2)} m · أبواب: {summary.doors} · نوافذ: {summary.windows} · أعمدة: {summary.columns} · أدراج: {summary.stairs}</div>
   </div>{rbAction("تصدير CSV",Download,()=>{const url=URL.createObjectURL(new Blob([archScheduleCsv(summary)],{type:"text/csv;charset=utf-8"}));const a=document.createElement("a");a.href=url;a.download="room-schedule.csv";document.body.appendChild(a);a.click();a.remove();URL.revokeObjectURL(url);},"تنزيل جدول المساحات والكميات CSV",!summary.rooms.length&&!summary.wallCount,true)}</div><footer>جدول المساحات</footer></section>;})()}
  </>}{ribbonTab==="mep"&&<>
   {(()=>{
    const pick=(kind:MepKind,label:string,Icon:LucideIcon,hint:string)=><button key={kind} type="button" className={"cad-rb-small"+(tool==="mep"&&mepKind===kind?" active":"")} aria-pressed={tool==="mep"&&mepKind===kind} title={label+": "+hint} onClick={()=>{setMepKind(kind);selectTool("mep");setModifyNotice("انقر مكان "+label+".");}}><Icon size={15} strokeWidth={1.7}/><span>{label}</span></button>;
    const route=(which:"e"|"p"|"h"|"all")=>runTool(()=>{
     let current=shapes;const warnings:string[]=[];const added:Shape[]=[];const notes:string[]=[];
     if(which==="e"||which==="all"){const r=routeElectrical(current,nextShapeId);current=[...current.filter(shape=>!r.removeIds.includes(shape.id)),...(r.add as Shape[])];added.push(...(r.add as Shape[]));warnings.push(...r.warnings);if(r.circuits)notes.push(r.circuits+" دارة كهرباء");}
     if(which==="p"||which==="all"){const r=routePlumbing(current,nextShapeId);current=[...current.filter(shape=>!r.removeIds.includes(shape.id)),...(r.add as Shape[])];added.push(...(r.add as Shape[]));warnings.push(...r.warnings);if(r.add.length)notes.push(r.add.length+" خط مي وصرف");}
     if(which==="h"||(which==="all"&&current.some(shape=>{const info=decodeRun(shape.text);return info?.system==="heat"||info?.system==="heatwall";}))){const r=routeHeating(current,nextShapeId);current=[...current.filter(shape=>!r.removeIds.includes(shape.id)),...(r.add as Shape[])];added.push(...(r.add as Shape[]));warnings.push(...r.warnings);if(r.circuits)notes.push(r.circuits+" دائرة تدفئة");}
     withArchLayers(added);setMepWarnings(warnings);
     if(current===shapes){setModifyNotice(warnings[0]??"لا شيء لتمديده.");return;}
     replaceShapes(current,notes.length?"تم التمديد داخل الجدران: "+notes.join(" · ")+".":warnings[0]??"تم.");
    });
    const clear=()=>{const next=shapes.filter(shape=>{const info=decodeRun(shape.text);return !info||info.system==="heat"||info.system==="heatwall";});if(next.length!==shapes.length)replaceShapes(next,"تم مسح التمديدات.");setMepWarnings([]);};
    const toggle=(names:string[])=>setHiddenLayers(v=>names.every(name=>v.includes(name))?v.filter(name=>!names.includes(name)):[...new Set([...v,...names])]);
    const summary=mepSummary(shapes);
    const setPrice=(key:string,value:string)=>{const next={...mepPrices};const n=Number(value);if(value===""||!Number.isFinite(n)||n<0)delete next[key];else next[key]=n;setMepPrices(next);try{localStorage.setItem("blora-mep-prices",JSON.stringify(next));}catch{/* storage unavailable */}};
    const total=summary.lines.reduce((sum,line)=>sum+(mepPrices[line.key]??0)*line.quantity,0);
    return <>
     <section className="cad-rb-panel"><div className="cad-rb-row"><div className="cad-rb-smalls">
      {pick("panel","لوحة كهرباء",Server,"مصدر كل دارات الكهرباء")}{pick("light","لمبة",Lightbulb,"نقطة إنارة بالسقف")}{pick("switch","مفتاح",ToggleRight,"مفتاح إنارة على 110 سم")}{pick("socket","فيش",Plug,"فيش على 30 سم")}
      {pick("inlet","مدخل المي",Droplets,"مصدر المي الباردة")}{pick("drainOut","مصرف رئيسي",ArrowDownToLine,"كل خطوط الصرف تنتهي هنا")}
     </div></div><footer>نقاط</footer></section>
     <section className="cad-rb-panel"><div className="cad-rb-row"><div className="cad-rb-smalls">
      {pick("sink","مجلى",Bath,"مي سخنة وباردة وصرف")}{pick("washer","غسالة",WashingMachine,"خط كهرباء خاص، مي باردة وصرف")}{pick("dishwasher","جلاية",Waves,"خط كهرباء خاص، مي باردة وصرف")}{pick("fridge","براد",Refrigerator,"فيش على دارة الفيش")}
      {pick("oven","فرن",CookingPot,"خط 32 A بكابل 6 mm²")}{pick("heater","سخان مي",Heater,"مصدر المي السخنة وخط كهرباء خاص")}{pick("toilet","تواليت",Toilet,"مي باردة وصرف 100 mm")}{pick("shower","دوش",ShowerHead,"مي سخنة وباردة وصرف")}
     </div></div><footer>أجهزة</footer></section>
     <section className="cad-rb-panel"><div className="cad-rb-row">
      {rbTool("heatfloor","تدفئة أرضية",Flame,"انقر داخل غرفة لتمديد حلقات تدفئة تحت البلاط",true)}
      {rbTool("heatwall","تدفئة جدارية",ThermometerSun,"انقر على جدار لإضافة تدفئة على وجهه",true)}
      <div className="cad-rb-smalls">{pick("manifold","موزع تدفئة",Server,"كل حلقات التدفئة تبدأ وتنتهي هنا")}{pick("boiler","كومبي",Heater,"مصدر حرارة التدفئة")}{pick("towelRail","مشعاع حمام",Bath,"مشعاع مناشف على خط التدفئة")}{rbAction("وصل التدفئة",Cable,()=>route("h"),"مد أنابيب الذهاب والرجوع من الموزع إلى كل حلقة")}</div>
      <div className="cad-rb-form">
       <label>مسافة الأنابيب (mm)<input aria-label="مسافة أنابيب التدفئة بالملليمتر" type="number" min="100" max="300" step="25" value={heatSpacing} onChange={e=>setHeatSpacing(Number(e.target.value))}/></label>
       <label>الجدارية من (mm)<input aria-label="بداية التدفئة الجدارية بالملليمتر" type="number" min="0" max="2400" step="50" value={heatFrom} onChange={e=>setHeatFrom(Number(e.target.value))}/></label>
       <label>إلى (mm)<input aria-label="نهاية التدفئة الجدارية بالملليمتر" type="number" min="300" max="2700" step="50" value={heatTo} onChange={e=>setHeatTo(Number(e.target.value))}/></label>
      </div>
     </div><footer>تدفئة</footer></section>
     <section className="cad-rb-panel"><div className="cad-rb-row">
      {rbAction("مدّ الكهربا",Zap,()=>route("e"),"تمديد كل دارات الكهرباء من اللوحة داخل الجدران",false,true)}
      {rbAction("مدّ المي",Droplets,()=>route("p"),"تمديد المي الباردة والسخنة والصرف داخل الجدران",false,true)}
      {rbAction("مدّ الكل",Cable,()=>route("all"),"كهرباء ومي وصرف وتدفئة معاً",false,true)}
      <div className="cad-rb-smalls">
       {rbAction("دليل التركيب",BookOpen,()=>{const w=window.open("","_blank");if(!w)return;w.document.write(installationGuideHtml(shapes));w.document.close();w.focus();},"خطوط البخش ومناطق التمديد والقواطع وفحص الضغط وخطوات العمل بالترتيب",!shapes.some(shape=>decodeRun(shape.text)),true)}{rbAction("امسح التمديدات",Trash2,clear,"حذف كل الكابلات والمواسير المرسومة")}
       {rbAction(ELECTRICAL_LAYERS.every(name=>hiddenLayers.includes(name))?"أظهر الكهرباء":"أخفِ الكهرباء",Zap,()=>toggle(ELECTRICAL_LAYERS),"إظهار أو إخفاء طبقات الكهرباء")}
       {rbAction(PLUMBING_LAYERS.every(name=>hiddenLayers.includes(name))?"أظهر المي":"أخفِ المي",Droplets,()=>toggle(PLUMBING_LAYERS),"إظهار أو إخفاء طبقات المي والصرف")}
       {rbAction(HEATING_LAYERS.every(name=>hiddenLayers.includes(name))?"أظهر التدفئة":"أخفِ التدفئة",Flame,()=>toggle(HEATING_LAYERS),"إظهار أو إخفاء طبقات التدفئة")}
       {rbAction("عرض 3D",Cuboid,()=>setMep3d(true),"الجدران شفافة والتمديدات داخلها")}
      </div>
     </div>{mepWarnings.length>0&&<div className="cad-constraint-warning" role="alert">{mepWarnings.map((warning,index)=><div key={index}>{warning}</div>)}</div>}<footer>تمديد</footer></section>
     <section className="cad-rb-panel cad-mep-boq" aria-label="جدول الكميات والكلفة"><div className="cad-rb-row">
      {summary.lines.length===0?<div className="cad-rb-stats">ضع الأجهزة ونقاط الكهرباء والمي ثم اضغط «مدّ الكل».</div>:<div className="cad-mep-boq-table"><table>
       <thead><tr><th>البند</th><th>الكمية</th><th>سعر الوحدة</th><th>المجموع</th></tr></thead>
       <tbody>{summary.lines.map(line=><tr key={line.key}><td>{line.item}</td><td>{line.quantity.toLocaleString("en-US")} {line.unit==="m"?"م":line.unit==="m2"?"م²":line.unit==="W"?"واط":"قطعة"}</td><td><input aria-label={"سعر "+line.item} type="number" min="0" step="0.01" value={mepPrices[line.key]??""} onChange={e=>setPrice(line.key,e.target.value)}/></td><td>{mepPrices[line.key]?(Math.round(mepPrices[line.key]*line.quantity*100)/100).toLocaleString("en-US"):"—"}</td></tr>)}</tbody>
       <tfoot><tr><td colSpan={3}>المجموع</td><td>{(Math.round(total*100)/100).toLocaleString("en-US")}</td></tr></tfoot>
      </table>{summary.circuits.length>0&&<div className="cad-mep-circuits">{summary.circuits.map(circuit=><span key={circuit.system+circuit.name}><b data-no-translate>{circuit.name}</b> {circuit.size}{circuit.system==="light"||circuit.system==="power"?" mm² · "+circuit.amps+" A":" mm"} · {circuit.length} م</span>)}</div>}</div>}
      {rbAction("تصدير CSV",Download,()=>{const url=URL.createObjectURL(new Blob([mepBoqCsv(summary,mepPrices)],{type:"text/csv;charset=utf-8"}));const a=document.createElement("a");a.href=url;a.download="mep-quantities.csv";document.body.appendChild(a);a.click();a.remove();URL.revokeObjectURL(url);},"تنزيل جدول الكميات والكلفة",!summary.lines.length,true)}
     {summary.lines.length>0&&<div className="cad-mep-saving">{savingNote(shapes)}</div>}</div><footer>الكميات والكلفة (الأطوال مع الصعود والنزول و10% هدر)</footer></section>
    </>;
   })()}
  </>}{ribbonTab==="annotate"&&<>
   <section className="cad-rb-panel"><div className="cad-rb-row"><div className="cad-rb-smalls">
    {rbTool("dimlin","أفقي/عمودي",Ratio,"بُعد أفقي أو عمودي (DIMLINEAR)")}{rbTool("raddim","نصف قطر",Radius,"بُعد نصف القطر (DIMRADIUS)")}{rbTool("arclen","طول قوس",SplineIcon,"طول القوس (DIMARC)")}
    {rbTool("dimcont","بُعد متتالي",Rows3,"بُعد يكمل من نهاية آخر بُعد (DIMCONTINUE)")}{rbTool("dimbase","من خط أساس",ListOrdered,"بُعد من بداية آخر بُعد (DIMBASELINE)")}
   </div></div><footer>أبعاد +</footer></section>
   <section className="cad-rb-panel"><div className="cad-rb-row"><div className="cad-rb-form cad-inline">
    <label>أرقام عشرية<select value={dimStyle.precision} onChange={e=>setDimStyle(v=>({...v,precision:Number(e.target.value)}))}>{[0,1,2,3,4].map(n=><option key={n} value={n}>{n}</option>)}</select></label>
    <label>الوحدة<select value={dimStyle.suffix} onChange={e=>setDimStyle(v=>({...v,suffix:e.target.value}))}><option value=" mm">mm</option><option value="">بدون</option><option value=" cm">cm</option></select></label>
    <label>حجم النص<input type="number" lang="en" min="4" max="200" value={dimStyle.textHeight} onChange={e=>{const n=Number(e.target.value);if(n>0)setDimStyle(v=>({...v,textHeight:n}));}}/></label>
    <label className="cad-check"><input type="checkbox" checked={dimStyle.ticks} onChange={e=>setDimStyle(v=>({...v,ticks:e.target.checked}))}/> شرطات الأطراف</label>
    <label className="cad-check" title="البُعد الجديد بينربط بالنقاط اللي التقطها، وبيتعدّل لما تتحرك (DIMASSOC)"><input type="checkbox" checked={dimAssocOn} onChange={e=>setDimAssocOn(e.target.checked)}/> أبعاد مربوطة</label>
    <button type="button" className="cad-link-button" disabled={!shapes.some(sh=>selSet.has(sh.id)&&sh.assoc)} onClick={()=>{setPast(v=>[...v,shapes]);setFuture([]);setRawShapes(v=>v.map(sh=>selSet.has(sh.id)&&sh.assoc?(({assoc:_a,...rest})=>rest)(sh) as Shape:sh));setModifyNotice("انفك ربط الأبعاد المحددة (DIMDISASSOCIATE).");}}>فك ربط المحدد</button>
   </div></div><footer>نمط الأبعاد</footer></section>
   <section className="cad-rb-panel"><div className="cad-rb-row">{rbTool("text","نص",Type,"إضافة نص (T)",true)}{rbTool("dimension","قياس",Ruler,"بُعد خطي (DIM)",true)}{rbTool("angdim","بُعد زاوي",Triangle,"انقر رأس الزاوية ثم نقطة على كل ضلع",true)}{rbTool("diadim","قطر",CircleDot,"انقر دائرة لإضافة بُعد قطرها",true)}{rbTool("leader","سهم توضيحي",MoveUpRight,"انقر المكان المشار إليه ثم مكان النص",true)}{rbTool("table","جدول",Table,"انقر لإدراج جدول",true)}</div><footer>تعليقات وأبعاد</footer></section>
  </>}{ribbonTab==="params"&&<>
   <section className="cad-rb-panel"><div className="cad-rb-row"><Settings2 size={22} className="cad-rb-icon"/><div className="cad-rb-form">
    <label><input type="checkbox" checked={grid} onChange={e=>setGrid(e.target.checked)}/> الشبكة</label>
    <label><input type="checkbox" checked={snap} onChange={e=>setSnap(e.target.checked)}/> التقاط الشبكة</label>
    <label><input type="checkbox" checked={objectSnap} onChange={e=>setObjectSnap(e.target.checked)}/> التقاط الكائنات (OSNAP)</label>
    <span className="cad-osnap-modes">{OSNAP_MODES.map(m=><label key={m} className="cad-check" title={OSNAP_LABELS[m]}><input type="checkbox" disabled={!objectSnap} checked={osnapModes.includes(m)} onChange={e=>setOsnapModes(v=>e.target.checked?[...v,m]:v.filter(x=>x!==m))}/><svg viewBox="-9 -9 18 18" width="12" height="12" aria-hidden="true"><path d={OSNAP_GLYPH[m]} fill="none" stroke="currentColor" strokeWidth="1.6"/></svg>{OSNAP_LABELS[m]}</label>)}</span>
    <label><input type="checkbox" checked={ortho} onChange={e=>setOrtho(e.target.checked)}/> رسم أفقي/عمودي</label>
    <label><input type="checkbox" checked={angleSnap} onChange={e=>setAngleSnap(e.target.checked)}/> تثبيت الزوايا</label>
    <label>زاوية<input aria-label="خطوة تثبيت الزوايا بالدرجات" type="number" min="1" max="180" step="1" value={angleStep} onChange={e=>setAngleStep(Math.max(1,Math.min(180,Number(e.target.value)||15)))}/></label>
    <label>خطوة الشبكة<input aria-label="خطوة الشبكة بالملليمتر" type="number" min="1" max="1000" step="1" value={gridSize} onChange={e=>setGridSize(Math.max(1,Math.min(1000,Number(e.target.value)||1)))}/></label>
   </div></div><footer>القيود والالتقاط</footer></section>
   {(()=>{
    const picked=shapes.filter(shape=>selSet.has(shape.id));
    const lines=picked.filter(shape=>shape.type==="line"),circles=picked.filter(shape=>shape.type==="circle");
    // selection order matters for symmetry: the last selected line is the axis
    const ordered=selectedIds.map(id=>shapes.find(shape=>shape.id===id)).filter((shape):shape is Shape=>Boolean(shape));
    const symmetricOk=ordered.length===3&&ordered[2].type==="line"&&ordered[0].type===ordered[1].type&&(ordered[0].type==="circle"||ordered[0].type==="line");
    const closestRefs=(a:Shape,b:Shape):[{id:number;i:number},{id:number;i:number}]=>{let best:[{id:number;i:number},{id:number;i:number}]=[{id:a.id,i:0},{id:b.id,i:0}],d=Infinity;a.points.forEach((p,i)=>b.points.forEach((q,j)=>{const e=Math.hypot(p.x-q.x,p.y-q.y);if(e<d){d=e;best=[{id:a.id,i},{id:b.id,i:j}];}}));return best;};
    const one=picked.length===1?picked[0]:null;
    const len=(shape:Shape)=>Math.hypot(shape.points[1].x-shape.points[0].x,shape.points[1].y-shape.points[0].y);
    const add=(constraint:NewCadConstraint|NewCadConstraint[])=>{const list=(Array.isArray(constraint)?constraint:[constraint]).map((item,index)=>({...item,id:"k"+Date.now().toString(36)+index}) as CadConstraint);setConstraints([...constraints,...list]);setModifyNotice("تمت إضافة قيد: "+list.map(item=>CONSTRAINT_LABELS[item.type]).join("، "));};
    const value=Number(constraintValue);
    const valueOk=Number.isFinite(value)&&value>0&&value<=10000000;
    const nearestEnds=()=>{let best:[{id:number;i:number},{id:number;i:number}]|null=null,dist=Infinity;for(let i=0;i<2;i++)for(let j=0;j<2;j++){const p=lines[0].points[i],q=lines[1].points[j],d=Math.hypot(p.x-q.x,p.y-q.y);if(d<dist){dist=d;best=[{id:lines[0].id,i},{id:lines[1].id,i:j}];}}return best!;};
    const describe=(constraint:CadConstraint)=>CONSTRAINT_LABELS[constraint.type]+("value" in constraint?" = "+constraint.value+(constraint.type==="angle"?"°":" mm"):"");
    return <section className="cad-rb-panel cad-constraints" aria-label="القيود البارامترية"><div className="cad-rb-row">
     <div className="cad-rb-form">
      <label>القيمة (mm)<input aria-label="قيمة القيد بالملليمتر" type="number" min="0.001" step="1" value={constraintValue} onChange={e=>setConstraintValue(e.target.value)} placeholder={one&&one.type==="line"?String(Math.round(len(one))):""}/></label>
     </div>
     <div className="cad-rb-smalls">
      <button type="button" className="cad-rb-small" disabled={!one||one.type!=="line"} onClick={()=>add({type:"horizontal",line:one!.id})}>أفقي</button>
      <button type="button" className="cad-rb-small" disabled={!one||one.type!=="line"} onClick={()=>add({type:"vertical",line:one!.id})}>عمودي</button>
      <button type="button" className="cad-rb-small" disabled={!one||one.type!=="line"} onClick={()=>add({type:"length",line:one!.id,value:valueOk?value:Math.round(len(one!)*1000)/1000})}>طول</button>
      <button type="button" className="cad-rb-small" disabled={!one||one.type!=="line"} onClick={()=>add([{type:"fixed",point:{id:one!.id,i:0},x:one!.points[0].x,y:one!.points[0].y},{type:"fixed",point:{id:one!.id,i:1},x:one!.points[1].x,y:one!.points[1].y}])}>تثبيت</button>
      <button type="button" className="cad-rb-small" disabled={lines.length!==2||picked.length!==2} onClick={()=>add({type:"parallel",lines:[lines[0].id,lines[1].id]})}>توازي</button>
      <button type="button" className="cad-rb-small" disabled={lines.length!==2||picked.length!==2} onClick={()=>add({type:"perpendicular",lines:[lines[0].id,lines[1].id]})}>تعامد</button>
      <button type="button" className="cad-rb-small" disabled={lines.length!==2||picked.length!==2} onClick={()=>add({type:"equal",lines:[lines[0].id,lines[1].id]})}>تساوي الطول</button>
      <button type="button" className="cad-rb-small" disabled={lines.length!==2||picked.length!==2} onClick={()=>add({type:"coincident",points:nearestEnds()})}>وصل الطرفين</button>
      <button type="button" className="cad-rb-small" disabled={!one||one.type!=="circle"||!valueOk} onClick={()=>add({type:"radius",circle:one!.id,value})}>نصف قطر</button>
      <button type="button" className="cad-rb-small" disabled={!one||one.type!=="rect"||!valueOk} onClick={()=>add({type:"width",rect:one!.id,value})}>عرض المستطيل</button>
      <button type="button" className="cad-rb-small" disabled={!one||one.type!=="rect"||!valueOk} onClick={()=>add({type:"height",rect:one!.id,value})}>ارتفاع المستطيل</button>
      <button type="button" className="cad-rb-small" disabled={lines.length!==2||picked.length!==2} onClick={()=>add({type:"collinear",lines:[lines[0].id,lines[1].id]})}>على استقامة</button>
      <button type="button" className="cad-rb-small" title="الزاوية بين الخطين بالدرجات (اكتبها بخانة القيمة)" disabled={lines.length!==2||picked.length!==2||!valueOk||value>180} onClick={()=>add({type:"angle",lines:[lines[0].id,lines[1].id],value})}>زاوية°</button>
      <button type="button" className="cad-rb-small" disabled={circles.length!==2||picked.length!==2} onClick={()=>add({type:"concentric",circles:[circles[0].id,circles[1].id]})}>نفس المركز</button>
      <button type="button" className="cad-rb-small" disabled={circles.length!==2||picked.length!==2} onClick={()=>add({type:"equalRadius",circles:[circles[0].id,circles[1].id]})}>تساوي القطر</button>
      <button type="button" className="cad-rb-small" disabled={lines.length!==1||circles.length!==1||picked.length!==2} onClick={()=>add({type:"tangent",line:lines[0].id,circle:circles[0].id})}>مماس</button>
      <button type="button" className="cad-rb-small" title="المسافة بين أقرب نقطتين من العنصرين" disabled={picked.length!==2||!valueOk} onClick={()=>add({type:"distance",points:closestRefs(picked[0],picked[1]),value})}>مسافة</button>
      <button type="button" className="cad-rb-small" title="حدد عنصرين وبعدين خط المحور (آخر واحد)" disabled={!symmetricOk} onClick={()=>{const axis=ordered[2],[a,b]=ordered;add(a.type==="circle"?{type:"symmetric",points:[{id:a.id,i:0},{id:b.id,i:0}],line:axis.id}:[{type:"symmetric",points:[{id:a.id,i:0},{id:b.id,i:0}],line:axis.id},{type:"symmetric",points:[{id:a.id,i:1},{id:b.id,i:1}],line:axis.id}]);}}>تناظر</button>
     </div>
     <div className="cad-rb-stats cad-constraint-list">
      {constraints.length===0?<div>حدد خطاً أو خطين أو دائرة أو مستطيلاً ثم اختر قيداً.</div>:<ul aria-label="قائمة القيود">{constraints.map(constraint=><li key={constraint.id} className={unsatisfied.includes(constraint.id)?"bad":""}><span>{describe(constraint)}</span>{"value" in constraint&&<button type="button" title="تغيير القيمة إلى القيمة المكتوبة" disabled={!valueOk} onClick={()=>setConstraints(constraints.map(item=>item.id===constraint.id&&"value" in item?{...item,value}:item))}>= القيمة</button>}<button type="button" aria-label={"حذف القيد "+CONSTRAINT_LABELS[constraint.type]} onClick={()=>setConstraints(constraints.filter(item=>item.id!==constraint.id))}><Trash2 size={12}/></button></li>)}</ul>}
      {unsatisfied.length>0&&<div className="cad-constraint-warning" role="alert">بعض القيود متعارضة ولم تتحقق؛ احذف أحدها.</div>}
     </div>
    </div><footer>القيود البارامترية</footer></section>;
   })()}
  </>}{ribbonTab==="view"&&<>
   <section className="cad-rb-panel"><div className="cad-rb-row">{rbAction("ملاءمة",Maximize,fitDrawing,"إظهار الرسم كاملاً",false,true)}{rbAction("تكبير",ZoomIn,()=>zoomCenter(.8),"تكبير العرض",false,true)}{rbAction("تصغير",ZoomOut,()=>zoomCenter(1.25),"تصغير العرض",false,true)}{rbInfo("تحريك العرض",Hand,"اسحب بزر الفأرة الأوسط لتحريك العرض")}</div><footer>تكبير</footer></section>
   <section className="cad-rb-panel"><div className="cad-rb-row">{rbAction("الشبكة",Grid3x3,()=>setGrid(v=>!v),"إظهار/إخفاء الشبكة",false,true)}{rbAction("تركيز",Focus,()=>setPanelsHidden(v=>!v),"إخفاء الأشرطة الإضافية",false,true)}</div><footer>عرض</footer></section>
  </>}{ribbonTab==="manage"&&<>
   <section className="cad-rb-panel"><div className="cad-rb-row"><div className="cad-rb-smalls">{rbAction("تشغيل سكربت (.scr)",TerminalSquare,()=>scrFile.current?.click(),"تشغيل ملف أوامر أوتوكاد (SCRIPT): LINE، PLINE، RECTANG، CIRCLE، ARC، POLYGON، TEXT، DIMLINEAR، -LAYER")}</div>
    <details className="cad-script-box"><summary>اكتب سكربت</summary><textarea dir="ltr" aria-label="نص السكربت" rows={5} value={scriptText} onChange={e=>setScriptText(e.target.value)} placeholder={"-LAYER M Walls\n\nLINE 0,0 5000,0 @0,4000 @-5000,0 c\nCIRCLE 2500,2000 300\nTEXT 100,100 200 0 Kitchen"}/><button type="button" disabled={!scriptText.trim()} onClick={()=>runScript(scriptText,"السكربت")}>تشغيل</button></details>
    <input ref={scrFile} type="file" accept=".scr,text/plain" hidden onChange={e=>{const f=e.target.files?.[0];e.target.value="";if(f){if(f.size>MAX_SCRIPT_BYTES){setModifyNotice("ملف السكربت أكبر من 2MB.");return;}void f.text().then(t=>runScript(t,"«"+f.name+"»"));}}}/>
   </div><footer>سكربت أوامر</footer></section>
   <section className="cad-rb-panel"><div className="cad-rb-row"><div className="cad-rb-smalls">{rbAction("تحميل أنواع خطوط (.lin)",FileDown,()=>linFile.current?.click(),"تحميل ملف أنواع خطوط تبع أوتوكاد (acad.lin أو acadiso.lin)")}{rbAction("تحميل أنماط تظليل (.pat)",FileDown,()=>patFile.current?.click(),"تحميل ملف أنماط تظليل تبع أوتوكاد (acad.pat أو acadiso.pat)")}</div><div className="cad-rb-stats">{customLinetypes.length} نوع خط محمّل<br/>{hatchPatterns.length} نمط تظليل محمّل{(customLinetypes.length>0||hatchPatterns.length>0)&&<><br/><button type="button" className="cad-link-button" onClick={()=>{const used=new Set([...shapes.map(sh=>sh.linetype),...Object.values(layerStyles).map(l=>l.linetype)]);setCustomLinetypes(v=>v.filter(l=>used.has(("lt:"+l.name) as CadLinetype)));setHatchPatterns([]);setHatchPattern("");setModifyNotice("انشالت الأنواع والأنماط غير المستعملة.");}}>شيل غير المستعمل</button></>}</div>
    <input ref={linFile} type="file" accept=".lin,text/plain" hidden onChange={e=>{const f=e.target.files?.[0];e.target.value="";if(f)void loadPatternFile(f,"lin");}}/><input ref={patFile} type="file" accept=".pat,text/plain" hidden onChange={e=>{const f=e.target.files?.[0];e.target.value="";if(f)void loadPatternFile(f,"pat");}}/>
   </div><footer>أنواع الخطوط والتظليل</footer></section>
   <section className="cad-rb-panel"><div className="cad-rb-row"><div className="cad-rb-form">
    <label>النوع<select value={qsel.type} onChange={e=>setQsel(v=>({...v,type:e.target.value}))}><option value="">الكل</option>{[...new Set(shapes.map(sh=>sh.type))].map(t=><option key={t} value={t}>{SHAPE_TYPE_LABELS[t]??t}</option>)}</select></label>
    <label>الطبقة<select value={qsel.layer} onChange={e=>setQsel(v=>({...v,layer:e.target.value}))}><option value="">الكل</option>{layers.map(l=><option key={l} value={l}>{l}</option>)}</select></label>
    <label>اللون<select value={qsel.color} onChange={e=>setQsel(v=>({...v,color:e.target.value}))}><option value="">الكل</option>{[...new Set(shapes.flatMap(sh=>sh.color?[sh.color]:[]))].map(c=><option key={c} value={c}>{c}</option>)}</select></label>
   </div><div className="cad-rb-smalls">{rbAction("تحديد سريع",ListFilter,()=>{const ids=quickSelect(shapes,{type:qsel.type||undefined,layer:qsel.layer||undefined,color:qsel.color||undefined},hiddenLayers);setTool("select");setSelectedIds(ids);setActive(ids[0]??null);setModifyNotice(ids.length?"تم تحديد "+ids.length+" عنصر.":"ما في عناصر بهالمواصفات.");},"تحديد كل العناصر حسب النوع والطبقة واللون (QSELECT)")}</div></div><footer>تحديد سريع</footer></section>
   <section className="cad-rb-panel"><div className="cad-rb-row"><div className="cad-rb-smalls">{rbAction("عزل الطبقة",Focus,()=>{setHiddenLayers(layers.filter(l=>l!==layer));setModifyNotice("ظاهرة بس الطبقة «"+layer+"».");},"إخفاء كل الطبقات ما عدا الطبقة الحالية (LAYISO)")}{rbAction("عزل طبقة المحدد",Layers,()=>{const keep=new Set(shapes.filter(sh=>selSet.has(sh.id)).map(sh=>sh.layer));setHiddenLayers(layers.filter(l=>!keep.has(l)));setModifyNotice("ظاهرة بس طبقات العناصر المحددة.");},"إخفاء كل الطبقات ما عدا طبقات العناصر المحددة",!selectedIds.length)}{rbAction("إظهار كل الطبقات",Eye,()=>{setHiddenLayers([]);setModifyNotice("كل الطبقات ظاهرة.");},"إلغاء العزل (LAYUNISO)",!hiddenLayers.length)}</div></div><footer>عزل الطبقات</footer></section>
   <section className="cad-rb-panel"><div className="cad-rb-row">{rbAction("تنظيف الرسم",Sparkle,cleanUp,"حذف العناصر الفارغة والطبقات غير المستخدمة",false,true)}<div className="cad-rb-stats">{shapes.length} عنصر · {layers.length} طبقة<br/>{Object.entries(shapes.reduce<Record<string,number>>((acc,shape)=>{acc[shape.type]=(acc[shape.type]??0)+1;return acc;},{})).map(([type,count])=>type+" × "+count).join(" · ")||"لا عناصر"}</div></div><footer>إدارة الرسم</footer></section>
  </>}{ribbonTab==="output"&&<>
   <section className="cad-rb-panel"><div className="cad-rb-row">
    {rbAction("DXF",Download,exportDxf,"تنزيل الرسم كملف DXF لبرامج CAD",false,true)}
    {rbAction("SVG",Download,exportSvg,"تنزيل الرسم كصورة SVG",false,true)}
    {rbAction("CAD JSON",FileDown,exportProject,"تنزيل الرسم بصيغة BLORA CAD",false,true)}
    {rbAction("طباعة",Printer,()=>window.print(),"طباعة الصفحة",false,true)}
   </div><footer>تصدير</footer></section>
   <section className="cad-rb-panel"><div className="cad-rb-row">{rbAction("ورقة الطباعة",FileText,()=>setSheetOpen(true),"الرسم على ورقة A4–A0 بمقياس حقيقي مع إطار وجدول عنوان، تنزيل PDF أو طباعة (LAYOUT / PLOT)",!shapes.length,true)}</div><footer>ورقة وطباعة</footer></section>
  </>}{ribbonTab==="ai"&&<>
   <section className="cad-rb-panel"><div className="cad-rb-row">{rbAction("افتح المساعد",Sparkle,()=>onOpenAssistant?.(),"اطلب من المساعد تعديل الرسم أو شرحه",!onOpenAssistant,true)}<div className="cad-rb-stats">اكتب طلبك بالعربي، متل: «ارسم مستطيل 600 × 400» أو «كبّر الدائرة لقطر 200». بتشوف التعديل قبل ما ينطبق.</div></div><footer>الذكاء</footer></section>
  </>}</div><button type="button" className="cad-ribbon-scroll is-end" aria-label="مرّر الشريط لباقي الأدوات" title="مرّر الشريط لباقي الأدوات" hidden={!ribbonScroll.end} onClick={()=>scrollRibbon(1)}><ChevronRight size={18} aria-hidden="true"/></button></div>
  <div className="belora-cad-tools cad-layer-visibility" aria-label="إظهار وإخفاء طبقات الرسم">{layers.map(name=><span key={name} className="cad-layer-chip"><button type="button" className={hiddenLayers.includes(name)?"":"active"} onClick={()=>toggleLayerVisibility(name)} aria-pressed={!hiddenLayers.includes(name)} title={(hiddenLayers.includes(name)?"إظهار ":"إخفاء ")+name}>{hiddenLayers.includes(name)?<EyeOff size={14}/>:<Eye size={14}/>}<span>{name}</span></button><button type="button" className={layerStyles[name]?.locked?"active":""} aria-pressed={!!layerStyles[name]?.locked} aria-label={(layerStyles[name]?.locked?"فتح قفل الطبقة ":"قفل الطبقة ")+name} title={layerStyles[name]?.locked?"الطبقة مقفلة: لا يمكن تحديد عناصرها أو تعديلها":"قفل الطبقة"} onClick={()=>setLayerStyle(name,{locked:!layerStyles[name]?.locked})}>{layerStyles[name]?.locked?<Lock size={13}/>:<LockOpen size={13}/>}</button><input type="color" aria-label={"لون الطبقة "+name} value={layerStyles[name]?.color??DEFAULT_STROKE} onChange={e=>setLayerStyle(name,{color:e.target.value})}/></span>)}</div>
  <div className={"belora-cad-tools cad-transform"+(selectedIds.length||(["offset","text","chamfer","fillet","hatch","mvolume","table","leader","lengthen","divide","measure","polar","parray","donut","align","ngon"] as Tool[]).includes(tool)?"":" cad-transform-idle")}>{([["lengthen","زيادة الطول (mm، سالب للتقصير)"],["divide","عدد الأقسام"],["measure","المسافة بين النقاط (mm)"],["polar","عدد النسخ"],["polarAngle","الزاوية الكلية (°)"],["parray","عدد النسخ"],["donut","القطر الداخلي %"],["ngon","عدد الأضلاع"]] as const).filter(([k])=>k===tool||(k==="polarAngle"&&tool==="polar")).map(([k,label])=><label key={k}>{label}<input type="number" lang="en" value={toolValues[k]} onChange={e=>{const n=Number(e.target.value);if(Number.isFinite(n))setToolValues(v=>({...v,[k]:n}));}}/></label>)}{tool==="ngon"&&<label>داخل/حول دائرة<select value={ngonMode} onChange={e=>setNgonMode(e.target.value as "inscribed"|"circumscribed")}><option value="inscribed">داخل دائرة</option><option value="circumscribed">حول دائرة</option></select></label>}{tool==="align"&&<label className="cad-check"><input type="checkbox" checked={alignScale} onChange={e=>setAlignScale(e.target.checked)}/> تحجيم حسب النقاط</label>}<label>تدوير العنصر المحدد (°)<input type="number" min="-360" max="360" value={rotation} onChange={e=>setRotation(Number(e.target.value))}/></label><button disabled={!selectedIds.length||!Number.isFinite(rotation)||rotation===0} onClick={rotateSelected}>تطبيق التدوير</button><span className="cad-separator"/><label><input type="checkbox" checked={mirrorKeep} onChange={e=>setMirrorKeep(e.target.checked)}/> احتفظ بالأصل</label><span className="cad-separator"/><label>مسافة الإزاحة (mm)<input aria-label="مسافة الإزاحة الموازية بالملليمتر" type="number" min="0.1" step="0.1" value={offsetDistance} onChange={e=>setOffsetDistance(Number(e.target.value))}/></label><span className="cad-separator"/><label>معامل التحجيم<input aria-label="معامل التحجيم" type="number" min="0.01" max="1000" step="0.1" value={scaleFactor} onChange={e=>setScaleFactor(Number(e.target.value))}/></label><label>صفّ<input aria-label="عدد صفوف الصفّ" type="number" min="1" max="50" value={arrayRows} onChange={e=>setArrayRows(Math.round(Number(e.target.value)))}/>×<input aria-label="عدد أعمدة الصفّ" type="number" min="1" max="50" value={arrayCols} onChange={e=>setArrayCols(Math.round(Number(e.target.value)))}/></label><label>مسافة X/Y<input aria-label="مسافة الصفّ الأفقية" type="number" value={arrayDx} onChange={e=>setArrayDx(Number(e.target.value))}/><input aria-label="مسافة الصفّ العمودية" type="number" value={arrayDy} onChange={e=>setArrayDy(Number(e.target.value))}/></label>{(tool==="chamfer"||tool==="fillet")&&<label>{tool==="chamfer"?"مسافة الشطف (mm)":"نصف قطر التدوير (mm)"}<input aria-label="مسافة الشطف أو نصف قطر التدوير" type="number" min="0.1" step="0.5" value={cornerSize} onChange={e=>setCornerSize(Number(e.target.value))}/></label>}{tool==="hatch"&&<label>النمط<select value={hatchPattern} onChange={e=>setHatchPattern(e.target.value)}><option value="">خطوط 45° بسيطة</option><optgroup label="أنماط جاهزة">{BUILTIN_HATCHES.map(p=><option key={p.name} value={p.name}>{p.name} — {p.description}</option>)}</optgroup>{hatchPatterns.length>0&&<optgroup label="من ملف .pat">{hatchPatterns.map(p=><option key={p.name} value={p.name}>{p.name}{p.description?" — "+p.description:""}</option>)}</optgroup>}</select></label>}{tool==="hatch"&&hatchPattern&&<><label>مقياس النمط<input type="number" lang="en" min="0.01" step="0.5" value={hatchScale} onChange={e=>{const n=Number(e.target.value);if(n>0)setHatchScale(n);}}/></label><label>زاوية النمط°<input type="number" lang="en" step="15" value={hatchAngle} onChange={e=>{const n=Number(e.target.value);if(Number.isFinite(n))setHatchAngle(n);}}/></label></>}{tool==="hatch"&&!hatchPattern&&<label>مسافة التهشير (mm)<input aria-label="مسافة التهشير" type="number" min="0.5" step="0.5" value={hatchSpacing} onChange={e=>setHatchSpacing(Number(e.target.value))}/></label>}{tool==="mvolume"&&<label>السماكة (mm)<input aria-label="سماكة حساب الحجم" type="number" min="0.1" value={volumeThickness} onChange={e=>setVolumeThickness(Number(e.target.value))}/></label>}{tool==="table"&&<label>الجدول<input aria-label="عدد صفوف الجدول" type="number" min="1" max="50" value={tableRows} onChange={e=>setTableRows(Math.round(Number(e.target.value)))}/>×<input aria-label="عدد أعمدة الجدول" type="number" min="1" max="20" value={tableCols} onChange={e=>setTableCols(Math.round(Number(e.target.value)))}/></label>}{tool==="leader"&&<label>نص السهم<input aria-label="نص السهم التوضيحي" type="text" maxLength={500} value={textValue} onChange={e=>setTextValue(e.target.value)}/></label>}{tool==="text"&&<><span className="cad-separator"/><label>النص<input aria-label="نص الكتابة" type="text" maxLength={500} value={textValue} onChange={e=>setTextValue(e.target.value)}/></label><label>ارتفاع النص (mm)<input aria-label="ارتفاع النص بالملليمتر" type="number" min="0.1" step="0.5" value={textHeight} onChange={e=>setTextHeight(Number(e.target.value))}/></label></>}{modifyNotice&&<span role="status" className="cad-modify-notice">{modifyNotice}</span>}<span>{tool==="offset"?"إزاحة موازية (O): انقر العنصر ثم انقر جهة الإزاحة.":tool==="trim"?"قص (T): انقر الجزء المراد حذفه بين خطين متقاطعين.":tool==="text"?"نص (X): انقر مكان بداية السطر. يمكن تعديل النص والارتفاع من لوحة الخصائص.":tool==="poly"?"انقر لإضافة رؤوس المضلع، وانقر مرتين لإنهائه.":"Shift+نقر لتحديد عدة عناصر · اسحب لتحريك المجموعة · Ctrl+D لنسخها · Escape للإلغاء."}</span></div><div className="cad-workspace"><aside className="cad-property-inspector" aria-label="خصائص العنصر المحدد"><strong>تعديل العنصر</strong>{selectedIds.length===1&&selectedShape&&selectedOrigin?<><small>{selectedShape.type==="rect"?"مستطيل":selectedShape.type==="circle"?"دائرة":selectedShape.type==="line"?"خط":selectedShape.type==="dimension"?"قياس":selectedShape.type==="poly"?"مضلع":selectedShape.type==="arc"?"قوس":selectedShape.type==="text"?"نص":"قلم حر"} · #{selectedShape.id}</small><div className="cad-property-fields"><label>X (mm)<input key={selectedShape.id+"-x"} type="number" step="0.1" defaultValue={selectedOrigin.x.toFixed(1)} onBlur={e=>applySelectedEdit("x",e.currentTarget.value)}/></label><label>Y (mm)<input key={selectedShape.id+"-y"} type="number" step="0.1" defaultValue={selectedOrigin.y.toFixed(1)} onBlur={e=>applySelectedEdit("y",e.currentTarget.value)}/></label>{selectedShape.type==="rect"&&<><label>العرض (mm)<input key={selectedShape.id+"-w"} type="number" min="0.1" step="0.1" defaultValue={(selectedMetrics.width??0).toFixed(1)} onBlur={e=>applySelectedEdit("width",e.currentTarget.value)}/></label><label>الارتفاع (mm)<input key={selectedShape.id+"-h"} type="number" min="0.1" step="0.1" defaultValue={(selectedMetrics.height??0).toFixed(1)} onBlur={e=>applySelectedEdit("height",e.currentTarget.value)}/></label></>}{selectedShape.type==="circle"&&<label>القطر (mm)<input key={selectedShape.id+"-d"} type="number" min="0.1" step="0.1" defaultValue={(selectedMetrics.diameter??0).toFixed(1)} onBlur={e=>applySelectedEdit("diameter",e.currentTarget.value)}/></label>}{selectedShape.type==="text"&&<><label>النص<input key={selectedShape.id+"-t"+(selectedShape.text??"")} aria-label="تعديل نص العنصر المحدد" type="text" maxLength={500} defaultValue={selectedShape.text} onBlur={e=>applySelectedText(e.currentTarget.value)} onKeyDown={e=>{if(e.key==="Enter")e.currentTarget.blur();}}/></label><label>الارتفاع (mm)<input key={selectedShape.id+"-th"} type="number" min="0.1" step="0.5" defaultValue={(selectedMetrics.height??0).toFixed(1)} onBlur={e=>applySelectedEdit("height",e.currentTarget.value)}/></label></>}{(selectedShape.type==="line"||selectedShape.type==="dimension")&&<label>الطول (mm)<input key={selectedShape.id+"-l"} type="number" min="0.1" step="0.1" defaultValue={(selectedMetrics.length??0).toFixed(1)} onBlur={e=>applySelectedEdit("length",e.currentTarget.value)}/></label>}</div><small>اضغط Enter أو انقر خارج الحقل لتطبيق التعديل. Ctrl+Z للتراجع.</small></>:<p>{selectedIds.length>1?"حدد عنصراً واحداً لتعديل أبعاده، أو استخدم أدوات المجموعة.":"حدد عنصراً من الرسم لعرض خصائصه وتعديل أبعاده هنا."}</p>}
   {(()=>{const sel=shapes.filter(sh=>selSet.has(sh.id)),first=sel[0],forLayer=!first,ls=layerStyles[layer]??{};
    const setStyle=(key:"linetype"|"lineweight"|"color",value:string|number|undefined)=>{if(forLayer){setLayerStyles(v=>({...v,[layer]:{...v[layer],[key]:value}}));return;}setPast(v=>[...v,shapes]);setFuture([]);setShapes(v=>v.map(sh=>selSet.has(sh.id)?{...sh,[key]:value}:sh));};
    const cur=forLayer?ls:first;
    return <div className="cad-style-fields"><strong>{forLayer?"خصائص الطبقة «"+layer+"»":"شكل الخط ("+sel.length+")"}</strong>
     <label>نوع الخط<select value={cur.linetype??""} onChange={e=>setStyle("linetype",(e.target.value||undefined) as CadLinetype|undefined)}>{!forLayer&&<option value="">حسب الطبقة</option>}{LINETYPES.map(t=><option key={t} value={t}>{LINETYPE_LABELS[t]}</option>)}{customLinetypes.length>0&&<optgroup label="من ملف .lin">{customLinetypes.map(l=><option key={l.name} value={"lt:"+l.name}>{l.name}{l.description?" — "+l.description.slice(0,40):""}</option>)}</optgroup>}</select></label>
     <label>السماكة<select value={cur.lineweight??""} onChange={e=>setStyle("lineweight",e.target.value?Number(e.target.value):undefined)}><option value="">{forLayer?"عادية":"حسب الطبقة"}</option>{LINEWEIGHTS.map(w=><option key={w} value={w}>{w} mm</option>)}</select></label>
     <label>اللون<span className="cad-inline"><input type="color" value={cur.color??"#d7e0e7"} onChange={e=>setStyle("color",e.target.value)}/>{cur.color&&<button type="button" onClick={()=>setStyle("color",undefined)}>{forLayer?"افتراضي":"حسب الطبقة"}</button>}</span></label>
    </div>;})()}
  </aside><nav className="cad-vbar" aria-label="أدوات سريعة">{quickTools.map(([id,label,Icon])=><button key={id} type="button" className={tool===id?"active":""} aria-label={"أداة سريعة: "+label} title={label} onClick={()=>{selectTool(id);setModifyNotice(id==="erase"?"انقر على أي عنصر لمسحه.":"");}}><Icon size={17}/></button>)}<span className="cad-vbar-sep"/><button type="button" aria-label="أداة سريعة: حذف" title="حذف المحدد (Delete)" disabled={!selectedIds.length} onClick={remove}><Trash2 size={17}/></button><button type="button" aria-label="أداة سريعة: تراجع" title="تراجع (Ctrl+Z)" disabled={!past.length} onClick={undo}><Undo2 size={17}/></button><button type="button" aria-label="أداة سريعة: إعادة" title="إعادة (Ctrl+Y)" disabled={!future.length} onClick={redo}><Redo2 size={17}/></button></nav><div className="belora-cad-canvas">{canvasMode&&<canvas ref={raster} className="cad-raster" aria-hidden="true"/>}<svg ref={svg} viewBox={`${viewBox.x} ${viewBox.y} ${viewBox.width} ${viewBox.height}`} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onDoubleClick={()=>{if(!finishMulti())finishPolygon();}}>{grid&&<defs><pattern id="belora-grid" width={gridSize} height={gridSize} patternUnits="userSpaceOnUse"><path d={`M ${gridSize} 0 L 0 0 0 ${gridSize}`} fill="none" stroke="#26323a" strokeWidth=".7"/></pattern><pattern id="belora-major" width={gridSize*10} height={gridSize*10} patternUnits="userSpaceOnUse"><rect width={gridSize*10} height={gridSize*10} fill="url(#belora-grid)"/><path d={`M ${gridSize*10} 0 L 0 0 0 ${gridSize*10}`} fill="none" stroke="#394751" strokeWidth="1"/></pattern></defs>}{grid&&<rect x={viewBox.x} y={viewBox.y} width={viewBox.width} height={viewBox.height} fill="url(#belora-major)" pointerEvents="none"/>}<line x1="500" y1="0" x2="500" y2="620" stroke="#33414b" strokeWidth="1" pointerEvents="none"/><line x1="0" y1="310" x2="1000" y2="310" stroke="#33414b" strokeWidth="1" pointerEvents="none"/>{!canvasMode&&xrefDisplay.length>0&&xrefs.filter(x=>x.visible).map(x=><g key={"xref"+x.id} className="cad-xref" opacity={x.fade?0.5:1} pointerEvents="none">{xrefShapes(x).map(sh=>render(sh as Shape))}</g>)}{(canvasMode?(draft?[draft]:[]):all.filter(s=>!hiddenLayers.includes(s.layer))).map(render)}{(selSet.size<=500?shapes.filter(s=>selSet.has(s.id)&&!hiddenLayers.includes(s.layer)):[]).map(s=><circle key={"sel"+s.id} cx={s.points[0].x} cy={s.points[0].y} r="5" fill="#d7b56d"/>)}{tool==="wall"&&picks[0]&&(()=>{const end=ortho?constrainCadPoint(picks[0],cursor):cursor;if(Math.hypot(end.x-picks[0].x,end.y-picks[0].y)<1)return null;const preview=wallFromAxis(picks[0],end,Math.min(2000,Math.max(10,wallThickness||10)),()=>0);return <polygon className="cad-wall-preview" pointerEvents="none" points={preview.points.map(q=>q.x+","+q.y).join(" ")} fill="rgba(215,181,109,.12)" stroke="#d7b56d" strokeDasharray="6 4" vectorEffect="non-scaling-stroke"/>;})()}{picks.length>0&&ACAD_TOOLS.includes(tool)&&<g pointerEvents="none"><polyline points={(tool==="spline"&&picks.length>1?splineThrough([...picks,cursor]):[...picks,cursor]).map(p=>p.x+","+p.y).join(" ")} fill="none" stroke="#7fc4ff" strokeDasharray="5 4" strokeWidth="1.3" vectorEffect="non-scaling-stroke"/>{picks.map((p,i)=><circle key={"pick"+i} cx={p.x} cy={p.y} r="3.5" fill="#7fc4ff"/>)}</g>}{typedPoints.length>0&&<g pointerEvents="none"><polyline points={[...typedPoints,cursor].map(p=>p.x+","+p.y).join(" ")} fill="none" stroke="#d7b56d" strokeDasharray="6 4" strokeWidth="1.2" vectorEffect="non-scaling-stroke"/>{typedPoints.map((p,i)=><circle key={"typed"+i} cx={p.x} cy={p.y} r="3.5" fill="#d7b56d"/>)}</g>}{objectSnap&&snapHint&&tool!=="select"&&<g className="cad-osnap-marker" pointerEvents="none" transform={"translate("+snapHint.point.x+" "+snapHint.point.y+") scale("+(svg.current?.clientWidth?viewBox.width/svg.current.clientWidth:1)+")"}><path d={OSNAP_GLYPH[snapHint.kind]} fill="none" stroke="#ffd34d" strokeWidth="2" vectorEffect="non-scaling-stroke"/><text x="10" y="-9" fontSize="11" fill="#ffd34d">{OSNAP_LABELS[snapHint.kind]}</text></g>}</svg></div></div>
  <form className="belora-cad-command" onSubmit={e=>{e.preventDefault();runCommand(commandText);setCommandText("");}}><TerminalSquare size={15}/><input ref={commandInput} aria-label="سطر أوامر الرسم" dir="ltr" autoComplete="off" spellCheck={false} placeholder="L · REC · C · 100,50 · @200,0 · @500<90" value={commandText} onChange={e=>setCommandText(e.target.value)} onKeyDown={e=>{if(e.key==="Escape"){setCommandText("");setTypedPoints([]);(e.target as HTMLInputElement).blur();}}}/><span role="status" aria-live="polite">{commandMessage}</span></form>
  <footer className="belora-cad-status"><span className="cad-status-toggles">{([["شبكة",grid,setGrid,Grid3x3],["التقاط",snap,setSnap,Magnet],["تعامدي",ortho,setOrtho,MoveHorizontal],["التقاط كائنات",objectSnap,setObjectSnap,Crosshair]] as Array<[string,boolean,(v:boolean)=>void,LucideIcon]>).map(([label,on,set,Icon])=><button key={label} type="button" aria-pressed={on} onClick={()=>set(!on)} title={label+(on?": مفعّل":": معطّل")}><Icon size={12}/>{label}</button>)}</span><span>{tool.toUpperCase()}</span><span>X: {cursor.x.toFixed(1)} mm</span><span>Y: {cursor.y.toFixed(1)} mm</span><span>{shapes.length} عنصر</span><span>{Math.round(1000/viewBox.width*100)}%</span><span>زر الفأرة الأوسط للتحريك · عجلة الفأرة للتكبير</span>{selectedShape&&<span>المحدد: {selectedShape.type==="line"||selectedShape.type==="dimension"?`الطول ${selectedMetrics.length?.toFixed(1)} mm`:selectedShape.type==="rect"?`${selectedMetrics.width?.toFixed(1)} × ${selectedMetrics.height?.toFixed(1)} mm · مساحة ${selectedMetrics.area?.toFixed(1)} mm²`:selectedShape.type==="circle"?`قطر ${selectedMetrics.diameter?.toFixed(1)} mm · مساحة ${selectedMetrics.area?.toFixed(1)} mm²`:selectedShape.type==="poly"?`مساحة ${selectedMetrics.area?.toFixed(1)} mm² · محيط ${selectedMetrics.perimeter?.toFixed(1)} mm`:selectedShape.type==="text"?`نص · ارتفاع ${selectedMetrics.height?.toFixed(1)} mm`:"قياس هندسي"}</span>}</footer>
 {xrefPicker&&<div className="cad-sheet-overlay" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget)setXrefPicker(null);}}><div className="cad-xref-picker" role="dialog" aria-modal="true" aria-label="ربط رسمة من مشروع"><header><strong>ربط رسمة من مشروع</strong><button type="button" aria-label="إغلاق" onClick={()=>setXrefPicker(null)}><X size={16}/></button></header>
  {xrefPicker.loading?<p>عم يجيب المشاريع…</p>:<ul>{xrefPicker.projects.map(p=><li key={p.id}><button type="button" onClick={()=>void chooseXrefProject(p)}><strong>{p.name}</strong><span>{p.count} عنصر</span></button></li>)}</ul>}
  {xrefPicker.error&&<p className="cad-sheet-warn" role="alert">{xrefPicker.error}</p>}
  <small>الرسمة بتضل بمشروعها. أي تعديل هناك بيبيّن هون لما تفتح أو تضغط «تحديث».</small></div></div>}
 {sheetOpen&&<CadSheetDialog shapes={xrefDisplay.length?[...shapes,...xrefDisplay]:shapes} styles={{layerStyles,dimStyle,linetypes:customLinetypes}} layers={[...layers,...new Set(xrefDisplay.map(sh=>sh.layer))]} sheets={sheets??layoutSheets({},new Date().toISOString().slice(0,10))} onChange={setSheets} onClose={()=>setSheetOpen(false)}/>}
 </section>;
}

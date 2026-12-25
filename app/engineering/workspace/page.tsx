"use client";

import { jsonRequestBody } from "@/lib/json-body";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, Save, ShieldAlert, Download, Sparkles, X, Plus, Settings2 } from "lucide-react";
import ElectronicsWorkbench from "./ElectronicsWorkbench";
import { emptyElectronicsDesign, type ElectronicsDesign } from "../../../lib/electronics";
import CADDrawingBoard, { type CadDrawingMeta } from "./CADDrawingBoard";
import type { CadLinetype } from "@/lib/cad-styles";
import StudioView from "./StudioView";
import { engineeringCalculations } from "@/lib/engineering-calculations";
import { mergeEngineeringModels } from "@/lib/project-merge";
import ProjectMembers from "@/app/components/ProjectMembers";
import ProjectCollab from "@/app/components/ProjectCollab";
import AssistantConversationPanel from "@/app/components/AssistantConversationPanel";
import { buildEngineeringPartsList, buildEngineeringAssemblySummary, engineeringPartsCsv, engineeringAssemblyCsv, engineeringAssemblyPartsCsv } from "../../../lib/engineering-parts";
import { calculateMechanicalHolePattern, engineeringProjectModelSchema } from "../../../lib/engineering";
import { convertEngineeringModelUnits } from "../../../lib/engineering-units";
import { buildEngineeringAssemblyGroups, buildEngineeringAssemblyTree, validateEngineeringAssemblyTree } from "../../../lib/engineering-assembly-tree";
import { findPotentialPartIntersections } from "../../../lib/engineering-geometry";
import { normalizeEngineeringCustomParts } from "../../../lib/engineering-part-normalization";
import { assistantSpeechLocale, assistantUiText } from "@/lib/assistant-language";
import { diffVersions, type DiffModel } from "@/lib/version-diff";
import type { CadConstraint } from "@/lib/cad-constraints";
import type { Solid } from "@/lib/solid-model";
import { SolidDesigner } from "./SolidDesigner";
import { DimensionsView } from "./DimensionsView";
import { SolidDrawingView } from "./SolidDrawingView";
import { HistoryBar, useDesignHistory } from "./useDesignHistory";
import { canRecordVoice, needsRecorderVoice, startVoiceRecording, type VoiceRecording } from "../../components/voiceRecorder";
import { isLocalProjectId, loadLocalProject, removeLocalProject } from "@/lib/offline-projects";
import { clearOfflineDraft, isNetworkFailure, loadOfflineDraftAsync, saveOfflineDraft, type OfflineDraft } from "@/lib/offline-drafts";
import {
  buildManufacturingCutList,
  buildManufacturingSummary,
  manufacturingCutListCsv,
  manufacturingSummaryCsv,
  manufacturingAssemblyStepsCsv,
  defaultManufacturingOptions
} from "../../../lib/manufacturing";

type Kind = "electronics" | "wheelchair" | "mechanical" | "hydraulic-seat" | "bicycle" | "scooter" | "cup" | "bus-model" | "caravan" | "electric-heater" | "microwave" | "custom-product";
type CustomPart = { code: string; name: string; quantity: number; shape: "box" | "cylinder" | "ring"; dimensions: { width: number; height: number; depth: number }; position?: { x: number; y: number; z: number }; rotation?: { x: number; y: number; z: number }; color?: string; material?: string; specification: string; locked?: boolean };
type CadShape = { id: number; type: "pen" | "line" | "rect" | "circle" | "arc" | "dimension" | "poly" | "text"; points: { x: number; y: number }[]; layer: string; text?: string; linetype?: CadLinetype; lineweight?: number; color?: string; group?: number };
type CadLayerStyles = Record<string, { color?: string; locked?: boolean; linetype?: CadLinetype; lineweight?: number }>; type CadDrawing = { shapes: CadShape[]; layers: string[]; layerStyles?: CadLayerStyles; constraints?: CadConstraint[] } & CadDrawingMeta;
type Model = { schemaVersion: 1; domain: "engineering"; kind: Kind; productName?: string; units: "mm"; dimensions: { width: number; height: number; depth: number }; parameters: {wheelDiameter?:number;seatWidth?:number;casterDiameter?:number;boardThickness?:number;pcbLayers?:number;connectorCount?:number;shaftDiameter?:number;flangeDiameter?:number;boltHoleCount?:number;platformTravel?:number;hydraulicStroke?:number;loadCapacity?:number;wheelbase?:number;frameTube?:number;motorPower?:number;cupVolume?:number;wallThickness?:number;passengerCapacity?:number;doorCount?:number;seatCount?:number;windowCount?:number;sleepingCapacity?:number;axleCount?:number;bedCount?:number;solarPanelCount?:number;waterTankCapacity?:number;heaterPower?:number;heaterLevels?:number;microwavePower?:number;microwaveCapacity?:number;turntableDiameter?:number}; customParts: CustomPart[]; electronicsDesign?: ElectronicsDesign; cadDrawing?: CadDrawing; solids?: Solid[]; notes: string };
const titles: Record<Kind,string> = { electronics: "التصميم الإلكتروني", wheelchair: "كرسي متحرك يدوي", mechanical: "قطع ميكانيكية", "hydraulic-seat": "مقعد رفع هيدروليكي للمركبات", bicycle: "دراجة هوائية (سكليت)", scooter: "سكوتر", cup: "تصميم كاسة وأواني", "bus-model": "تصميم موديل باص", caravan: "تصميم كرفان وموتور هوم", "electric-heater": "تصميم صوبة كهربائية", microwave: "تصميم ميكروويف", "custom-product": "تصميم منتج حر من الصفر" };
function parametersForKind(kind: Kind, source?: Model["parameters"]): Model["parameters"] {
  if (kind === "custom-product") return {};
  if (kind === "electric-heater") return { heaterPower: source?.heaterPower ?? 2000, heaterLevels: source?.heaterLevels ?? 3 };
  if (kind === "microwave") return { microwavePower: source?.microwavePower ?? 900, microwaveCapacity: source?.microwaveCapacity ?? 25, turntableDiameter: source?.turntableDiameter ?? 270 };
  if (kind === "bus-model") return { passengerCapacity: source?.passengerCapacity ?? 45, doorCount: source?.doorCount ?? 2, seatCount: source?.seatCount ?? 40, windowCount: source?.windowCount ?? 10 };
  if (kind === "caravan") return { sleepingCapacity: source?.sleepingCapacity ?? 4, doorCount: source?.doorCount ?? 1, windowCount: source?.windowCount ?? 4, axleCount: source?.axleCount ?? 2, bedCount: source?.bedCount ?? 2, solarPanelCount: source?.solarPanelCount ?? 2, waterTankCapacity: source?.waterTankCapacity ?? 100 };
  if (kind === "wheelchair") return { wheelDiameter: source?.wheelDiameter ?? 600, seatWidth: source?.seatWidth ?? 450, casterDiameter: source?.casterDiameter ?? 100 };
  if (kind === "hydraulic-seat") return { platformTravel: source?.platformTravel ?? 500, hydraulicStroke: source?.hydraulicStroke ?? 450, loadCapacity: source?.loadCapacity ?? 150 };
  if (kind === "bicycle") return { wheelDiameter: source?.wheelDiameter ?? 700, wheelbase: source?.wheelbase ?? 1050, frameTube: source?.frameTube ?? 35 };
  if (kind === "scooter") return { wheelDiameter: source?.wheelDiameter ?? 250, wheelbase: source?.wheelbase ?? 900, motorPower: source?.motorPower ?? 500 };
  if (kind === "cup") return { cupVolume: source?.cupVolume ?? 350, wallThickness: source?.wallThickness ?? 3 };
  if (kind === "electronics") return { boardThickness: source?.boardThickness ?? 2, pcbLayers: source?.pcbLayers ?? 2, connectorCount: source?.connectorCount ?? 4 };
  return { shaftDiameter: source?.shaftDiameter ?? 24, flangeDiameter: source?.flangeDiameter ?? 90, boltHoleCount: source?.boltHoleCount ?? 4 };
}

function ConceptPreview({kind, dimensions}:{kind:Kind;dimensions:Model["dimensions"]}) {
  return <div className="engineering-preview">
    <div className="engineering-preview-top"><span>CONCEPT VIEW</span><small>SCHEMATIC · NOT TO SCALE</small></div>
    <svg viewBox="0 0 720 390" role="img" aria-label="رسم تخطيطي أولي للمشروع الهندسي">
      <defs><pattern id="enggrid" width="24" height="24" patternUnits="userSpaceOnUse"><path d="M24 0H0V24" fill="none" stroke="#34372f" strokeWidth="1"/></pattern></defs>
      <rect width="720" height="390" fill="url(#enggrid)"/>
      {kind === "wheelchair" ? <g fill="none" stroke="#d4b878" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="220" cy="280" r="83" stroke="#a9aaa0" strokeWidth="9"/><circle cx="220" cy="280" r="8" fill="#d4b878" stroke="none"/>
        <circle cx="500" cy="300" r="35" stroke="#a9aaa0" strokeWidth="8"/><path d="M220 190L390 190L470 280M220 190L220 280M390 190L420 105L520 105M390 190L350 280L220 280M420 105L350 105L330 65M390 190L500 300"/>
        <path d="M390 190L470 190L500 220" stroke="#8d9a83"/><path d="M330 65L520 65" stroke="#d4b878"/>
      </g> : kind === "electronics" ? <g stroke="#d4b878" strokeWidth="3" fill="#25291f">
        <rect x="180" y="75" width="360" height="235" rx="15"/><rect x="300" y="145" width="120" height="90" rx="5" fill="#34392d"/>
        {Array.from({length:8},(_,i)=><g key={i}><rect x={205+i*42} y="95" width="18" height="18" rx="2"/><rect x={205+i*42} y="270" width="18" height="18" rx="2"/></g>)}
        <path d="M300 190H250V145H215M420 190H475V240H510M360 145V115H450" fill="none" stroke="#8eaa7b" strokeWidth="3"/>
      </g> : <g stroke="#d4b878" strokeWidth="4" fill="#25291f">
        <rect x="260" y="110" width="200" height="170" rx="5"/><circle cx="360" cy="195" r="52"/><circle cx="360" cy="195" r="14"/><path d="M360 143V110M360 247V280M308 195H260M412 195H460"/>
      </g>}
      <g fill="#c9c4b3" fontSize="13" fontFamily="Arial,sans-serif"><text x="360" y="355" textAnchor="middle">W: {dimensions.width} mm</text><text x="35" y="190" transform="rotate(-90 35 190)" textAnchor="middle">H: {dimensions.height} mm</text><text x="620" y="355" textAnchor="middle">D: {dimensions.depth} mm</text></g>
    </svg>
  </div>;
}

const AUTOSAVE_NOTE="حفظ تلقائي";
const AUTOSAVE_DELAY_MS=60_000;

const ASSISTANT_SUGGESTIONS = [
  "خلّي العرض 500 والارتفاع 800 مم",
  "زيد 4 ثقوب تثبيت على القاعدة",
  "حطلي محرك V8 كامل بوضع Solid",
  "ارسم غرفة 4×3 متر ومدّد الكهربا",
  "شو أنسب مادة لهالقطعة؟"
];

export default function EngineeringWorkspace() {
  const [projectId,setProjectId]=useState<string | null>(null);const [projectRole,setProjectRole]=useState<"OWNER"|"EDITOR"|"REVIEWER"|"VIEWER">("OWNER");const canEdit=projectRole==="OWNER"||projectRole==="EDITOR";
  const [sections,setSections]=useState<Array<{id:string;name:string;discipline:string;model:Record<string,unknown>;latestVersion:number}>>([]);
  const [selectedSectionId,setSelectedSectionId]=useState<string|null>(null);
  const [newSectionName,setNewSectionName]=useState("");
  const [newSectionDiscipline,setNewSectionDiscipline]=useState<"MECHANICAL"|"ELECTRONICS"|"ARCHITECTURE"|"STRUCTURAL"|"ELECTRICAL"|"PLUMBING"|"CUSTOM">("MECHANICAL");
  const [creatingSection,setCreatingSection]=useState(false);
  // Preserve the historical project-level offline key for the default section.
  // Additional sections receive isolated keys so their drafts never overwrite one another.
  const activeDraftKey=projectId&&selectedSectionId&&sections[0]?.id!==selectedSectionId?projectId+":"+selectedSectionId:projectId;
  const [baseVersion,setBaseVersion]=useState<number | undefined>(undefined);
  const [sectionBaseVersion,setSectionBaseVersion]=useState<number>(0);
  // The model as last loaded or saved: the common ancestor for merging other members' saves.
  const [baseModel,setBaseModel]=useState<Model|null>(null);
  const [sideTab,setSideTab]=useState<"project"|"parts"|"make"|"calc"|"history">("project");
  const [sideOpen,setSideOpen]=useState(true);
  // the settings panel stays the way the user left it
  useEffect(()=>{try{if(localStorage.getItem("blora-side-open")==="0")setSideOpen(false);}catch{/* storage unavailable */}},[]);
  useEffect(()=>{try{localStorage.setItem("blora-side-open",sideOpen?"1":"0");}catch{/* storage unavailable */}},[sideOpen]);
  const [assistantOpen,setAssistantOpen]=useState(false);
  // After loading or merging, the base is taken from the rendered model so that normalisation is not mistaken for an edit.
  const [captureBase,setCaptureBase]=useState(false);
  const [name,setName]=useState("مشروع هندسي جديد");
  const [kind,setKind]=useState<Kind>("mechanical");
  const [dimensions,setDimensions]=useState({width:100,height:100,depth:100});
  const [notes,setNotes]=useState("");
  const [parameters,setParameters]=useState<Model["parameters"]>({shaftDiameter:24,flangeDiameter:90});
  const [customParts,setCustomParts]=useState<CustomPart[]>([]);
  // Draft and Studio are exclusive views of the same project; each member's choice is remembered on this device.
  type EditorMode="draft"|"studio"|"solid"|"dims"|"all";
  const [editorMode,setEditorMode]=useState<EditorMode>("draft");
  useEffect(()=>{const fromUrl=new URLSearchParams(window.location.search).get("mode");let stored:string|null=null;try{stored=window.localStorage.getItem("blora-editor-mode");}catch{}const valid=(m:string|null):m is EditorMode=>m==="studio"||m==="draft"||m==="solid"||m==="dims"||m==="all";const mode=valid(fromUrl)?fromUrl:stored;if(valid(mode))setEditorMode(mode);},[]);
  const calculations=useMemo(()=>engineeringCalculations(kind,dimensions,parameters,customParts),[kind,dimensions,parameters,customParts]);
  const chooseEditorMode=(mode:EditorMode)=>{setEditorMode(mode);try{window.localStorage.setItem("blora-editor-mode",mode);}catch{}const url=new URL(window.location.href);url.searchParams.set("mode",mode);window.history.replaceState(null,"",url.toString());};
  const [electronicsDesign,setElectronicsDesign]=useState<ElectronicsDesign>(emptyElectronicsDesign);
  const [cadShapes,setCadShapes]=useState<CadShape[]>([]);
  const [cadLayers,setCadLayers]=useState(["0","Construction","Dimensions"]);
  const [cadLayerStyles,setCadLayerStyles]=useState<CadLayerStyles>({});
  // block definitions and dimension style of the 2D drawing
  const [cadMeta,setCadMeta]=useState<CadDrawingMeta>({});
  const [cadConstraints,setCadConstraints]=useState<CadConstraint[]>([]);
  const [solids,setSolids]=useState<Solid[]>([]);
  const [draftBoard,setDraftBoard]=useState(false);
  const [cadThickness,setCadThickness]=useState(18);
  const [manufacturingMaterial,setManufacturingMaterial]=useState("Steel");
  const [manufacturingDensity,setManufacturingDensity]=useState(defaultManufacturingOptions.densityKgM3);
  const [manufacturingCostPerKg,setManufacturingCostPerKg]=useState<number|null>(null);
  const [manufacturingWaste,setManufacturingWaste]=useState(defaultManufacturingOptions.wastePercent);
  const [manufacturingKerf,setManufacturingKerf]=useState(defaultManufacturingOptions.kerfMm);
  const [cadBoardRevision,setCadBoardRevision]=useState(0);
  const [newPartName,setNewPartName]=useState("");
  const [newPartQuantity,setNewPartQuantity]=useState(1);
  const [newPartSpecification,setNewPartSpecification]=useState("");
  const [newPartShape,setNewPartShape]=useState<CustomPart["shape"]>("box");
  const [newPartDimensions,setNewPartDimensions]=useState({width:40,height:40,depth:40});
  const [loading,setLoading]=useState(true);
  const [saving,setSaving]=useState(false);
  // Autosave: one minute after the last change, while online, for members who can edit. Stops after a failed
  // autosave (e.g. a version conflict) until the member saves by hand, so it never overwrites silently.
  const [autosave,setAutosave]=useState(true);const [autosaveBlocked,setAutosaveBlocked]=useState(false);const [lastAutosave,setLastAutosave]=useState<Date|null>(null);
  useEffect(()=>{try{setAutosave(localStorage.getItem("blora-autosave")!=="0");}catch{/* storage unavailable */}},[]);
  const toggleAutosave=()=>{setAutosave(value=>{try{localStorage.setItem("blora-autosave",value?"0":"1");}catch{/* storage unavailable */}return !value;});};
  const [studioFocus,setStudioFocus]=useState<string|null>(null);const [draftFocus,setDraftFocus]=useState<string|null>(null);
  const [showDeleteConfirm,setShowDeleteConfirm]=useState(false);
  const [deleteConfirmText,setDeleteConfirmText]=useState("");
  const [deleting,setDeleting]=useState(false);
  const [versions,setVersions]=useState<Array<{id:string;version:number;note:string|null;createdAt:string;model:Model}>>([]);
  const [compareFrom,setCompareFrom]=useState("");
  const [online,setOnline]=useState(true);
  const [pendingOffline,setPendingOffline]=useState(false);
  const [storedDraft,setStoredDraft]=useState<OfflineDraft<Model>|null>(null);
  const [compareTo,setCompareTo]=useState("current");
  const [message,setMessage]=useState("");
  const [error,setError]=useState("");
  const [assistantInput,setAssistantInput]=useState("");
  const [assistantBusy,setAssistantBusy]=useState(false);
  const voiceRecognition=useRef<unknown>(null);
  const voiceRecorder=useRef<VoiceRecording|null>(null);
  const [voiceConverting,setVoiceConverting]=useState(false);
  const voiceText=useRef({base:"",final:""});
  const [assistantListening,setAssistantListening]=useState(false);
  const [assistantImageBusy,setAssistantImageBusy]=useState(false);
  const [referenceDimensionAxis,setReferenceDimensionAxis]=useState<"width"|"height"|"depth"|"diameter">("width");
  const [referenceDimensionMm,setReferenceDimensionMm]=useState("");
  const [assistantVoice,setAssistantVoice]=useState(true);
  const [assistantLanguage,setAssistantLanguage]=useState<"auto"|"ar"|"en"|"tr">("auto");
  const [assistantMessages,setAssistantMessages]=useState<Array<{role:"user"|"assistant";text:string}>>([]);
  const [assistantPreview,setAssistantPreview]=useState<{model:Model;changes:string[];logId?:string;script?:string}|null>(null);
  const [assistantUndoModel,setAssistantUndoModel]=useState<Model|null>(null);
  const [assistantConversationId,setAssistantConversationId]=useState<string|null>(null);
  const model=useMemo<Model>(()=>({schemaVersion:1,domain:"engineering",kind,units:"mm",dimensions,parameters,customParts,...(kind==="electronics"?{electronicsDesign}:{}),cadDrawing:{shapes:cadShapes,layers:cadLayers,...(Object.keys(cadLayerStyles).length?{layerStyles:cadLayerStyles}:{}),...(cadConstraints.length?{constraints:cadConstraints}:{}),...(cadMeta.blocks?.length?{blocks:cadMeta.blocks}:{}),...(cadMeta.dimStyle?{dimStyle:cadMeta.dimStyle}:{}),...(cadMeta.sheet&&!cadMeta.sheets?{sheet:cadMeta.sheet}:{}),...(cadMeta.sheets?{sheets:cadMeta.sheets}:{}),...(cadMeta.xrefs?.length?{xrefs:cadMeta.xrefs}:{}),...(cadMeta.blockInstances?.length?{blockInstances:cadMeta.blockInstances}:{}),...(cadMeta.linetypes?.length?{linetypes:cadMeta.linetypes}:{}),...(cadMeta.hatchPatterns?.length?{hatchPatterns:cadMeta.hatchPatterns}:{})},...(solids.length?{solids}:{}),notes}),[kind,dimensions,parameters,customParts,electronicsDesign,cadShapes,cadLayers,cadLayerStyles,cadConstraints,cadMeta,solids,notes]);
  const effectiveCompareFrom=compareFrom||(versions[1]?String(versions[1].version):versions[0]?String(versions[0].version):"");
  const versionDiff=useMemo(()=>{
    const from=versions.find(v=>String(v.version)===effectiveCompareFrom)?.model;
    const to=compareTo==="current"?model:versions.find(v=>String(v.version)===compareTo)?.model;
    return from&&to?diffVersions(from as unknown as DiffModel,to as unknown as DiffModel):null;
  },[versions,effectiveCompareFrom,compareTo,model]);
  const applyModelState=(next:Model)=>{setKind(next.kind);setDimensions(next.dimensions);setNotes(next.notes||"");setParameters(parametersForKind(next.kind,next.parameters));setCustomParts(normalizeEngineeringCustomParts(next.customParts));setElectronicsDesign(next.electronicsDesign??emptyElectronicsDesign);setCadShapes(Array.isArray(next.cadDrawing?.shapes)?next.cadDrawing.shapes:[]);setCadLayers(Array.isArray(next.cadDrawing?.layers)&&next.cadDrawing.layers.length?next.cadDrawing.layers:["0","Construction","Dimensions"]);setCadLayerStyles(next.cadDrawing?.layerStyles??{});setCadConstraints(next.cadDrawing?.constraints??[]);setCadMeta({...(next.cadDrawing?.blocks?{blocks:next.cadDrawing!.blocks}:{}),...(next.cadDrawing?.dimStyle?{dimStyle:next.cadDrawing!.dimStyle}:{}),...(next.cadDrawing?.sheet?{sheet:next.cadDrawing!.sheet}:{}),...(next.cadDrawing?.sheets?{sheets:next.cadDrawing!.sheets}:{}),...(next.cadDrawing?.xrefs?{xrefs:next.cadDrawing!.xrefs}:{}),...(next.cadDrawing?.linetypes?{linetypes:next.cadDrawing!.linetypes}:{}),...(next.cadDrawing?.hatchPatterns?{hatchPatterns:next.cadDrawing!.hatchPatterns}:{}),...(next.cadDrawing?.blockInstances?{blockInstances:next.cadDrawing!.blockInstances}:{})});setSolids(next.solids??[]);setCadBoardRevision(value=>value+1);};
  // Undo/redo of every change, saved with the project; loading another model is not a step.
  const designHistory=useDesignHistory<Model>({projectId:isLocalProjectId(projectId)?null:projectId,section:selectedSectionId,model,apply:applyModelState,canEdit:canEdit&&!loading});
  const applyEngineeringModel=(next:Model)=>{designHistory.markExternal();applyModelState(next);};
  useEffect(()=>{if(captureBase){setBaseModel(model);setCaptureBase(false);}},[captureBase,model]);
  const hasLocalChanges=!!baseModel&&JSON.stringify(baseModel)!==JSON.stringify(model);
  // Offline: keep unsaved work on this device and upload it when the connection returns.
  const saveRef=useRef<(note?:string)=>Promise<boolean>>(async()=>false);
  const checkedStoredDraft=useRef(false);
  useEffect(()=>{
    const update=()=>setOnline(navigator.onLine);
    update();
    window.addEventListener("online",update);window.addEventListener("offline",update);
    return()=>{window.removeEventListener("online",update);window.removeEventListener("offline",update);};
  },[]);
  useEffect(()=>{
    if(online||!projectId||!hasLocalChanges||!canEdit)return;
    const timer=window.setTimeout(()=>{if(saveOfflineDraft(activeDraftKey||projectId,model,sectionBaseVersion))setPendingOffline(true);},800);
    return()=>window.clearTimeout(timer);
  },[online,projectId,hasLocalChanges,canEdit,model,sectionBaseVersion]);
  useEffect(()=>{
    if(online&&pendingOffline&&!saving)void saveRef.current();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[online,pendingOffline]);
  useEffect(()=>{
    if(loading||!projectId||!baseModel||checkedStoredDraft.current)return;
    checkedStoredDraft.current=true;
    const draftKey=activeDraftKey||projectId;
    void loadOfflineDraftAsync<Model>(draftKey).then(draft=>{
      if(!draft)return;
      if(JSON.stringify(draft.model)===JSON.stringify(baseModel)){clearOfflineDraft(draftKey);return;}
      setStoredDraft(draft);
    });
  },[loading,projectId,baseModel]);
  const restoreStoredDraft=()=>{if(!storedDraft)return;applyEngineeringModel(storedDraft.model);setStoredDraft(null);setPendingOffline(true);setMessage("تم استرجاع التعديلات المحفوظة على هذا الجهاز.");};
  const discardStoredDraft=()=>{if(projectId)clearOfflineDraft(activeDraftKey||projectId);setStoredDraft(null);setPendingOffline(false);};
  /** Brings in the latest saved version; local unsaved edits to other elements are kept (three-way merge). */
  const mergeLatest=async()=>{
    if(!projectId||!selectedSectionId)return;
    const response=await fetch("/api/projects/"+encodeURIComponent(projectId)+"/sections",{credentials:"same-origin",cache:"no-store"});
    const data=await response.json().catch(()=>({}));
    if(!response.ok){setError(data.error||"تعذر تحميل أحدث نسخة.");return;}
    const section=(data.sections||[]).find((item:{id:string})=>item.id===selectedSectionId);
    if(!section){setError("القسم الحالي لم يعد موجوداً.");return;}
    const parsed=engineeringProjectModelSchema.safeParse(section.model);
    if(!parsed.success||typeof section.latestVersion!=="number"){setError("أحدث نسخة من القسم غير صالحة للدمج.");return;}
    const theirs=(parsed.data.units==="inch"?convertEngineeringModelUnits(parsed.data,"mm"):parsed.data) as Model;
    if(!baseModel||!hasLocalChanges){applyEngineeringModel(theirs);setBaseModel(theirs);setCaptureBase(true);setSectionBaseVersion(section.latestVersion);const projectResponse=await fetch("/api/projects/"+encodeURIComponent(projectId),{credentials:"same-origin",cache:"no-store"});const projectData=await projectResponse.json();if(projectResponse.ok&&typeof projectData.project?.latestVersion==="number")setBaseVersion(projectData.project.latestVersion);setMessage("تم تحديث مساحة العمل إلى أحدث نسخة ("+(projectData.project?.latestVersion??section.latestVersion)+").");return;}
    const result=mergeEngineeringModels(baseModel as never,model as never,theirs as never) as {model:Model;conflicts:{kind:string;key:string}[]};
    const checked=engineeringProjectModelSchema.safeParse(result.model);
    if(!checked.success){setError("تعذر دمج التعديلات تلقائياً لأن الناتج غير صالح؛ احفظ نسخة من عملك ثم حمّل أحدث نسخة.");return;}
    applyEngineeringModel(checked.data as Model);setBaseModel(theirs);setSectionBaseVersion(section.latestVersion);const projectResponse=await fetch("/api/projects/"+encodeURIComponent(projectId),{credentials:"same-origin",cache:"no-store"});const projectData=await projectResponse.json();if(projectResponse.ok&&typeof projectData.project?.latestVersion==="number")setBaseVersion(projectData.project.latestVersion);
    setMessage(result.conflicts.length?"تم الدمج مع النسخة "+section.latestVersion+". "+result.conflicts.length+" عنصر عدّله عضو آخر وعدّلته أنت أيضاً، فاعتُمدت نسخته: "+result.conflicts.map(item=>item.key).slice(0,8).join("، ")+". احفظ لتثبيت الدمج.":"تم دمج تعديلاتك مع النسخة "+section.latestVersion+" بدون تعارض. احفظ لتثبيت الدمج.");
  };
  const handleCadDrawingChange=useCallback((shapes:CadShape[],layers:string[],layerStyles:CadLayerStyles,constraints:CadConstraint[],meta:CadDrawingMeta={})=>{setCadMeta(previous=>JSON.stringify(previous)===JSON.stringify(meta)?previous:meta);setCadShapes(shapes);setCadLayers(layers);setCadLayerStyles(layerStyles);setCadConstraints(previous=>JSON.stringify(previous)===JSON.stringify(constraints)?previous:constraints);},[]);
  const parts=useMemo(()=>buildEngineeringPartsList(model),[model]);
  const assembly=useMemo(()=>buildEngineeringAssemblySummary(model),[model]);
  const mechanicalHolePattern=useMemo(()=>calculateMechanicalHolePattern(parameters.shaftDiameter ?? 24,parameters.flangeDiameter ?? 90),[parameters.shaftDiameter,parameters.flangeDiameter]);
  const modelValidation=useMemo(()=>engineeringProjectModelSchema.safeParse(model),[model]);
  useEffect(()=>{
    if(!autosave||autosaveBlocked||!online||saving||!projectId||!hasLocalChanges||!canEdit||!modelValidation.success||storedDraft)return;
    const timer=window.setTimeout(()=>{void saveRef.current(AUTOSAVE_NOTE);},AUTOSAVE_DELAY_MS);
    return()=>window.clearTimeout(timer);
  },[autosave,autosaveBlocked,online,saving,projectId,hasLocalChanges,canEdit,modelValidation.success,storedDraft,model]);
  const assemblyGroups=useMemo(()=>buildEngineeringAssemblyGroups(kind,parts),[kind,parts]);
  const assemblyTree=useMemo(()=>buildEngineeringAssemblyTree(kind,parts),[kind,parts]);
  const assemblyTreeIssues=useMemo(()=>validateEngineeringAssemblyTree(assemblyTree),[assemblyTree]);
  const placementIntersections=useMemo(()=>findPotentialPartIntersections(customParts),[customParts]);
  const manufacturingOptions=useMemo(()=>({
    materialName:manufacturingMaterial.trim()||"Unspecified material",
    densityKgM3:manufacturingDensity,
    costPerKg:manufacturingCostPerKg,
    wastePercent:manufacturingWaste,
    kerfMm:manufacturingKerf
  }),[manufacturingMaterial,manufacturingDensity,manufacturingCostPerKg,manufacturingWaste,manufacturingKerf]);
  const manufacturingCutList=useMemo(()=>buildManufacturingCutList(model,manufacturingOptions),[model,manufacturingOptions]);
  const manufacturingSummary=useMemo(()=>buildManufacturingSummary(manufacturingCutList,manufacturingOptions),[manufacturingCutList,manufacturingOptions]);

  useEffect(()=>{
    const id = new URLSearchParams(window.location.search).get("project");
    setProjectId(id);
    if(!id){setError("رابط المشروع غير مكتمل.");setLoading(false);return;}
    if(isLocalProjectId(id)){
      // started without internet: lives on this device until it can be created on the server
      const local=loadLocalProject(id);
      if(!local){setError("هالمشروع ما عاد موجود على هالجهاز.");setLoading(false);return;}
      void loadOfflineDraftAsync<Model>(id).then(draft=>{
        const start=engineeringProjectModelSchema.safeParse(local.model);
        const latest=engineeringProjectModelSchema.safeParse(draft?.model??local.model);
        setName(local.name);setProjectRole("OWNER");
        setSections([{id:"local",name:"الرئيسي",discipline:"MECHANICAL",model:local.model,latestVersion:0}]);setSelectedSectionId("local");
        if(start.success){applyEngineeringModel((latest.success?latest.data:start.data) as Model);setBaseModel(start.data as Model);}
        checkedStoredDraft.current=true;setPendingOffline(true);
        setMessage("مشروع جديد محفوظ على هالجهاز — بيترفع للسيرفر لحاله أول ما يرجع الإنترنت.");
        setLoading(false);
      });
      return;
    }
    (async()=>{
      const response=await fetch("/api/projects/"+encodeURIComponent(id),{credentials:"same-origin",cache:"no-store"});
      const data=await response.json();if(!response.ok)throw new Error(data.error||"تعذر تحميل المشروع.");
      const p=data.project;
      if(p.role==="EDITOR"||p.role==="REVIEWER"||p.role==="VIEWER"||p.role==="OWNER")setProjectRole(p.role);
      setName(p.name);if(typeof p.latestVersion==="number")setBaseVersion(p.latestVersion);
      const sectionResponse=await fetch("/api/projects/"+encodeURIComponent(id)+"/sections",{credentials:"same-origin",cache:"no-store"});
      const sectionData=await sectionResponse.json();if(!sectionResponse.ok)throw new Error(sectionData.error||"تعذر تحميل أقسام المشروع.");
      const available=Array.isArray(sectionData.sections)?sectionData.sections:[];
      if(!available.length)throw new Error("لا يحتوي المشروع على أقسام هندسية. حدّث الصفحة أو تواصل مع الدعم.");
      setSections(available);
      const preferred=available.find((section:{discipline:string})=>["MECHANICAL","ELECTRONICS","ARCHITECTURE","STRUCTURAL","ELECTRICAL","PLUMBING","CUSTOM"].includes(section.discipline));
      if(!preferred)throw new Error("هذا المشروع لا يحتوي قسماً متوافقاً مع محرر الهندسة الميكانيكية الحالي.");
      setSelectedSectionId(preferred.id);
      const rawModel=preferred.model as Record<string,unknown>;
      if(rawModel?.domain==="engineering"){
        const parsed=engineeringProjectModelSchema.safeParse(rawModel);
        if(!parsed.success)throw new Error("بيانات النموذج الهندسي غير صالحة؛ لم يتم تغيير وحداته أو أبعاده.");
        const source=parsed.data;const normalized=source.units==="inch"?convertEngineeringModelUnits(source,"mm"):source;
        if(source.units==="inch")setMessage("تم تحويل النموذج المحفوظ بالإنش إلى المليمتر عند تحميله. احفظ القسم لتثبيت النسخة المحوّلة.");
        applyEngineeringModel(normalized as Model);setBaseModel(normalized as Model);setCaptureBase(true);
      } else if(p.category==="wheelchair"){setKind("wheelchair");setParameters(parametersForKind("wheelchair"));setDimensions({width:650,height:950,depth:1050});}
      else if(p.category==="electronics"){setKind("electronics");setParameters(parametersForKind("electronics"));setDimensions({width:100,height:2,depth:80});}
      const latest=typeof preferred.latestVersion==="number"?preferred.latestVersion:0;
      setSectionBaseVersion(latest);
      const historyResponse=await fetch("/api/projects/"+encodeURIComponent(id)+"/sections/"+encodeURIComponent(preferred.id)+"/versions",{credentials:"same-origin",cache:"no-store"});
      const history=await historyResponse.json();if(historyResponse.ok)setVersions(history.versions||[]);
    })().catch(e=>setError(e instanceof Error?e.message:"تعذر تحميل المشروع.")).finally(()=>setLoading(false));
  },[]);

  async function createEngineeringSection(event:React.FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(!projectId||!canEdit||creatingSection||!newSectionName.trim())return;
    setCreatingSection(true);setError("");setMessage("");
    try{
      const response=await fetch("/api/projects/"+encodeURIComponent(projectId)+"/sections",{method:"POST",...(await jsonRequestBody({name:newSectionName.trim(),discipline:newSectionDiscipline,model})),credentials:"same-origin"});
      const data=await response.json();if(!response.ok)throw new Error(data.error||"تعذر إنشاء القسم.");
      const section=data.section as {id:string;name:string;discipline:string;model:Record<string,unknown>;latestVersion:number};
      setSections(current=>[...current,section]);setSelectedSectionId(section.id);setNewSectionName("");
      setSectionBaseVersion(0);setBaseModel(model);setVersions([]);setMessage("تم إنشاء القسم الهندسي المستقل. احفظه بعد إجراء التعديلات.");
    }catch(error){setError(error instanceof Error?error.message:"تعذر إنشاء القسم.");}
    finally{setCreatingSection(false);}
  }

  saveRef.current=save;
  /** Creates a project started offline on the server, with everything drawn since, then opens it there. */
  async function uploadLocalProject(localId:string):Promise<boolean>{
    const keepHere=()=>{saveOfflineDraft(localId,model);setPendingOffline(true);setMessage("ما في إنترنت. المشروع محفوظ على هالجهاز وبيترفع لحاله لما يرجع الاتصال.");return false;};
    if(typeof navigator!=="undefined"&&!navigator.onLine)return keepHere();
    setSaving(true);setError("");
    try{
      const local=loadLocalProject(localId);
      const response=await fetch("/api/projects",{method:"POST",...(await jsonRequestBody({name:name.trim()||local?.name||"مشروع جديد",category:local?.category??"custom-product",model})),credentials:"same-origin"});
      const data=await response.json();
      if(!response.ok)throw new Error(data.error||"تعذر رفع المشروع.");
      removeLocalProject(localId);clearOfflineDraft(localId);
      window.location.replace("/engineering/workspace?project="+encodeURIComponent(data.project.id));
      return true;
    }catch(e){
      if(isNetworkFailure(e))return keepHere();
      setError(e instanceof Error?e.message:"تعذر رفع المشروع.");return false;
    }finally{setSaving(false);}
  }
  async function save(note="حفظ التصميم الهندسي"):Promise<boolean>{
    if(!projectId)return false;
    if(!modelValidation.success){setError("راجع أبعاد المكوّنات وقيم المشروع قبل الحفظ.");return false;}
    if(isLocalProjectId(projectId))return uploadLocalProject(projectId);
    setSaving(true);setMessage("");setError("");
    try{
      const r=await fetch("/api/projects/"+encodeURIComponent(projectId),{method:"PATCH",headers:{"Content-Type":"application/json"},credentials:"same-origin",body:JSON.stringify({name})});
      const data=await r.json();
      if(!r.ok)throw new Error(data.error||"تعذر حفظ اسم المشروع.");
      if(!selectedSectionId)throw new Error("اختر قسماً هندسياً قبل الحفظ.");
      const v=await fetch("/api/projects/"+encodeURIComponent(projectId)+"/sections/"+encodeURIComponent(selectedSectionId)+"/versions",{method:"POST",...(await jsonRequestBody({model,note,baseVersion:sectionBaseVersion})),credentials:"same-origin"});
      const saved=await v.json();
      if(!v.ok)throw new Error(saved.error||"تعذر حفظ نسخة القسم.");
      setSectionBaseVersion(saved.version.version);
      if(typeof saved.projectVersion?.version==="number")setBaseVersion(saved.projectVersion.version);
      setBaseModel(model);
      const list=await fetch("/api/projects/"+encodeURIComponent(projectId)+"/sections/"+encodeURIComponent(selectedSectionId)+"/versions",{credentials:"same-origin",cache:"no-store"});
      if(list.ok){const history=await list.json();setVersions(history.versions||[]);}
      clearOfflineDraft(activeDraftKey||projectId);setPendingOffline(false);setStoredDraft(null);
      setAutosaveBlocked(false);
      if(note===AUTOSAVE_NOTE)setLastAutosave(new Date());else setMessage("تم حفظ التصميم ونسخة من سجل التعديلات.");
      return true;
    }catch(e){
      if(isNetworkFailure(e)&&saveOfflineDraft(activeDraftKey||projectId,model,sectionBaseVersion)){
        setPendingOffline(true);
        setMessage("لا يوجد اتصال بالإنترنت. حُفظ التصميم على هذا الجهاز وسيُرفع تلقائياً عند عودة الاتصال.");
        return false;
      }
      if(note===AUTOSAVE_NOTE)setAutosaveBlocked(true);
      setError(e instanceof Error?e.message:"حدث خطأ أثناء الحفظ.");return false;
    }
    finally{setSaving(false);}
  }

  async function analyzeEngineeringImage(event: React.ChangeEvent<HTMLInputElement>) {
    const file=event.target.files?.[0];event.target.value="";if(!file)return;
    if(!["image/jpeg","image/png","image/webp"].includes(file.type)||file.size>5*1024*1024){setAssistantMessages(items=>[...items,{role:"assistant",text:"اختر صورة JPG أو PNG أو WebP لا يتجاوز حجمها 5 ميغابايت."}]);return;}
    setAssistantImageBusy(true);
    try {
      const imageData=await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>{const value=typeof reader.result==="string"?reader.result:"";const comma=value.indexOf(",");if(comma<0)reject(new Error("تعذر قراءة الصورة."));else resolve(value.slice(comma+1));};reader.onerror=()=>reject(new Error("تعذر قراءة ملف الصورة."));reader.readAsDataURL(file);});
      const response=await fetch("/api/assistant/image",{method:"POST",headers:{"Content-Type":"application/json"},credentials:"same-origin",body:JSON.stringify({imageData,mimeType:file.type,language:assistantLanguage,prompt:"Analyze this engineering product image and identify visible components and approximate dimensions. Current product category: "+kind,referenceDimension:referenceDimensionMm.trim()?{axis:referenceDimensionAxis,millimeters:Number(referenceDimensionMm)}:undefined})});
      const data=await response.json();if(!response.ok)throw new Error(data.error||"تعذر تحليل الصورة.");
      const a=data.analysis;const report=[a.summary,"المنتج الظاهر: "+a.detected_product,"المكونات: "+(a.visible_components||[]).join("، "),"الأبعاد التقريبية: "+(a.approximate_dimensions||[]).map((x:{axis:string;estimate:string;confidence:string})=>x.axis+": "+x.estimate+" ("+x.confidence+")").join("؛ "),"الخامات: "+(a.materials_and_finishes||[]).join("، "),"المعلومات المطلوبة: "+(a.missing_information||[]).join("، "),data.notice].filter(Boolean).join("\n");
      setAssistantMessages(items=>[...items,{role:"assistant",text:report}]);
    }catch(e){setAssistantMessages(items=>[...items,{role:"assistant",text:e instanceof Error?e.message:"تعذر تحليل الصورة."}]);}
    finally{setAssistantImageBusy(false);}
  }

  function startEngineeringVoiceInput() {
    type Alternative = { transcript: string };
    type RecognitionResult = { 0: Alternative; isFinal: boolean };
    type RecognitionEvent = { resultIndex: number; results: ArrayLike<RecognitionResult> };
    type Recognition = { lang: string; continuous: boolean; interimResults: boolean; onresult: ((event: RecognitionEvent) => void) | null; onend: (() => void) | null; onerror: ((event: { error?: string }) => void) | null; start: () => void; stop: () => void };
    type RecognitionConstructor = new () => Recognition;
    const browserWindow = window as Window & { SpeechRecognition?: RecognitionConstructor; webkitSpeechRecognition?: RecognitionConstructor };
    const RecognitionApi = browserWindow.SpeechRecognition || browserWindow.webkitSpeechRecognition;
    if(assistantListening||voiceConverting)return;
    if(!RecognitionApi||needsRecorderVoice()){startRecorderVoice();return;}
    if("speechSynthesis" in window)window.speechSynthesis.cancel();
    // Keeps listening (restarting after pauses) until the user presses OK or Stop, like a voice conversation.
    const base=assistantInput.trim();
    voiceText.current={base,final:""};
    const recognition=new RecognitionApi();
    recognition.lang=assistantLanguage==="auto"?(navigator.language?.startsWith("tr")?"tr-TR":navigator.language?.startsWith("en")?"en-US":"ar-SA"):assistantLanguage==="ar"?"ar-SA":assistantLanguage==="tr"?"tr-TR":"en-US";
    recognition.continuous=true;
    recognition.interimResults=true;
    recognition.onresult=event=>{
      let interim="";
      for(let i=event.resultIndex;i<event.results.length;i++){const r=event.results[i];if(r.isFinal)voiceText.current.final+=(voiceText.current.final?" ":"")+r[0].transcript.trim();else interim+=r[0].transcript;}
      setAssistantInput([voiceText.current.base,voiceText.current.final,interim.trim()].filter(Boolean).join(" "));
    };
    recognition.onerror=event=>{if(event.error==="network"||event.error==="service-not-allowed"&&canRecordVoice()){voiceRecognition.current=null;recognition.stop();setAssistantListening(false);startRecorderVoice();return;}if(event.error==="not-allowed"||event.error==="service-not-allowed"){voiceRecognition.current=null;setAssistantListening(false);setAssistantMessages(items=>[...items,{role:"assistant",text:"اسمح للموقع باستخدام الميكروفون من إعدادات المتصفح."}]);}};
    recognition.onend=()=>{if(voiceRecognition.current===recognition){try{recognition.start();}catch{voiceRecognition.current=null;setAssistantListening(false);}}};
    voiceRecognition.current=recognition;
    setAssistantListening(true);
    recognition.start();
  }

  /** Voice input by recording and server transcription (the Windows app and browsers without speech recognition). */
  function startRecorderVoice(){
    if(!canRecordVoice()){setAssistantMessages(items=>[...items,{role:"assistant",text:"الإدخال الصوتي غير مدعوم هون. اكتب طلبك."}]);return;}
    if("speechSynthesis" in window)window.speechSynthesis.cancel();
    void startVoiceRecording(assistantLanguage,()=>stopEngineeringVoiceInput(true)).then(rec=>{voiceRecorder.current=rec;setAssistantListening(true);})
      .catch(()=>setAssistantMessages(items=>[...items,{role:"assistant",text:"اسمح للبرنامج باستخدام الميكروفون (إعدادات ويندوز ← الخصوصية ← الميكروفون)."}]));
  }
  function stopEngineeringVoiceInput(send: boolean) {
    const rec=voiceRecorder.current;
    if(rec){
      voiceRecorder.current=null;setAssistantListening(false);
      if(!send){rec.cancel();return;}
      setVoiceConverting(true);
      void rec.stop().then(text=>{const full=[assistantInput.trim(),text].filter(Boolean).join(" ");if(!text){setAssistantMessages(items=>[...items,{role:"assistant",text:"ما سمعت شي، جرّب احكي مرة تانية."}]);return;}setAssistantInput(full);void sendEngineeringPrompt(full);})
        .catch(e=>setAssistantMessages(items=>[...items,{role:"assistant",text:e instanceof Error?e.message:"تعذر تحويل الصوت لكتابة."}])).finally(()=>setVoiceConverting(false));
      return;
    }
    const recognition=voiceRecognition.current as { stop: () => void } | null;
    voiceRecognition.current=null;
    recognition?.stop();
    setAssistantListening(false);
    if(send){const text=[voiceText.current.base,voiceText.current.final].filter(Boolean).join(" ").trim()||assistantInput.trim();setAssistantInput(text);void sendEngineeringPrompt(text);}
  }

  // A project started from a description ("?ask=…") opens the assistant and sends the description once.
  const askedFromUrl=useRef(false);
  useEffect(()=>{
    if(askedFromUrl.current||loading||error||!projectId||!canEdit||!modelValidation.success)return;
    const ask=new URLSearchParams(window.location.search).get("ask");
    if(!ask?.trim())return;
    askedFromUrl.current=true;
    const url=new URL(window.location.href);url.searchParams.delete("ask");window.history.replaceState(null,"",url);
    setAssistantOpen(true);
    void sendEngineeringPrompt(ask.slice(0,2000));
  },[loading,error,projectId,canEdit,modelValidation.success]); // eslint-disable-line react-hooks/exhaustive-deps

  async function sendEngineeringAssistant(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(assistantListening){stopEngineeringVoiceInput(true);return;}
    await sendEngineeringPrompt(assistantInput);
  }

  async function sendEngineeringPrompt(text: string) {
    const prompt=text.trim();
    if(!prompt||assistantBusy||!modelValidation.success||!canEdit)return;
    setAssistantInput("");
    setAssistantMessages(items=>[...items,{role:"user",text:prompt}]);
    setAssistantBusy(true);
    try {
      const response=await fetch("/api/assistant/engineering",{method:"POST",headers:{"Content-Type":"application/json"},credentials:"same-origin",body:JSON.stringify({message:prompt,model,language:assistantLanguage,projectId:projectId??undefined,sectionId:selectedSectionId??undefined})});
      const data=await response.json();
      if(!response.ok)throw new Error(data.error||"تعذر الاتصال بالمساعد الهندسي.");
      let logId: string | undefined;
      if(assistantConversationId){try{const logged=await fetch("/api/assistant/conversations/"+encodeURIComponent(assistantConversationId)+"/record",{method:"POST",headers:{"Content-Type":"application/json"},credentials:"same-origin",body:JSON.stringify({requestText:prompt,reply:data.reply||"تم تحليل الطلب.",commands:data.commands??[],changes:Array.isArray(data.changes)?data.changes:[]})});const loggedData=await logged.json();if(logged.ok)logId=loggedData.commandLog?.id;}catch{/* preserve the assistant response if audit storage is temporarily unavailable */}}
      if(data.model&&data.applied)setAssistantPreview({model:data.model as Model,changes:Array.isArray(data.changes)?data.changes:[],logId,...(typeof data.script==="string"&&data.script?{script:data.script}:{})});
      const report=[data.reply,...(data.changes?.length?["التغييرات:",...data.changes]:[]),data.applied?"راجع المعاينة واضغط تطبيق التعديلات لاعتمادها.":"لم يتم تغيير النموذج."].join("\n");
      setAssistantMessages(items=>[...items,{role:"assistant",text:report}]);
      if(assistantVoice&&data.reply&&"speechSynthesis" in window){window.speechSynthesis.cancel();const utterance=new SpeechSynthesisUtterance(data.reply);utterance.lang=assistantSpeechLocale(assistantLanguage,prompt);window.speechSynthesis.speak(utterance);}
    }catch(e){setAssistantMessages(items=>[...items,{role:"assistant",text:e instanceof Error?e.message:"حدث خطأ أثناء تنفيذ الطلب."}]);}
    finally{setAssistantBusy(false);}
  }

  function applyEngineeringAssistantPreview(){
    if(!assistantPreview)return;
    const next=assistantPreview.model;
    setAssistantUndoModel(model);
    if(assistantPreview.logId&&assistantConversationId)void fetch("/api/assistant/conversations/"+encodeURIComponent(assistantConversationId)+"/record",{method:"PATCH",headers:{"Content-Type":"application/json"},credentials:"same-origin",body:JSON.stringify({logId:assistantPreview.logId,status:"APPLIED"})});
    setDimensions(next.dimensions);setParameters(next.parameters);setCustomParts(normalizeEngineeringCustomParts(next.customParts));setSolids(next.solids??[]);
    if(next.cadDrawing){setCadShapes(Array.isArray(next.cadDrawing.shapes)?next.cadDrawing.shapes:[]);setCadLayers(Array.isArray(next.cadDrawing.layers)&&next.cadDrawing.layers.length?next.cadDrawing.layers:["0","Construction","Dimensions"]);setCadLayerStyles(next.cadDrawing.layerStyles??{});setCadConstraints(next.cadDrawing.constraints??[]);setCadMeta({...(next.cadDrawing.blocks?{blocks:next.cadDrawing.blocks}:{}),...(next.cadDrawing.dimStyle?{dimStyle:next.cadDrawing.dimStyle}:{}),...(next.cadDrawing.sheet?{sheet:next.cadDrawing.sheet}:{}),...(next.cadDrawing.sheets?{sheets:next.cadDrawing.sheets}:{}),...(next.cadDrawing.xrefs?{xrefs:next.cadDrawing.xrefs}:{}),...(next.cadDrawing.linetypes?{linetypes:next.cadDrawing.linetypes}:{}),...(next.cadDrawing.hatchPatterns?{hatchPatterns:next.cadDrawing.hatchPatterns}:{}),...(next.cadDrawing.blockInstances?{blockInstances:next.cadDrawing.blockInstances}:{})});setCadBoardRevision(value=>value+1);}
    setAssistantPreview(null);
    setMessage("تم تطبيق المعاينة على مساحة العمل. احفظ المشروع لتثبيتها.");
  }

  function undoEngineeringAssistantChange(){
    if(!assistantUndoModel)return;
    const previous=assistantUndoModel;
    setDimensions(previous.dimensions);setParameters(previous.parameters);setCustomParts(normalizeEngineeringCustomParts(previous.customParts));setSolids(previous.solids??[]);
    if(previous.cadDrawing){setCadShapes(previous.cadDrawing.shapes);setCadLayers(previous.cadDrawing.layers);setCadLayerStyles(previous.cadDrawing.layerStyles??{});setCadConstraints(previous.cadDrawing.constraints??[]);setCadMeta({...(previous.cadDrawing.blocks?{blocks:previous.cadDrawing.blocks}:{}),...(previous.cadDrawing.dimStyle?{dimStyle:previous.cadDrawing.dimStyle}:{}),...(previous.cadDrawing.sheet?{sheet:previous.cadDrawing.sheet}:{}),...(previous.cadDrawing.sheets?{sheets:previous.cadDrawing.sheets}:{}),...(previous.cadDrawing.xrefs?{xrefs:previous.cadDrawing.xrefs}:{}),...(previous.cadDrawing.linetypes?{linetypes:previous.cadDrawing.linetypes}:{}),...(previous.cadDrawing.hatchPatterns?{hatchPatterns:previous.cadDrawing.hatchPatterns}:{}),...(previous.cadDrawing.blockInstances?{blockInstances:previous.cadDrawing.blockInstances}:{})});setCadBoardRevision(value=>value+1);}
    else {setCadShapes([]);setCadLayers(["0","Construction","Dimensions"]);setCadLayerStyles({});setCadConstraints([]);setCadMeta({});setCadBoardRevision(value=>value+1);}
    setAssistantUndoModel(null);
    setMessage("تم التراجع عن آخر تعديل للمساعد.");
  }

  // The assistant's AutoCAD script, as a file that AutoCAD (or BLORA's script panel) can run again.
  function downloadAssistantScript(script:string){const url=URL.createObjectURL(new Blob([script.replace(/\r?\n/g,"\r\n")+"\r\n"],{type:"text/plain"}));const link=document.createElement("a");link.href=url;link.download=(name.trim()||"drawing").replace(/[^\p{L}\p{N} _-]+/gu,"").slice(0,60)+".scr";link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}

  function cancelEngineeringAssistantPreview(){if(assistantPreview?.logId&&assistantConversationId)void fetch("/api/assistant/conversations/"+encodeURIComponent(assistantConversationId)+"/record",{method:"PATCH",headers:{"Content-Type":"application/json"},credentials:"same-origin",body:JSON.stringify({logId:assistantPreview.logId,status:"CANCELLED"})});setAssistantPreview(null);}

  async function deleteProject(){
    if(!projectId||deleteConfirmText.trim()!==name.trim()||deleting)return;
    setDeleting(true);setError("");setMessage("");
    try{
      const response=await fetch("/api/projects/"+encodeURIComponent(projectId),{method:"DELETE",credentials:"same-origin"});
      const data=await response.json().catch(()=>({}));
      if(!response.ok)throw new Error(data.error||"تعذر حذف المشروع.");
      window.location.assign("/engineering");
    }catch(e){setError(e instanceof Error?e.message:"حدث خطأ أثناء حذف المشروع.");setDeleting(false);}
  }

  function exportSpecification(){
    const payload={application:"BELORA",project:name,discipline:kind,units:"mm",exportedAt:new Date().toISOString(),model};
    const blob=new Blob([JSON.stringify(payload,null,2)],{type:"application/json"});
    const url=URL.createObjectURL(blob);
    const link=document.createElement("a");
    link.href=url;
    link.download=(name.trim()||"belora-engineering").replace(/[^a-zA-Z0-9-_\\u0600-\\u06FF]+/g,"-")+".json";
    link.click();
    URL.revokeObjectURL(url);
  }

  function exportPartsList(){
    const csv=engineeringPartsCsv(parts);
    const blob=new Blob([csv],{type:"text/csv;charset=utf-8"});
    const url=URL.createObjectURL(blob);
    const link=document.createElement("a");
    link.href=url;
    link.download=(name.trim()||"belora-parts").replace(/[^a-zA-Z0-9-_\\u0600-\\u06FF]+/g,"-")+"-parts.csv";
    link.click();
    window.setTimeout(()=>URL.revokeObjectURL(url),1000);
  }

  function exportAssemblySummary(){
    const csv=engineeringAssemblyCsv(assembly);
    const blob=new Blob([csv],{type:"text/csv;charset=utf-8"});
    const url=URL.createObjectURL(blob);
    const link=document.createElement("a");
    link.href=url;
    link.download=(name.trim()||"belora-assembly").replace(/[^a-zA-Z0-9-_\\u0600-\\u06FF]+/g,"-")+"-assembly.csv";
    link.click();
    window.setTimeout(()=>URL.revokeObjectURL(url),1000);
  }

  function exportAssemblyParts(){
    const csv=engineeringAssemblyPartsCsv(model);
    const blob=new Blob([csv],{type:"text/csv;charset=utf-8"});
    const url=URL.createObjectURL(blob);
    const link=document.createElement("a");
    link.href=url;
    link.download=(name.trim()||"belora-assembly").replace(/[^a-zA-Z0-9-_\\u0600-\\u06FF]+/g,"-")+"-assembly-components.csv";
    link.click();
    window.setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  async function exportEngineeringDxf(){
    if(!projectId)return;
    setError("");setMessage("");
    try{
      if(!await save())return;
      const response=await fetch("/api/projects/"+encodeURIComponent(projectId)+"/export/engineering-dxf",{credentials:"same-origin",cache:"no-store"});
      if(!response.ok){const data=await response.json().catch(()=>({}));throw new Error(data.error||"تعذر تصدير الرسم الهندسي.");}
      const blob=await response.blob();
      const url=URL.createObjectURL(blob);
      const link=document.createElement("a");
      link.href=url;
      link.download=(name.trim()||"belora-engineering").replace(/[^a-zA-Z0-9-_\\u0600-\\u06FF]+/g,"-")+"-concept.dxf";
      link.click();
      window.setTimeout(()=>URL.revokeObjectURL(url),1000);
      setMessage("تم تصدير رسم DXF التصوري. يجب مراجعته هندسياً قبل أي استخدام.");
    }catch(e){setError(e instanceof Error?e.message:"تعذر تصدير DXF.");}
  }

  async function exportEngineeringPdf(){
    if(!projectId)return;
    setError("");setMessage("");
    try{
      if(!await save())return;
      const response=await fetch("/api/projects/"+encodeURIComponent(projectId)+"/export/engineering-pdf",{credentials:"same-origin",cache:"no-store"});
      if(!response.ok){const data=await response.json().catch(()=>({}));throw new Error(data.error||"تعذر تصدير ملف PDF.");}
      const blob=await response.blob();
      const url=URL.createObjectURL(blob);
      const link=document.createElement("a");
      link.href=url;
      link.download=(name.trim()||"belora-engineering").replace(/[^a-zA-Z0-9-_\\u0600-\\u06FF]+/g,"-")+"-concept.pdf";
      link.click();
      window.setTimeout(()=>URL.revokeObjectURL(url),1000);
      setMessage("تم تصدير ورقة هندسية PDF للمواصفات المحفوظة. الملف تصوري وغير معتمد للتصنيع.");
    }catch(e){setError(e instanceof Error?e.message:"تعذر تصدير PDF.");}
  }

  function downloadManufacturingCsv(filename:string,csv:string){
    const blob=new Blob([csv],{type:"text/csv;charset=utf-8"});
    const url=URL.createObjectURL(blob);
    const link=document.createElement("a");
    link.href=url;
    link.download=(name.trim()||"belora-manufacturing").replace(/[^a-zA-Z0-9-_\\u0600-\\u06FF]+/g,"-")+"-"+filename+".csv";
    link.click();
    window.setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  async function exportManufacturingFile(format:"pdf"|"dxf"){
    if(!projectId)return;
    setError("");setMessage("");
    try{
      if(!await save())return;
      const response=await fetch("/api/projects/"+encodeURIComponent(projectId)+"/export/manufacturing-"+format,{
        method:"POST",headers:{"Content-Type":"application/json"},credentials:"same-origin",cache:"no-store",
        body:JSON.stringify({options:manufacturingOptions})
      });
      if(!response.ok){const data=await response.json().catch(()=>({}));throw new Error(data.error||"تعذر تصدير ملف التصنيع.");}
      const blob=await response.blob();
      const url=URL.createObjectURL(blob);
      const link=document.createElement("a");
      link.href=url;
      link.download=(name.trim()||"belora-manufacturing").replace(/[^a-zA-Z0-9-_\\u0600-\\u06FF]+/g,"-")+(format==="pdf"?"-manufacturing.pdf":"-cut-profiles.dxf");
      link.click();
      window.setTimeout(()=>URL.revokeObjectURL(url),1000);
      setMessage(format==="pdf"?"تم إنشاء ملف التصنيع PDF. راجع البنود غير المكتملة قبل الإنتاج.":"تم إنشاء مخطط القص DXF الاسمي. لا يتضمن تعويض مسار أداة أو ترتيب قص محسّناً.");
    }catch(e){setError(e instanceof Error?e.message:"تعذر تصدير ملف التصنيع.");}
  }

  function restoreVersion(version:Model){
    if(version.kind!==kind)return;
    setDimensions({...version.dimensions});
    setNotes(version.notes);setParameters(parametersForKind(version.kind,version.parameters));setCustomParts(normalizeEngineeringCustomParts(version.customParts));setElectronicsDesign(version.electronicsDesign??emptyElectronicsDesign);setCadShapes(version.cadDrawing?.shapes??[]);setCadLayers(version.cadDrawing?.layers?.length?version.cadDrawing.layers:["0","Construction","Dimensions"]);setCadLayerStyles(version.cadDrawing?.layerStyles??{});setCadConstraints(version.cadDrawing?.constraints??[]);setCadMeta({...(version.cadDrawing?.blocks?{blocks:version.cadDrawing!.blocks}:{}),...(version.cadDrawing?.dimStyle?{dimStyle:version.cadDrawing!.dimStyle}:{}),...(version.cadDrawing?.sheet?{sheet:version.cadDrawing!.sheet}:{}),...(version.cadDrawing?.sheets?{sheets:version.cadDrawing!.sheets}:{}),...(version.cadDrawing?.xrefs?{xrefs:version.cadDrawing!.xrefs}:{}),...(version.cadDrawing?.linetypes?{linetypes:version.cadDrawing!.linetypes}:{}),...(version.cadDrawing?.hatchPatterns?{hatchPatterns:version.cadDrawing!.hatchPatterns}:{}),...(version.cadDrawing?.blockInstances?{blockInstances:version.cadDrawing!.blockInstances}:{})});setSolids(version.solids??[]);setCadBoardRevision(value=>value+1);
    setMessage("تم استرجاع النسخة في المحرر. اضغط حفظ لتثبيتها.");
  }

  return <main className="engineering-shell engineering-app">
    <header className="engineering-header"><Link href="/engineering" className="engineering-brand"><span className="brand-mark-logo"><img className="brand-logo" src="/brand/blora-cad-logo-64.png" alt="" width={32} height={32}/></span><b>BLORA CAD</b><small>ENGINEERING STUDIO</small></Link><Link href="/" className="engineering-back"><ArrowRight size={16}/> مساحة العمل</Link></header>
    <section className="engineering-work-head"><div className="engineering-work-title"><h1>{titles[kind]}</h1>{sections.length>0&&<label className="engineering-section-picker">القسم الهندسي<select aria-label="القسم الهندسي الحالي" value={selectedSectionId??""} onChange={async event=>{const nextId=event.target.value;const next=sections.find(section=>section.id===nextId);if(!next)return;setLoading(true);setError("");try{const parsed=engineeringProjectModelSchema.safeParse(next.model);if(!parsed.success)throw new Error("بيانات هذا القسم ليست نموذجاً هندسياً متوافقاً مع محرر الهندسة الحالي.");applyEngineeringModel(parsed.data as Model);setBaseModel(parsed.data as Model);setSectionBaseVersion(next.latestVersion);setSelectedSectionId(nextId);const projectResponse=await fetch("/api/projects/"+encodeURIComponent(projectId!),{credentials:"same-origin",cache:"no-store"});const projectData=await projectResponse.json();if(projectResponse.ok&&typeof projectData.project?.latestVersion==="number")setBaseVersion(projectData.project.latestVersion);setCaptureBase(true);const response=await fetch("/api/projects/"+encodeURIComponent(projectId!)+"/sections/"+encodeURIComponent(nextId)+"/versions",{credentials:"same-origin",cache:"no-store"});const history=await response.json();if(!response.ok)throw new Error(history.error||"تعذر تحميل سجل القسم.");setVersions(history.versions||[]);setStoredDraft(null);setPendingOffline(false);checkedStoredDraft.current=false;}catch(error){setError(error instanceof Error?error.message:"تعذر فتح القسم.");}finally{setLoading(false);}}}>{sections.filter(section=>["MECHANICAL","ELECTRONICS","ARCHITECTURE","STRUCTURAL","ELECTRICAL","PLUMBING","CUSTOM"].includes(section.discipline)).map(section=><option key={section.id} value={section.id}>{section.name} · {section.discipline}</option>)}</select></label>}</div><div className="engineering-work-actions"><button type="button" className="engineering-side-toggle" aria-pressed={sideOpen} onClick={()=>setSideOpen(v=>!v)} title={sideOpen?"إخفاء لوحة الإعدادات":"إظهار لوحة الإعدادات"}><Settings2 size={15}/>الإعدادات</button><details className="engineering-menu"><summary><Download size={15}/>تصدير ▾</summary><div className="engineering-menu-list"><button onClick={exportSpecification} disabled={loading||!!error}><Download size={16}/>تصدير المواصفات JSON</button><button onClick={exportPartsList} disabled={loading||!!error}><Download size={16}/>تصدير قائمة الأجزاء CSV</button><button onClick={exportAssemblySummary} disabled={loading||!!error}><Download size={16}/>تصدير ملخص التجميعة CSV</button><button onClick={exportAssemblyParts} disabled={loading||!!error}><Download size={16}/>تصدير مكونات التجميعة CSV</button><button onClick={exportEngineeringDxf} disabled={loading||!!error}><Download size={16}/>تصدير رسم DXF</button><button onClick={exportEngineeringPdf} disabled={loading||!!error}><Download size={16}/>تصدير ورقة PDF</button></div></details><button type="button" className={"blora-assistant-toggle"+(assistantOpen?" active":"")} aria-pressed={assistantOpen} onClick={()=>setAssistantOpen(value=>!value)} title="افتح مساعد الذكاء: اطلب تعديلات بالكلام وراجعها قبل التطبيق"><Sparkles size={16}/>المساعد</button>{projectId&&!loading&&!error&&<ProjectMembers projectId={projectId} role={projectRole} onLeft={()=>{window.location.href="/";}}/>}<button onClick={()=>void save()} disabled={loading||saving||!!error||!modelValidation.success||!canEdit} title={canEdit?undefined:"صلاحيتك للقراءة فقط"}><Save size={16}/>{saving?"جارٍ الحفظ...":"حفظ المشروع"}</button>{canEdit&&<label className="engineering-autosave" title="يحفظ نسخة تلقائياً بعد دقيقة من آخر تعديل"><input type="checkbox" checked={autosave} onChange={toggleAutosave}/> حفظ تلقائي{autosave&&<small role="status">{autosaveBlocked?"متوقف حتى تحفظ يدوياً":hasLocalChanges?"سيُحفظ بعد دقيقة من آخر تعديل":lastAutosave?"حُفظ تلقائياً "+lastAutosave.toLocaleTimeString("en-GB",{hour:"2-digit",minute:"2-digit"}):"لا تغييرات غير محفوظة"}</small>}</label>}<details className="engineering-menu engineering-more"><summary aria-label="خيارات أخرى">⋯</summary><div className="engineering-menu-list"><a className="engineering-menu-link" href="/support">الدعم والتواصل</a>{canEdit&&<form className="engineering-section-create" onSubmit={createEngineeringSection}><input aria-label="اسم القسم الجديد" value={newSectionName} onChange={event=>setNewSectionName(event.target.value)} maxLength={120} placeholder="اسم القسم الجديد" required/><select aria-label="تخصص القسم الجديد" value={newSectionDiscipline} onChange={event=>setNewSectionDiscipline(event.target.value as "MECHANICAL"|"ELECTRONICS"|"ARCHITECTURE"|"STRUCTURAL"|"ELECTRICAL"|"PLUMBING"|"CUSTOM")}><option value="MECHANICAL">ميكانيك</option><option value="ELECTRONICS">إلكترونيات</option><option value="ARCHITECTURE">عمارة</option><option value="STRUCTURAL">إنشائي</option><option value="ELECTRICAL">كهرباء</option><option value="PLUMBING">مي وصرف</option><option value="CUSTOM">تخصص مخصص</option></select><button type="submit" disabled={creatingSection||!newSectionName.trim()}><Plus size={14}/>{creatingSection?"جارٍ الإنشاء...":"إضافة قسم"}</button></form>}{projectRole==="OWNER"&&<button type="button" className="engineering-delete-project" onClick={()=>{setDeleteConfirmText("");setShowDeleteConfirm(true);}} disabled={loading||!!error}>حذف المشروع</button>}</div></details></div></section>
    {!online&&<p className="engineering-offline" role="status">أنت غير متصل بالإنترنت. استمر بالعمل؛ تعديلاتك تُحفظ على هذا الجهاز وتُرفع تلقائياً عند عودة الاتصال.</p>}
    {storedDraft&&<div className="engineering-offline" role="alert"><span>يوجد تعديل غير مرفوع محفوظ على هذا الجهاز ({new Date(storedDraft.savedAt).toLocaleString("en-GB")}).</span><button type="button" onClick={restoreStoredDraft}>استرجاع ورفع</button><button type="button" onClick={discardStoredDraft}>تجاهل</button></div>}
    {projectId&&!loading&&!error&&<ProjectCollab projectId={projectId} mode={editorMode==="draft"?"draft":"studio"} focus={editorMode==="studio"?studioFocus:draftFocus} baseVersion={baseVersion} sectionId={selectedSectionId} sectionBaseVersion={sectionBaseVersion} onLoadLatest={()=>window.location.reload()} onMergeLatest={mergeLatest} autoSync={!hasLocalChanges}/>}{!loading&&!canEdit&&<p className="engineering-readonly" role="status">صلاحيتك في هذا المشروع: {projectRole==="REVIEWER"?"مراجع":"مشاهد"}. يمكنك الاطلاع والتصدير، ولا يمكن حفظ التعديلات.</p>}{loading?<p className="engineering-status">جارٍ تحميل المشروع...</p>:<><div className={"engineering-work-grid"+(sideOpen?"":" side-closed")}>
      <section className="engineering-settings"><div className="engineering-side-tabs" role="tablist" aria-label="أقسام اللوحة الجانبية">{([["project","المشروع"],["parts","القطع"],["make","التصنيع"],["calc","الحسابات"],["history","السجل"]] as const).map(([id,label])=><button key={id} type="button" role="tab" aria-selected={sideTab===id} onClick={()=>setSideTab(id)}>{label}</button>)}</div><div className="engineering-side-body"><div hidden={sideTab!=="project"}>
        <label>اسم المشروع<input value={name} maxLength={120} onChange={e=>setName(e.target.value)}/></label>
        <div className="engineering-dimensions"><b>الأبعاد الأساسية (mm)</b>{(["width","height","depth"] as const).map((key)=><label key={key}>{key==="width"?"العرض":key==="height"?"الارتفاع":"العمق"}<input type="number" min="1" max="10000" value={dimensions[key]} onChange={e=>setDimensions(d=>({...d,[key]:Number(e.target.value)}))}/></label>)}</div>
        <div className="engineering-dimensions">
          <b>{kind==="wheelchair"?"مواصفات الكرسي":kind==="hydraulic-seat"?"مواصفات الرفع الهيدروليكي":kind==="bicycle"?"مواصفات الدراجة":kind==="scooter"?"مواصفات السكوتر":kind==="cup"?"مواصفات الكاسة":kind==="caravan"?"مواصفات الكرفان":kind==="electronics"?"مواصفات اللوحة الإلكترونية":kind==="custom-product"?"مواصفات المنتج المخصص":"مواصفات القطعة الميكانيكية"}</b>
          {kind==="electric-heater" ? <>
            <label>القدرة الاسمية المستهدفة (W)<input type="number" min="500" max="5000" step="100" value={parameters.heaterPower ?? 2000} onChange={e=>setParameters(p=>({...parametersForKind("electric-heater",p),heaterPower:Number(e.target.value)}))}/></label>
            <label>عدد مستويات التسخين<input type="number" min="1" max="5" value={parameters.heaterLevels ?? 3} onChange={e=>setParameters(p=>({...parametersForKind("electric-heater",p),heaterLevels:Number(e.target.value)}))}/></label>
          </> : kind==="microwave" ? <>
            <label>القدرة الاسمية المستهدفة (W)<input type="number" min="300" max="2000" step="50" value={parameters.microwavePower ?? 900} onChange={e=>setParameters(p=>({...parametersForKind("microwave",p),microwavePower:Number(e.target.value)}))}/></label>
            <label>السعة المستهدفة (لتر)<input type="number" min="10" max="60" step="0.5" value={parameters.microwaveCapacity ?? 25} onChange={e=>setParameters(p=>({...parametersForKind("microwave",p),microwaveCapacity:Number(e.target.value)}))}/></label>
            <label>قطر الصحن الدوار (mm)<input type="number" min="100" max="500" value={parameters.turntableDiameter ?? 270} onChange={e=>setParameters(p=>({...parametersForKind("microwave",p),turntableDiameter:Number(e.target.value)}))}/></label>
          </> : kind==="wheelchair" ? <>
            <label>قطر العجلة (mm)<input type="number" min="100" max="1000" value={parameters.wheelDiameter ?? 600} onChange={(e)=>setParameters((p)=>({...parametersForKind("wheelchair",p),wheelDiameter:Number(e.target.value)}))}/></label>
            <label>عرض المقعد (mm)<input type="number" min="250" max="700" value={parameters.seatWidth ?? 450} onChange={(e)=>setParameters((p)=>({...parametersForKind("wheelchair",p),seatWidth:Number(e.target.value)}))}/></label>
            <label>قطر العجلة الأمامية (mm)<input type="number" min="40" max="300" value={parameters.casterDiameter ?? 100} onChange={(e)=>setParameters((p)=>({...parametersForKind("wheelchair",p),casterDiameter:Number(e.target.value)}))}/></label>
          </> : kind==="hydraulic-seat" ? <>
            <label>مشوار الرفع (mm)<input type="number" min="50" max="2000" value={parameters.hydraulicStroke ?? 450} onChange={e=>setParameters(p=>({...parametersForKind("hydraulic-seat",p),hydraulicStroke:Number(e.target.value)}))}/></label>
            <label>ارتفاع المنصة المطلوب (mm)<input type="number" min="50" max="2000" value={parameters.platformTravel ?? 500} onChange={e=>setParameters(p=>({...parametersForKind("hydraulic-seat",p),platformTravel:Number(e.target.value)}))}/></label>
            <label>حمولة التصميم المستهدفة (kg)<input type="number" min="20" max="1000" value={parameters.loadCapacity ?? 150} onChange={e=>setParameters(p=>({...parametersForKind("hydraulic-seat",p),loadCapacity:Number(e.target.value)}))}/></label>
          </> : kind==="bicycle" ? <>
            <label>قطر العجلة (mm)<input type="number" min="300" max="900" value={parameters.wheelDiameter ?? 700} onChange={e=>setParameters(p=>({...parametersForKind("bicycle",p),wheelDiameter:Number(e.target.value)}))}/></label>
            <label>قاعدة العجلات (mm)<input type="number" min="700" max="1400" value={parameters.wheelbase ?? 1050} onChange={e=>setParameters(p=>({...parametersForKind("bicycle",p),wheelbase:Number(e.target.value)}))}/></label>
            <label>قطر أنبوب الهيكل (mm)<input type="number" min="15" max="80" value={parameters.frameTube ?? 35} onChange={e=>setParameters(p=>({...parametersForKind("bicycle",p),frameTube:Number(e.target.value)}))}/></label>
          </> : kind==="scooter" ? <>
            <label>قطر العجلة (mm)<input type="number" min="100" max="500" value={parameters.wheelDiameter ?? 250} onChange={e=>setParameters(p=>({...parametersForKind("scooter",p),wheelDiameter:Number(e.target.value)}))}/></label>
            <label>قاعدة العجلات (mm)<input type="number" min="400" max="1400" value={parameters.wheelbase ?? 900} onChange={e=>setParameters(p=>({...parametersForKind("scooter",p),wheelbase:Number(e.target.value)}))}/></label>
            <label>قدرة المحرك (W)<input type="number" min="100" max="5000" value={parameters.motorPower ?? 500} onChange={e=>setParameters(p=>({...parametersForKind("scooter",p),motorPower:Number(e.target.value)}))}/></label>
          </> : kind==="bus-model" ? <>
            <label>عدد الركاب المستهدف<input type="number" min="1" max="200" value={parameters.passengerCapacity ?? 45} onChange={e=>setParameters(p=>({...parametersForKind("bus-model",p),passengerCapacity:Number(e.target.value)}))}/></label>
            <label>عدد المقاعد<input type="number" min="1" max="100" value={parameters.seatCount ?? 40} onChange={e=>setParameters(p=>({...parametersForKind("bus-model",p),seatCount:Number(e.target.value)}))}/></label>
            <label>عدد الأبواب<input type="number" min="1" max="6" value={parameters.doorCount ?? 2} onChange={e=>setParameters(p=>({...parametersForKind("bus-model",p),doorCount:Number(e.target.value)}))}/></label>
            <label>عدد النوافذ<input type="number" min="0" max="40" value={parameters.windowCount ?? 10} onChange={e=>setParameters(p=>({...parametersForKind("bus-model",p),windowCount:Number(e.target.value)}))}/></label>
          </> : kind==="caravan" ? <>
            <label>عدد أماكن النوم<input type="number" min="1" max="20" value={parameters.sleepingCapacity ?? 4} onChange={e=>setParameters(p=>({...parametersForKind("caravan",p),sleepingCapacity:Number(e.target.value)}))}/></label>
            <label>عدد الأسرة<input type="number" min="0" max="10" value={parameters.bedCount ?? 2} onChange={e=>setParameters(p=>({...parametersForKind("caravan",p),bedCount:Number(e.target.value)}))}/></label>
            <label>عدد المحاور<input type="number" min="1" max="3" value={parameters.axleCount ?? 2} onChange={e=>setParameters(p=>({...parametersForKind("caravan",p),axleCount:Number(e.target.value)}))}/></label>
            <label>عدد النوافذ<input type="number" min="0" max="40" value={parameters.windowCount ?? 4} onChange={e=>setParameters(p=>({...parametersForKind("caravan",p),windowCount:Number(e.target.value)}))}/></label>
            <label>عدد ألواح الطاقة الشمسية<input type="number" min="0" max="12" value={parameters.solarPanelCount ?? 2} onChange={e=>setParameters(p=>({...parametersForKind("caravan",p),solarPanelCount:Number(e.target.value)}))}/></label>
            <label>سعة خزان المياه (لتر)<input type="number" min="0" max="2000" value={parameters.waterTankCapacity ?? 100} onChange={e=>setParameters(p=>({...parametersForKind("caravan",p),waterTankCapacity:Number(e.target.value)}))}/></label>
          </> : kind==="cup" ? <>
            <label>سعة الكاسة (ml)<input type="number" min="20" max="5000" value={parameters.cupVolume ?? 350} onChange={e=>setParameters(p=>({...parametersForKind("cup",p),cupVolume:Number(e.target.value)}))}/></label>
            <label>سماكة الجدار (mm)<input type="number" min="0.5" max="20" step="0.5" value={parameters.wallThickness ?? 3} onChange={e=>setParameters(p=>({...parametersForKind("cup",p),wallThickness:Number(e.target.value)}))}/></label>
          </> : kind==="electronics" ? <>
            <label>سماكة اللوحة (mm)<input type="number" min="0.2" max="10" step="0.1" value={parameters.boardThickness ?? 2} onChange={(e)=>setParameters((p)=>({...parametersForKind("electronics",p),boardThickness:Number(e.target.value)}))}/></label>
            <label>عدد طبقات PCB<input type="number" min="1" max="32" value={parameters.pcbLayers ?? 2} onChange={(e)=>setParameters((p)=>({...parametersForKind("electronics",p),pcbLayers:Number(e.target.value)}))}/></label>
            <label>عدد الموصلات<input type="number" min="0" max="100" value={parameters.connectorCount ?? 4} onChange={(e)=>setParameters((p)=>({...parametersForKind("electronics",p),connectorCount:Number(e.target.value)}))}/></label>
          </> : kind==="mechanical" ? <>
            <label>قطر المحور (mm)<input type="number" min="2" max="1000" value={parameters.shaftDiameter ?? 24} onChange={(e)=>setParameters((p)=>({...parametersForKind("mechanical",p),shaftDiameter:Number(e.target.value)}))}/></label>
            <label>قطر القاعدة (mm)<input type="number" min="10" max="3000" value={parameters.flangeDiameter ?? 90} onChange={(e)=>setParameters((p)=>({...parametersForKind("mechanical",p),flangeDiameter:Number(e.target.value)}))}/></label>
            <label>عدد ثقوب التثبيت<input type="number" min="0" max="64" value={parameters.boltHoleCount ?? 4} onChange={(e)=>setParameters((p)=>({...parametersForKind("mechanical",p),boltHoleCount:Number(e.target.value)}))}/></label>
            <div className="engineering-part-row"><span><strong>دائرة توزيع الثقوب PCD (تصوري)</strong><small>قيمة محسوبة من قطر القاعدة والمحور</small></span><b>{mechanicalHolePattern.valid?mechanicalHolePattern.pitchCircleDiameter.toFixed(1)+" mm":"راجع أقطار المحور والقاعدة"}</b></div>
            <div className="engineering-part-row"><span><strong>قطر الثقب التقديري</strong><small>ليس مقاس تثبيت معتمداً</small></span><b>{mechanicalHolePattern.valid?mechanicalHolePattern.holeDiameter.toFixed(1)+" mm":"غير متاح بسبب الأبعاد الحالية"}</b></div>
          </> : <p>أضف مكونات المنتج المخصص من قائمة المكونات أدناه، دون فرض مواصفات ميكانيكية مسبقة.</p>}
        </div>
        <label>ملاحظات ومتطلبات التصميم<textarea rows={6} value={notes} maxLength={4000} onChange={e=>setNotes(e.target.value)} placeholder="اكتب وصف المنتج، المواد، الأجزاء المطلوبة، وطريقة الاستخدام..."/></label></div><div hidden={sideTab!=="parts"}>
        <div className="engineering-parts-list"><b>إضافة مكوّن مخصص</b><p>تظهر القطع في قائمة المواد والتصدير والمعاينة ثلاثية الأبعاد بشكل تصوري. تعرض المعاينة حتى 8 نسخ لكل مكوّن، بينما تحتفظ قائمة المواد بالكمية الكاملة.</p><label>اسم المكوّن<input value={newPartName} maxLength={100} onChange={e=>setNewPartName(e.target.value)} placeholder="مثلاً: حامل محمل"/></label><label>الكمية<input type="number" min="0" max="100000" value={newPartQuantity} onChange={e=>setNewPartQuantity(Number(e.target.value))}/></label><label>المواصفات<input value={newPartSpecification} maxLength={300} onChange={e=>setNewPartSpecification(e.target.value)} placeholder="المادة أو المقاس أو ملاحظات"/></label><label>شكل المكوّن<select value={newPartShape} onChange={e=>setNewPartShape(e.target.value as CustomPart["shape"])}><option value="box">صندوق / متوازي مستطيلات</option><option value="cylinder">أسطوانة</option><option value="ring">حلقة</option></select></label><div className="engineering-dimensions"><b>أبعاد المكوّن (mm)</b>{(["width","height","depth"] as const).map(key=><label key={key}>{key==="width"?"العرض / القطر الخارجي":key==="height"?"الارتفاع / السماكة":"العمق / القطر الداخلي"}<input type="number" min="1" max="10000" value={newPartDimensions[key]} onChange={e=>setNewPartDimensions(current=>({...current,[key]:Number(e.target.value)}))}/></label>)}</div><button type="button" disabled={!newPartName.trim()||!Number.isInteger(newPartQuantity)||newPartQuantity<0||customParts.length>=100||Object.values(newPartDimensions).some(value=>!Number.isFinite(value)||value<=0||value>10000)||(newPartShape==="ring"&&newPartDimensions.depth>=newPartDimensions.width)} onClick={()=>{let index=customParts.length+1;let code="USER-"+String(index).padStart(3,"0");while(customParts.some(part=>part.code===code)){index++;code="USER-"+String(index).padStart(3,"0");}setCustomParts(current=>[...current,{code,name:newPartName.trim(),quantity:newPartQuantity,shape:newPartShape,dimensions:newPartDimensions,position:{x:0,y:newPartDimensions.height/2,z:0},specification:newPartSpecification.trim()}]);setNewPartName("");setNewPartQuantity(1);setNewPartSpecification("");}}>إضافة المكوّن للقائمة</button><div className="engineering-part-row"><strong>قائمة الأجزاء والمكونات</strong><span>{parts.length} مكوّن</span></div><p>قائمة تصورية أولية؛ ليست قائمة تصنيع معتمدة.</p>{parts.map(part=>{const custom=customParts.find(item=>item.code===part.code);return <div className="engineering-part-row" key={part.code}>{custom?<><span><strong>{custom.code}</strong><small>مكوّن مخصص قابل للتعديل</small></span><input aria-label="اسم المكوّن" value={custom.name} maxLength={100} onChange={e=>setCustomParts(current=>current.map(item=>item.code===custom.code?{...item,name:e.target.value}:item))}/><input aria-label="كمية المكوّن" type="number" min="0" max="100000" value={custom.quantity} onChange={e=>setCustomParts(current=>current.map(item=>item.code===custom.code?{...item,quantity:Number(e.target.value)}:item))}/><input aria-label="مواصفات المكوّن" value={custom.specification} maxLength={300} onChange={e=>setCustomParts(current=>current.map(item=>item.code===custom.code?{...item,specification:e.target.value}:item))}/><select aria-label="شكل المكوّن" value={custom.shape} onChange={e=>setCustomParts(current=>current.map(item=>item.code===custom.code?{...item,shape:e.target.value as CustomPart["shape"]}:item))}><option value="box">صندوق</option><option value="cylinder">أسطوانة</option><option value="ring">حلقة</option></select><input aria-label="عرض المكوّن" type="number" min="1" max="10000" value={custom.dimensions.width} onChange={e=>setCustomParts(current=>current.map(item=>item.code===custom.code?{...item,dimensions:{...item.dimensions,width:Number(e.target.value)}}:item))}/><input aria-label="ارتفاع المكوّن" type="number" min="1" max="10000" value={custom.dimensions.height} onChange={e=>setCustomParts(current=>current.map(item=>item.code===custom.code?{...item,dimensions:{...item.dimensions,height:Number(e.target.value)}}:item))}/><input aria-label="عمق المكوّن" type="number" min="1" max="10000" value={custom.dimensions.depth} onChange={e=>setCustomParts(current=>current.map(item=>item.code===custom.code?{...item,dimensions:{...item.dimensions,depth:Number(e.target.value)}}:item))}/><div className="engineering-dimensions"><b>مركز القطعة داخل التجميعة (mm)</b>{(["x","y","z"] as const).map(axis=><label key={axis}>{axis.toUpperCase()}<input aria-label={"موضع "+axis+" للمكوّن"} type="number" min="-10000" max="10000" step="1" value={custom.position?.[axis] ?? 0} onChange={e=>setCustomParts(current=>current.map(item=>item.code===custom.code?{...item,position:{x:item.position?.x??0,y:item.position?.y??0,z:item.position?.z??0,[axis]:Number(e.target.value)}}:item))}/></label>)}</div><button type="button" onClick={()=>setCustomParts(current=>current.filter(item=>item.code!==custom.code))}>حذف</button></>:<><span><strong>{part.name}</strong><small>{part.code} · {part.specification}</small></span><b>× {part.quantity}</b></>}</div>})}<div className="engineering-assembly-groups"><div className="engineering-part-row"><strong>هيكل التجميعة حسب التخصص</strong><span>{assemblyGroups.length} مجموعات فرعية</span></div>{assemblyGroups.map(group=><section className="engineering-part-row" key={group.id}><span><strong>{group.name}</strong><small>{group.componentTypes} أنواع مكونات · {group.unspecifiedComponentTypes} كميات غير محددة</small><small>{group.parts.map(part=>`${part.name} × ${part.quantity}`).join(" · ")}</small></span><b>{group.knownUnitCount} وحدة معروفة</b></section>)}</div>{assemblyTreeIssues.length===0?<small className="engineering-hint">روابط شجرة المكونات سليمة من حيث الترابط فقط · {assemblyTree.length} عقدة ضمن الهيكل الهرمي.</small>:<p className="engineering-error" role="status">يوجد خلل في روابط التجميعة: {assemblyTreeIssues.join(" · ")}</p>}<div className="engineering-part-row"><span><strong>{assembly.name}</strong><small>{assembly.code} · {assembly.componentTypes} أنواع مكونات · {assembly.unspecifiedComponentTypes} كميات غير محددة</small></span><b>{assembly.knownUnitCount} وحدة معروفة</b></div></div>
        </div><div hidden={sideTab!=="make"}><section className="engineering-parts-list engineering-manufacturing">
          <div className="engineering-part-row"><strong>التصنيع والتصدير</strong><span>تقديرات أولية بالملليمتر</span></div>
          <p>أدخل خصائص المادة لحساب الكمية والوزن والتكلفة. تُحسب القطع المخصصة ذات الأبعاد فقط؛ المكونات القياسية التي لا تملك رسماً تفصيلياً تظهر كعناصر تحتاج استكمالاً ولا نخترع لها أبعاد قص.</p>
          <div className="engineering-dimensions">
            <label>المادة المشتركة للقطع المحسوبة<input value={manufacturingMaterial} maxLength={80} onChange={e=>setManufacturingMaterial(e.target.value)}/></label>
            <label>الكثافة (kg/m³)<input type="number" min="1" max="30000" step="1" value={manufacturingDensity} onChange={e=>setManufacturingDensity(Math.max(1,Math.min(30000,Number(e.target.value)||1)))}/></label>
            <label>سعر الكيلو (اختياري، بالعملة التي تعتمدها)<input type="number" min="0" max="10000000" step="0.01" value={manufacturingCostPerKg??""} onChange={e=>setManufacturingCostPerKg(e.target.value===""?null:Math.max(0,Math.min(10000000,Number(e.target.value)||0)))}/></label>
            <label>هدر المادة (%)<input type="number" min="0" max="100" step="0.5" value={manufacturingWaste} onChange={e=>setManufacturingWaste(Math.max(0,Math.min(100,Number(e.target.value)||0)))}/></label>
            <label>عرض القطع المفقود من المنشار Kerf (mm)<input type="number" min="0" max="10" step="0.1" value={manufacturingKerf} onChange={e=>setManufacturingKerf(Math.max(0,Math.min(10,Number(e.target.value)||0)))}/></label>
          </div>
          <div className="engineering-part-row"><span><strong>الكتلة التقديرية مع الهدر والـ Kerf</strong><small>تشمل الحجم المفقود من القطع وسماحية الهدر</small></span><b>{manufacturingSummary.estimatedMassKg.toFixed(3)} kg</b></div>
          <div className="engineering-part-row"><span><strong>مساحة خامات القص التقديرية</strong></span><b>{manufacturingSummary.grossCutAreaM2.toFixed(4)} m²</b></div>
          <div className="engineering-part-row"><span><strong>الحجم الإجمالي</strong></span><b>{manufacturingSummary.grossVolumeM3.toFixed(6)} m³</b></div>
          <div className="engineering-part-row"><span><strong>التكلفة التقديرية</strong></span><b>{manufacturingSummary.estimatedCost===null?"أدخل سعر الكيلو":manufacturingSummary.estimatedCost.toFixed(2)+" وحدة نقدية"}</b></div>
          <div className="engineering-part-row"><span><strong>قطع جاهزة للتقدير</strong></span><b>{manufacturingSummary.cutItemTypes} أنواع · {manufacturingSummary.estimatedUnitCount} قطعة</b></div>
          <div className="engineering-part-row"><span><strong>تحتاج أبعاداً أو كميات</strong></span><b>{manufacturingSummary.unresolvedItemTypes} أنواع</b></div>
          <div className="engineering-work-actions">
            <button type="button" onClick={()=>downloadManufacturingCsv("cut-list",manufacturingCutListCsv(manufacturingCutList))}>تصدير قائمة القص CSV</button>
            <button type="button" onClick={()=>downloadManufacturingCsv("material-summary",manufacturingSummaryCsv(manufacturingSummary))}>تصدير حساب المواد CSV</button>
            <button type="button" onClick={()=>downloadManufacturingCsv("assembly-traveler",manufacturingAssemblyStepsCsv(manufacturingCutList))}>تصدير خطوات التجميع CSV</button>
            <button type="button" onClick={()=>exportManufacturingFile("pdf")} disabled={loading||saving||!!error}>ملف التصنيع PDF</button>
            <button type="button" onClick={()=>exportManufacturingFile("dxf")} disabled={loading||saving||!!error}>مخططات القص DXF</button>
          </div>
          <div className="engineering-part-row"><strong>قائمة القص والتجميع</strong><span>{manufacturingCutList.length} أنواع</span></div>
          {manufacturingCutList.map(item=><div className="engineering-part-row" key={item.code}>
            <span><strong>{item.code} · {item.name}</strong><small>{item.shape==="unknown"?"الشكل غير محدد":item.shape} · {item.status==="estimated"?"تقدير أولي":item.status==="quantity-required"?"الكمية غير محددة":item.status==="not-included"?"مستبعد: الكمية صفر":"يلزم رسم وأبعاد تصنيع"}</small>
            <small>{item.blankWidthMm===null?"الأبعاد: غير متاحة":"خام القص: "+item.blankWidthMm+" × "+item.blankHeightMm+" mm · سماكة "+item.thicknessMm+" mm"}</small></span>
            <b>{item.quantity==="غير محدد"?"؟":"× "+item.quantity}</b>
          </div>)}
          <p className="engineering-hint">هذه الحسابات تقديرية لقطعة خام واحدة من المادة المختارة وتطبق عليها سماحية الهدر والـ Kerf. لا يوجد حالياً تعشيق أوتوماتيكي للألواح، ولا تعويض مسار أداة CNC، ولا تسلسل تجميع معتمد. راجع نوع المادة واتجاه الألياف والتفاوتات والتثبيتات مع مختص قبل التصنيع.</p>
        </section>
        </div><div hidden={sideTab!=="calc"}><label className="engineering-dimensions">سماكة ألواح رسم CAD (mm)<input type="number" min="1" max="300" value={cadThickness} onChange={e=>setCadThickness(Math.max(1,Math.min(300,Number(e.target.value)||1)))}/></label><ConceptPreview kind={kind} dimensions={dimensions}/><section className="engineering-calculations" aria-label="الحسابات الهندسية"><b>الحسابات الهندسية</b>{calculations.length?<ul>{calculations.map(item=><li key={item.label} className={"calc-"+item.status}><span>{item.label}</span><b>{item.value}</b><small>{item.formula}{item.note?" · "+item.note:""}</small></li>)}</ul>:<p>أدخل معلمات التخصص لعرض الحسابات.</p>}<small>حسابات مرحلة التصميم المبدئي فقط؛ لا تثبت المتانة أو السلامة أو المطابقة.</small></section><div className="engineering-safety"><ShieldAlert size={18}/><p>الرسم تخطيطي فقط وليس نموذجاً تصنيعياً أو طبياً معتمداً. لا تستخدم أبعاد أو رسومات الكرسي المتحرك لاتخاذ قرار تصنيع أو استخدام قبل التحليل والاختبارات ومراجعة مهندس مختص.</p></div></div><div hidden={sideTab!=="history"}><div className="engineering-history"><b>سجل نسخ التصميم</b>{versions.length===0?<p>لا توجد نسخ محفوظة بعد.</p>:versions.slice(0,10).map(v=><div key={v.id}><span>نسخة {v.version} · {new Date(v.createdAt).toLocaleDateString("en-US")}</span><button type="button" onClick={()=>restoreVersion(v.model)}>استرجاع</button></div>)}
          {versions.length>0&&<div className="version-compare">
            <b>مقارنة نسختين</b>
            <div className="version-compare-pick">
              <label>من<select aria-label="النسخة الأقدم للمقارنة" value={effectiveCompareFrom} onChange={e=>setCompareFrom(e.target.value)}>{versions.map(v=><option key={v.id} value={String(v.version)}>نسخة {v.version}</option>)}</select></label>
              <label>إلى<select aria-label="النسخة الأحدث للمقارنة" value={compareTo} onChange={e=>setCompareTo(e.target.value)}><option value="current">التصميم الحالي (غير محفوظ)</option>{versions.map(v=><option key={v.id} value={String(v.version)}>نسخة {v.version}</option>)}</select></label>
            </div>
            {versionDiff&&(versionDiff.length===0?<p>لا فرق بين النسختين.</p>:<ul className="version-diff" aria-label="الفروق بين النسختين">{versionDiff.map((line,index)=><li key={index} className={"diff-"+line.kind}><i>{line.kind==="added"?"+":line.kind==="removed"?"−":"~"}</i>{line.text}</li>)}</ul>)}
          </div>}
        </div>
        </div></div>{!modelValidation.success&&<p className="engineering-error">بعض الأبعاد أو أشكال المكونات غير صالحة. تأكد أن القطر الداخلي للحلقة أصغر من قطرها الخارجي، وأن أبعاد المكوّنات الأساسية والمخصصة بين 1 و10000 مم، مع الالتزام بحدود كل نوع من المنتجات.</p>}{placementIntersections.length>0&&<div className="engineering-error" role="status"><strong>تنبيه تداخل هندسي تقريبي:</strong> {placementIntersections.map(item=>item.firstCode+" #"+item.firstInstance+" ↔ "+item.secondCode+" #"+item.secondInstance+" ("+item.overlapMm.x.toFixed(1)+" × "+item.overlapMm.y.toFixed(1)+" × "+item.overlapMm.z.toFixed(1)+" mm)").join(" · ")}. يشمل الفحص حتى 8 نسخ ظاهرة لكل مكوّن في المعاينة؛ وهو فحص صناديق إحاطة محافظ وليس تحليلاً دقيقاً للأجسام أو اعتماداً للتصنيع.</div>}<p className="engineering-hint">تتضمن مساحة العمل رسماً ثنائي الأبعاد CAD ومكتبة مكونات أولية وتجميعات مترابطة حسب التخصص وفحوصاً هندسية تقريبية. النتائج تصورية وليست بديلاً عن CAD ثلاثي الأبعاد احترافي أو تحليل عناصر محددة أو اعتماد تصنيع. تصميم الكرفان والباص تصوري أيضاً، ولا يعتمد أوزان السحب أو الشاسيه أو الكهرباء أو الغاز أو المياه للتصنيع قبل مراجعة هندسية واختبارات السلامة.</p>
        {message&&<p className="engineering-success">{message}</p>}{error&&<p className="engineering-error">{error}</p>}
      </section>
      <section className="engineering-editor-area"><div className="editor-toprow"><div className="blora-mode-switch" role="tablist" aria-label="وضع التحرير"><button type="button" role="tab" aria-selected={editorMode==="draft"} onClick={()=>chooseEditorMode("draft")}>Draft · رسم ثنائي الأبعاد</button><button type="button" role="tab" aria-selected={editorMode==="studio"} onClick={()=>chooseEditorMode("studio")}>Studio · نمذجة ثلاثية الأبعاد</button><button type="button" role="tab" aria-selected={editorMode==="solid"} onClick={()=>chooseEditorMode("solid")}>Solid · تصميم مجسمات حقيقية</button><span className="blora-mode-sep"/><button type="button" role="tab" aria-selected={editorMode==="dims"} onClick={()=>chooseEditorMode("dims")}>📏 المقاسات</button><button type="button" role="tab" aria-selected={editorMode==="all"} onClick={()=>chooseEditorMode("all")}>▦ الكل</button></div><HistoryBar history={designHistory} disabled={!canEdit}/></div>{editorMode==="solid"?<SolidDesigner solids={solids} onChange={setSolids} readOnly={!canEdit} projectId={projectId}/>:editorMode==="draft"&&solids.length>0&&!draftBoard?<div className="solid-2d-wrap"><div className="solid-2d-switch"><button type="button" aria-pressed="true">رسم المجسمات</button><button type="button" onClick={()=>setDraftBoard(true)}>لوحة الرسم الحر</button></div><SolidDrawingView solids={solids}/></div>:editorMode==="draft"?<>{solids.length>0&&<div className="solid-2d-switch"><button type="button" onClick={()=>setDraftBoard(false)}>رسم المجسمات</button><button type="button" aria-pressed="true">لوحة الرسم الحر</button></div>}{kind==="electronics"&&<ElectronicsWorkbench value={electronicsDesign} board={{width:dimensions.width,depth:dimensions.depth,layers:parameters.pcbLayers??2,thickness:parameters.boardThickness??2}} onChange={setElectronicsDesign}/>}<CADDrawingBoard projectId={projectId&&!isLocalProjectId(projectId)?projectId:null} onSelectionChange={ids=>setDraftFocus(ids.length===1?"cad:"+ids[0]:null)} key={cadBoardRevision+":"+(selectedSectionId??"")} architecture={sections.find(section=>section.id===selectedSectionId)?.discipline==="ARCHITECTURE"} services={["ELECTRICAL","PLUMBING"].includes(sections.find(section=>section.id===selectedSectionId)?.discipline??"")} initialShapes={cadShapes} initialLayers={cadLayers} initialLayerStyles={cadLayerStyles} initialConstraints={cadConstraints} initialMeta={cadMeta} onDrawingChange={handleCadDrawingChange} onSave={()=>{void save();}} onOpenAssistant={()=>setAssistantOpen(true)} onSwitchToStudio={()=>chooseEditorMode("studio")}/></>:editorMode==="studio"?<StudioView isOwner={projectRole==="OWNER"} onSelect={code=>setStudioFocus(code?"part:"+code:null)} kind={kind} dimensions={dimensions} parameters={parameters} customParts={customParts} cadShapes={cadShapes} cadThickness={cadThickness} onPartsChange={setCustomParts}/>:editorMode==="dims"?<DimensionsView dimensions={dimensions} customParts={customParts} cadShapes={cadShapes} solids={solids}/>:solids.length>0?<div className="view-all"><div className="view-all-2d"><SolidDrawingView solids={solids}/></div><div className="view-all-3d"><SolidDesigner solids={solids} onChange={setSolids} readOnly={!canEdit} projectId={projectId}/></div><div className="view-all-dims"><DimensionsView dimensions={dimensions} customParts={customParts} cadShapes={cadShapes} solids={solids}/></div></div>:<div className="view-all"><div className="view-all-2d"><>{kind==="electronics"&&<ElectronicsWorkbench value={electronicsDesign} board={{width:dimensions.width,depth:dimensions.depth,layers:parameters.pcbLayers??2,thickness:parameters.boardThickness??2}} onChange={setElectronicsDesign}/>}<CADDrawingBoard projectId={projectId&&!isLocalProjectId(projectId)?projectId:null} onSelectionChange={ids=>setDraftFocus(ids.length===1?"cad:"+ids[0]:null)} key={cadBoardRevision+":"+(selectedSectionId??"")} architecture={sections.find(section=>section.id===selectedSectionId)?.discipline==="ARCHITECTURE"} services={["ELECTRICAL","PLUMBING"].includes(sections.find(section=>section.id===selectedSectionId)?.discipline??"")} initialShapes={cadShapes} initialLayers={cadLayers} initialLayerStyles={cadLayerStyles} initialConstraints={cadConstraints} initialMeta={cadMeta} onDrawingChange={handleCadDrawingChange} onSave={()=>{void save();}} onOpenAssistant={()=>setAssistantOpen(true)} onSwitchToStudio={()=>chooseEditorMode("studio")}/></></div><div className="view-all-3d"><StudioView isOwner={projectRole==="OWNER"} onSelect={code=>setStudioFocus(code?"part:"+code:null)} kind={kind} dimensions={dimensions} parameters={parameters} customParts={customParts} cadShapes={cadShapes} cadThickness={cadThickness} onPartsChange={setCustomParts}/></div><div className="view-all-dims"><DimensionsView dimensions={dimensions} customParts={customParts} cadShapes={cadShapes} solids={solids}/></div></div>}</section>
    </div></>}
    <aside className={"blora-assistant-drawer"+(assistantOpen?" open":"")} aria-label="مساعد BLORA CAD" aria-hidden={!assistantOpen}><header><b><Sparkles size={16}/> مساعد BLORA CAD</b><button type="button" onClick={()=>setAssistantOpen(false)} aria-label="إغلاق المساعد"><X size={16}/></button></header>{!loading&&<section className="engineering-assistant"><div className="engineering-assistant-head"><div><b>{assistantUiText(assistantLanguage,"engineeringAssistantName")}</b><small>اطلب بالكلام أو بالصوت، وبيعرض التعديلات قبل ما تنطبق</small></div><div className="assistant-head-tools"><select value={assistantLanguage} onChange={e=>setAssistantLanguage(e.target.value as "auto"|"ar"|"en"|"tr")} aria-label={assistantUiText(assistantLanguage,"language")}><option value="auto">{assistantUiText(assistantLanguage,"automatic")}</option><option value="ar">{assistantUiText(assistantLanguage,"arabic")}</option><option value="en">{assistantUiText(assistantLanguage,"english")}</option><option value="tr">{assistantUiText(assistantLanguage,"turkish")}</option></select><button type="button" className="assistant-icon" onClick={()=>setAssistantVoice(value=>!value)} aria-pressed={assistantVoice} title={assistantVoice?"إيقاف قراءة الرد بالصوت":"قراءة الرد بالصوت"}>{assistantVoice?"🔊":"🔇"}</button></div></div>{assistantPreview&&<div className="engineering-assistant-preview" role="status" style={{margin:"12px 0",padding:14,border:"1px solid #b99b5e",borderRadius:12,background:"#28271f",color:"#f1e8d5"}}><b style={{color:"#e0c47e"}}>معاينة التعديلات قبل التطبيق</b><ul>{assistantPreview.changes.map(change=><li key={change}>{change}</li>)}</ul><div style={{display:"flex",gap:8}}><button type="button" onClick={applyEngineeringAssistantPreview}>تطبيق التعديلات</button><button type="button" onClick={cancelEngineeringAssistantPreview}>إلغاء</button>{assistantPreview.script&&<button type="button" onClick={()=>downloadAssistantScript(assistantPreview.script!)}>تنزيل السكربت .scr</button>}</div></div>}{assistantUndoModel&&<button type="button" onClick={undoEngineeringAssistantChange} style={{margin:"8px 0",padding:"8px 12px",border:"1px solid #8e7545",borderRadius:8,background:"#34372d",color:"#f5e5bd"}}>تراجع عن آخر تعديل للمساعد</button>}<div className="engineering-assistant-log" aria-live="polite">{assistantMessages.length===0?<p>{assistantUiText(assistantLanguage,"engineeringExample")}</p>:assistantMessages.map((item,index)=><div key={index} className={"engineering-assistant-message "+item.role}><b>{item.role==="user"?"أنت":"مساعد BLORA CAD"}</b><span>{item.text}</span></div>)}</div>{voiceConverting&&<p className="assistant-thinking" role="status">عم حوّل صوتك لكتابة…</p>}{assistantBusy&&<p className="assistant-thinking" role="status">عم يفكّر بطلبك…</p>}{!assistantBusy&&!assistantListening&&<div className="assistant-suggestions" aria-label="اقتراحات">{ASSISTANT_SUGGESTIONS.map(text=><button key={text} type="button" onClick={()=>setAssistantInput(text)}>{text}</button>)}</div>}{assistantListening&&<div className="assistant-listening" role="status"><span className="assistant-pulse"/>عم بسمعك… احكِ براحتك<button type="button" className="assistant-ok" onClick={()=>stopEngineeringVoiceInput(true)}>تمام، أرسل ✓</button><button type="button" onClick={()=>stopEngineeringVoiceInput(false)}>إيقاف</button></div>}<form onSubmit={sendEngineeringAssistant} className="assistant-compose"><button type="button" className={"assistant-mic"+(assistantListening?" on":"")} onClick={()=>assistantListening?stopEngineeringVoiceInput(false):startEngineeringVoiceInput()} disabled={assistantBusy} aria-label={assistantListening?"إيقاف الاستماع":"تحدث"} title={assistantListening?"إيقاف الاستماع":"تحدث"}>🎤</button><textarea rows={2} value={assistantInput} onChange={e=>setAssistantInput(e.target.value)} onKeyDown={e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();e.currentTarget.form?.requestSubmit();}}} maxLength={2000} placeholder={assistantUiText(assistantLanguage,"engineeringPlaceholder")} disabled={assistantBusy||!modelValidation.success||!canEdit}/><button type="submit" disabled={assistantBusy||!assistantInput.trim()||!modelValidation.success||!canEdit}>{assistantBusy?assistantUiText(assistantLanguage,"working"):assistantUiText(assistantLanguage,"send")}</button></form><details className="assistant-image-box"><summary>إرفاق صورة للتحليل</summary><label className="engineering-assistant-image"><input type="file" accept="image/jpeg,image/png,image/webp" onChange={analyzeEngineeringImage} disabled={assistantBusy||assistantImageBusy}/><span>{assistantImageBusy?assistantUiText(assistantLanguage,"analyzingImage"):assistantUiText(assistantLanguage,"imageUpload")}</span></label><div className="engineering-image-reference"><label>البعد المرجعي الظاهر<select value={referenceDimensionAxis} onChange={e=>setReferenceDimensionAxis(e.target.value as "width"|"height"|"depth"|"diameter")}><option value="width">العرض</option><option value="height">الارتفاع</option><option value="depth">العمق</option><option value="diameter">القطر</option></select></label><label>قياسه الحقيقي (mm)<input type="number" min="1" max="10000" step="1" value={referenceDimensionMm} onChange={e=>setReferenceDimensionMm(e.target.value)} placeholder="مثلاً 600"/></label><small>اختياري: أدخل قياساً معروفاً لجزء ظاهر بوضوح في الصورة لتحسين التقدير. النتيجة تبقى تقريبية وتتأثر بالمنظور.</small></div></details><small>{assistantUiText(assistantLanguage,"engineeringDisclaimer")}</small></section>}{projectId&&!loading&&<AssistantConversationPanel projectId={projectId} title="محادثة خاصة بالمشروع" onConversationReady={setAssistantConversationId}/>}</aside>
    {showDeleteConfirm&&<div className="engineering-delete-overlay" role="presentation" onMouseDown={event=>{if(event.target===event.currentTarget&&!deleting)setShowDeleteConfirm(false);}}><section className="engineering-delete-dialog" role="alertdialog" aria-modal="true" aria-labelledby="delete-project-title" aria-describedby="delete-project-description"><h2 id="delete-project-title">تأكيد حذف المشروع</h2><p id="delete-project-description">أنت على وشك حذف المشروع <strong>{name}</strong> مع سجل نسخه المحفوظة. لا يمكن التراجع عن هذه العملية.</p><label>اكتب اسم المشروع للتأكيد<input autoFocus value={deleteConfirmText} onChange={event=>setDeleteConfirmText(event.target.value)} placeholder={name} disabled={deleting}/></label><div className="engineering-delete-actions"><button type="button" onClick={()=>setShowDeleteConfirm(false)} disabled={deleting}>إلغاء</button><button type="button" onClick={deleteProject} disabled={deleting||deleteConfirmText.trim()!==name.trim()}>{deleting?"جارٍ الحذف...":"تأكيد حذف المشروع"}</button></div></section></div>}
  </main>;
}

"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import Link from "next/link";
import ProjectMembers from "@/app/components/ProjectMembers";
import AssistantConversationPanel from "@/app/components/AssistantConversationPanel";
import ProjectCollab from "@/app/components/ProjectCollab";
import { applyStudioLook } from "@/lib/three-studio";
import { surfaceTexture } from "@/lib/solid-textures";
import * as THREE from "three";
import { ChevronDown, Download, Eye, Grid2X2, History, RotateCcw, Save, Send, SlidersHorizontal, Sparkles, Undo2, Redo2, MessageCircle, X, Mic, Pause, Play, Square, Volume2 } from "lucide-react";
import { CabinetSpec, defaultCabinet, validateCabinet } from "@/lib/furniture";
import { assistantSpeechLocale, assistantUiText } from "@/lib/assistant-language";
import { buildCabinetMaterialsList, buildCabinetCutListDetailed } from "@/lib/cutlist";
import { estimateCabinetCost } from "@/lib/furniture-costing";
import { buildCabinetSheetLayout, defaultCabinetSheetOptions } from "@/lib/cabinet-sheet-layout";
import "./editor.css";

/** Places the camera so the whole cabinet fits the view, keeping the same 3/4 viewing angle. */
function fitCameraToCabinet(camera: THREE.PerspectiveCamera, controls: OrbitControls, spec: CabinetSpec) {
  // Fit both the cabinet height (vertical FOV) and its width/depth footprint (horizontal FOV, which shrinks on tall views).
  const vFov = THREE.MathUtils.degToRad(camera.fov);
  const hFov = 2 * Math.atan(Math.tan(vFov / 2) * Math.max(0.2, camera.aspect));
  const footprint = Math.hypot(spec.width, spec.depth);
  const distForHeight = (spec.height * 0.62) / Math.tan(vFov / 2);
  const distForWidth = (footprint * 0.58) / Math.tan(hFov / 2);
  const distance = Math.min(16000, Math.max(1400, distForHeight, distForWidth) * 1.12);
  const direction = new THREE.Vector3(0.62, 0.38, 0.69).normalize();
  controls.target.set(0, spec.height / 2, 0);
  camera.position.copy(direction.multiplyScalar(distance)).add(new THREE.Vector3(0, spec.height / 2, 0));
  camera.far = Math.max(30000, distance * 4);
  camera.updateProjectionMatrix();
  controls.update();
}

/** Frees GPU memory for meshes removed from the scene. */
function disposeGroupChildren(group: THREE.Group) {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  group.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) return;
    geometries.add(mesh.geometry);
    (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).forEach((material) => materials.add(material));
  });
  group.clear();
  geometries.forEach((geometry) => geometry.dispose());
  materials.forEach((material) => material.dispose());
}

function CabinetInteractiveViewport({ spec }: { spec: CabinetSpec }) {
  const mountRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const fillLightRef = useRef<THREE.PointLight | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const groupRef = useRef<THREE.Group | null>(null);
  const floorRef = useRef<THREE.GridHelper | null>(null);
  const specRef = useRef(spec);
  const userMovedCamera = useRef(false);
  specRef.current = spec;
  const doorGroupsRef = useRef<THREE.Group[]>([]);
  const [openDoors, setOpenDoors] = useState<number[]>([]);
  const openDoorsRef = useRef<number[]>([]);
  openDoorsRef.current = openDoors;
  const drawerGroupsRef = useRef<THREE.Group[]>([]);
  const [doorsRemoved, setDoorsRemoved] = useState(false);
  const [openDrawers, setOpenDrawers] = useState<number[]>([]);
  const [lightOn, setLightOn] = useState(true);
  const [showMeasures, setShowMeasures] = useState(true);

  useEffect(() => {
    const host = mountRef.current;
    if (!host) return;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#20231f");
    const initial = specRef.current;
    const camera = new THREE.PerspectiveCamera(38, Math.max(1, host.clientWidth) / Math.max(1, host.clientHeight), 1, 30000);
    const controls = new OrbitControls(camera, host);
    controlsRef.current = controls;
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.minDistance = 700;
    controls.maxDistance = 18000;
    controls.addEventListener("start", () => { userMovedCamera.current = true; });
    controls.maxPolarAngle = Math.PI * 0.49;
    fitCameraToCabinet(camera, controls, initial);
    const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });applyStudioLook(renderer,scene);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(host.clientWidth, host.clientHeight, false);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    host.appendChild(renderer.domElement);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x4b493f, 2));
    const key = new THREE.DirectionalLight(0xffe2ae, 2.5);
    key.position.set(2400, 4200, 2600);
    key.castShadow = true;
    scene.add(key);
    const fill = new THREE.PointLight(0xffd58a, 1.8, Math.max(initial.width, initial.height) * 2.2);
    fill.position.set(0, initial.height * 0.65, initial.depth * 0.25);
    scene.add(fill);
    fillLightRef.current = fill;
    const floor = new THREE.GridHelper(7000, 28, 0x55594e, 0x383c35);
    floor.position.y = -2;
    scene.add(floor);
    floorRef.current = floor;
    const group = new THREE.Group();
    scene.add(group);
    sceneRef.current = scene;
    cameraRef.current = camera;
    rendererRef.current = renderer;
    groupRef.current = group;
    let frame = 0;
    const animate = () => { frame = requestAnimationFrame(animate); controls.update(); renderer.render(scene, camera); };
    animate();
    const resize = () => { if (!host.clientWidth || !host.clientHeight) return; camera.aspect = host.clientWidth / host.clientHeight; camera.updateProjectionMatrix(); renderer.setSize(host.clientWidth, host.clientHeight, false); const c = cameraRef.current, ctl = controlsRef.current; if (c && ctl && !userMovedCamera.current) fitCameraToCabinet(c, ctl, specRef.current); };
    window.addEventListener("resize", resize);
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : null;
    observer?.observe(host);
    return () => { cancelAnimationFrame(frame); window.removeEventListener("resize", resize); observer?.disconnect(); disposeGroupChildren(group); floor.geometry.dispose(); (Array.isArray(floor.material) ? floor.material : [floor.material]).forEach((m) => m.dispose()); controls.dispose(); controlsRef.current = null; fillLightRef.current = null; renderer.dispose(); if (renderer.domElement.parentElement === host) host.removeChild(renderer.domElement); };
  }, []);

  // When the overall size changes, keep the same scene and only re-frame camera, light and floor.
  useEffect(() => {
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    userMovedCamera.current = false;
    if (camera && controls) fitCameraToCabinet(camera, controls, { ...specRef.current, width: spec.width, height: spec.height, depth: spec.depth });
    const fill = fillLightRef.current;
    if (fill) {
      fill.distance = Math.max(spec.width, spec.height) * 2.2;
      fill.position.set(0, spec.height * 0.65, spec.depth * 0.25);
    }
    const floor = floorRef.current;
    const gridSize = Math.max(7000, spec.width * 2);
    if (floor) floor.scale.setScalar(gridSize / 7000);
  }, [spec.width, spec.height, spec.depth]);

  useEffect(() => {
    if (fillLightRef.current) fillLightRef.current.intensity = lightOn ? 1.8 : 0;
  }, [lightOn]);

  useEffect(() => {
    const group = groupRef.current;
    if (!group) return;
    disposeGroupChildren(group);
    const wood = spec.finish === "walnut" ? 0x75513a : spec.finish === "black" ? 0x292b2b : 0xc7ad82;
    const material = new THREE.MeshStandardMaterial({ color: wood, roughness: 0.72 });
    // wood grain on the panel faces (a multiplier over the chosen colour) with a fine surface relief
    { const grain = surfaceTexture("wood"); material.map = grain.color ?? null; material.bumpMap = grain.bump; material.bumpScale = 0.4; }
    // Fronts (doors / drawer faces) share the selected finish, slightly lighter so panels stay readable.
    const edgeMaterial = new THREE.MeshStandardMaterial({ color: new THREE.Color(wood).lerp(new THREE.Color(0xffffff), spec.finish === "black" ? 0.08 : 0.12), roughness: 0.62 });
    const metal = new THREE.MeshStandardMaterial({ color: 0xb99a5e, metalness: 0.7, roughness: 0.3 });
    const addBox = (parent: THREE.Group, w: number, h: number, d: number, x: number, y: number, z: number, mat = material) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      mesh.position.set(x, y, z); mesh.castShadow = true; mesh.receiveShadow = true; parent.add(mesh); return mesh;
    };
    const W=spec.width,H=spec.height,D=spec.depth,T=spec.thickness;
    addBox(group,W,T,D,0,T/2,0); addBox(group,W,T,D,0,H-T/2,0);
    addBox(group,T,H,D,-W/2+T/2,H/2,0); addBox(group,T,H,D,W/2-T/2,H/2,0);
    addBox(group,W-2*T,H,T,0,H/2,-D/2+T/2);
    for(let i=1;i<=spec.shelves;i++) addBox(group,W-2*T,T,D-T,0,(H/(spec.shelves+1))*i,T/2);
    // Three conceptual pull-out drawers inside the lower section.
    const drawerW=Math.max(120,W-2*T-80), drawerH=Math.max(90,Math.min(180,H*0.12));
    drawerGroupsRef.current = [];
    for(let i=0;i<3;i++){
      const y=T+drawerH/2+i*(drawerH+12);
      const drawer=new THREE.Group();
      drawer.position.set(0,y,D/2-T/2);
      addBox(drawer,drawerW,drawerH,T,0,0,0,edgeMaterial);
      addBox(drawer,drawerW-2*T,drawerH-T,D*0.68,0,0,-D*0.32,material);
      addBox(drawer,Math.min(100,drawerW*0.2),12,18,0,0,T/2+12,metal);
      group.add(drawer);
      drawerGroupsRef.current.push(drawer);
    }
    doorGroupsRef.current = [];
    if(!doorsRemoved){
      const gap=3, doorWidth=(W-gap*(spec.doors+1))/spec.doors;
      for(let i=0;i<spec.doors;i++){
        const leftEdge=-W/2+gap+i*(doorWidth+gap);
        const hinge=new THREE.Group();
        const hingesOnLeft = i % 2 === 0;
        hinge.position.set(leftEdge+(hingesOnLeft?0:doorWidth),H/2,D/2);
        // The door leaf extends away from its hinge; alternating hinge sides lets paired doors open outward.
        const leafCenterX = hingesOnLeft ? doorWidth/2 : -doorWidth/2;
        addBox(hinge,doorWidth,H-2*T,T,leafCenterX,0,T/2,edgeMaterial);
        addBox(hinge,9,110,18,leafCenterX+(hingesOnLeft?doorWidth*0.36:-doorWidth*0.36),0,T+12,metal);
        // Concealed cup hinges: hardware sits on the inside face and is hidden in the closed front view.
        const hingeDirection = hingesOnLeft ? 1 : -1;
        const hingeYs = H > 1800 ? [-H * 0.34, 0, H * 0.34] : H > 900 ? [-H * 0.32, H * 0.32] : [-H * 0.28, H * 0.28];
        hingeYs.forEach((hingeY) => {
          const cup = new THREE.Mesh(new THREE.CylinderGeometry(17, 17, 8, 24), metal);
          cup.rotation.x = Math.PI / 2;
          cup.position.set(hingeDirection * 40, hingeY, -3);
          cup.castShadow = true;
          hinge.add(cup);
          const plateX = -hingeDirection * (T / 2 + 8);
          addBox(hinge, 34, 58, 8, plateX, hingeY, -7, metal);
          const armLength = Math.abs(hingeDirection * 40 - plateX);
          addBox(hinge, armLength, 12, 10, (hingeDirection * 40 + plateX) / 2, hingeY, -5, metal);
        });
        hinge.rotation.y = openDoorsRef.current.includes(i) ? (hingesOnLeft ? -0.95 : 0.95) : 0;
        group.add(hinge);
        doorGroupsRef.current.push(hinge);
      }
    }
    // Small interior light bar, visible when lighting is enabled.
    if(lightOn){
      const glow=new THREE.Mesh(new THREE.BoxGeometry(W-2*T,12,12),new THREE.MeshBasicMaterial({color:0xffd58a}));
      glow.position.set(0,H-T-18,D/2-T-8); group.add(glow);
    }
  },[spec,doorsRemoved,lightOn]);

  useEffect(() => {
    let frame = 0;
    const animateParts = () => {
      let moving = false;
      doorGroupsRef.current.forEach((door, index) => {
        const target = openDoors.includes(index) ? (index % 2 === 0 ? -0.95 : 0.95) : 0; // Both hinge orientations rotate away from the cabinet front.
        const delta = target - door.rotation.y;
        if (Math.abs(delta) > 0.008) {
          door.rotation.y += delta * 0.22;
          moving = true;
        } else door.rotation.y = target;
      });
      drawerGroupsRef.current.forEach((drawer, index) => {
        const base = spec.depth / 2 - spec.thickness / 2;
        const target = base + (openDrawers.includes(index) ? Math.min(spec.depth * 0.72, 420) : 0);
        const delta = target - drawer.position.z;
        if (Math.abs(delta) > 1) {
          drawer.position.z += delta * 0.22;
          moving = true;
        } else drawer.position.z = target;
      });
      if (moving) frame = requestAnimationFrame(animateParts);
    };
    frame = requestAnimationFrame(animateParts);
    return () => cancelAnimationFrame(frame);
  }, [openDoors, openDrawers, spec.depth, spec.thickness, doorsRemoved]);

  const doorWidthMm = Math.floor((spec.width - 3 * (spec.doors + 1)) / spec.doors);
  const drawerWidthMm = Math.max(120, spec.width - 2 * spec.thickness - 80);
  const drawerHeightMm = Math.max(90, Math.min(180, spec.height * 0.12));
  const shelfSpacingMm = Math.round((spec.height - 2 * spec.thickness) / (spec.shelves + 1));
  const downloadViewportImage = () => {
    const renderer = rendererRef.current;
    const scene = sceneRef.current;
    const camera = cameraRef.current;
    const canvas = renderer?.domElement;
    if (!renderer || !scene || !camera || !canvas) return;
    try {
      renderer.render(scene, camera);
      const link = document.createElement("a");
      link.download = "BLORA-CAD-3D-preview.png";
      link.href = canvas.toDataURL("image/png");
      link.click();
    } catch {
      // Keep the editor usable if the browser blocks canvas export.
    }
  };

  return <div className="interactive-viewport-shell">
    <div className="interactive-controls" aria-label="أدوات التحكم بالمجسم">
      <button onClick={()=>setOpenDoors(v=>v.length===spec.doors?[]:Array.from({length:spec.doors},(_,i)=>i))}>{openDoors.length===spec.doors?"إغلاق كل الأبواب":"فتح كل الأبواب"}</button>
      <button onClick={()=>setOpenDrawers(v=>v.length===3?[]:[0,1,2])}>{openDrawers.length===3?"إغلاق كل السحّابات":"فتح كل السحّابات"}</button>
      <button onClick={()=>{const camera=cameraRef.current;const controls=controlsRef.current;if(camera&&controls){userMovedCamera.current=false;fitCameraToCabinet(camera,controls,spec);}}}>إعادة ضبط زاوية الكاميرا</button>
      <button onClick={()=>{setOpenDoors([]);setDoorsRemoved(false);setOpenDrawers([]);setLightOn(true);setShowMeasures(true);const camera=cameraRef.current;const controls=controlsRef.current;if(camera&&controls){userMovedCamera.current=false;fitCameraToCabinet(camera,controls,spec);}}}>إعادة ضبط جميع إعدادات العرض</button>
      <button onClick={downloadViewportImage}>تنزيل صورة المنظور 3D</button>
      {Array.from({length:spec.doors},(_,i)=><button key={"door-control-"+i} className={openDoors.includes(i)?"control-active":""} onClick={()=>setOpenDoors(v=>v.includes(i)?v.filter(x=>x!==i):[...v,i])}>{openDoors.includes(i)?"إغلاق":"فتح"} الباب {i+1}</button>)}
      <button className={doorsRemoved?"control-active":""} onClick={()=>setDoorsRemoved(v=>!v)}>{doorsRemoved?"إرجاع الأبواب":"إزالة الأبواب"}</button>
      {Array.from({length:3},(_,i)=><button key={"drawer-control-"+i} className={openDrawers.includes(i)?"control-active":""} onClick={()=>setOpenDrawers(v=>v.includes(i)?v.filter(x=>x!==i):[...v,i])}>{openDrawers.includes(i)?"إغلاق":"فتح"} السحّاب {i+1}</button>)}
      <button className={lightOn?"control-active":""} onClick={()=>setLightOn(v=>!v)}>{lightOn?"إطفاء الضوء":"تشغيل الضوء"}</button>
      <button className={showMeasures?"control-active":""} onClick={()=>setShowMeasures(v=>!v)}>{showMeasures?"إخفاء القياسات":"إظهار القياسات"}</button>
    </div>
    <div className="interactive-viewport" ref={mountRef}>
      <div className="viewport-label"><span/> منظور 3D تفاعلي <small>LIVE MODEL</small></div>
      <div className="viewport-hint">اسحب للتدوير · عجلة الفأرة للتقريب</div>
      {showMeasures&&<div className="interactive-measurements"><b>الأبعاد الحالية</b><span>العرض الكلي {spec.width} mm</span><span>الارتفاع الكلي {spec.height} mm</span><span>العمق الكلي {spec.depth} mm</span><span>سماكة اللوح {spec.thickness} mm</span><span>عرض كل باب تقريباً {doorWidthMm} mm</span><span>عرض السحّاب {drawerWidthMm} mm</span><span>ارتفاع السحّاب {Math.round(drawerHeightMm)} mm</span><span>تباعد الرفوف التقريبي {shelfSpacingMm} mm</span></div>}
    </div>
    <p className="interactive-note">حركات معاينة للمجسم؛ فتح الأبواب والسحّابات والإضاءة تمثيل تفاعلي أولي.</p>
  </div>;
}

function DimensionInspector({ spec, onUpdate }: { spec: CabinetSpec; onUpdate: (key: keyof CabinetSpec, value: number) => void }) {
  const [drafts, setDrafts] = useState({ width: String(spec.width / 10), height: String(spec.height / 10), depth: String(spec.depth / 10), thickness: String(spec.thickness), doors: String(spec.doors), shelves: String(spec.shelves) });
  useEffect(() => {
    setDrafts({ width: String(spec.width / 10), height: String(spec.height / 10), depth: String(spec.depth / 10), thickness: String(spec.thickness), doors: String(spec.doors), shelves: String(spec.shelves) });
  }, [spec.width, spec.height, spec.depth, spec.thickness, spec.doors, spec.shelves]);
  const commit = (key: "width" | "height" | "depth" | "thickness" | "doors" | "shelves", unit: string, min: number, max: number) => {
    const raw = drafts[key].trim().replace(",", ".");
    const value = Number(raw);
    if (!raw || !Number.isFinite(value) || value < min || value > max) {
      setDrafts((current) => ({ ...current, [key]: String(key === "width" ? spec.width / 10 : key === "height" ? spec.height / 10 : key === "depth" ? spec.depth / 10 : spec[key]) }));
      return;
    }
    onUpdate(key, unit === "سم" ? Math.round(value * 10) : Math.round(value));
  };
  const doorWidth = Math.max(0, Math.floor((spec.width - 3 * (spec.doors + 1)) / spec.doors));
  const doorHeight = Math.max(0, spec.height - 2 * spec.thickness);
  const shelfGap = Math.round((spec.height - 2 * spec.thickness) / (spec.shelves + 1));
  const editable: { key: "width" | "height" | "depth" | "thickness" | "doors" | "shelves"; label: string; unit: string; value: number; min: number; max: number }[] = [
    { key: "width", label: "العرض الكلي", unit: "سم", value: spec.width / 10, min: 20, max: 600 },
    { key: "height", label: "الارتفاع الكلي", unit: "سم", value: spec.height / 10, min: 20, max: 400 },
    { key: "depth", label: "العمق الكلي", unit: "سم", value: spec.depth / 10, min: 10, max: 200 },
    { key: "thickness", label: "سماكة الألواح", unit: "مم", value: spec.thickness, min: 12, max: 40 },
    { key: "doors", label: "عدد الأبواب", unit: "باب", value: spec.doors, min: 1, max: 12 },
    { key: "shelves", label: "عدد الرفوف", unit: "رف", value: spec.shelves, min: 0, max: 20 }
  ];
  return <section className="dimension-inspector" aria-label="القياسات التفصيلية">
    <div className="dimension-inspector-head"><div><b>قياسات المجسم</b><small>اضغط على أي قيمة لتعديلها مباشرة</small></div><span>LIVE DIMENSIONS · MM / CM</span></div>
    <div className="dimension-inspector-grid">
      {editable.map((item) => <label className="dimension-edit" key={item.key}><span>{item.label}</span><div><input aria-label={item.label} type="number" min={item.min} max={item.max} step={item.unit === "سم" ? "0.1" : "1"} value={drafts[item.key]} onChange={(event) => setDrafts((current) => ({ ...current, [item.key]: event.target.value }))} onBlur={() => commit(item.key, item.unit, item.min, item.max)} onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }}/><small>{item.unit}</small></div></label>)}
    </div>
    <div className="dimension-derived"><div><span>عرض الباب التقريبي</span><b>{doorWidth} مم</b></div><div><span>ارتفاع الباب التقريبي</span><b>{doorHeight} مم</b></div><div><span>المسافة الصافية بين الرفوف</span><b>{shelfGap} مم</b></div><div><span>عدد الأبواب</span><b>{spec.doors}</b></div></div>
  </section>;
}

function CabinetManufacturingPanel({ spec }: { spec: CabinetSpec }) {
  const [currency, setCurrency] = useState("USD");
  const [sheetPriceDraft, setSheetPriceDraft] = useState("");
  const [unitPriceDrafts, setUnitPriceDrafts] = useState<Record<string, string>>({});
  const cut = buildCabinetCutListDetailed(spec);
  const materials = buildCabinetMaterialsList(spec);
  const panelPieces = cut.parts.reduce((sum, part) => sum + part.quantity, 0);
  const sheetLayout = buildCabinetSheetLayout(cut.parts, defaultCabinetSheetOptions);
  const estimatedSheets = sheetLayout.sheets.length;
  const unplacedSheetParts = sheetLayout.unplaced.length;
  const hingesPerDoor = spec.height <= 900 ? 2 : spec.height <= 1800 ? 3 : 4;
  const hinges = spec.doors * hingesPerDoor;
  const drawers = 3;
  const drawerWidth = Math.max(120, spec.width - 2 * spec.thickness - 80);
  const drawerHeight = Math.max(90, Math.min(180, spec.height * 0.12));
  const drawerDepth = Math.round(spec.depth * 0.68);
  const slidePairs = drawers;
  const screwsForHinges = hinges * 4;
  const shelfSupports = spec.shelves * 4;
  const drawerScrews = drawers * 8;
  const assemblyScrews = 16;
  const totalEstimatedScrews = screwsForHinges + shelfSupports + drawerScrews + assemblyScrews;
  let costEstimate: ReturnType<typeof estimateCabinetCost> | null = null;
  let costError = "";
  try {
    costEstimate = estimateCabinetCost(materials, {
      currency,
      sheetCount: estimatedSheets,
      sheetUnitPrice: sheetPriceDraft.trim() === "" ? null : Number(sheetPriceDraft),
      unplacedSheetParts,
      unitPrices: Object.fromEntries(materials.filter((item) => !item.code.startsWith("PANEL-")).map((item) => [
        item.code,
        unitPriceDrafts[item.code]?.trim() ? Number(unitPriceDrafts[item.code]) : null
      ]))
    });
  } catch (error) {
    costError = error instanceof Error ? error.message : "تعذر حساب التكلفة.";
  }
  const money = (value: number) => value.toLocaleString("en-US", { maximumFractionDigits: 2 });
  return <section className="manufacturing-panel">
    <div className="manufacturing-heading"><div><b>ملف تصنيع الخزينة</b><small>قائمة القطع والإكسسوارات وطريقة التجميع</small></div><span>PRELIMINARY WORKSHOP PLAN</span></div>
    <div className="manufacturing-summary">
      <div><b>{panelPieces}</b><span>قطعة لوح محسوبة</span></div>
      <div><b>{estimatedSheets}</b><span>ألواح خام حسب توزيع الصفوف</span></div>
      <div><b>{unplacedSheetParts}</b><span>قطع لم توضع على الألواح</span></div>
      <div><b>{hinges}</b><span>مفصلة باب</span></div>
      <div><b>{slidePairs}</b><span>زوج سحّاب</span></div>
      <div><b>{totalEstimatedScrews}</b><span>برغي تقديري</span></div>
    </div>
    <div className="manufacturing-section">
      <h4>الألواح وقائمة القص</h4>
      <div className="manufacturing-table"><div className="manufacturing-row manufacturing-table-head"><span>القطعة</span><span>العدد</span><span>الطول × العرض × السماكة</span></div>{cut.parts.map((part,index)=><div className="manufacturing-row" key={part.part+index}><span>{part.part==="Side panel"?"جنب الخزينة":part.part==="Top panel"?"السقف":part.part==="Bottom panel"?"القاعدة":part.part==="Back panel"?"الظهر":part.part==="Overlay door"?"واجهة باب":"رف داخلي"}</span><b>{part.quantity}</b><span>{part.lengthMm} × {part.widthMm} × {part.thicknessMm} مم</span></div>)}</div>
      <p className="manufacturing-note">عدد الألواح هنا ناتج عن توزيع صفوف فعلي على مقاس اللوح القياسي {defaultCabinetSheetOptions.sheetWidthMm} × {defaultCabinetSheetOptions.sheetHeightMm} مم، مع فصل الخامات والسماكات. القطع غير الموضوعة تظهر أعلاه. هذا ليس تحسين قص MaxRects ولا مسار CNC؛ راجع اتجاه العروق وخلوص المنشار ونوع اللوح قبل التصنيع.</p>
    </div>
    <div className="manufacturing-grid">
      <article className="manufacturing-section"><h4>المفصلات والأبواب</h4><div className="manufacturing-facts"><div><span>عدد الأبواب</span><b>{spec.doors}</b></div><div><span>مفصلات لكل باب</span><b>{hingesPerDoor}</b></div><div><span>إجمالي المفصلات</span><b>{hinges}</b></div><div><span>عرض واجهة الباب التقريبي</span><b>{Math.floor((spec.width-3*(spec.doors+1))/spec.doors)} مم</b></div><div><span>ارتفاع واجهة الباب التقريبي</span><b>{spec.height-6} مم</b></div><div><span>نوع المفصلة</span><b>كوب مخفي 35 مم · اختيار مبدئي</b></div></div><p className="manufacturing-note">موضع الكوب على الباب ومكان قاعدة المفصلة على جنب الخزينة يتحددان بعد اختيار زاوية الفتح ونوع التراكب وكتالوج الشركة. لا تعتمد ثقوب الحفر قبل اعتماد الموديل.</p></article>
      <article className="manufacturing-section"><h4>السحّابات والأدراج</h4><div className="manufacturing-facts"><div><span>عدد الأدراج في النموذج</span><b>{drawers}</b></div><div><span>عرض صندوق السحاب التقريبي</span><b>{drawerWidth} مم</b></div><div><span>ارتفاع واجهة السحاب التقريبي</span><b>{Math.round(drawerHeight)} مم</b></div><div><span>عمق الصندوق التمثيلي</span><b>{drawerDepth} مم</b></div><div><span>السحّابات المطلوبة</span><b>{slidePairs} أزواج (يمين + يسار)</b></div><div><span>طول السكة المقترح</span><b>{Math.max(250,Math.floor((spec.depth-100)/50)*50)} مم تقريباً</b></div><div><span>مسكة الأدراج</span><b>{drawers} مسكات</b></div></div><p className="manufacturing-note">السكة الجانبية التلسكوبية خيار مبدئي. يلزم خصم الخلوص الجانبي حسب كتالوج السكة قبل قص صندوق الدرج؛ أبعاد الصندوق هنا تقديرية وليست قياس تصنيع نهائي.</p></article>
      <article className="manufacturing-section"><h4>التثبيت والبراغي</h4><div className="manufacturing-facts"><div><span>براغي المفصلات</span><b>{screwsForHinges} (4 لكل مفصلة)</b></div><div><span>حوامل الرفوف</span><b>{shelfSupports} (4 لكل رف)</b></div><div><span>براغي الأدراج</span><b>{drawerScrews} تقديري</b></div><div><span>براغي تجميع الهيكل</span><b>{assemblyScrews} تقديري</b></div><div><span>إجمالي البراغي</span><b>{totalEstimatedScrews} تقديري</b></div><div><span>التثبيت المخفي</span><b>كونفرمات أو دَوِل حسب الاعتماد</b></div></div><p className="manufacturing-note">لا يمكن تحديد طول وقطر البرغي أو نقاط الحفر المخفية بدقة قبل تحديد نظام الوصلات وسماكة الظهر وطريقة تثبيته. هذه كميات أولية للمراجعة وليست أمر شراء نهائي.</p></article>
      <article className="manufacturing-section"><h4>طريقة التجميع المقترحة</h4><ol className="assembly-steps"><li>تجهيز الجنبين والسقف والقاعدة، ثم تحديد ثقوب الوصلات المخفية.</li><li>تركيب القاعدة والسقف بين الجنبين باستخدام نظام وصلات معتمد.</li><li>تثبيت الظهر داخل مجرى أو بتثبيت خلفي بعد تحديد النظام.</li><li>تركيب الرفوف وحواملها وضبط مواقعها.</li><li>تركيب واجهات الأبواب، ثم قواعد المفصلات وضبط الفواصل.</li><li>تجميع صناديق الأدراج وتركيب أزواج السحّابات والمسكات.</li><li>فحص التربيع والاستواء والخلوص وفتح الأبواب والأدراج.</li></ol></article>
    </div>
    <article className="manufacturing-section">
      <h4>تقدير تكلفة المواد والإكسسوارات</h4>
      <div className="manufacturing-facts">
        <label><span>رمز العملة</span><input aria-label="رمز العملة" value={currency} maxLength={8} onChange={(event) => setCurrency(event.target.value.toUpperCase())}/></label>
        <label><span>سعر اللوح الخام الواحد</span><input aria-label="سعر اللوح الخام الواحد" type="number" min="0" step="any" value={sheetPriceDraft} onChange={(event) => setSheetPriceDraft(event.target.value)}/></label>
      </div>
      <div className="manufacturing-table">
        <div className="manufacturing-row manufacturing-table-head"><span>المادة / القطعة</span><span>الكمية</span><span>سعر الوحدة</span></div>
        {materials.filter((item) => !item.code.startsWith("PANEL-")).map((item) => <label className="manufacturing-row" key={item.code}>
          <span>{item.item}</span><b>{item.quantity} {item.unit === "piece" ? "قطعة" : item.unit === "meter" ? "متر" : "لوح"}</b>
          <input aria-label={"سعر الوحدة: " + item.item} type="number" min="0" step="any" placeholder="أدخل السعر" value={unitPriceDrafts[item.code] ?? ""} onChange={(event) => setUnitPriceDrafts((current) => ({ ...current, [item.code]: event.target.value }))}/>
        </label>)}
      </div>
      {costError ? <p className="manufacturing-note" role="alert">{costError}</p> : costEstimate && <>
        <div className="manufacturing-facts">
          {costEstimate.lines.map((line) => <div key={line.code}><span>{line.item}</span><b>{line.total === null ? "السعر غير مدخل" : money(line.total) + " " + costEstimate!.currency}</b></div>)}
          <div><span>المجموع الجزئي للأسعار المدخلة</span><b>{money(costEstimate.pricedSubtotal)} {costEstimate.currency}</b></div>
        </div>
        {costEstimate.missingPriceCodes.length > 0 && <p className="manufacturing-note">أدخل أسعار جميع المواد لاحتساب المجموع الكامل. العناصر غير المسعّرة مستثناة من المجموع الجزئي.</p>}
        {costEstimate.unresolvedSheetParts > 0 && <p className="manufacturing-note" role="alert">التكلفة غير مكتملة: يوجد {costEstimate.unresolvedSheetParts} قطعة لم تتسع لها الألواح القياسية، ولم تُحتسب ألواح إضافية لها.</p>}
      </>}
      <p className="manufacturing-note">هذا تقدير أولي وفق الأسعار التي تدخلها. تكلفة الألواح تعتمد على توزيع الصفوف الافتراضي، وليس على تخطيط MaxRects المحسّن أو عرض سعر مورد نهائي. الكميات التقديرية للقطع لا تتحول إلى تكلفة مؤكدة قبل اعتماد موديلاتها.</p>
    </article>
    <div className="manufacturing-warning"><b>قبل التصنيع الفعلي</b><span>{cut.warnings.join(" · ")} كما أن نوع المفصلات والسحّابات والوصلات المخفية لم يُعتمد بعد؛ لذلك الكميات المعلّمة تقديرية ويجب مطابقتها مع كتالوج القطع المختارة.</span></div>
  </section>;
}

function CabinetViewport({ spec }: { spec: CabinetSpec }) {
  return <CabinetInteractiveViewport spec={spec}/>;
}

function CabinetMeasurementPlan({ spec }: { spec: CabinetSpec }) {
  const innerWidth = spec.width - 2 * spec.thickness;
  const doorWidth = Math.floor((spec.width - 3 * (spec.doors + 1)) / spec.doors);
  const shelfClearance = Math.round((spec.height - 2 * spec.thickness) / (spec.shelves + 1));
  return <div className="measurement-plan">
    <div className="measurement-plan-head"><b>مخطط القياسات فقط</b><span>TECHNICAL DIMENSIONS · MM</span></div>
    <div className="measurement-plan-grid">
      <section><h4>الواجهة الأمامية</h4><svg viewBox="0 0 420 330" role="img" aria-label="مخطط الواجهة الأمامية بالأبعاد"><g fill="none" stroke="currentColor" strokeWidth="1.5"><rect x="82" y="28" width="230" height="230"/>{Array.from({length:spec.doors-1},(_,i)=><line key={i} x1={82+230*(i+1)/spec.doors} y1="28" x2={82+230*(i+1)/spec.doors} y2="258"/>)}<path d="M82 278v18h230v-18M62 28h-16v230h16"/></g><g fill="currentColor" fontSize="11"><text x="197" y="316" textAnchor="middle">{spec.width} mm</text><text x="26" y="150" textAnchor="middle" transform="rotate(-90 26 150)">{spec.height} mm</text></g></svg></section>
      <section><h4>المسقط العلوي</h4><svg viewBox="0 0 420 180" role="img" aria-label="المسقط العلوي بالأبعاد"><g fill="none" stroke="currentColor" strokeWidth="1.5"><rect x="82" y="35" width="230" height="70"/><path d="M82 120v18h230v-18M62 35H46v70h16"/></g><g fill="currentColor" fontSize="11"><text x="197" y="158" textAnchor="middle">{spec.width} mm</text><text x="25" y="75" textAnchor="middle" transform="rotate(-90 25 75)">{spec.depth} mm</text></g></svg></section>
      <section><h4>المسقط الجانبي</h4><svg viewBox="0 0 420 330" role="img" aria-label="المسقط الجانبي بالأبعاد"><g fill="none" stroke="currentColor" strokeWidth="1.5"><rect x="82" y="28" width="115" height="230"/><path d="M82 278v18h115v-18M62 28H46v230h16"/></g><g fill="currentColor" fontSize="11"><text x="140" y="316" textAnchor="middle">{spec.depth} mm</text><text x="26" y="150" textAnchor="middle" transform="rotate(-90 26 150)">{spec.height} mm</text></g></svg></section>
    </div>
    <div className="measurement-values"><b>جدول الأبعاد التفصيلية</b><div><span>العرض الكلي</span><strong>{spec.width} mm</strong></div><div><span>الارتفاع الكلي</span><strong>{spec.height} mm</strong></div><div><span>العمق الكلي</span><strong>{spec.depth} mm</strong></div><div><span>سماكة الألواح</span><strong>{spec.thickness} mm</strong></div><div><span>عرض الباب التقريبي</span><strong>{doorWidth} mm</strong></div><div><span>العرض الداخلي الصافي</span><strong>{innerWidth} mm</strong></div><div><span>عدد الأبواب / الرفوف</span><strong>{spec.doors} / {spec.shelves}</strong></div><div><span>تباعد الرفوف التقريبي</span><strong>{shelfClearance} mm</strong></div></div>
    <p>مخطط خطّي بالأبعاد فقط، دون خامات أو منظور ثلاثي الأبعاد. الأبعاد الداخلية تقديرية حسب نموذج الخزانة الحالي.</p>
  </div>;
}

function CabinetDrawing2D({ spec }: { spec: CabinetSpec }) {
  const left = 105, top = 72, frontW = 430, frontH = 360;
  const doorW = frontW / spec.doors;
  const shelfY = Array.from({ length: spec.shelves }, (_, i) => top + frontH * (i + 1) / (spec.shelves + 1));
  return <div className="drawing-2d">
    <svg viewBox="0 0 900 540" role="img" aria-label="المسقط الأمامي والجانبي للخزانة">
      <defs><pattern id="drawingGrid" width="20" height="20" patternUnits="userSpaceOnUse"><path d="M 20 0 L 0 0 0 20" fill="none" stroke="#30342d" strokeWidth="0.7"/></pattern></defs>
      <rect width="900" height="540" fill="url(#drawingGrid)"/>
      <g fill="none" stroke="#d5bd86" strokeWidth="2">
        <rect x={left} y={top} width={frontW} height={frontH}/>
        {Array.from({length:spec.doors-1},(_,i)=><line key={"door"+i} x1={left+doorW*(i+1)} y1={top} x2={left+doorW*(i+1)} y2={top+frontH}/>)}
        {shelfY.map((y,i)=><line key={"shelf"+i} x1={left+5} y1={y} x2={left+frontW-5} y2={y} stroke="#8c9a79" strokeWidth="1.5"/>)}
        <rect x="665" y={top} width="110" height={frontH}/>
        <line x1="665" y1={top+frontH} x2="775" y2={top+frontH}/>
        <line x1={left} y1="475" x2={left+frontW} y2="475" stroke="#aaa" strokeWidth="1"/>
        <line x1={left} y1="465" x2={left} y2="485" stroke="#aaa"/>
        <line x1={left+frontW} y1="465" x2={left+frontW} y2="485" stroke="#aaa"/>
        <line x1="70" y1={top} x2="70" y2={top+frontH} stroke="#aaa" strokeWidth="1"/>
        <line x1="60" y1={top} x2="80" y2={top} stroke="#aaa"/>
        <line x1="60" y1={top+frontH} x2="80" y2={top+frontH} stroke="#aaa"/>
        <line x1="665" y1="475" x2="775" y2="475" stroke="#aaa" strokeWidth="1"/>
        <line x1="665" y1="465" x2="665" y2="485" stroke="#aaa"/>
        <line x1="775" y1="465" x2="775" y2="485" stroke="#aaa"/>
      </g>
      <g fill="#e5d7b6" fontSize="15" fontFamily="Arial,sans-serif">
        <text x="320" y="42" textAnchor="middle">FRONT ELEVATION · الواجهة الأمامية</text>
        <text x="720" y="42" textAnchor="middle">SIDE · الجانب</text>
        <text x="320" y="505" textAnchor="middle">{spec.width} mm</text>
        <text x="52" y="255" textAnchor="middle" transform="rotate(-90 52 255)">{spec.height} mm</text>
        <text x="720" y="505" textAnchor="middle">{spec.depth} mm</text>
        <text x="320" y="525" textAnchor="middle" fill="#8c9a79" fontSize="11">Scale: schematic · Units: mm</text>
      </g>
    </svg>
  </div>;
}

export default function EditorPage() {
  const router = useRouter();
  const [spec, setSpec] = useState<CabinetSpec>(defaultCabinet);
  const [undoStack, setUndoStack] = useState<CabinetSpec[]>([]);
  const [redoStack, setRedoStack] = useState<CabinetSpec[]>([]);

  function commitSpec(next: CabinetSpec) {
    setSpec((current) => {
      if (JSON.stringify(current) === JSON.stringify(next)) return current;
      setUndoStack((items) => [...items.slice(-49), current]);
      setRedoStack([]);
      return next;
    });
  }

  function undoChange() {
    setUndoStack((items) => {
      if (!items.length) return items;
      const previous = items[items.length - 1];
      setRedoStack((redo) => [...redo, spec]);
      setSpec(previous);
      return items.slice(0, -1);
    });
  }

  function redoChange() {
    setRedoStack((items) => {
      if (!items.length) return items;
      const next = items[items.length - 1];
      setUndoStack((undo) => [...undo, spec]);
      setSpec(next);
      return items.slice(0, -1);
    });
  }

  useEffect(() => {
    const handleEditorShortcuts = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing = !!target && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));
      if (typing) return;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z") {
        event.preventDefault();
        if (event.shiftKey) redoChange();
        else undoChange();
      } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "y") {
        event.preventDefault();
        redoChange();
      } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        void saveProject();
      }
    };
    window.addEventListener("keydown", handleEditorShortcuts);
    return () => window.removeEventListener("keydown", handleEditorShortcuts);
  });

  const [viewMode, setViewMode] = useState<"3d" | "2d" | "dimensions" | "interactive" | "manufacturing">("3d");
  const [show3dMeasurements, setShow3dMeasurements] = useState(false);
  const [projectId, setProjectId] = useState<string | null>(null);
  const [projectRole, setProjectRole] = useState<"OWNER" | "EDITOR" | "REVIEWER" | "VIEWER">("OWNER");
  const canEdit = projectRole === "OWNER" || projectRole === "EDITOR";
  const [baseVersion, setBaseVersion] = useState<number | undefined>(undefined);
  const [modelExtensions, setModelExtensions] = useState<Record<string, unknown>>({});
  const [projectName, setProjectName] = useState("خزانة ملابس جديدة");
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState("");
  const [historyOpen, setHistoryOpen] = useState(false);
  const [moreActionsOpen, setMoreActionsOpen] = useState(false);
  const [designMenuOpen, setDesignMenuOpen] = useState(false);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const [versions, setVersions] = useState<{ id: string; version: number; note: string | null; createdAt: string; model: Partial<CabinetSpec> }[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [assistantInput, setAssistantInput] = useState("");
  const [assistantBusy, setAssistantBusy] = useState(false);
  const assistantAbortRef = useRef<AbortController | null>(null);
  const [assistantPausedPrompt, setAssistantPausedPrompt] = useState<string | null>(null);
  const [assistantListening, setAssistantListening] = useState(false);
  const [assistantVoice, setAssistantVoice] = useState(true);
  const [assistantImageBusy, setAssistantImageBusy] = useState(false);
  const [referenceDimensionAxis, setReferenceDimensionAxis] = useState<"width" | "height" | "depth" | "diameter">("width");
  const [referenceDimensionMm, setReferenceDimensionMm] = useState("");
  const [assistantLanguage, setAssistantLanguage] = useState<"auto" | "ar" | "en" | "tr">("auto");
  const [assistantElapsed, setAssistantElapsed] = useState(0);

  useEffect(() => {
    if (!assistantBusy) return;
    setAssistantElapsed(0);
    const started = Date.now();
    const timer = window.setInterval(() => setAssistantElapsed(Math.floor((Date.now() - started) / 1000)), 1000);
    return () => window.clearInterval(timer);
  }, [assistantBusy]);
  const [assistantMessages, setAssistantMessages] = useState<{ role: "user" | "assistant"; text: string; status?: "applied" | "info" | "error"; changes?: string[] }[]>([]);
  const [assistantPreview, setAssistantPreview] = useState<{ model: CabinetSpec; changes: string[]; logId?: string } | null>(null);
  const [assistantConversationId, setAssistantConversationId] = useState<string | null>(null);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [dimensionDraft, setDimensionDraft] = useState({ width: String(defaultCabinet.width / 10), height: String(defaultCabinet.height / 10), depth: String(defaultCabinet.depth / 10) });

  useEffect(() => {
    setDimensionDraft({ width: String(spec.width / 10), height: String(spec.height / 10), depth: String(spec.depth / 10) });
  }, [spec.width, spec.height, spec.depth]);

  function commitDimension(key: "width" | "height" | "depth") {
    const raw = dimensionDraft[key].trim().replace(",", ".");
    const centimeters = Number(raw);
    const limits = key === "width" ? { min: 20, max: 600 } : key === "height" ? { min: 20, max: 400 } : { min: 10, max: 200 };
    if (!raw || !Number.isFinite(centimeters) || centimeters < limits.min || centimeters > limits.max) {
      setDimensionDraft((current) => ({ ...current, [key]: String(spec[key] / 10) }));
      setSaveMessage(`قيمة ${key === "width" ? "العرض" : key === "height" ? "الارتفاع" : "العمق"} يجب أن تكون بين ${limits.min} و${limits.max} سم.`);
      return;
    }
    setSaveMessage("");
    update(key, Math.round(centimeters * 10));
  }

  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("project");
    if (!id) return;
    setProjectId(id);
    fetch("/api/projects/" + encodeURIComponent(id), { credentials: "same-origin", cache: "no-store" })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "تعذر تحميل المشروع.");
        setProjectName(data.project.name);
        if (typeof data.project.latestVersion === "number") setBaseVersion(data.project.latestVersion);
        if (["OWNER", "EDITOR", "REVIEWER", "VIEWER"].includes(data.project.role)) setProjectRole(data.project.role);
        const model = data.project.model as Record<string, unknown>;
        if (model && typeof model === "object" && "width" in model) {
          const { width, height, depth, doors, shelves, thickness, finish, ...extensions } = model;
          setModelExtensions(extensions);
          setSpec({ ...defaultCabinet, width: width as number, height: height as number, depth: depth as number, doors: doors as number, shelves: shelves as number, thickness: thickness as number, finish: finish as CabinetSpec["finish"] });
        } else if (model && (model.kind === "table" || model.kind === "chair")) {
          setModelExtensions({ furniture: model });
        }
      })
      .catch((error) => setSaveMessage(error instanceof Error ? error.message : "تعذر تحميل المشروع."));
  }, []);

  async function sendAssistantText(message: string) {
    const cleanMessage = message.trim();
    if (!cleanMessage || assistantBusy || !canEdit) return;
    setAssistantMessages((items) => [...items, { role: "user", text: cleanMessage }]);
    setAssistantInput("");
    setAssistantPausedPrompt(null);
    setAssistantBusy(true);
    const controller = new AbortController();
    assistantAbortRef.current = controller;
    const timeout = window.setTimeout(() => controller.abort(), 65_000);
    try {
      const response = await fetch("/api/assistant/translate", {
        method: "POST", headers: { "Content-Type": "application/json" },
        credentials: "same-origin", body: JSON.stringify({ message: cleanMessage, model: spec, language: assistantLanguage, projectId: projectId ?? undefined }),
        signal: controller.signal
      });
      let data: { error?: string; reply?: string; model?: CabinetSpec; changes?: string[]; commands?: unknown[]; applied?: boolean } = {};
      try { data = await response.json(); } catch { /* non-JSON error page */ }
      if (!response.ok) throw new Error(data.error || "تعذر الاتصال بمساعد التصميم.");
      const changes = Array.isArray(data.changes) ? data.changes : [];
      let logId: string | undefined;
      if (assistantConversationId) {
        try {
          const logged = await fetch("/api/assistant/conversations/" + encodeURIComponent(assistantConversationId) + "/record", { method: "POST", headers: { "Content-Type": "application/json" }, credentials: "same-origin", body: JSON.stringify({ requestText: cleanMessage, reply: data.reply || "تم تحليل الطلب.", commands: Array.isArray(data.commands) ? data.commands : [], changes }) });
          const loggedData = await logged.json();
          if (logged.ok) logId = loggedData.commandLog?.id;
        } catch { /* command execution remains available if audit storage is temporarily unavailable */ }
      }
      if (data.model && changes.length > 0) setAssistantPreview({ model: data.model, changes, logId });
      const applied = Boolean(data.applied && changes.length > 0);
      const reply = (data.reply || "") + (applied ? " · احفظ المشروع لتثبيت التغيير." : "");
      setAssistantMessages((items) => [...items, { role: "assistant", text: reply, status: applied ? "applied" : "info", changes: applied ? changes : undefined }]);
      if (assistantVoice && reply && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(reply);
        utterance.lang = assistantSpeechLocale(assistantLanguage, cleanMessage);
        window.speechSynthesis.speak(utterance);
      }
    } catch (error) {
      if (controller.signal.aborted) setAssistantPausedPrompt(cleanMessage);
      else {
        const offline = error instanceof TypeError;
        const messageText = offline ? "تعذر الاتصال بالخادم. تحقق من الإنترنت وحاول مرة أخرى." : error instanceof Error ? error.message : "حدث خطأ.";
        setAssistantMessages((items) => [...items, { role: "assistant", text: messageText, status: "error" }]);
      }
    } finally {
      window.clearTimeout(timeout);
      if (assistantAbortRef.current === controller) assistantAbortRef.current = null;
      setAssistantBusy(false);
    }
  }

  function applyAssistantPreview() {
    if (!assistantPreview) return;
    commitSpec(assistantPreview.model);
    if (assistantPreview.logId && assistantConversationId) void fetch("/api/assistant/conversations/" + encodeURIComponent(assistantConversationId) + "/record", { method: "PATCH", headers: { "Content-Type": "application/json" }, credentials: "same-origin", body: JSON.stringify({ logId: assistantPreview.logId, status: "APPLIED" }) });
    setAssistantPreview(null);
    setAssistantMessages((items) => [...items, { role: "assistant", text: "تم تطبيق التعديلات على مساحة العمل. يمكنك التراجع عنها باستخدام زر التراجع.", status: "applied" }]);
  }

  function cancelAssistantPreview() {
    if (assistantPreview?.logId && assistantConversationId) void fetch("/api/assistant/conversations/" + encodeURIComponent(assistantConversationId) + "/record", { method: "PATCH", headers: { "Content-Type": "application/json" }, credentials: "same-origin", body: JSON.stringify({ logId: assistantPreview.logId, status: "CANCELLED" }) });
    setAssistantPreview(null);
  }

  async function sendAssistantMessage(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await sendAssistantText(assistantInput);
  }

  function pauseAssistantRequest() {
    if (assistantBusy) assistantAbortRef.current?.abort();
  }

  function cancelAssistantRequest() {
    assistantAbortRef.current?.abort();
    setAssistantPausedPrompt(null);
    setAssistantInput("");
    setAssistantMessages((items) => [...items, { role: "assistant", text: "تم إلغاء الطلب. لم يتم استكماله.", status: "info" }]);
  }

  function toggleAssistantListening() {
    type RecognitionResult = { 0: { transcript: string } };
    type RecognitionEvent = { results: { 0: RecognitionResult } };
    type Recognition = { lang: string; interimResults: boolean; onresult: ((event: RecognitionEvent) => void) | null; onend: (() => void) | null; onerror: (() => void) | null; start: () => void };
    type RecognitionConstructor = new () => Recognition;
    const browserWindow = window as Window & { SpeechRecognition?: RecognitionConstructor; webkitSpeechRecognition?: RecognitionConstructor };
    const RecognitionApi = browserWindow.SpeechRecognition || browserWindow.webkitSpeechRecognition;
    if (assistantListening) return;
    if (!RecognitionApi) {
      setAssistantMessages((items) => [...items, { role: "assistant", text: "التحدث الصوتي غير مدعوم في هذا المتصفح. جرّب Chrome أو استخدم الكتابة.", status: "info" }]);
      return;
    }
    const recognition = new RecognitionApi();
    recognition.lang = assistantLanguage === "auto" ? (navigator.language || "ar-SA") : assistantLanguage === "ar" ? "ar-SA" : assistantLanguage === "tr" ? "tr-TR" : "en-US";
    recognition.interimResults = false;
    recognition.onresult = (event) => setAssistantInput((current) => (current ? current + " " : "") + event.results[0][0].transcript);
    recognition.onend = () => setAssistantListening(false);
    recognition.onerror = () => setAssistantListening(false);
    setAssistantListening(true);
    recognition.start();
  }

  async function analyzeAssistantImage(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]; event.target.value = ""; if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) { setAssistantMessages(items => [...items, { role: "assistant", text: "اختر صورة JPG أو PNG أو WebP.", status: "error" }]); return; }
    if (file.size > 5 * 1024 * 1024) { setAssistantMessages(items => [...items, { role: "assistant", text: "حجم الصورة يجب ألا يتجاوز 5 ميغابايت.", status: "error" }]); return; }
    const referenceText = referenceDimensionMm.trim();
    const referenceMillimeters = referenceText ? Number(referenceText) : undefined;
    if (referenceText && (!Number.isInteger(referenceMillimeters) || (referenceMillimeters ?? 0) < 1 || (referenceMillimeters ?? 0) > 10000)) {
      setAssistantMessages(items => [...items, { role: "assistant", text: "القياس المرجعي يجب أن يكون رقماً صحيحاً بين 1 و10000 mm.", status: "error" }]); return;
    }
    setAssistantImageBusy(true); setAssistantMessages(items => [...items, { role: "user", text: "تحليل الصورة: " + file.name }]);
    try {
      const imageData = await new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => { const value = typeof reader.result === "string" ? reader.result : ""; const comma = value.indexOf(","); if (comma < 0) reject(new Error("تعذر قراءة الصورة.")); else resolve(value.slice(comma + 1)); }; reader.onerror = () => reject(new Error("تعذر قراءة ملف الصورة.")); reader.readAsDataURL(file); });
      const response = await fetch("/api/assistant/image", { method: "POST", headers: { "Content-Type": "application/json" }, credentials: "same-origin", body: JSON.stringify({ imageData, mimeType: file.type, language: assistantLanguage, referenceDimension: referenceMillimeters === undefined ? undefined : { axis: referenceDimensionAxis, millimeters: referenceMillimeters } }) });
      const data = await response.json(); if (!response.ok) throw new Error(data.error || "تعذر تحليل الصورة.");
      const a = data.analysis;
      const report = [a.summary, "المنتج الظاهر: " + a.detected_product, "المكونات: " + (a.visible_components || []).join("، "), "الأبعاد التقريبية: " + (a.approximate_dimensions || []).map((x: {axis:string;estimate:string;confidence:string}) => x.axis + ": " + x.estimate + " (" + x.confidence + ")").join("؛ "), "الخامات: " + (a.materials_and_finishes || []).join("، "), "المعلومات المطلوبة: " + (a.missing_information || []).join("، "), "ملاحظات السلامة: " + (a.safety_notes || []).join("، "), data.notice].filter(Boolean).join("\n");
      setAssistantMessages(items => [...items, { role: "assistant", text: report, status: "info" }]);
    } catch (error) { setAssistantMessages(items => [...items, { role: "assistant", text: error instanceof Error ? error.message : "حدث خطأ أثناء تحليل الصورة.", status: "error" }]); }
    finally { setAssistantImageBusy(false); }
  }

  async function openHistory() {
    if (!projectId) return;
    setHistoryOpen(true);
    setHistoryLoading(true);
    try {
      const response = await fetch("/api/projects/" + encodeURIComponent(projectId) + "/versions", { credentials: "same-origin", cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "تعذر تحميل سجل النسخ.");
      setVersions(data.versions || []);
    } catch (error) {
      setSaveMessage(error instanceof Error ? error.message : "تعذر تحميل سجل النسخ.");
    } finally {
      setHistoryLoading(false);
    }
  }

  function restoreVersion(version: { model: Partial<CabinetSpec>; version: number }) {
    const { width, height, depth, doors, shelves, thickness, finish, ...extensions } = version.model as Partial<CabinetSpec> & Record<string, unknown>;
    setModelExtensions(extensions);
    commitSpec({ ...defaultCabinet, width: width ?? defaultCabinet.width, height: height ?? defaultCabinet.height, depth: depth ?? defaultCabinet.depth, doors: doors ?? defaultCabinet.doors, shelves: shelves ?? defaultCabinet.shelves, thickness: thickness ?? defaultCabinet.thickness, finish: finish ?? defaultCabinet.finish });
    setHistoryOpen(false);
    setSaveMessage("تم تحميل النسخة " + version.version + " في المحرر. احفظها لتثبيت التغييرات.");
  }

  async function downloadDxf() {
    const id = await saveProject();
    if (id) window.location.href = "/api/projects/" + encodeURIComponent(id) + "/export/dxf";
  }

  async function downloadPdf() {
    const id = await saveProject();
    if (id) window.location.href = "/api/projects/" + encodeURIComponent(id) + "/export/pdf";
  }

  async function downloadCutList() {
    const id = await saveProject();
    if (id) window.location.href = "/api/projects/" + encodeURIComponent(id) + "/cut-list?format=csv";
  }

  async function downloadMaterialsList() {
    const id = await saveProject();
    if (id) window.location.href = "/api/projects/" + encodeURIComponent(id) + "/cut-list?format=materials-csv";
  }

  async function downloadManufacturingPdf() {
    const id = await saveProject();
    if (id) window.location.href = "/api/projects/" + encodeURIComponent(id) + "/cut-list?format=pdf";
  }

  async function downloadSheetLayoutDxf() {
    const id = await saveProject();
    if (id) window.location.href = "/api/projects/" + encodeURIComponent(id) + "/cut-list?format=dxf";
  }

  async function downloadRotatedSheetLayoutDxf() {
    const id = await saveProject();
    if (id) window.location.href = "/api/projects/" + encodeURIComponent(id) + "/cut-list?format=dxf&rotation=1";
  }

  async function saveProject(): Promise<string | null> {
    // Reviewers and viewers can open and export a shared project but never save; the server enforces this too.
    if (!canEdit && projectId) {
      setSaveMessage("صلاحيتك في هذا المشروع للقراءة فقط؛ لم يتم حفظ أي تعديل.");
      return projectId;
    }
    if (errors.length) {
      setSaveMessage("صحّح المقاسات قبل الحفظ.");
      return null;
    }
    setSaving(true);
    setSaveMessage("");
    try {
      let id = projectId;
      // New projects start with no versions; existing ones send the version this tab last loaded or saved.
      const saveBase = id ? baseVersion : 0;
      if (!id) {
        const created = await fetch("/api/projects", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify({ name: projectName, category: "wardrobe", model: { ...modelExtensions, ...spec } })
        });
        const createdData = await created.json();
        if (!created.ok) throw new Error(createdData.error || "تعذر إنشاء المشروع.");
        id = createdData.project.id as string;
        setBaseVersion(0);
        setProjectId(id);
        router.replace("/editor?project=" + encodeURIComponent(id));
      }
      const renameResponse = await fetch("/api/projects/" + encodeURIComponent(id), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ name: projectName })
      });
      const renameData = await renameResponse.json();
      if (!renameResponse.ok) throw new Error(renameData.error || "تعذر تحديث اسم المشروع.");

      const response = await fetch("/api/projects/" + encodeURIComponent(id) + "/versions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ model: { ...modelExtensions, ...spec }, note: "حفظ من محرر التصميم", ...(saveBase !== undefined ? { baseVersion: saveBase } : {}) })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "تعذر حفظ التصميم.");
      setBaseVersion(data.version.version);
      setSaveMessage("تم حفظ التصميم · النسخة " + data.version.version);
      return id;
    } catch (error) {
      setSaveMessage(error instanceof Error ? error.message : "حدث خطأ أثناء الحفظ.");
      return null;
    } finally {
      setSaving(false);
    }
  }
  const errors = useMemo(() => validateCabinet(spec), [spec]);
  // Never let a malformed/legacy model crash the entire editor while validation is visible.
  const materials = useMemo(() => errors.length ? [] : buildCabinetMaterialsList(spec), [spec, errors]);
  const update = (key: keyof CabinetSpec, value: number | string) => commitSpec({ ...spec, [key]: value });
  const reset = () => setResetConfirmOpen(true);
  const confirmReset = () => { commitSpec(defaultCabinet); setResetConfirmOpen(false); };

  return <main className="editor-shell">
    <header className="editor-topbar"><Link href="/" className="editor-brand"><span className="brand-mark-logo"><img className="brand-logo" src="/brand/blora-cad-logo-64.png" alt="" width={32} height={32}/></span> BLORA CAD</Link><div className="editor-project-name"><span>المشاريع</span><b>/</b><input aria-label="اسم المشروع" value={projectName} onChange={(e) => setProjectName(e.target.value)} maxLength={120}/><small>{projectId ? (canEdit ? "محفوظ" : "قراءة فقط") : "مشروع جديد"}</small></div><div className="editor-actions"><Link className="editor-ghost" href={"/editor/furniture" + (projectId ? "?project=" + encodeURIComponent(projectId) : "")}>أثاث متنوع</Link>{projectId && <ProjectMembers projectId={projectId} role={projectRole} onLeft={() => { window.location.href = "/"; }}/>}{projectId && <ProjectCollab projectId={projectId} mode="cabinet" baseVersion={baseVersion} onLoadLatest={() => window.location.reload()}/>}<button className="editor-ghost" onClick={undoChange} disabled={!undoStack.length} title="تراجع · Ctrl/⌘ + Z"><Undo2 size={15}/> تراجع</button><button className="editor-ghost" onClick={redoChange} disabled={!redoStack.length} title="إعادة · Ctrl/⌘ + Y"><Redo2 size={15}/> إعادة</button><div className="editor-more-actions"><button className="editor-ghost editor-more-trigger" type="button" aria-expanded={moreActionsOpen} aria-haspopup="menu" onClick={() => setMoreActionsOpen((open) => !open)}><ChevronDown size={15}/> تصدير</button>{moreActionsOpen&&<div className="editor-more-menu" role="menu"><button role="menuitem" onClick={() => { setMoreActionsOpen(false); void downloadDxf(); }} disabled={!projectId}><Download size={15}/> DXF</button><button role="menuitem" onClick={() => { setMoreActionsOpen(false); void downloadPdf(); }} disabled={!projectId}><Download size={15}/> PDF</button><button role="menuitem" onClick={() => { setMoreActionsOpen(false); void downloadCutList(); }} disabled={!projectId}><Download size={15}/> قائمة القص CSV</button><button role="menuitem" onClick={() => { setMoreActionsOpen(false); void downloadMaterialsList(); }} disabled={!projectId}><Download size={15}/> قائمة المشتريات CSV</button><button role="menuitem" onClick={() => { setMoreActionsOpen(false); void downloadManufacturingPdf(); }} disabled={!projectId}><Download size={15}/> ملف التصنيع PDF</button><button role="menuitem" onClick={() => { setMoreActionsOpen(false); void downloadSheetLayoutDxf(); }} disabled={!projectId}><Download size={15}/> توزيع الألواح DXF (بدون تدوير)</button><button role="menuitem" onClick={() => { setMoreActionsOpen(false); void downloadRotatedSheetLayoutDxf(); }} disabled={!projectId}><Download size={15}/> توزيع محسّن للألواح DXF (مع التدوير)</button></div>}</div><div className="editor-more-actions"><button className="editor-ghost editor-more-trigger" type="button" aria-expanded={designMenuOpen} aria-haspopup="menu" onClick={() => setDesignMenuOpen((open) => !open)} title="سجل النسخ وإعادة ضبط التصميم"><ChevronDown size={15}/> خيارات</button>{designMenuOpen&&<div className="editor-more-menu" role="menu"><button role="menuitem" onClick={() => { setDesignMenuOpen(false); void openHistory(); }} disabled={!projectId}><History size={15}/> سجل النسخ</button><button role="menuitem" onClick={() => { setDesignMenuOpen(false); reset(); }} title="شرح قبل إعادة التصميم للقيم الافتراضية"><RotateCcw size={15}/> إعادة ضبط التصميم</button></div>}</div><button className="editor-save" title="حفظ · Ctrl/⌘ + S" onClick={saveProject} disabled={saving || errors.length > 0}><Save size={15}/> {saving ? "جارٍ الحفظ..." : "حفظ المشروع"}</button></div></header>
    <div className="editor-workspace">
      <aside className="properties-panel"><div className="panel-title"><SlidersHorizontal size={17}/><div><b>خصائص التصميم</b><small>PARAMETRIC CONTROLS</small></div></div>
        <div className="property-section"><h3>الأبعاد الأساسية <span>MM</span></h3>
          {([{key:"width",label:"العرض"},{key:"height",label:"الارتفاع"},{key:"depth",label:"العمق"}] as const).map((item) => <label className="number-field" key={item.key}><span>{item.label}</span><div><input type="number" inputMode="decimal" min="1" step="0.1" value={dimensionDraft[item.key]} onChange={(e) => setDimensionDraft((current) => ({ ...current, [item.key]: e.target.value }))} onBlur={() => commitDimension(item.key)} onKeyDown={(e) => { if (e.key === "Enter") { e.currentTarget.blur(); } }}/><small>سم</small></div></label>)}
        </div>
        <div className="property-section"><h3>التقسيم الداخلي</h3>
          <label className="number-field"><span>عدد الأبواب</span><div><input data-testid="cabinet-doors-count" type="number" min="1" max="12" step="any" value={spec.doors} onChange={(e) => update("doors", Number(e.target.value))}/><small>باب</small></div></label>
          <label className="number-field"><span>عدد الرفوف</span><div><input data-testid="cabinet-shelves-count" type="number" min="0" max="20" step="any" value={spec.shelves} onChange={(e) => update("shelves", Number(e.target.value))}/><small>رف</small></div></label>
          <label className="number-field"><span>سماكة الألواح</span><div><input type="number" min="12" max="40" value={spec.thickness} onChange={(e) => update("thickness", Number(e.target.value))}/><small>مم</small></div></label>
        </div>
        <div className="property-section"><h3>الخامة والتشطيب</h3><label className="select-field"><span>اللون / الخامة</span><select value={spec.finish} onChange={(e) => update("finish", e.target.value)}><option value="oak">بلوط طبيعي</option><option value="walnut">جوز داكن</option><option value="black">أسود مطفي</option></select><ChevronDown size={15}/></label></div>
        <section className="property-section"><h3>احتياجات المشروع <span>مواد وقطع</span></h3><div className="materials-takeoff">{materials.map((item)=><div className="materials-takeoff-row" key={item.code}><span><b>{item.item}</b><small>{item.specification}</small></span><strong>{item.quantity} <i>{item.unit === "piece" ? "قطعة" : item.unit === "meter" ? "متر" : "لوح"}</i></strong></div>)}</div><small className="materials-note">الكميات المحسوبة للألواح دقيقة وفق نموذج القص الحالي. أعداد المفصلات والبراغي وحوامل الرفوف تقديرية وتحتاج تأكيد نوع القطع قبل الشراء.</small></section>
        {errors.length > 0 && <div className="validation-box"><b>يرجى مراجعة القيم</b>{errors.map((error) => <small key={error}>{error}</small>)}</div>}
        <div className="panel-footnote">أدخل العرض والارتفاع والعمق بالسنتيمتر. تُحفظ الأبعاد داخلياً بالميليمتر. احفظ التصميم لإنشاء نسخة محفوظة يمكنك الرجوع إليها.</div>
      </aside>
      <section className="canvas-area"><div className="canvas-toolbar"><div><button className={viewMode === "3d" ? "view-active" : ""} onClick={() => setViewMode("3d")}><Eye size={15}/> منظور</button><button className={viewMode === "2d" ? "view-active" : ""} onClick={() => setViewMode("2d")}><Grid2X2 size={15}/> واجهات 2D</button><button className={viewMode === "dimensions" ? "view-active" : ""} onClick={() => setViewMode("dimensions")}>مخطط القياسات</button><button className={show3dMeasurements ? "view-active" : ""} onClick={() => { setViewMode("3d"); setShow3dMeasurements((value) => !value); }}> {show3dMeasurements ? "إخفاء القياسات" : "إظهار القياسات"} </button><button className={viewMode === "interactive" ? "view-active" : ""} onClick={() => setViewMode("interactive")}>3D تفاعلي</button><button className={viewMode === "manufacturing" ? "view-active" : ""} onClick={() => setViewMode("manufacturing")}>تفاصيل التصنيع</button></div><span>وحدة الإدخال: سم · الرسومات الفنية: مم</span></div>{viewMode === "3d" ? <><CabinetViewport spec={spec}/>{show3dMeasurements && <DimensionInspector spec={spec} onUpdate={(key,value) => update(key,value)}/>}</> : viewMode === "2d" ? <CabinetDrawing2D spec={spec}/> : viewMode === "dimensions" ? <><CabinetMeasurementPlan spec={spec}/><DimensionInspector spec={spec} onUpdate={(key,value) => update(key,value)}/></> : viewMode === "interactive" ? <CabinetInteractiveViewport spec={spec}/> : <CabinetManufacturingPanel spec={spec}/>}<div className="save-message" role="status">{saveMessage}</div><div className="dimension-strip"><div><small>العرض</small><b>{(spec.width / 10).toLocaleString("en-US")} <i>سم</i></b></div><div><small>الارتفاع</small><b>{(spec.height / 10).toLocaleString("en-US")} <i>سم</i></b></div><div><small>العمق</small><b>{(spec.depth / 10).toLocaleString("en-US")} <i>سم</i></b></div><div><small>عدد الأبواب</small><b>{spec.doors}</b></div></div></section>
    </div>
    <button className="assistant-fab" type="button" onClick={() => setAssistantOpen((open) => !open)} aria-label="فتح مساعد BLORA CAD" aria-expanded={assistantOpen}><MessageCircle size={19}/><span>مساعد BLORA CAD</span></button>
    {assistantOpen && <section className="assistant-drawer" aria-label="محادثة مساعد BLORA CAD">
      <div className="assistant-drawer-head"><div><b><Sparkles size={16}/> مساعد BLORA CAD الذكي</b><small>محادثتك وتعديلاتك تبقى ظاهرة أثناء العمل</small></div><button type="button" onClick={() => setAssistantOpen(false)} aria-label="إغلاق"><X size={18}/></button></div>
      <div className="assistant-mini-log" aria-live="polite">{assistantMessages.length === 0 ? <p>ابدأ بكتابة طلب مثل: اجعل العرض 240 سم والارتفاع 220 سم.</p> : assistantMessages.map((item,index)=><div className={"assistant-bubble " + item.role + (item.status ? " " + item.status : "")} key={index}><b className="assistant-speaker">{item.role === "user" ? "أنت · طلبك" : "مساعد BLORA CAD"}</b>{item.status === "applied" && <b className="assistant-status">✓ تم تطبيق التعديل</b>}{item.status === "error" && <b className="assistant-status">تعذر تنفيذ الطلب</b>}<span>{item.text}</span>{item.changes && item.changes.length > 0 && <ul className="assistant-changes">{item.changes.map((change)=><li key={change}>{change}</li>)}</ul>}</div>)}</div>
      {assistantPreview && <div className="assistant-preview" role="status"><b>معاينة التعديلات قبل التطبيق</b><ul>{assistantPreview.changes.map(change => <li key={change}>{change}</li>)}</ul><div><button type="button" onClick={applyAssistantPreview}>تطبيق التعديلات</button><button type="button" onClick={cancelAssistantPreview}>إلغاء</button></div></div>}
       <div className="assistant-image-reference"><label>البعد المرجعي الظاهر<select value={referenceDimensionAxis} onChange={event => setReferenceDimensionAxis(event.target.value as "width" | "height" | "depth" | "diameter")}><option value="width">العرض</option><option value="height">الارتفاع</option><option value="depth">العمق</option><option value="diameter">القطر</option></select></label><label>القياس الحقيقي (mm)<input type="number" min="1" max="10000" step="1" value={referenceDimensionMm} onChange={event => setReferenceDimensionMm(event.target.value)} placeholder="مثلاً 600"/></label><small>اختياري: أدخل قياساً معروفاً لجزء ظاهر بوضوح في الصورة لتحسين التقدير. النتيجة تقريبية وتتأثر بالمنظور.</small></div>
      <div className="assistant-compose-tools"><label className="assistant-image-picker"><input type="file" accept="image/jpeg,image/png,image/webp" onChange={analyzeAssistantImage} disabled={assistantBusy || assistantImageBusy}/><span>{assistantImageBusy ? assistantUiText(assistantLanguage,"analyzingImage") : assistantUiText(assistantLanguage,"analyzeImage")}</span></label><label className="assistant-language-picker">{assistantUiText(assistantLanguage,"language")}<select value={assistantLanguage} onChange={event=>setAssistantLanguage(event.target.value as "auto"|"ar"|"en"|"tr")} aria-label="لغة المساعد"><option value="auto">{assistantUiText(assistantLanguage,"automatic")}</option><option value="ar">{assistantUiText(assistantLanguage,"arabic")}</option><option value="en">{assistantUiText(assistantLanguage,"english")}</option><option value="tr">{assistantUiText(assistantLanguage,"turkish")}</option></select></label><button type="button" onClick={toggleAssistantListening} disabled={assistantBusy || assistantListening}><Mic size={14}/>{assistantListening ? assistantUiText(assistantLanguage,"listening") : assistantUiText(assistantLanguage,"speak")}</button><button type="button" onClick={() => setAssistantVoice(value => !value)} aria-pressed={assistantVoice}><Volume2 size={14}/>{assistantVoice ? assistantUiText(assistantLanguage,"voiceOn") : assistantUiText(assistantLanguage,"voiceOff")}</button></div>
      <form onSubmit={sendAssistantMessage}><input value={assistantInput} onChange={(e)=>setAssistantInput(e.target.value)} placeholder={assistantUiText(assistantLanguage,"messagePlaceholder")} maxLength={2000} disabled={assistantBusy || !canEdit}/><button type="submit" disabled={assistantBusy || !canEdit || !assistantInput.trim()} aria-label="إرسال الطلب"><Send size={16}/></button></form>
      {assistantBusy && <div className="assistant-run-controls"><small>مساعد التصميم يعالج طلبك... {assistantElapsed} ث</small><button type="button" onClick={pauseAssistantRequest}><Pause size={13}/> إيقاف مؤقت</button><button type="button" onClick={cancelAssistantRequest}><Square size={12}/> إلغاء</button></div>}
      {!assistantBusy && assistantPausedPrompt && <div className="assistant-run-controls"><small>توقف الطلب قبل اكتماله.</small><button type="button" onClick={() => void sendAssistantText(assistantPausedPrompt)}><Play size={13}/> متابعة</button><button type="button" onClick={() => setAssistantPausedPrompt(null)}><Square size={12}/> إلغاء</button></div>}
      <AssistantConversationPanel projectId={projectId ?? undefined} title="محادثة المساعد المحفوظة" compact onConversationReady={setAssistantConversationId}/>
    </section>}
    {resetConfirmOpen && <div className="reset-confirm-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setResetConfirmOpen(false); }}><section className="reset-confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="reset-confirm-title"><div className="reset-confirm-icon"><RotateCcw size={21}/></div><h2 id="reset-confirm-title">ما معنى إعادة الضبط؟</h2><p>إعادة الضبط تعيد تصميم الخزانة الحالي إلى الإعدادات الافتراضية، مثل العرض والارتفاع والعمق وعدد الأبواب والرفوف والخامة.</p><p>ستختفي التعديلات الحالية من مساحة العمل. النسخ المحفوظة سابقاً في سجل النسخ لا تُحذف، لكن التغييرات غير المحفوظة لن تُستعاد تلقائياً.</p><p className="reset-undo-note">إذا أكدت العملية، يمكنك الرجوع عن إعادة الضبط مباشرةً باستخدام زر «تراجع» أو Ctrl + Z.</p><div className="reset-confirm-actions"><button type="button" className="reset-cancel" onClick={() => setResetConfirmOpen(false)}>لا، رجوع للتصميم</button><button type="button" className="reset-accept" onClick={confirmReset}>نعم، إعادة الضبط</button></div></section></div>}
    {historyOpen && <div className="history-backdrop" onClick={() => setHistoryOpen(false)}><section className="history-panel" onClick={(event) => event.stopPropagation()}><div className="history-heading"><div><b>سجل نسخ المشروع</b><small>اختر نسخة لتحميل إعداداتها إلى المحرر</small></div><button onClick={() => setHistoryOpen(false)}>×</button></div>{historyLoading ? <p className="history-empty">جارٍ تحميل النسخ...</p> : versions.length === 0 ? <p className="history-empty">لا توجد نسخ محفوظة لهذا المشروع.</p> : versions.map((version) => <article className="history-item" key={version.id}><div><b>النسخة {version.version}</b><small>{version.note || "حفظ التصميم"} · {new Date(version.createdAt).toLocaleString("en-US")}</small></div><button onClick={() => restoreVersion(version)}>استعادة</button></article>)}</section></div>}
  </main>;
}

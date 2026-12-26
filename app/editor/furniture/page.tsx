"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { applyStudioLook } from "@/lib/three-studio";
import { surfaceTexture } from "@/lib/solid-textures";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import Link from "next/link";
import AssistantConversationPanel from "@/app/components/AssistantConversationPanel";
import { Download, Save, Sofa, Table2 } from "lucide-react";
import { buildFurnitureProductCutList, validateFurnitureProduct, type FurnitureProductSpec } from "@/lib/furniture-products";
import { estimateFurnitureProductCost } from "@/lib/furniture-product-costing";
import { buildFurnitureManufacturingPlan, buildFurnitureSheetDxf, defaultFurnitureManufacturingSettings } from "@/lib/furniture-manufacturing";
import "./furniture.css";

const defaultTable: FurnitureProductSpec = {
  kind: "table", widthMm: 1200, depthMm: 700, heightMm: 750,
  topThicknessMm: 30, legSectionMm: 60, legInsetMm: 50, finish: "oak"
};
const defaultBed: FurnitureProductSpec = { kind: "bed", widthMm: 1600, lengthMm: 2000, headboardHeightMm: 1100, platformHeightMm: 350, railThicknessMm: 30, slatCount: 12, finish: "oak" };
const defaultShelf: FurnitureProductSpec = { kind: "shelf", widthMm: 900, heightMm: 1800, depthMm: 300, boardThicknessMm: 18, shelfCount: 4, finish: "oak" };
const defaultChair: FurnitureProductSpec = {
  kind: "chair", widthMm: 460, depthMm: 480, heightMm: 900,
  seatHeightMm: 450, seatThicknessMm: 25, legSectionMm: 40,
  backrestThicknessMm: 20, finish: "oak"
};

type Field = { key: string; label: string; min: number; max: number; value: number; unit: string };

function fieldsFor(spec: FurnitureProductSpec): Field[] {
  if (spec.kind === "table") return [
    { key: "widthMm", label: "العرض", min: 400, max: 3000, value: spec.widthMm, unit: "mm" },
    { key: "depthMm", label: "العمق", min: 300, max: 1500, value: spec.depthMm, unit: "mm" },
    { key: "heightMm", label: "الارتفاع", min: 350, max: 1200, value: spec.heightMm, unit: "mm" },
    { key: "topThicknessMm", label: "سماكة السطح", min: 12, max: 80, value: spec.topThicknessMm, unit: "mm" },
    { key: "legSectionMm", label: "مقطع الأرجل", min: 30, max: 150, value: spec.legSectionMm, unit: "mm" },
    { key: "legInsetMm", label: "إزاحة الأرجل", min: 0, max: 250, value: spec.legInsetMm, unit: "mm" }
  ];
  if (spec.kind === "bed") return [
    { key: "widthMm", label: "عرض السرير", min: 800, max: 2400, value: spec.widthMm, unit: "mm" },
    { key: "lengthMm", label: "طول السرير", min: 1800, max: 2400, value: spec.lengthMm, unit: "mm" },
    { key: "headboardHeightMm", label: "ارتفاع رأس السرير", min: 500, max: 1800, value: spec.headboardHeightMm, unit: "mm" },
    { key: "platformHeightMm", label: "ارتفاع القاعدة", min: 150, max: 700, value: spec.platformHeightMm, unit: "mm" },
    { key: "railThicknessMm", label: "سماكة الجوانب", min: 18, max: 80, value: spec.railThicknessMm, unit: "mm" },
    { key: "slatCount", label: "عدد عوارض القاعدة", min: 4, max: 40, value: spec.slatCount, unit: "قطعة" }
  ];
  if (spec.kind === "shelf") return [
    { key: "widthMm", label: "عرض وحدة الرفوف", min: 200, max: 2400, value: spec.widthMm, unit: "mm" },
    { key: "heightMm", label: "ارتفاع وحدة الرفوف", min: 300, max: 2800, value: spec.heightMm, unit: "mm" },
    { key: "depthMm", label: "عمق وحدة الرفوف", min: 120, max: 800, value: spec.depthMm, unit: "mm" },
    { key: "boardThicknessMm", label: "سماكة الألواح", min: 12, max: 50, value: spec.boardThicknessMm, unit: "mm" },
    { key: "shelfCount", label: "عدد الرفوف الداخلية", min: 1, max: 20, value: spec.shelfCount, unit: "قطعة" }
  ];
  return [
    { key: "widthMm", label: "عرض الكرسي", min: 350, max: 900, value: spec.widthMm, unit: "mm" },
    { key: "depthMm", label: "عمق الكرسي", min: 350, max: 900, value: spec.depthMm, unit: "mm" },
    { key: "heightMm", label: "الارتفاع الكلي", min: 650, max: 1400, value: spec.heightMm, unit: "mm" },
    { key: "seatHeightMm", label: "ارتفاع المقعد", min: 350, max: 550, value: spec.seatHeightMm, unit: "mm" },
    { key: "seatThicknessMm", label: "سماكة المقعد", min: 12, max: 60, value: spec.seatThicknessMm, unit: "mm" },
    { key: "legSectionMm", label: "مقطع الأرجل", min: 25, max: 80, value: spec.legSectionMm, unit: "mm" },
    { key: "backrestThicknessMm", label: "سماكة الظهر", min: 12, max: 50, value: spec.backrestThicknessMm, unit: "mm" }
  ];
}

function FurnitureThreeViewport({ spec }: { spec: FurnitureProductSpec }) {
  const mountRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const groupRef = useRef<THREE.Group | null>(null);

  useEffect(() => {
    const host = mountRef.current;
    if (!host) return;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#20231f");
    const camera = new THREE.PerspectiveCamera(38, Math.max(1, host.clientWidth) / Math.max(1, host.clientHeight), 1, 30000);
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });applyStudioLook(renderer,scene);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(host.clientWidth, host.clientHeight, false);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    host.appendChild(renderer.domElement);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.minDistance = 250;
    controls.maxDistance = 12000;
    controls.maxPolarAngle = Math.PI * 0.49;
    scene.add(new THREE.HemisphereLight(0xffffff, 0x45443c, 2));
    const key = new THREE.DirectionalLight(0xffe2ae, 2.8);
    key.position.set(2200, 3600, 2600);
    key.castShadow = true;
    scene.add(key);
    const fill = new THREE.PointLight(0xffd58a, 1.1, 12000);
    fill.position.set(-1200, 1800, 900);
    scene.add(fill);
    const floor = new THREE.GridHelper(6000, 30, 0x55594e, 0x383c35);
    floor.position.y = -2;
    scene.add(floor);
    const group = new THREE.Group();
    scene.add(group);
    sceneRef.current = scene;
    cameraRef.current = camera;
    controlsRef.current = controls;
    rendererRef.current = renderer;
    groupRef.current = group;
    let frame = 0;
    const animate = () => { frame = requestAnimationFrame(animate); controls.update(); renderer.render(scene, camera); };
    animate();
    const resize = () => {
      if (!host.clientWidth || !host.clientHeight) return;
      camera.aspect = host.clientWidth / host.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(host.clientWidth, host.clientHeight, false);
    };
    window.addEventListener("resize", resize);
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : null;
    observer?.observe(host);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", resize);
      observer?.disconnect();
      group.traverse(object => {
        const mesh = object as THREE.Mesh;
        if (!mesh.isMesh) return;
        mesh.geometry.dispose();
        (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).forEach(material => material.dispose());
      });
      floor.geometry.dispose();
      (Array.isArray(floor.material) ? floor.material : [floor.material]).forEach(material => material.dispose());
      controls.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === host) host.removeChild(renderer.domElement);
      sceneRef.current = null; cameraRef.current = null; controlsRef.current = null; rendererRef.current = null; groupRef.current = null;
    };
  }, []);

  useEffect(() => {
    const group = groupRef.current;
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    if (!group || !camera || !controls) return;
    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();
    group.traverse(object => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh) return;
      geometries.add(mesh.geometry);
      (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).forEach(material => materials.add(material));
    });
    group.clear();
    geometries.forEach(geometry => geometry.dispose());
    materials.forEach(material => material.dispose());
    const wood = spec.finish === "walnut" ? 0x79553b : spec.finish === "black" ? 0x343638 : 0xc5a477;
    const material = new THREE.MeshStandardMaterial({ color: wood, roughness: 0.7 });
    // wood grain on the panel faces (a multiplier over the chosen colour) with a fine surface relief
    { const grain = surfaceTexture("wood"); material.map = grain.color ?? null; material.bumpMap = grain.bump; material.bumpScale = 0.4; }
    const edge = new THREE.MeshStandardMaterial({ color: new THREE.Color(wood).lerp(new THREE.Color(0xffffff), 0.13), roughness: 0.62 });
    const addBox = (width: number, height: number, depth: number, x: number, y: number, z: number, mat = material) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), mat);
      mesh.position.set(x, y, z); mesh.castShadow = true; mesh.receiveShadow = true; group.add(mesh);
    };
    if (spec.kind === "table") {
      const { widthMm: w, depthMm: d, heightMm: h, topThicknessMm: t, legSectionMm: s, legInsetMm: inset } = spec;
      const legLength = h - t;
      const apronHeight = Math.max(80, Math.min(140, Math.round(h * 0.12)));
      addBox(w, t, d, 0, h - t / 2, 0, edge);
      for (const x of [-1, 1]) for (const z of [-1, 1]) {
        const px = x * (w / 2 - inset - s / 2);
        const pz = z * (d / 2 - inset - s / 2);
        addBox(s, legLength, s, px, legLength / 2, pz);
      }
      const clearW = w - 2 * (inset + s);
      const clearD = d - 2 * (inset + s);
      addBox(clearW, apronHeight, s, 0, h - t - apronHeight / 2, d / 2 - inset - s / 2);
      addBox(clearW, apronHeight, s, 0, h - t - apronHeight / 2, -d / 2 + inset + s / 2);
      addBox(s, apronHeight, clearD, w / 2 - inset - s / 2, h - t - apronHeight / 2, 0);
      addBox(s, apronHeight, clearD, -w / 2 + inset + s / 2, h - t - apronHeight / 2, 0);
    } else if (spec.kind === "chair") {
      const { widthMm: w, depthMm: d, heightMm: h, seatHeightMm: sh, seatThicknessMm: st, legSectionMm: s, backrestThicknessMm: bt } = spec;
      const frontLength = sh - st;
      const railHeight = Math.max(50, Math.min(90, Math.round(sh * 0.16)));
      addBox(w, st, d, 0, sh - st / 2, 0, edge);
      for (const x of [-1, 1]) {
        addBox(s, frontLength, s, x * (w / 2 - s / 2), frontLength / 2, d / 2 - s / 2);
        addBox(s, h, s, x * (w / 2 - s / 2), h / 2, -d / 2 + s / 2);
      }
      addBox(w - 2 * s, railHeight, s, 0, sh - st - railHeight / 2, d / 2 - s / 2);
      addBox(w - 2 * s, railHeight, s, 0, sh - st - railHeight / 2, -d / 2 + s / 2);
      addBox(s, railHeight, d - 2 * s, w / 2 - s / 2, sh - st - railHeight / 2, 0);
      addBox(s, railHeight, d - 2 * s, -w / 2 + s / 2, sh - st - railHeight / 2, 0);
      for (let i = 0; i < 3; i++) {
        const y = sh + (h - sh) * (i + 1) / 4;
        addBox(w - 2 * s, Math.max(45, (h - sh) / 4), bt, 0, y, -d / 2 + s / 2, edge);
      }
    } else if (spec.kind === "bed") {
      const { widthMm:w, lengthMm:l, headboardHeightMm:hh, platformHeightMm:ph, railThicknessMm:t, slatCount } = spec;
      addBox(w - 2*t, t, l, 0, ph, 0, edge);
      addBox(t, ph, l, -w/2+t/2, ph/2, 0);
      addBox(t, ph, l, w/2-t/2, ph/2, 0);
      addBox(w, hh, t, 0, ph + hh/2, -l/2+t/2, edge);
      addBox(w-2*t, t, t, 0, ph/2, l/2-t/2);
      for(let i=0;i<slatCount;i++) addBox(w-2*t, Math.max(18,t), Math.max(40,t*2), 0, ph-t/2, -l/2+t+(i+0.5)*(l-2*t)/slatCount);
    } else {
      const { widthMm:w, heightMm:h, depthMm:d, boardThicknessMm:t, shelfCount } = spec;
      addBox(t,h,d,-w/2+t/2,h/2,0,edge); addBox(t,h,d,w/2-t/2,h/2,0,edge);
      addBox(w-2*t,t,d,0,h-t/2,0,edge); addBox(w-2*t,t,d,0,t/2,0,edge);
      addBox(w-2*t,Math.max(3,Math.round(t/2)),d,0,h/2,-d/2+t/4);
      for(let i=1;i<=shelfCount;i++) addBox(w-2*t,t,d,0,t+(h-2*t)*i/(shelfCount+1),0,edge);
    }
    const modelDepth = spec.kind === "bed" ? spec.lengthMm : spec.depthMm;
    const modelHeight = spec.kind === "bed" ? spec.headboardHeightMm + spec.platformHeightMm : spec.heightMm;
    const maxDimension = Math.max(spec.widthMm, modelDepth, modelHeight);
    controls.target.set(0, modelHeight / 2, 0);
    camera.position.set(maxDimension * 1.8, maxDimension * 1.45, maxDimension * 2.1);
    camera.far = Math.max(30000, maxDimension * 8);
    camera.updateProjectionMatrix();
    controls.update();
  }, [spec]);

  return <div className="furniture-three-viewport" ref={mountRef}><span>اسحب للتدوير · عجلة الفأرة للتقريب</span></div>;
}

function ProductPreview({ spec, mode }: { spec: FurnitureProductSpec; mode: "3d" | "2d" }) {
  if (mode === "3d") return <FurnitureThreeViewport spec={spec}/>;
  const depth = spec.kind === "bed" ? spec.lengthMm : spec.depthMm;
  const width = spec.widthMm;
  const wood = spec.finish === "walnut" ? "#79553b" : spec.finish === "black" ? "#343638" : "#c5a477";
  const x = 180, y = 100, w = 360, h = 270;
  return <svg viewBox="0 0 720 470" role="img" aria-label={"مخطط علوي " + spec.kind}>
    <rect x="1" y="1" width="718" height="468" rx="12" fill="#20231f"/>
    <g stroke="#596052" strokeWidth="1" opacity=".55">{Array.from({length:18},(_,i)=><path key={"v"+i} d={`M ${40+i*38} 28 V442`}/>)}{Array.from({length:11},(_,i)=><path key={"h"+i} d={`M 28 ${35+i*38} H692`}/>)}</g>
    <rect x={x} y={y} width={w} height={h} fill={wood} stroke="#e1c68f" strokeWidth="3"/>
    {spec.kind === "bed" && <><rect x={x} y={y} width={w} height="24" fill="#9b754d" stroke="#e1c68f"/>{Array.from({length:spec.slatCount},(_,i)=><path key={i} d={`M ${x+8} ${y+35+i*(h-45)/spec.slatCount} H${x+w-8}`} stroke="#30251b" strokeWidth="2"/>)}</>}
    {spec.kind === "shelf" && Array.from({length:spec.shelfCount},(_,i)=><path key={i} d={`M ${x+8} ${y+24+(i+1)*(h-48)/(spec.shelfCount+1)} H${x+w-8}`} stroke="#30251b" strokeWidth="5"/>)}
    {spec.kind === "table" && <rect x={x+14} y={y+14} width={w-28} height={h-28} fill="none" stroke="#30251b" strokeWidth="2"/>}
    {spec.kind === "chair" && <rect x={x+20} y={y+20} width={w-40} height={h-40} rx="12" fill="none" stroke="#30251b" strokeWidth="2"/>}
    <text x="360" y="80" fill="#e4d7bb" textAnchor="middle" fontSize="14">العرض · {width} mm</text>
    <text x="558" y="235" fill="#e4d7bb" fontSize="13" transform="rotate(90 558 235)" textAnchor="middle">العمق / الطول · {depth} mm</text>
    <text x="360" y="425" fill="#a9aa9e" textAnchor="middle" fontSize="12">مخطط علوي مبدئي · جميع الأبعاد بالميليمتر</text>
  </svg>;
}

export default function FurnitureEditorPage() {
  const [spec, setSpec] = useState<FurnitureProductSpec>(defaultTable);
  const [mode, setMode] = useState<"3d" | "2d">("3d");
  const [projectId, setProjectId] = useState<string | null>(null);
  const [projectName, setProjectName] = useState("تصميم أثاث جديد");
  const [sectionId, setSectionId] = useState<string | null>(null);
  const [sectionBaseVersion, setSectionBaseVersion] = useState(0);
  const [role, setRole] = useState("OWNER");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [currency, setCurrency] = useState("");
  const [panelRate, setPanelRate] = useState("");
  const [solidRate, setSolidRate] = useState("");
  const [hardwareAllowance, setHardwareAllowance] = useState("");
  const [wastePercent, setWastePercent] = useState("10");
  const [kerfMm, setKerfMm] = useState(String(defaultFurnitureManufacturingSettings.kerfMm));
  const [edgeBandingThicknessMm, setEdgeBandingThicknessMm] = useState<0.4 | 1 | 2>(defaultFurnitureManufacturingSettings.edgeBandingThicknessMm);
  const [sheetWidthMm, setSheetWidthMm] = useState(String(defaultFurnitureManufacturingSettings.sheetWidthMm));
  const [sheetHeightMm, setSheetHeightMm] = useState(String(defaultFurnitureManufacturingSettings.sheetHeightMm));

  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("project");
    if (!id) return;
    setProjectId(id);
    fetch("/api/projects/" + encodeURIComponent(id), { credentials: "same-origin", cache: "no-store" })
      .then(async response => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "تعذر تحميل المشروع.");
        setProjectName(data.project.name);
        setRole(data.project.role || "VIEWER");
        const sectionResponse = await fetch("/api/projects/" + encodeURIComponent(id) + "/sections", { credentials: "same-origin", cache: "no-store" });
        if (!sectionResponse.ok) throw new Error("تعذر تحميل أقسام المشروع.");
        const sectionData = await sectionResponse.json();
        const furnitureSection = (sectionData.sections || []).find((section: { discipline: string }) => section.discipline === "FURNITURE");
        if (furnitureSection) {
          setSectionId(furnitureSection.id);
          setSectionBaseVersion(furnitureSection.latestVersion || 0);
        }
        const model = (furnitureSection?.model ?? data.project.model) as Record<string, unknown>;
        const applySavedFurniture = (saved: Record<string, unknown>) => {
          const { costing, manufacturing, ...product } = saved;
          setSpec(product as FurnitureProductSpec);
          if (manufacturing && typeof manufacturing === "object") {
            const settings = manufacturing as Record<string, unknown>;
            setKerfMm(String(settings.kerfMm ?? defaultFurnitureManufacturingSettings.kerfMm));
            setEdgeBandingThicknessMm([0.4, 1, 2].includes(Number(settings.edgeBandingThicknessMm)) ? Number(settings.edgeBandingThicknessMm) as 0.4 | 1 | 2 : 0.4);
            setSheetWidthMm(String(settings.sheetWidthMm ?? defaultFurnitureManufacturingSettings.sheetWidthMm));
            setSheetHeightMm(String(settings.sheetHeightMm ?? defaultFurnitureManufacturingSettings.sheetHeightMm));
          }
          if (costing && typeof costing === "object") {
            const prices = costing as Record<string, unknown>;
            setCurrency(typeof prices.currency === "string" ? prices.currency : "");
            setPanelRate(typeof prices.panelPricePerM2 === "string" ? prices.panelPricePerM2 : "");
            setSolidRate(typeof prices.solidPricePerM3 === "string" ? prices.solidPricePerM3 : "");
            setHardwareAllowance(typeof prices.hardwareAllowance === "string" ? prices.hardwareAllowance : "");
            setWastePercent(typeof prices.wastePercent === "string" ? prices.wastePercent : "10");
          }
        };
        if (model && typeof model === "object" && model.furniture && ["table","chair","bed","shelf"].includes(String((model.furniture as Record<string, unknown>).kind))) {
          applySavedFurniture(model.furniture as Record<string, unknown>);
        } else if (model && ["table","chair","bed","shelf"].includes(String(model.kind))) {
          applySavedFurniture(model);
        } else if (model && typeof model === "object" && "width" in model) {
          setMessage("يمكنك إضافة قسم الأثاث إلى هذا المشروع؛ سيتم الاحتفاظ بتصميم الخزانة كما هو.");
        } else {
          setMessage("سيُضاف تصميم الأثاث كقسم مستقل مع الاحتفاظ بالنموذج الحالي دون استبداله.");
        }
      })
      .catch(error => setMessage(error instanceof Error ? error.message : "تعذر تحميل المشروع."));
  }, []);

  const errors = useMemo(() => validateFurnitureProduct(spec), [spec]);
  const cutList = useMemo(() => errors.length ? null : buildFurnitureProductCutList(spec), [spec, errors]);
  const manufacturingPlan = useMemo(() => {
    if (!cutList) return null;
    try {
      return buildFurnitureManufacturingPlan(cutList.parts, {
        kerfMm: Number(kerfMm),
        edgeBandingThicknessMm,
        sheetWidthMm: Number(sheetWidthMm),
        sheetHeightMm: Number(sheetHeightMm)
      });
    } catch { return null; }
  }, [cutList, kerfMm, edgeBandingThicknessMm, sheetWidthMm, sheetHeightMm]);
  const canEdit = role === "OWNER" || role === "EDITOR";
  const fields = fieldsFor(spec);
  const costEstimate = useMemo(() => {
    if (!cutList || !/^[A-Z]{3,8}$/.test(currency.trim().toUpperCase())) return null;
    const parseRate = (value: string) => value.trim() === "" ? null : Number(value);
    try {
      return estimateFurnitureProductCost(cutList.parts, {
        currency, panelPricePerM2: parseRate(panelRate), solidPricePerM3: parseRate(solidRate),
        hardwareAllowance: parseRate(hardwareAllowance), wastePercent: Number(wastePercent)
      });
    } catch { return null; }
  }, [cutList, currency, panelRate, solidRate, hardwareAllowance, wastePercent]);

  function changeField(key: string, value: number) {
    setSpec(current => ({ ...current, [key]: value }) as FurnitureProductSpec);
  }

  async function save(): Promise<boolean> {
    if (errors.length) { setMessage("صحّح القياسات قبل الحفظ."); return false; }
    if (!canEdit) { setMessage("صلاحيتك للقراءة فقط؛ لم يتم حفظ أي تعديل."); return false; }
    const normalizedCurrency = currency.trim().toUpperCase();
    const supportedCurrencies = ["USD", "EUR", "GBP", "TRY", "SYP"];
    if (normalizedCurrency && !supportedCurrencies.includes(normalizedCurrency)) {
      setMessage("رمز العملة غير مدعوم. استخدم USD أو EUR أو GBP أو TRY أو SYP، أو اتركه فارغاً لحفظ التصميم دون تكلفة.");
      return false;
    }
    const costing = normalizedCurrency
      ? { currency: normalizedCurrency, panelPricePerM2: panelRate, solidPricePerM3: solidRate, hardwareAllowance, wastePercent }
      : undefined;
    const manufacturing = {
      kerfMm: Number(kerfMm),
      edgeBandingThicknessMm,
      sheetWidthMm: Number(sheetWidthMm),
      sheetHeightMm: Number(sheetHeightMm)
    };
    if (!Number.isFinite(manufacturing.kerfMm) || manufacturing.kerfMm < 0 || manufacturing.kerfMm > 20 ||
        !Number.isInteger(manufacturing.sheetWidthMm) || manufacturing.sheetWidthMm < 100 || manufacturing.sheetWidthMm > 10000 ||
        !Number.isInteger(manufacturing.sheetHeightMm) || manufacturing.sheetHeightMm < 100 || manufacturing.sheetHeightMm > 10000) {
      setMessage("تحقق من سماكة المنشار ومقاس اللوح قبل الحفظ.");
      return false;
    }
    const furnitureModel = { ...spec, ...(costing ? { costing } : {}), manufacturing };
    const modelToSave = furnitureModel;
    setSaving(true); setMessage("");
    try {
      let id = projectId;
      if (!id) {
        const created = await fetch("/api/projects", {
          method: "POST", headers: { "Content-Type": "application/json" }, credentials: "same-origin",
          body: JSON.stringify({ name: projectName, category: spec.kind, model: modelToSave })
        });
        const createdData = await created.json();
        if (!created.ok) throw new Error(createdData.error || "تعذر إنشاء المشروع.");
        const createdId = String(createdData.project.id || "");
        if (!createdId) throw new Error("لم يرجع الخادم معرّف المشروع.");
        id = createdId;
        setProjectId(createdId);
        const createdSectionId = createdData.project.sections?.[0]?.id;
        if (!createdSectionId) throw new Error("تم إنشاء المشروع لكن لم يرجع معرّف قسم الأثاث.");
        setSectionId(createdSectionId);
        setSectionBaseVersion(0);
        window.history.replaceState(null, "", "/editor/furniture?project=" + encodeURIComponent(createdId));
      } else {
        const rename = await fetch("/api/projects/" + encodeURIComponent(id), {
          method: "PATCH", headers: { "Content-Type": "application/json" }, credentials: "same-origin",
          body: JSON.stringify({ name: projectName })
        });
        const renamed = await rename.json();
        if (!rename.ok) throw new Error(renamed.error || "تعذر تحديث اسم المشروع.");
      }
      const savedProjectId = id;
      if (!savedProjectId) throw new Error("تعذر تحديد المشروع لحفظ التصميم.");
      let activeSectionId = sectionId;
      if (!activeSectionId) {
        const sectionsResponse = await fetch("/api/projects/" + encodeURIComponent(savedProjectId) + "/sections", {
          credentials: "same-origin", cache: "no-store"
        });
        const sectionsData = await sectionsResponse.json();
        if (!sectionsResponse.ok) throw new Error(sectionsData.error || "تعذر تحميل أقسام المشروع.");
        activeSectionId = sectionsData.sections?.find((section: { discipline: string }) => section.discipline === "FURNITURE")?.id ?? null;
        if (activeSectionId) setSectionId(activeSectionId);
      }
      if (!activeSectionId) {
        const createdSection = await fetch("/api/projects/" + encodeURIComponent(savedProjectId) + "/sections", {
          method: "POST", headers: { "Content-Type": "application/json" }, credentials: "same-origin",
          body: JSON.stringify({ name: "Furniture", discipline: "FURNITURE", model: modelToSave })
        });
        const sectionData = await createdSection.json();
        if (!createdSection.ok) throw new Error(sectionData.error || "تعذر إنشاء قسم الأثاث داخل المشروع.");
        activeSectionId = String(sectionData.section.id);
        if (!activeSectionId) throw new Error("لم يرجع الخادم معرّف قسم الأثاث.");
        setSectionId(activeSectionId);
        setSectionBaseVersion(0);
      }
      const response = await fetch("/api/projects/" + encodeURIComponent(savedProjectId) + "/sections/" + encodeURIComponent(activeSectionId) + "/versions", {
        method: "POST", headers: { "Content-Type": "application/json" }, credentials: "same-origin",
        body: JSON.stringify({ model: modelToSave, note: "حفظ من محرر الأثاث", baseVersion: sectionBaseVersion })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "تعذر حفظ قسم الأثاث.");
      setSectionBaseVersion(data.version.version);
      setMessage("تم حفظ التصميم · نسخة القسم " + data.version.version);
      return true;
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "حدث خطأ أثناء الحفظ.");
      return false;
    } finally { setSaving(false); }
  }

  async function downloadPdf() {
    const saved = await save();
    if (!saved) return;
    const id = projectId || new URLSearchParams(window.location.search).get("project");
    if (!id) return;
    let activeSectionId = sectionId;
    if (!activeSectionId) {
      const response = await fetch("/api/projects/" + encodeURIComponent(id) + "/sections", { credentials: "same-origin", cache: "no-store" });
      const data = await response.json();
      activeSectionId = data.sections?.find((section: { discipline: string }) => section.discipline === "FURNITURE")?.id ?? null;
      if (activeSectionId) setSectionId(activeSectionId);
    }
    if (activeSectionId) window.location.href = "/api/projects/" + encodeURIComponent(id) + "/export/pdf?sectionId=" + encodeURIComponent(activeSectionId);
  }

  async function downloadDxf() {
    const saved = await save();
    if (!saved) return;
    const id = projectId || new URLSearchParams(window.location.search).get("project");
    if (!id) return;
    let activeSectionId = sectionId;
    if (!activeSectionId) {
      const response = await fetch("/api/projects/" + encodeURIComponent(id) + "/sections", { credentials: "same-origin", cache: "no-store" });
      const data = await response.json();
      activeSectionId = data.sections?.find((section: { discipline: string }) => section.discipline === "FURNITURE")?.id ?? null;
      if (activeSectionId) setSectionId(activeSectionId);
    }
    if (activeSectionId) window.location.href = "/api/projects/" + encodeURIComponent(id) + "/export/dxf?sectionId=" + encodeURIComponent(activeSectionId);
  }

  function downloadSheetDxf() {
    if (!manufacturingPlan) return;
    const dxf = buildFurnitureSheetDxf(manufacturingPlan.layout);
    const url = URL.createObjectURL(new Blob([dxf], { type: "application/dxf" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = spec.kind + "-sheet-layout.dxf";
    anchor.click();
    URL.revokeObjectURL(url);
  }

  function exportCsv() {
    if (!cutList) return;
    const rows = [["Part","Quantity","Length (mm)","Width (mm)","Thickness (mm)","Material"], ...cutList.parts.map(part => [part.part,String(part.quantity),String(part.lengthMm),String(part.widthMm),String(part.thicknessMm),part.material])];
    const csv = "\uFEFF" + rows.map(row => row.map(cell => '"' + cell.replaceAll('"','""') + '"').join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const anchor = document.createElement("a"); anchor.href = url; anchor.download = spec.kind + "-cut-list.csv"; anchor.click(); URL.revokeObjectURL(url);
  }

  return <main className="furniture-shell">
    <header className="furniture-topbar"><Link href="/" className="furniture-brand">BLORA CAD</Link><span className="furniture-breadcrumb">/ الأثاث والتصميم</span><input aria-label="اسم المشروع" value={projectName} onChange={event => setProjectName(event.target.value)} maxLength={120}/><div className="furniture-actions"><Link href={projectId ? "/editor?project="+encodeURIComponent(projectId) : "/editor"}>محرر الخزائن</Link><button onClick={exportCsv} disabled={!cutList}><Download size={15}/> قائمة القص CSV</button><button onClick={downloadPdf} disabled={!cutList || saving}><Download size={15}/> PDF</button><button onClick={downloadDxf} disabled={!cutList || saving}><Download size={15}/> DXF</button><button className="primary" onClick={save} disabled={saving || errors.length > 0}><Save size={15}/> {saving ? "جارٍ الحفظ..." : "حفظ"}</button></div></header>
    <div className="furniture-layout">
      <aside className="furniture-properties">
        <div className="furniture-panel-title"><span>إعدادات التصميم</span><small>PARAMETRIC FURNITURE</small></div>
        <div className="furniture-type-picker"><button className={spec.kind === "table" ? "active" : ""} onClick={() => { setSpec(defaultTable); setMessage(""); }}><Table2 size={17}/> طاولة</button><button className={spec.kind === "chair" ? "active" : ""} onClick={() => { setSpec(defaultChair); setMessage(""); }}><Sofa size={17}/> كرسي</button><button className={spec.kind === "bed" ? "active" : ""} onClick={() => { setSpec(defaultBed); setMessage(""); }}>سرير</button><button className={spec.kind === "shelf" ? "active" : ""} onClick={() => { setSpec(defaultShelf); setMessage(""); }}>رفوف</button></div>
        <h3>الأبعاد والمقاسات <small>MM</small></h3>
        {fields.map(field => <label className="furniture-field" key={field.key}><span>{field.label}</span><div><input type="number" min={field.min} max={field.max} step="1" value={field.value} onChange={event => changeField(field.key, Number(event.target.value))}/><small>{field.unit}</small></div></label>)}
        <label className="furniture-field"><span>الخامة</span><select value={spec.finish} onChange={event => setSpec(current => ({...current,finish:event.target.value as FurnitureProductSpec["finish"]}))}><option value="oak">بلوط طبيعي</option><option value="walnut">جوز داكن</option><option value="black">أسود مطفي</option></select></label>
        {errors.length > 0 && <div className="furniture-errors"><b>راجع القياسات</b>{errors.map(error => <small key={error}>{error}</small>)}</div>}
        <div className="furniture-note">النموذج وقائمة القص تقدير هندسي أولي. لا تتضمن هذه النسخة تحليل الأحمال أو اعتماد الوصلات أو مسارات CNC.</div>
      </aside>
      <section className="furniture-workspace">
        <div className="furniture-toolbar"><div><button className={mode === "3d" ? "active" : ""} onClick={() => setMode("3d")}>منظور 3D</button><button className={mode === "2d" ? "active" : ""} onClick={() => setMode("2d")}>مخطط 2D</button></div><span>{spec.kind.toUpperCase() + " DESIGN"} · MILLIMETERS</span></div>
        <div className="furniture-preview"><ProductPreview spec={spec} mode={mode}/></div>
        <div className="furniture-summary"><div><small>العرض</small><b>{spec.widthMm} mm</b></div><div><small>العمق</small><b>{spec.kind === "bed" ? spec.lengthMm : spec.depthMm} mm</b></div><div><small>الارتفاع</small><b>{spec.kind === "bed" ? spec.headboardHeightMm + spec.platformHeightMm : spec.heightMm} mm</b></div><div><small>عدد القطع</small><b>{cutList?.parts.reduce((sum,part)=>sum+part.quantity,0) ?? 0}</b></div></div>
        <section className="furniture-cutlist"><div><h2>قائمة القطع والتصنيع</h2><small>المقاس النهائي ومقاس القص بعد خصم شريط الحواف</small></div>{cutList ? <><div className="furniture-cutlist-table"><div className="furniture-cutlist-row header"><span>القطعة</span><span>العدد</span><span>المقاس النهائي (mm)</span><span>مقاس القص (mm)</span><span>العروق</span></div>{cutList.parts.map((part,index)=>{const manufactured=manufacturingPlan?.parts[index];return <div className="furniture-cutlist-row" key={part.part+index}><span>{part.part}</span><span>{part.quantity}</span><span>{part.lengthMm} × {part.widthMm} × {part.thicknessMm}</span><span>{manufactured ? manufactured.lengthMm+" × "+manufactured.widthMm+" × "+part.thicknessMm : "—"}</span><span>{manufactured?.grain ?? part.grain ?? "length"}</span></div>;})}</div><ul>{cutList.warnings.map(warning=><li key={warning}>{warning}</li>)}</ul></> : <p>أصلح القياسات لعرض قائمة القطع.</p>}</section>
        <section className="furniture-manufacturing-settings"><h2>إعدادات التصنيع وتوزيع الألواح</h2><div className="furniture-price-fields"><label>سماكة المنشار (mm)<input aria-label="سماكة المنشار (mm)" type="number" min="0" max="20" step="0.1" value={kerfMm} onChange={event=>setKerfMm(event.target.value)}/></label><label>سماكة شريط الحواف<select aria-label="سماكة شريط الحواف" value={String(edgeBandingThicknessMm)} onChange={event=>setEdgeBandingThicknessMm(Number(event.target.value) as 0.4 | 1 | 2)}><option value="0.4">0.4 mm</option><option value="1">1 mm</option><option value="2">2 mm</option></select></label><label>عرض اللوح (mm)<input aria-label="عرض اللوح (mm)" type="number" min="100" max="10000" step="1" value={sheetWidthMm} onChange={event=>setSheetWidthMm(event.target.value)}/></label><label>ارتفاع اللوح (mm)<input aria-label="ارتفاع اللوح (mm)" type="number" min="100" max="10000" step="1" value={sheetHeightMm} onChange={event=>setSheetHeightMm(event.target.value)}/></label></div>
        {manufacturingPlan ? <><div className="furniture-manufacturing-metrics"><div><small>عدد الألواح</small><b data-testid="sheet-count">{manufacturingPlan.layout.sheets.length}</b></div><div><small>نسبة الهدر التقريبية</small><b data-testid="waste-percent">{manufacturingPlan.wastePercent.toFixed(1)}%</b></div><div><small>قطع لم توضع</small><b>{manufacturingPlan.layout.unplaced.length}</b></div></div>{manufacturingPlan.layout.unplaced.length > 0 && <div className="furniture-manufacturing-warning" role="alert"><b>تحذير: توجد قطع لم تدخل ضمن مقاس اللوح.</b><ul>{manufacturingPlan.layout.unplaced.map((item,index)=><li key={item.part+index}>{item.part} · قطعة {item.unitIndex}: {item.reason} لم تُدرج في الرسم أو DXF.</li>)}</ul></div>}<div className="furniture-sheet-grid">{manufacturingPlan.layout.sheets.map(sheet=><article className="furniture-sheet-card" key={sheet.number}><h3>اللوح {sheet.number} · {sheet.material} · {sheet.thicknessMm} mm</h3><svg viewBox={"0 0 "+sheetWidthMm+" "+sheetHeightMm} role="img" aria-label={"توزيع اللوح "+sheet.number}><rect x="0" y="0" width={sheetWidthMm} height={sheetHeightMm} fill="#20231f" stroke="#c5a66b" strokeWidth="3"/>{sheet.parts.map((part,index)=><g key={part.part+part.unitIndex+index}><rect x={part.x} y={part.y} width={part.placedWidthMm ?? part.lengthMm} height={part.placedHeightMm ?? part.widthMm} fill="#8c7048" stroke="#ead4a4" strokeWidth="3"/><text x={part.x+8} y={part.y+Math.min((part.placedHeightMm ?? part.widthMm)/2,35)} fill="#fff4da" fontSize="28">{index + 1}</text></g>)}</svg></article>)}</div><button type="button" className="furniture-sheet-export" onClick={downloadSheetDxf} disabled={manufacturingPlan.layout.sheets.length===0}><Download size={15}/> تصدير DXF لتوزيع الألواح</button></> : <p className="furniture-manufacturing-warning" role="alert">إعدادات التصنيع غير صالحة. تحقق من سماكة المنشار وأبعاد اللوح.</p>}
        <p className="furniture-manufacturing-disclaimer">هذا التوزيع تقدير أولي وليس مخطط تصنيع معتمداً أو مسارات CNC. راجع القياسات واتجاه العروق وسماحات الورشة قبل القص.</p></section>
        <section className="furniture-costing"><div><h2>تقدير تكلفة المواد</h2><small>أدخل أسعارك الفعلية؛ لا نستخدم أسعار موردين افتراضية</small></div><div className="furniture-price-fields"><label>رمز العملة<input value={currency} onChange={event=>setCurrency(event.target.value.toUpperCase())} maxLength={8} placeholder="TRY / USD / EUR"/></label><label>سعر المتر المربع للألواح<input type="number" min="0" step="any" value={panelRate} onChange={event=>setPanelRate(event.target.value)} placeholder="أدخل السعر"/></label><label>سعر المتر المكعب للخشب المصمت<input type="number" min="0" step="any" value={solidRate} onChange={event=>setSolidRate(event.target.value)} placeholder="أدخل السعر"/></label><label>مخصص الإكسسوارات والتجميع<input type="number" min="0" step="any" value={hardwareAllowance} onChange={event=>setHardwareAllowance(event.target.value)} placeholder="أدخل المبلغ"/></label><label>نسبة الهدر %<input type="number" min="0" max="50" step="1" value={wastePercent} onChange={event=>setWastePercent(event.target.value)}/></label></div>{costEstimate ? <><div className="furniture-cost-lines">{costEstimate.lines.map(line=><div key={line.code}><span>{line.label} · {line.quantity.toFixed(line.unit === "allowance" ? 0 : 3)} {line.unit}</span><b>{line.total === null ? "السعر غير مدخل" : costEstimate.currency+" "+line.total.toFixed(2)}</b></div>)}</div><div className="furniture-cost-total"><span>{costEstimate.fullyPriced ? "المجموع التقديري" : "المجموع الجزئي للأسعار المدخلة"}</span><b>{costEstimate.currency} {costEstimate.pricedSubtotal.toFixed(2)}</b></div>{!costEstimate.fullyPriced && <small className="furniture-cost-warning">التقدير غير مكتمل؛ أدخل الأسعار الناقصة قبل الاعتماد.</small>}</> : <p className="furniture-cost-warning">أدخل رمز عملة صحيحاً وأسعار المواد لعرض التقدير. الأسعار الفارغة لا تُحسب.</p>}<small className="furniture-cost-warning">التقدير أولي ويحسب مساحة الألواح وحجم الخشب المصمت مع نسبة الهدر المدخلة؛ لا يشمل عرض سعر مورّد أو حساب تصنيع معتمد.</small></section>
        <p className="furniture-save-message" role="status">{message}</p>
      </section>
    </div>
    <AssistantConversationPanel projectId={projectId ?? undefined} title="محادثة خاصة بالمشروع"/>
  </main>;
}

"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import Link from "next/link";
import { ArrowRight, Download, Save, Sofa, Table2 } from "lucide-react";
import { buildFurnitureProductCutList, validateFurnitureProduct, type FurnitureProductSpec } from "@/lib/furniture-products";
import { estimateFurnitureProductCost } from "@/lib/furniture-product-costing";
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
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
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
    } else {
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
    }
    const maxDimension = Math.max(spec.widthMm, spec.depthMm, spec.heightMm);
    controls.target.set(0, spec.heightMm / 2, 0);
    camera.position.set(maxDimension * 1.8, maxDimension * 1.45, maxDimension * 2.1);
    camera.far = Math.max(30000, maxDimension * 8);
    camera.updateProjectionMatrix();
    controls.update();
  }, [spec]);

  return <div className="furniture-three-viewport" ref={mountRef}><span>اسحب للتدوير · عجلة الفأرة للتقريب</span></div>;
}

function ProductPreview({ spec, mode }: { spec: FurnitureProductSpec; mode: "3d" | "2d" }) {
  if (mode === "3d") return <FurnitureThreeViewport spec={spec}/>;
  const wood = spec.finish === "walnut" ? "#79553b" : spec.finish === "black" ? "#343638" : "#c5a477";
  const light = spec.finish === "walnut" ? "#a77a53" : spec.finish === "black" ? "#55595b" : "#e0c397";
  if (mode === "2d") return <svg viewBox="0 0 720 470" role="img" aria-label={spec.kind === "table" ? "مخطط الطاولة من الأعلى" : "مخطط الكرسي من الأعلى"}>
    <rect x="1" y="1" width="718" height="468" rx="12" fill="#20231f"/>
    <g stroke="#596052" strokeWidth="1" opacity=".55">{Array.from({length:18},(_,i)=><path key={"v"+i} d={`M ${40+i*38} 28 V442`}/>)}{Array.from({length:11},(_,i)=><path key={"h"+i} d={`M 28 ${35+i*38} H692`}/>)}</g>
    {spec.kind === "table" ? <><rect x="180" y="110" width="360" height="250" rx="3" fill={wood} stroke="#e1c68f" strokeWidth="3"/><rect x="194" y="124" width="332" height="222" fill="none" stroke="#2b2118" strokeWidth="2"/><text x="360" y="92" fill="#e4d7bb" textAnchor="middle" fontSize="14">العرض · {spec.widthMm} mm</text><text x="558" y="235" fill="#e4d7bb" fontSize="13" transform="rotate(90 558 235)" textAnchor="middle">العمق · {displayDepth} mm</text></> : <><rect x="250" y="100" width="220" height="270" rx="14" fill={wood} stroke="#e1c68f" strokeWidth="3"/><rect x="270" y="120" width="180" height="230" rx="9" fill="none" stroke="#2b2118" strokeWidth="2"/><text x="360" y="80" fill="#e4d7bb" textAnchor="middle" fontSize="14">العرض · {spec.widthMm} mm</text><text x="490" y="235" fill="#e4d7bb" fontSize="13" transform="rotate(90 490 235)" textAnchor="middle">العمق · {spec.depthMm} mm</text></>}
    <text x="360" y="425" fill="#a9aa9e" textAnchor="middle" fontSize="12">مخطط علوي مبدئي · جميع الأبعاد بالميليمتر</text>
  </svg>;
  return <svg viewBox="0 0 720 470" role="img" aria-label={spec.kind === "table" ? "تصور ثلاثي الأبعاد للطاولة" : "تصور ثلاثي الأبعاد للكرسي"}>
    <defs><linearGradient id="woodTop" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={light}/><stop offset="1" stopColor={wood}/></linearGradient></defs>
    <rect x="1" y="1" width="718" height="468" rx="12" fill="#20231f"/>
    <ellipse cx="360" cy="385" rx="220" ry="28" fill="#090b09" opacity=".42"/>
    {spec.kind === "table" ? <><polygon points="170,180 400,95 575,180 345,270" fill="url(#woodTop)" stroke="#e1c68f" strokeWidth="2"/><polygon points="170,180 345,270 345,292 170,202" fill="#765b3e"/><polygon points="345,270 575,180 575,202 345,292" fill="#9b754d"/><g fill={wood} stroke="#35291d" strokeWidth="2"><polygon points="198,200 222,212 222,365 198,353"/><polygon points="530,205 553,194 553,348 530,360"/><polygon points="337,284 360,274 360,374 337,385"/><polygon points="395,264 417,253 417,350 395,362"/></g><text x="360" y="435" fill="#cfc5b1" textAnchor="middle" fontSize="13">طاولة · {spec.widthMm} × {displayDepth} × {displayHeight} mm</text></> : <><polygon points="230,230 400,165 525,220 355,290" fill="url(#woodTop)" stroke="#e1c68f" strokeWidth="2"/><polygon points="230,230 355,290 355,312 230,252" fill="#765b3e"/><polygon points="355,290 525,220 525,242 355,312" fill="#9b754d"/><g fill={wood} stroke="#35291d" strokeWidth="2"><polygon points="250,248 270,257 270,370 250,360"/><polygon points="485,246 505,237 505,352 485,362"/><polygon points="345,307 365,299 365,385 345,394"/><polygon points="405,283 425,275 425,365 405,374"/><polygon points="245,95 265,105 265,235 245,225"/><polygon points="465,95 485,105 485,225 465,215"/></g><polygon points="245,95 465,95 485,105 265,105" fill={light} stroke="#e1c68f" strokeWidth="2"/><g stroke="#e1c68f" strokeWidth="5"><path d="M265 145 L465 145"/><path d="M265 180 L465 180"/></g><text x="360" y="435" fill="#cfc5b1" textAnchor="middle" fontSize="13">كرسي · {spec.widthMm} × {spec.depthMm} × {spec.heightMm} mm</text></>}
    <text x="30" y="35" fill="#a9aa9e" fontSize="11">CONCEPT PREVIEW · NOT A STRUCTURAL CERTIFICATION</text>
  </svg>;
}

export default function FurnitureEditorPage() {
  const [spec, setSpec] = useState<FurnitureProductSpec>(defaultTable);
  const [mode, setMode] = useState<"3d" | "2d">("3d");
  const [projectId, setProjectId] = useState<string | null>(null);
  const [baseModel, setBaseModel] = useState<Record<string, unknown> | null>(null);
  const [projectName, setProjectName] = useState("تصميم أثاث جديد");
  const [baseVersion, setBaseVersion] = useState(0);
  const [role, setRole] = useState("OWNER");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [currency, setCurrency] = useState("");
  const [panelRate, setPanelRate] = useState("");
  const [solidRate, setSolidRate] = useState("");
  const [hardwareAllowance, setHardwareAllowance] = useState("");
  const [wastePercent, setWastePercent] = useState("10");

  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("project");
    if (!id) return;
    setProjectId(id);
    fetch("/api/projects/" + encodeURIComponent(id), { credentials: "same-origin", cache: "no-store" })
      .then(async response => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "تعذر تحميل المشروع.");
        setProjectName(data.project.name);
        setBaseVersion(data.project.latestVersion || 0);
        setRole(data.project.role || "VIEWER");
        const model = data.project.model as Record<string, unknown>;
        const applySavedFurniture = (saved: Record<string, unknown>) => {
          const { costing, ...product } = saved;
          setSpec(product as FurnitureProductSpec);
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
          setBaseModel(model);
          applySavedFurniture(model.furniture as Record<string, unknown>);
        } else if (model && ["table","chair","bed","shelf"].includes(String(model.kind))) {
          setBaseModel(null);
          applySavedFurniture(model);
        } else if (model && typeof model === "object" && "width" in model) {
          setBaseModel(model);
          setMessage("يمكنك إضافة قسم الأثاث إلى هذا المشروع؛ سيتم الاحتفاظ بتصميم الخزانة كما هو.");
        } else {
          setBaseModel(model);
          setMessage("سيُضاف تصميم الأثاث كقسم مستقل مع الاحتفاظ بالنموذج الحالي دون استبداله.");
        }
      })
      .catch(error => setMessage(error instanceof Error ? error.message : "تعذر تحميل المشروع."));
  }, []);

  const errors = useMemo(() => validateFurnitureProduct(spec), [spec]);
  const cutList = useMemo(() => errors.length ? null : buildFurnitureProductCutList(spec), [spec, errors]);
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
    setSaving(true); setMessage("");
    try {
      let id = projectId;
      if (!id) {
        const created = await fetch("/api/projects", {
          method: "POST", headers: { "Content-Type": "application/json" }, credentials: "same-origin",
          body: JSON.stringify({ name: projectName, category: spec.kind, model: { ...spec, costing: { currency, panelPricePerM2: panelRate, solidPricePerM3: solidRate, hardwareAllowance, wastePercent } } })
        });
        const createdData = await created.json();
        if (!created.ok) throw new Error(createdData.error || "تعذر إنشاء المشروع.");
        const createdId = String(createdData.project.id || "");
        if (!createdId) throw new Error("لم يرجع الخادم معرّف المشروع.");
        id = createdId;
        setProjectId(createdId);
        setBaseVersion(0);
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
      const response = await fetch("/api/projects/" + encodeURIComponent(savedProjectId) + "/versions", {
        method: "POST", headers: { "Content-Type": "application/json" }, credentials: "same-origin",
        body: JSON.stringify({ model: baseModel ? { ...baseModel, furniture: { ...spec, costing: { currency, panelPricePerM2: panelRate, solidPricePerM3: solidRate, hardwareAllowance, wastePercent } } } : { ...spec, costing: { currency, panelPricePerM2: panelRate, solidPricePerM3: solidRate, hardwareAllowance, wastePercent } }, note: "حفظ من محرر الأثاث", baseVersion })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "تعذر حفظ التصميم.");
      setBaseVersion(data.version.version);
      setMessage("تم حفظ التصميم · النسخة " + data.version.version);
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
    if (id) window.location.href = "/api/projects/" + encodeURIComponent(id) + "/export/pdf";
  }

  async function downloadDxf() {
    const saved = await save();
    if (!saved) return;
    const id = projectId || new URLSearchParams(window.location.search).get("project");
    if (id) window.location.href = "/api/projects/" + encodeURIComponent(id) + "/export/dxf";
  }

  function exportCsv() {
    if (!cutList) return;
    const rows = [["Part","Quantity","Length (mm)","Width (mm)","Thickness (mm)","Material"], ...cutList.parts.map(part => [part.part,String(part.quantity),String(part.lengthMm),String(part.widthMm),String(part.thicknessMm),part.material])];
    const csv = "\uFEFF" + rows.map(row => row.map(cell => '"' + cell.replaceAll('"','""') + '"').join(",")).join("\r
");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const anchor = document.createElement("a"); anchor.href = url; anchor.download = spec.kind + "-cut-list.csv"; anchor.click(); URL.revokeObjectURL(url);
  }

  return <main className="furniture-shell" dir="rtl">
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
        <section className="furniture-cutlist"><div><h2>قائمة القطع والتصنيع</h2><small>مقاسات القطع المحسوبة من النموذج الحالي</small></div>{cutList ? <><div className="furniture-cutlist-table"><div className="furniture-cutlist-row header"><span>القطعة</span><span>العدد</span><span>الطول × العرض × السماكة (mm)</span></div>{cutList.parts.map((part,index)=><div className="furniture-cutlist-row" key={part.part+index}><span>{part.part}</span><span>{part.quantity}</span><span>{part.lengthMm} × {part.widthMm} × {part.thicknessMm}</span></div>)}</div><ul>{cutList.warnings.map(warning=><li key={warning}>{warning}</li>)}</ul></> : <p>أصلح القياسات لعرض قائمة القطع.</p>}</section>
        <section className="furniture-costing"><div><h2>تقدير تكلفة المواد</h2><small>أدخل أسعارك الفعلية؛ لا نستخدم أسعار موردين افتراضية</small></div><div className="furniture-price-fields"><label>رمز العملة<input value={currency} onChange={event=>setCurrency(event.target.value.toUpperCase())} maxLength={8} placeholder="TRY / USD / EUR"/></label><label>سعر المتر المربع للألواح<input type="number" min="0" step="any" value={panelRate} onChange={event=>setPanelRate(event.target.value)} placeholder="أدخل السعر"/></label><label>سعر المتر المكعب للخشب المصمت<input type="number" min="0" step="any" value={solidRate} onChange={event=>setSolidRate(event.target.value)} placeholder="أدخل السعر"/></label><label>مخصص الإكسسوارات والتجميع<input type="number" min="0" step="any" value={hardwareAllowance} onChange={event=>setHardwareAllowance(event.target.value)} placeholder="أدخل المبلغ"/></label><label>نسبة الهدر %<input type="number" min="0" max="50" step="1" value={wastePercent} onChange={event=>setWastePercent(event.target.value)}/></label></div>{costEstimate ? <><div className="furniture-cost-lines">{costEstimate.lines.map(line=><div key={line.code}><span>{line.label} · {line.quantity.toFixed(line.unit === "allowance" ? 0 : 3)} {line.unit}</span><b>{line.total === null ? "السعر غير مدخل" : costEstimate.currency+" "+line.total.toFixed(2)}</b></div>)}</div><div className="furniture-cost-total"><span>{costEstimate.fullyPriced ? "المجموع التقديري" : "المجموع الجزئي للأسعار المدخلة"}</span><b>{costEstimate.currency} {costEstimate.pricedSubtotal.toFixed(2)}</b></div>{!costEstimate.fullyPriced && <small className="furniture-cost-warning">التقدير غير مكتمل؛ أدخل الأسعار الناقصة قبل الاعتماد.</small>}</> : <p className="furniture-cost-warning">أدخل رمز عملة صحيحاً وأسعار المواد لعرض التقدير. الأسعار الفارغة لا تُحسب.</p>}<small className="furniture-cost-warning">التقدير أولي ويحسب مساحة الألواح وحجم الخشب المصمت مع نسبة الهدر المدخلة؛ لا يشمل عرض سعر مورّد أو حساب تصنيع معتمد.</small></section>
        <p className="furniture-save-message" role="status">{message}</p>
      </section>
    </div>
  </main>;
}

"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { boxProjectUv, surfaceTexture } from "@/lib/solid-textures";
import { appearanceOf } from "@/lib/solid-appearance";
import { ArrowDown, ArrowUp, Box, Boxes, DoorOpen, Ruler, ChevronLeft, ChevronRight, Clapperboard, Copy, Download, Eye, EyeOff, Factory, Loader2, Pause, Play, Plus, RotateCcw, ScanSearch, Table, Trash2, X } from "lucide-react";
import { DeviceCalculators } from "./DeviceCalculators";
import { PartsLibrary } from "./PartsLibrary";
import { ProductionPanel } from "./ProductionPanel";
import { MoldsPanel } from "./MoldsPanel";
import { JoineryPanel, facadePrefix } from "./JoineryPanel";
import { StandardLibraryPicker, StandardSpec } from "./StandardParts";
import { ResizePanel, TemplateSpec } from "./SizePanels";
import { restandard, standardSolid } from "@/lib/standard-catalog";
import { setVisibility, solidGroups } from "@/lib/solid-groups";
import { makeScene, type MakeScene, type MoldMeshes } from "./makeAnimation";
import { moldKind, planPart, PROCESS_LABELS } from "@/lib/production-package";
import { ALL_TEMPLATES as DEVICE_TEMPLATES, buildDeviceTemplate } from "@/lib/device-templates";
import { BEARINGS, IEC_FRAMES, METRIC_SIZES, STANDARD_PART_LABELS, standardPartSolid, type BearingCode, type IecFrame, type MetricSize, type StandardPart } from "@/lib/standard-parts";
import { MATERIAL_DENSITY, SOLID_FEATURE_LABELS, isBodyFeature, jointAxis, jointValue, solidDensity, solidFeatureSchema, solidsBom, solidsBomCsv, type Interference, type Solid, type SolidFeature, type SolidJoint, type SolidResult } from "@/lib/solid-model";

type Op = SolidFeature["op"];
const BODY_OPS: Op[] = ["box", "cylinder", "tube", "sphere", "cone", "extrude", "revolve", "sweep", "loft", "spring", "thread"];
const MODIFIER_OPS: Op[] = ["hole", "holeCircle", "fillet", "chamfer", "shell", "mirror", "move", "rotate", "slice", "pattern"];

/** Starting values for a new feature (mm). */
const DEFAULTS: Record<Op, SolidFeature> = {
  box: { op: "box", w: 100, d: 60, h: 20, mode: "add" },
  cylinder: { op: "cylinder", r: 20, h: 50, mode: "add" },
  tube: { op: "tube", ro: 25, ri: 20, h: 80, mode: "add" },
  sphere: { op: "sphere", r: 25, mode: "add" },
  cone: { op: "cone", r1: 30, r2: 10, h: 40, mode: "add" },
  extrude: { op: "extrude", profile: { kind: "polygon", sides: 6, r: 20 }, h: 15, mode: "add" },
  spring: { op: "spring", d: 2, D: 20, pitch: 6, turns: 6, mode: "add" },
  thread: { op: "thread", d: 10, pitch: 1.5, length: 30, mode: "add" },
  library: { op: "library", part: "0000000000000000", mode: "add" },
  import: { op: "import", model: "00000000-0000-4000-8000-000000000000", format: "step", scale: 1, mode: "add" },
  revolve: { op: "revolve", points: [{ x: 0, y: 0 }, { x: 20, y: 0 }, { x: 20, y: 40 }, { x: 10, y: 40 }, { x: 10, y: 70 }, { x: 0, y: 70 }], mode: "add" },
  hole: { op: "hole", x: 0, y: 0, r: 5 },
  holeCircle: { op: "holeCircle", count: 6, pitchR: 30, r: 3 },
  fillet: { op: "fillet", r: 2 },
  chamfer: { op: "chamfer", d: 1 },
  shell: { op: "shell", t: 2 },
  mirror: { op: "mirror", plane: "YZ", keep: true },
  move: { op: "move", by: { x: 0, y: 0, z: 10 } },
  rotate: { op: "rotate", axis: "z", angle: 90 },
  sweep: { op: "sweep", profile: { kind: "circle", r: 8 }, path: [{ x: 0, y: 0 }, { x: 0, y: 100 }, { x: 80, y: 160 }], plane: "XZ", mode: "add" },
  loft: { op: "loft", sections: [{ profile: { kind: "rect", w: 80, h: 80 }, z: 0 }, { profile: { kind: "circle", r: 25 }, z: 100 }], mode: "add" },
  slice: { op: "slice", plane: "XY", offset: 10, keep: "negative" },
  pattern: { op: "pattern", kind: "linear", count: 3, by: { x: 120, y: 0, z: 0 } }
};

const FIELD_LABELS: Record<string, string> = {
  offset: "مكان المستوى (mm)", w: "العرض", d: "العمق", h: "الارتفاع", r: "نصف القطر", ro: "نصف القطر الخارجي", ri: "نصف القطر الداخلي", r1: "نصف قطر القاعدة", r2: "نصف قطر الرأس",
  length: "طول السن", scale: "مقياس (25.4 لملف بالإنش)", D: "قطر اللفة", pitch: "الخطوة", turns: "عدد اللفات", x: "X", y: "Y", count: "العدد", pitchR: "نصف قطر الدائرة", depth: "العمق (فارغ = نافذ)", t: "سماكة الجدار", angle: "الزاوية°", sides: "عدد الأضلاع", cx: "مركز X", cy: "مركز Y"
};

const MODE_LABELS = { new: "جسم جديد", add: "إضافة", cut: "قص", intersect: "تقاطع" } as const;
const COLORS = ["#9fb3c8", "#d4a373", "#8fbc8f", "#c9a0dc", "#e9c46a", "#e76f51", "#6fa8dc", "#b0b0b0"];

let nextRequest = 1;

/** Parametric solid modelling (feature tree on the left, OpenCascade geometry rendered on the right). */
export function SolidDesigner({ solids, onChange, readOnly = false, projectId = null }: { solids: Solid[]; onChange: (next: Solid[]) => void; readOnly?: boolean; projectId?: string | null }) {
  const [selected, setSelected] = useState<string | null>(solids[0]?.id ?? null);
  const [results, setResults] = useState<Record<string, SolidResult>>({});
  const [loading, setLoading] = useState(false);
  const [engineError, setEngineError] = useState("");
  const [exporting, setExporting] = useState("");
  const worker = useRef<Worker | null>(null);
  const pending = useRef(new Map<number, (data: { results?: SolidResult[]; bytes?: Uint8Array; interferences?: Interference[]; error?: string }) => void>());
  const [playing, setPlaying] = useState(false);
  const [showProduction, setShowProduction] = useState(false);
  const [showMolds, setShowMolds] = useState(false);
  const [resizeNote, setResizeNote] = useState("");
  useEffect(() => setResizeNote(""), [selected]);
  const [joineryOpen, setJoineryOpen] = useState<{ frameId: string | null } | null>(null);
  const [explode, setExplode] = useState(0);
  const [showBom, setShowBom] = useState(false);
  const [clashes, setClashes] = useState<Interference[] | null>(null);
  const [checking, setChecking] = useState(false);
  const [showEdges, setShowEdges] = useState(false);
  const motion = useRef<{ playing: boolean; explode: number; start: number; joints: { pivot: THREE.Group; origin: THREE.Vector3; joint: SolidJoint; explode: THREE.Vector3 }[] }>({ playing: false, explode: 0, start: 0, joints: [] });
  const host = useRef<HTMLDivElement>(null);
  const three = useRef<{ group: THREE.Group; makeRoot: THREE.Group; measureRoot: THREE.Group; clip: THREE.Plane; fit: (target?: THREE.Object3D) => void } | null>(null);
  // "How it is made": one part at a time, its tooling animated around it; "assemble" plays the exploded view in and out.
  const [making, setMaking] = useState<string | null>(null);
  const [makeInfo, setMakeInfo] = useState<{ title: string; notes: string[]; busy: boolean }>({ title: "", notes: [], busy: false });
  const [makePlaying, setMakePlaying] = useState(true);
  const [assembling, setAssembling] = useState(false);
  const makeAnim = useRef<{ scene: MakeScene | null; start: number; pausedAt: number | null; assemble: number | null }>({ scene: null, start: 0, pausedAt: null, assemble: null });
  const caption = useRef<HTMLSpanElement | null>(null);
  // click a part in the 3D view to select it; in measure mode two clicks give the distance between the points
  const [measuring, setMeasuring] = useState(false);
  const [measure, setMeasure] = useState<{ a: THREE.Vector3 | null; b: THREE.Vector3 | null }>({ a: null, b: null });
  const pickRef = useRef<{ measuring: boolean }>({ measuring: false });
  useEffect(() => { pickRef.current.measuring = measuring; if (!measuring) setMeasure({ a: null, b: null }); }, [measuring]);
  const fitted = useRef(false);

  const call = useCallback((message: object) => new Promise<{ results?: SolidResult[]; bytes?: Uint8Array; interferences?: Interference[]; error?: string }>(resolve => {
    if (!worker.current) {
      worker.current = new Worker(new URL("./solid.worker.ts", import.meta.url), { type: "module" });
      worker.current.onmessage = (event: MessageEvent<{ id: number }>) => { const done = pending.current.get(event.data.id); pending.current.delete(event.data.id); done?.(event.data as never); };
      worker.current.onerror = () => { setEngineError("تعذر تحميل محرك المجسمات في هذا المتصفح."); setLoading(false); };
    }
    const id = nextRequest++;
    pending.current.set(id, resolve);
    worker.current.postMessage({ id, ...message });
  }), []);
  useEffect(() => () => { worker.current?.terminate(); worker.current = null; }, []);

  // Rebuild geometry shortly after the last edit.
  useEffect(() => {
    if (!solids.length) { setResults({}); return; }
    let stale = false;
    setLoading(true);
    const timer = window.setTimeout(() => {
      void call({ type: "evaluate", solids }).then(data => {
        if (stale) return;
        setLoading(false);
        if (data.error) { setEngineError(data.error); return; }
        setEngineError("");
        setResults(Object.fromEntries((data.results ?? []).map(result => [result.id, result])));
      });
    }, 250);
    return () => { stale = true; window.clearTimeout(timer); };
  }, [solids, call]);

  // Three.js scene (Z-up CAD coordinates shown Y-up).
  useEffect(() => {
    const element = host.current;
    if (!element) return;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#1a1e23");
    const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    // Studio look: image-based lighting, filmic tone mapping and soft shadows.
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    const pmrem = new THREE.PMREMGenerator(renderer);
    const environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = environment;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    element.appendChild(renderer.domElement);
    const camera = new THREE.PerspectiveCamera(40, 1, 0.5, 100000);
    camera.position.set(220, 180, 260);
    const controls = new OrbitControls(camera, renderer.domElement);
    const raycaster = new THREE.Raycaster();
    let down: { x: number; y: number } | null = null;
    renderer.domElement.addEventListener("pointerdown", e => { down = { x: e.clientX, y: e.clientY }; });
    renderer.domElement.addEventListener("pointerup", e => {
      if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4) return;
      const rect = renderer.domElement.getBoundingClientRect();
      raycaster.setFromCamera(new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1), camera);
      const hit = raycaster.intersectObject(group, true).find(h => (h.object as THREE.Mesh).isMesh && h.object.userData.solidId && h.object.visible);
      if (!hit) return;
      if (pickRef.current.measuring) {
        const p = group.worldToLocal(hit.point.clone());
        setMeasure(m => !m.a || m.b ? { a: p, b: null } : { a: m.a, b: p });
      } else setSelected(hit.object.userData.solidId as string);
    });
    scene.add(new THREE.HemisphereLight("#ffffff", "#2a2f38", 0.35));
    const key = new THREE.DirectionalLight("#ffffff", 1.6); key.position.set(300, 500, 200); key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0004; key.shadow.normalBias = 0.02;
    scene.add(key, key.target);
    const grid = new THREE.GridHelper(1000, 50, "#2f3a46", "#1e252d"); (grid.material as THREE.Material).transparent = true; (grid.material as THREE.Material).opacity = 0.35; scene.add(grid);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShadowMaterial({ opacity: 0.32 }));
    ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
    const group = new THREE.Group(); group.rotation.x = -Math.PI / 2; scene.add(group);
    const makeRoot = new THREE.Group(); makeRoot.rotation.x = -Math.PI / 2; scene.add(makeRoot);
    const measureRoot = new THREE.Group(); measureRoot.rotation.x = -Math.PI / 2; scene.add(measureRoot);
    // world Y is CAD Z: keeps everything at or below the printing layer
    const clip = new THREE.Plane(new THREE.Vector3(0, -1, 0), 0);
    renderer.localClippingEnabled = true;
    const fit = (target: THREE.Object3D = group) => {
      const box = new THREE.Box3().setFromObject(target);
      if (box.isEmpty()) return;
      const size = box.getSize(new THREE.Vector3()).length(), center = box.getCenter(new THREE.Vector3());
      controls.target.copy(center);
      camera.position.copy(center.clone().add(new THREE.Vector3(0.9, 0.7, 1.1).multiplyScalar(size)));
      camera.near = size / 200; camera.far = size * 50; camera.updateProjectionMatrix();
      grid.scale.setScalar(Math.max(0.2, size / 600));
      grid.position.y = box.min.y - size * 0.01;
      ground.position.set(center.x, box.min.y - size * 0.002, center.z); ground.scale.setScalar(size * 6);
      // shadow camera around the model
      key.position.copy(center).add(new THREE.Vector3(0.6, 1.4, 0.8).multiplyScalar(size));
      key.target.position.copy(center);
      const cam = key.shadow.camera as THREE.OrthographicCamera;
      cam.left = cam.bottom = -size; cam.right = cam.top = size; cam.near = size * 0.1; cam.far = size * 4; cam.updateProjectionMatrix();
    };
    three.current = { group, makeRoot, measureRoot, clip, fit };
    let frame = 0;
    const resize = () => { const w = element.clientWidth || 600, h = element.clientHeight || 400; renderer.setSize(w, h, false); renderer.domElement.style.width = "100%"; renderer.domElement.style.height = "100%"; camera.aspect = w / h; camera.updateProjectionMatrix(); };
    resize();
    const observer = new ResizeObserver(resize); observer.observe(element);
    const loop = () => {
      frame = requestAnimationFrame(loop);
      const m = motion.current;
      const t = m.playing ? (performance.now() - m.start) / 1000 : 0;
      const mk = makeAnim.current;
      if (mk.scene) {
        const tt = mk.pausedAt ?? ((performance.now() - mk.start) / 1000) % mk.scene.duration;
        const text = mk.scene.update(tt);
        if (caption.current && caption.current.textContent !== text) caption.current.textContent = text;
      }
      if (mk.assemble !== null) {
        const tt = (performance.now() - mk.assemble) / 1000;
        m.explode = 0.5 - 0.5 * Math.cos(tt * Math.PI / 3);
        if (caption.current) caption.current.textContent = (tt % 6) < 3 ? "تفكيك القطع" : "تركيب القطع بالترتيب";
      }
      for (const item of m.joints) {
        // A phased joint rests at its start position, so linked parts (crank, pistons) line up when stopped.
        const value = m.playing ? jointValue(item.joint, t) : item.joint.phase !== undefined ? jointValue(item.joint, 0) : 0;
        item.pivot.position.copy(item.origin).addScaledVector(item.explode, m.explode);
        item.pivot.rotation.set(0, 0, 0);
        const axis = new THREE.Vector3(...jointAxis(item.joint));
        if (item.joint.type === "revolute") item.pivot.setRotationFromAxisAngle(axis, value * Math.PI / 180);
        else item.pivot.position.addScaledVector(axis, value);
      }
      controls.update(); renderer.render(scene, camera);
    };
    loop();
    return () => {
      cancelAnimationFrame(frame); observer.disconnect(); controls.dispose();
      scene.traverse(object => { if (object instanceof THREE.Mesh || object instanceof THREE.LineSegments) { object.geometry.dispose(); (Array.isArray(object.material) ? object.material : [object.material]).forEach(m => m.dispose()); } });
      environment.dispose(); pmrem.dispose();
      renderer.dispose(); renderer.domElement.remove(); three.current = null;
    };
  }, []);

  useEffect(() => {
    const view = three.current;
    if (!view) return;
    for (const child of [...view.group.children]) {
      view.group.remove(child);
      child.traverse(object => { if (object instanceof THREE.Mesh || object instanceof THREE.LineSegments) { object.geometry.dispose(); (Array.isArray(object.material) ? object.material : [object.material]).forEach(m => m.dispose()); } });
    }
    // Assembly tree: each part sits in a pivot at its joint origin; children hang inside their parent's pivot.
    const centre = new THREE.Vector3(), boxes = solids.map(solid => results[solid.id]?.bbox).filter((b): b is NonNullable<SolidResult["bbox"]> => Boolean(b));
    for (const b of boxes) centre.add(new THREE.Vector3((b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2).multiplyScalar(1 / boxes.length));
    const span = boxes.length ? Math.max(...boxes.map(b => Math.max(b[3] - b[0], b[4] - b[1], b[5] - b[2]))) : 100;
    const pivots = new Map<string, { pivot: THREE.Group; content: THREE.Group; origin: THREE.Vector3 }>();
    const joints: typeof motion.current.joints = [];
    solids.forEach((solid, index) => {
      const origin = solid.joint?.origin ? new THREE.Vector3(solid.joint.origin.x, solid.joint.origin.y, solid.joint.origin.z) : new THREE.Vector3();
      const pivot = new THREE.Group(), content = new THREE.Group();
      pivot.position.copy(origin); content.position.copy(origin).multiplyScalar(-1);
      pivot.add(content);
      pivots.set(solid.id, { pivot, content, origin });
      const b = results[solid.id]?.bbox;
      const away = b ? new THREE.Vector3((b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2).sub(centre) : new THREE.Vector3();
      if (away.lengthSq() < 1e-6) away.set(0, 0, (index + 1) * span * 0.15);
      joints.push({ pivot, origin, joint: solid.joint ?? { type: "slider", axis: "z", min: 0, max: 0.0001, speed: 0 }, explode: away.multiplyScalar(1.2) });
      const result = results[solid.id];
      if (!result?.mesh || solid.hidden) return;
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.BufferAttribute(result.mesh.vertices, 3));
      geometry.setAttribute("normal", new THREE.BufferAttribute(result.mesh.normals, 3));
      geometry.setIndex(new THREE.BufferAttribute(result.mesh.triangles, 1));
      const clash = clashes?.some(c => c.a === solid.id || c.b === solid.id);
      const look = appearanceOf(solid.material, solid.color ?? (solid.material ? undefined : COLORS[index % COLORS.length]));
      const material = new THREE.MeshPhysicalMaterial({
        color: clash ? "#ff5a5a" : look.color, metalness: look.metalness, roughness: look.roughness, clearcoat: look.clearcoat ?? 0, clearcoatRoughness: 0.15,
        transmission: look.transmission ?? 0, transparent: Boolean(clash || look.opacity !== undefined), opacity: clash ? 0.75 : look.opacity ?? 1,
        emissive: solid.id === selected ? "#2a1e00" : "#000000", side: THREE.DoubleSide, envMapIntensity: 1
      });
      if (look.texture && !clash) {
        // surface detail: leather grain, weave, brushing, wood grain, casting sand
        const tex = surfaceTexture(look.texture);
        boxProjectUv(geometry, tex.scale);
        material.bumpMap = tex.bump; material.bumpScale = tex.bumpScale;
        if (tex.color) material.map = tex.color;
      }
      const mesh = new THREE.Mesh(geometry, material);
      mesh.userData.solidId = solid.id;
      mesh.castShadow = true; mesh.receiveShadow = true;
      content.add(mesh);
      if (result.edges?.length && (showEdges || solid.id === selected)) {
        const edges = new THREE.BufferGeometry();
        edges.setAttribute("position", new THREE.BufferAttribute(result.edges, 3));
        content.add(new THREE.LineSegments(edges, new THREE.LineBasicMaterial({ color: solid.id === selected ? "#ffd27a" : "#1a1f25", transparent: true, opacity: solid.id === selected ? 0.9 : 0.5 })));
      }
    });
    for (const solid of solids) {
      const own = pivots.get(solid.id)!;
      const parent = solid.parent ? pivots.get(solid.parent) : undefined;
      (parent ? parent.content : view.group).add(own.pivot);
    }
    motion.current.joints = joints;
    if (!fitted.current && Object.keys(results).length) { view.fit(); fitted.current = true; }
  }, [results, solids, selected, clashes, showEdges]);
  useEffect(() => { motion.current.playing = playing; motion.current.start = performance.now(); }, [playing]);
  useEffect(() => { motion.current.explode = explode; }, [explode]);
  useEffect(() => {
    makeAnim.current.assemble = assembling ? performance.now() : null;
    if (!assembling) motion.current.explode = explode;
  }, [assembling]); // eslint-disable-line react-hooks/exhaustive-deps

  // Build the "how it is made" scene for the chosen part.
  useEffect(() => {
    const view = three.current;
    const clear = () => {
      makeAnim.current.scene?.dispose();
      if (view) { for (const child of [...view.makeRoot.children]) view.makeRoot.remove(child); view.group.visible = true; }
      makeAnim.current.scene = null;
    };
    if (!making || !view) { clear(); if (view && !making) view.fit(); return; }
    const part = solids.find(s => s.id === making), result = results[making];
    if (!part || !result?.mesh || !result.bbox) return;
    let alive = true;
    const b = result.bbox, size: [number, number, number] = [b[3] - b[0], b[4] - b[1], b[5] - b[2]];
    const plan = planPart(part, size, result.volume ?? null);
    const choice = moldKind(part, size, plan.process);
    setMakeInfo({ title: part.name + " — " + (choice.kind !== "none" ? choice.label : PROCESS_LABELS[plan.process]), notes: [...plan.ops], busy: choice.kind !== "none" });
    const show = (mold: MoldMeshes | null, notes?: string[]) => {
      if (!alive) return;
      clear();
      const index = solids.findIndex(s => s.id === part.id);
      const color = appearanceOf(part.material, part.color ?? (part.material ? undefined : COLORS[index % COLORS.length])).color;
      const scene = makeScene({ partMesh: result.mesh!, bbox: result.bbox!, color: typeof color === "string" ? color : "#9aa1aa", process: plan.process, mold, clip: view.clip });
      view.makeRoot.add(scene.root); view.group.visible = false;
      makeAnim.current.scene = scene; makeAnim.current.start = performance.now(); makeAnim.current.pausedAt = null;
      setMakePlaying(true);
      setMakeInfo(info => ({ ...info, busy: false, notes: notes ?? info.notes }));
      view.fit(view.makeRoot);
    };
    if (choice.kind === "none") show(null);
    else void call({ type: "moldMesh", solids, solidId: part.id }).then(data => {
      const reply = data as { mold?: MoldMeshes; error?: string };
      if (reply.mold) show(reply.mold, [...plan.ops, ...reply.mold.notes]);
      else show(null, [...plan.ops, reply.error ?? "تعذر توليد القالب لهذه القطعة."]);
    });
    return () => { alive = false; };
  }, [making, results]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (making && selected && selected !== making) setMaking(selected); }, [selected]); // eslint-disable-line react-hooks/exhaustive-deps
  // measuring marks: two dots and the line between them (CAD coordinates)
  useEffect(() => {
    const root = three.current?.measureRoot;
    if (!root) return;
    for (const child of [...root.children]) { root.remove(child); (child as THREE.Mesh).geometry?.dispose(); }
    const box = three.current ? new THREE.Box3().setFromObject(three.current.group) : null;
    const size = box && !box.isEmpty() ? box.getSize(new THREE.Vector3()).length() : 200;
    const dot = (p: THREE.Vector3) => { const m = new THREE.Mesh(new THREE.SphereGeometry(size * 0.006, 16, 12), new THREE.MeshBasicMaterial({ color: "#ffcc33", depthTest: false })); m.position.copy(p); m.renderOrder = 10; root.add(m); };
    if (measure.a) dot(measure.a);
    if (measure.b) { dot(measure.b); const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([measure.a!, measure.b]), new THREE.LineBasicMaterial({ color: "#ffcc33", depthTest: false })); line.renderOrder = 10; root.add(line); }
  }, [measure]);
  const groups = useMemo(() => solidGroups(solids), [solids]);
  const visibility = (action: Parameters<typeof setVisibility>[1]) => onChange(setVisibility(solids, action));
  const stepMaking = (dir: 1 | -1) => {
    const list = solids.filter(s => !s.hidden);
    const i = list.findIndex(s => s.id === making);
    const next = list[(i + dir + list.length) % list.length];
    if (next) { setMaking(next.id); setSelected(next.id); }
  };
  const toggleMakePlay = () => {
    const mk = makeAnim.current;
    if (!mk.scene) return;
    if (mk.pausedAt === null) { mk.pausedAt = ((performance.now() - mk.start) / 1000) % mk.scene.duration; setMakePlaying(false); }
    else { mk.start = performance.now() - mk.pausedAt * 1000; mk.pausedAt = null; setMakePlaying(true); }
  };
  useEffect(() => { setClashes(null); }, [solids]);

  const solid = solids.find(item => item.id === selected) ?? null;
  const result = solid ? results[solid.id] : undefined;
  const update = (id: string, change: (solid: Solid) => Solid) => onChange(solids.map(item => item.id === id ? change(item) : item));
  const setFeature = (index: number, feature: SolidFeature) => {
    if (!solid) return;
    const parsed = solidFeatureSchema.safeParse(feature);
    update(solid.id, current => ({ ...current, features: current.features.map((item, i) => i === index ? (parsed.success ? parsed.data : feature) : item) }));
  };
  const newSolid = (op: Op) => {
    const id = "S" + Date.now().toString(36);
    const name = SOLID_FEATURE_LABELS[op] + " " + (solids.length + 1);
    onChange([...solids, { id, name, color: COLORS[solids.length % COLORS.length], material: "فولاذ", features: [{ ...DEFAULTS[op], ...(isBodyFeature(DEFAULTS[op]) ? { mode: "new" } : {}) } as SolidFeature] }]);
    setSelected(id); fitted.current = false;
  };
  const download = async (format: "step" | "stl", which: Solid[]) => {
    setExporting(format);
    const data = await call({ type: "export", solids: which, format });
    setExporting("");
    if (data.error || !data.bytes) { setEngineError(data.error ?? "تعذر التصدير."); return; }
    const url = URL.createObjectURL(new Blob([data.bytes as BlobPart], { type: format === "step" ? "application/step" : "model/stl" }));
    const a = document.createElement("a"); a.href = url; a.download = (which.length === 1 ? which[0].name : "blora-parts").replace(/[^\w\u0600-\u06FF\- ]/g, "_") + "." + format;
    document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
  };

  const density = solid ? solidDensity(solid) : null;
  const totals = useMemo(() => solids.reduce((sum, item) => { const r = results[item.id]; const d = solidDensity(item); return { volume: sum.volume + (r?.volume ?? 0), mass: sum.mass + (r?.volume && d ? r.volume * 1e-9 * d : 0) }; }, { volume: 0, mass: 0 }), [solids, results]);

  return <section className="solid-designer" aria-label="تصميم المجسمات">
    <aside className="solid-tree">
      <div className="solid-new">
        <b>مجسم جديد</b>
        <div>{BODY_OPS.map(op => <button key={op} type="button" disabled={readOnly} onClick={() => newSolid(op)}><Plus size={13}/>{SOLID_FEATURE_LABELS[op]}</button>)}</div>
      </div>
      {!readOnly && <ImportFile projectId={projectId} disabled={solids.length >= 120} onImported={(name, model, format, scale) => {
        const id = "S" + Date.now().toString(36);
        onChange([...solids, { id, name, color: "#a9b4c2", features: [{ op: "import", model, format, mode: "new", ...(scale !== 1 ? { scale } : {}) }] }]);
        setSelected(id); fitted.current = false;
      }}/>}
      {!readOnly && <PartsLibrary disabled={solids.length >= 120} onInsert={part => {
        const id = "S" + Date.now().toString(36);
        const material = part.category[0] === "ميكانيك" ? "فولاذ" : part.category[0] === "إلكترونيات" || part.category[0] === "كهرباء" ? "بلاستيك ABS" : undefined;
        onChange([...solids, { id, name: part.name.slice(0, 100), ...(material ? { material } : {}), features: [{ op: "library", part: part.id, mode: "new" }] }]);
        setSelected(id); fitted.current = false;
      }}/>}
      {!readOnly && <button type="button" className="solid-joinery-new" disabled={solids.length >= 110} onClick={() => setJoineryOpen({ frameId: null })}><DoorOpen size={14}/> واجهة / باب / شباك (ألمنيوم و PVC)</button>}
      {!readOnly && <StandardLibraryPicker disabled={solids.length >= 120} onInsert={(stdId, params) => { const id = "S" + Date.now().toString(36); onChange([...solids, standardSolid(id, stdId, params)]); setSelected(id); fitted.current = false; }}/>}
      {!readOnly && <StandardPartPicker disabled={solids.length >= 120} onInsert={part => { const id = "S" + Date.now().toString(36); onChange([...solids, standardPartSolid(part, id)]); setSelected(id); fitted.current = false; }}/>}
      {!readOnly && <TemplatePicker room={50 - solids.length} onCreate={(made, replace) => { onChange(replace ? made : [...solids, ...made]); setSelected(made[0]?.id ?? null); fitted.current = false; }}/>}
      <DeviceCalculators/>
      {solids.length > 1 && <div className="solid-visibility" aria-label="الإظهار والإخفاء">
        <button type="button" disabled={!solid} onClick={() => solid && visibility({ isolate: [solid.id] })}>اعرض المختارة لحالها</button>
        <button type="button" disabled={!solid} onClick={() => solid && visibility({ hide: [solid.id] })}>اخفي المختارة</button>
        <button type="button" onClick={() => visibility({ showAll: true })}>إظهار الكل</button>
        <select aria-label="إخفاء أو إظهار مجموعة" value="" onChange={e => { const [act, key] = e.target.value.split("|"); const g = groups.find(x => x.key === key); if (g) visibility(act === "hide" ? { hide: g.ids } : act === "show" ? { show: g.ids } : { isolate: g.ids }); }}>
          <option value="">مجموعة…</option>
          {groups.map(g => <optgroup key={g.key} label={`${g.label} (${g.ids.length})`}><option value={"hide|" + g.key}>اخفيها</option><option value={"show|" + g.key}>أظهرها</option><option value={"isolate|" + g.key}>اعرضها لحالها</option></optgroup>)}
        </select>
      </div>}
      <ul className="solid-list" aria-label="المجسمات">
        {solids.map(item => <li key={item.id} className={item.id === selected ? "active" : ""}>
          <button type="button" className="solid-pick" onClick={() => setSelected(item.id)}><i style={{ background: item.color ?? "#9fb3c8" }}/>{item.name}{results[item.id]?.error && <em>!</em>}</button>
          <button type="button" aria-label={(item.hidden ? "إظهار " : "إخفاء ") + item.name} onClick={() => update(item.id, s => ({ ...s, hidden: !s.hidden }))}>{item.hidden ? <EyeOff size={14}/> : <Eye size={14}/>}</button>
          <button type="button" aria-label={"نسخ " + item.name} disabled={readOnly || solids.length >= 120} onClick={() => { const id = "S" + Date.now().toString(36); onChange([...solids, { ...item, id, name: item.name + " (نسخة)", features: [...item.features, { op: "move", by: { x: 50, y: 0, z: 0 } }] }]); setSelected(id); }}><Copy size={14}/></button>
          <button type="button" aria-label={"حذف " + item.name} disabled={readOnly} onClick={() => { onChange(solids.filter(s => s.id !== item.id)); if (selected === item.id) setSelected(null); }}><Trash2 size={14}/></button>
        </li>)}
        {!solids.length && <li className="solid-empty">ابدأ بمجسم جديد من الأزرار فوق.</li>}
      </ul>
      {solid && (() => { const root = solids.find(s => s.template && solid.id.startsWith(s.template.prefix + "-")); return root ? <TemplateSpec solids={solids} root={root} disabled={readOnly} onChange={next => { onChange(next); fitted.current = false; }}/> : null; })()}
      {solid && !solid.standard && !solid.joinery && <ResizePanel solid={solid} bbox={results[solid.id]?.bbox as number[] | undefined} disabled={readOnly} onChange={(next, note) => { update(solid.id, () => next); setResizeNote(note); }}/>}
      {resizeNote && solid && <small className="solid-hint">{resizeNote}</small>}
      {solid?.standard && <StandardSpec solid={solid} disabled={readOnly} onChange={params => update(solid.id, s => restandard(s, params))}/>}
      {solid && <div className="solid-props">
        <label>الاسم<input value={solid.name} maxLength={100} disabled={readOnly} onChange={e => update(solid.id, s => ({ ...s, name: e.target.value || s.name }))}/></label>
        <label>اللون<input type="color" value={solid.color ?? "#9fb3c8"} disabled={readOnly} onChange={e => update(solid.id, s => ({ ...s, color: e.target.value }))}/></label>
        <label>العدد<input type="number" min="1" step="1" value={solid.quantity ?? 1} disabled={readOnly} onChange={e => { const n = Math.round(Number(e.target.value)); if (n >= 1) update(solid.id, s => ({ ...s, quantity: n })); }}/></label>
        <label>مركّبة على<select value={solid.parent ?? ""} disabled={readOnly} onChange={e => update(solid.id, s => ({ ...s, parent: e.target.value || undefined }))}><option value="">— الأرض —</option>{solids.filter(other => other.id !== solid.id && !descends(solids, other.id, solid.id)).map(other => <option key={other.id} value={other.id}>{other.name}</option>)}</select></label>
        <label>الحركة<select value={solid.joint?.type ?? ""} disabled={readOnly} onChange={e => update(solid.id, s => ({ ...s, joint: e.target.value ? { type: e.target.value as SolidJoint["type"], axis: s.joint?.axis ?? "z", origin: s.joint?.origin, speed: s.joint?.speed, ...(e.target.value === "slider" ? { min: 0, max: 50 } : {}) } : undefined }))}><option value="">ثابتة</option><option value="revolute">تدور حول محور</option><option value="slider">تنزلق على محور</option></select></label>
        {solid.joint && <>
          <label>المحور<select value={solid.joint.axis} disabled={readOnly} onChange={e => update(solid.id, s => ({ ...s, joint: { ...s.joint!, axis: e.target.value as SolidJoint["axis"] } }))}><option value="x">X</option><option value="y">Y</option><option value="z">Z</option></select></label>
          {(["x", "y", "z"] as const).map(axis => <NumberField key={"o" + axis} name={"مركز الحركة " + axis.toUpperCase()} value={solid.joint?.origin?.[axis] ?? 0} disabled={readOnly} onChange={value => update(solid.id, s => ({ ...s, joint: { ...s.joint!, origin: { x: 0, y: 0, z: 0, ...s.joint!.origin, [axis]: value ?? 0 } } }))}/>)}
          <NumberField name={solid.joint.type === "revolute" ? "من (°)، فارغ = دوران كامل" : "من (mm)"} value={solid.joint.min} optional disabled={readOnly} onChange={value => update(solid.id, s => ({ ...s, joint: { ...s.joint!, min: value } }))}/>
          <NumberField name={solid.joint.type === "revolute" ? "إلى (°)" : "إلى (mm)"} value={solid.joint.max} optional disabled={readOnly} onChange={value => update(solid.id, s => ({ ...s, joint: { ...s.joint!, max: value } }))}/>
          <NumberField name={solid.joint.type === "revolute" ? "السرعة (دورة/دقيقة)" : "السرعة (مرة/دقيقة)"} value={solid.joint.speed} optional disabled={readOnly} onChange={value => update(solid.id, s => ({ ...s, joint: { ...s.joint!, speed: value } }))}/>
        </>}
        <label>المادة<select value={solid.material ?? ""} disabled={readOnly} onChange={e => update(solid.id, s => ({ ...s, material: e.target.value || undefined }))}><option value="">—</option>{Object.keys(MATERIAL_DENSITY).map(name => <option key={name} value={name}>{name}</option>)}</select></label>
      </div>}
      {solid && <ol className="solid-features" aria-label="خطوات المجسم">
        {solid.features.map((feature, index) => <li key={index} className={result?.featureIndex === index ? "bad" : ""}>
          <div className="solid-feature-head">
            <b>{index + 1}. {SOLID_FEATURE_LABELS[feature.op]}</b>
            <span>
              <button type="button" aria-label="لأعلى" disabled={readOnly || index === 0} onClick={() => update(solid.id, s => { const f = [...s.features]; [f[index - 1], f[index]] = [f[index], f[index - 1]]; return { ...s, features: f }; })}><ArrowUp size={13}/></button>
              <button type="button" aria-label="لأسفل" disabled={readOnly || index === solid.features.length - 1} onClick={() => update(solid.id, s => { const f = [...s.features]; [f[index + 1], f[index]] = [f[index], f[index + 1]]; return { ...s, features: f }; })}><ArrowDown size={13}/></button>
              <button type="button" aria-label={"حذف الخطوة " + (index + 1)} disabled={readOnly || solid.features.length === 1} onClick={() => update(solid.id, s => ({ ...s, features: s.features.filter((_, i) => i !== index) }))}><Trash2 size={13}/></button>
            </span>
          </div>
          <FeatureFields feature={feature} disabled={readOnly} onChange={next => setFeature(index, next)}/>
        </li>)}
      </ol>}
      {solid && !readOnly && <div className="solid-add">
        <select aria-label="إضافة خطوة" value="" onChange={e => { const op = e.target.value as Op; if (op) update(solid.id, s => ({ ...s, features: [...s.features, DEFAULTS[op]] })); }}>
          <option value="">+ إضافة خطوة…</option>
          <optgroup label="أجسام">{BODY_OPS.map(op => <option key={op} value={op}>{SOLID_FEATURE_LABELS[op]}</option>)}</optgroup>
          <optgroup label="تعديلات">{MODIFIER_OPS.map(op => <option key={op} value={op}>{SOLID_FEATURE_LABELS[op]}</option>)}</optgroup>
        </select>
      </div>}
    </aside>
    <div className="solid-view">
      <div className="solid-toolbar">
        {loading && <span className="solid-loading"><Loader2 size={14} className="spin"/> جارٍ الحساب…</span>}
        {solid && result?.volume !== undefined && <span>الحجم: {(result.volume / 1000).toFixed(1)} cm³{density ? " · الكتلة: " + (result.volume * 1e-9 * density).toFixed(3) + " kg" : ""}{result.bbox ? " · الأبعاد: " + [0, 1, 2].map(i => (result.bbox![i + 3] - result.bbox![i]).toFixed(1)).join(" × ") + " mm" : ""}</span>}
        {solids.length > 1 && <span>المجموع: {(totals.volume / 1000).toFixed(1)} cm³{totals.mass ? " · " + totals.mass.toFixed(3) + " kg" : ""}</span>}
        <span className="solid-actions">
          <button type="button" aria-pressed={playing} disabled={!solids.some(s => s.joint)} onClick={() => setPlaying(v => !v)}>{playing ? <Pause size={14}/> : <Play size={14}/>} {playing ? "إيقاف الحركة" : "تشغيل الحركة"}</button>
          <button type="button" aria-pressed={measuring} onClick={() => setMeasuring(v => !v)}><Ruler size={14}/> {measuring ? (measure.a && measure.b ? `المسافة ${measure.a.distanceTo(measure.b).toFixed(1)} mm (X ${Math.abs(measure.b.x - measure.a.x).toFixed(1)} · Y ${Math.abs(measure.b.y - measure.a.y).toFixed(1)} · Z ${Math.abs(measure.b.z - measure.a.z).toFixed(1)})` : measure.a ? "اكبس النقطة التانية" : "اكبس النقطة الأولى") : "قياس"}</button>
          <button type="button" aria-pressed={Boolean(making)} disabled={!solid} onClick={() => { setAssembling(false); setMaking(m => m ? null : solid?.id ?? null); }}><Clapperboard size={14}/> كيف بتنصنع</button>
          <button type="button" aria-pressed={assembling} disabled={solids.length < 2 || Boolean(making)} onClick={() => setAssembling(v => !v)}><Boxes size={14}/> {assembling ? "إيقاف التفكيك" : "تفكيك وتركيب"}</button>
          <label className="solid-explode">تفكيك<input aria-label="تفكيك القطع" type="range" min="0" max="1" step="0.05" value={explode} onChange={e => setExplode(Number(e.target.value))}/></label>
          <button type="button" disabled={solids.length < 2 || checking} onClick={() => { setChecking(true); void call({ type: "interference", solids }).then(data => { setChecking(false); if (data.error) setEngineError(data.error); else setClashes(data.interferences ?? []); }); }}><ScanSearch size={14}/> {checking ? "جارٍ الفحص…" : "فحص التداخل"}</button>
          <button type="button" aria-pressed={showBom} disabled={!solids.length} onClick={() => setShowBom(v => !v)}><Table size={14}/> قائمة القطع</button>
          <button type="button" aria-pressed={showProduction} disabled={!solids.length} onClick={() => setShowProduction(v => !v)}><Factory size={14}/> ملف الإنتاج</button>
          {(() => { const frame = solid ? solids.find(s => s.joinery && solid.id.startsWith(facadePrefix(s.id))) : undefined; return frame ? <button type="button" aria-pressed={joineryOpen?.frameId === frame.id} onClick={() => setJoineryOpen(o => o?.frameId === frame.id ? null : { frameId: frame.id })}><DoorOpen size={14}/> تعديل الواجهة</button> : null; })()}
          <button type="button" aria-pressed={showMolds} disabled={!solids.length} onClick={() => setShowMolds(v => !v)}><Boxes size={14}/> القوالب</button>
          <button type="button" aria-pressed={showEdges} onClick={() => setShowEdges(v => !v)}>حواف</button>
          <button type="button" onClick={() => three.current?.fit()}><Box size={14}/> ملاءمة</button>
          <button type="button" disabled={!solid || Boolean(exporting)} onClick={() => solid && void download("step", [solid])}><Download size={14}/> STEP</button>
          <button type="button" disabled={!solid || Boolean(exporting)} onClick={() => solid && void download("stl", [solid])}><Download size={14}/> STL</button>
          <button type="button" disabled={!solids.length || Boolean(exporting)} onClick={() => void download("step", solids.filter(s => !s.hidden))}><Download size={14}/> STEP للكل</button>
        </span>
      </div>
      {clashes && <div className={clashes.length ? "solid-error" : "solid-ok"} role="status">{clashes.length ? "تداخل بين: " + clashes.map(c => (solids.find(s => s.id === c.a)?.name ?? c.a) + " و" + (solids.find(s => s.id === c.b)?.name ?? c.b) + " (" + (c.volume / 1000).toFixed(2) + " cm³)").join("، ") : "لا يوجد تداخل بين القطع."}</div>}
      {showBom && (() => { const bom = solidsBom(solids, results); return <div className="solid-bom"><table><thead><tr><th>#</th><th>القطعة</th><th>المادة</th><th>العدد</th><th>الأبعاد (mm)</th><th>الحجم (cm³)</th><th>الوزن الكلي (kg)</th></tr></thead>
        <tbody>{bom.map((line, i) => <tr key={line.id}><td>{i + 1}</td><td>{line.name}</td><td>{line.material || "—"}</td><td>{line.quantity}</td><td dir="ltr">{line.size}</td><td>{line.volume === null ? "—" : (line.volume / 1000).toFixed(2)}</td><td>{line.mass === null ? "—" : line.mass.toFixed(3)}</td></tr>)}</tbody>
        <tfoot><tr><td colSpan={6}>المجموع</td><td>{bom.reduce((s, l) => s + (l.mass ?? 0), 0).toFixed(3)}</td></tr></tfoot></table>
        <button type="button" onClick={() => { const url = URL.createObjectURL(new Blob([solidsBomCsv(bom)], { type: "text/csv;charset=utf-8" })); const a = document.createElement("a"); a.href = url; a.download = "parts-list.csv"; document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url); }}><Download size={14}/> CSV</button></div>; })()}
      {showProduction && solids.length > 0 && <ProductionPanel solids={solids} call={call as never}/>}
      {showMolds && solids.length > 0 && <MoldsPanel solids={solids} call={call as never}/>}
      {joineryOpen && <JoineryPanel key={joineryOpen.frameId ?? "new"} solids={solids} frameId={joineryOpen.frameId} readOnly={readOnly} onClose={() => setJoineryOpen(null)} onChange={(next, select) => { onChange(next); if (select) { setSelected(select); setJoineryOpen({ frameId: select }); } fitted.current = false; }}/>}
      {(engineError || result?.error) && <div className="solid-error" role="alert">{engineError || (result?.featureIndex !== undefined ? "الخطوة " + (result.featureIndex + 1) + ": " : "") + result?.error}</div>}
      <div className="solid-stage">
        <div ref={host} className="solid-canvas"/>
        {(making || assembling) && <div className="make-overlay" role="status">
          <div className="make-head">
            {making && <b>{makeInfo.title}</b>}
            <span ref={caption} className="make-caption"/>
            {makeInfo.busy && making && <Loader2 size={14} className="spin"/>}
            {making && <span className="make-controls">
              <button type="button" aria-label="القطعة السابقة" onClick={() => stepMaking(-1)}><ChevronRight size={14}/></button>
              <button type="button" aria-label={makePlaying ? "إيقاف مؤقت" : "تشغيل"} onClick={toggleMakePlay}>{makePlaying ? <Pause size={14}/> : <Play size={14}/>}</button>
              <button type="button" aria-label="إعادة" onClick={() => { makeAnim.current.start = performance.now(); makeAnim.current.pausedAt = null; setMakePlaying(true); }}><RotateCcw size={14}/></button>
              <button type="button" aria-label="القطعة التالية" onClick={() => stepMaking(1)}><ChevronLeft size={14}/></button>
            </span>}
            <button type="button" aria-label="إغلاق" onClick={() => { setMaking(null); setAssembling(false); }}><X size={14}/></button>
          </div>
          {making && makeInfo.notes.length > 0 && <details className="make-notes"><summary>خطوات التصنيع ({makeInfo.notes.length})</summary><ol>{makeInfo.notes.map((n, i) => <li key={i}>{n}</li>)}</ol></details>}
        </div>}
      </div>
    </div>
  </section>;
}

function NumberField({ name, label, value, onChange, disabled, optional }: { name: string; label?: string; value: number | undefined; onChange: (value: number | undefined) => void; disabled?: boolean; optional?: boolean }) {
  const [text, setText] = useState(value === undefined ? "" : String(value));
  useEffect(() => { setText(value === undefined ? "" : String(value)); }, [value]);
  const text_ = label ?? FIELD_LABELS[name] ?? name;
  return <label>{text_}<input type="number" step="any" aria-label={text_} value={text} disabled={disabled}
    onChange={e => { setText(e.target.value); const n = Number(e.target.value); if (e.target.value === "" && optional) onChange(undefined); else if (e.target.value !== "" && Number.isFinite(n)) onChange(n); }}/></label>;
}

function FeatureFields({ feature, onChange, disabled }: { feature: SolidFeature; onChange: (next: SolidFeature) => void; disabled?: boolean }) {
  const set = (patch: Record<string, unknown>) => onChange({ ...feature, ...patch } as SolidFeature);
  const record = feature as unknown as Record<string, unknown>;
  const numbers = Object.keys(DEFAULTS[feature.op]).filter(key => typeof (DEFAULTS[feature.op] as unknown as Record<string, unknown>)[key] === "number");
  const optionalNumbers = feature.op === "hole" || feature.op === "holeCircle" ? ["depth", ...(feature.op === "holeCircle" ? ["cx", "cy"] : [])]
    : feature.op === "revolve" ? ["angle"] : feature.op === "library" && !numbers.includes("scale") ? ["scale"] : [];
  const pointsText = (points: { x: number; y: number }[]) => points.map(p => p.x + "," + p.y).join("\n");
  const parsePoints = (text: string) => text.split(/\n+/).map(line => line.split(/[,\s]+/).map(Number)).filter(pair => pair.length >= 2 && pair.every(Number.isFinite)).map(([x, y]) => ({ x, y }));
  return <div className="solid-fields">
    {[...numbers, ...optionalNumbers].map(name => <NumberField key={name} name={name} label={feature.op === "spring" && name === "d" ? "قطر السلك" : undefined} value={record[name] as number | undefined} disabled={disabled} optional={optionalNumbers.includes(name)} onChange={value => set({ [name]: value })}/>)}
    {isBodyFeature(feature) && <>
      <label>العملية<select value={(feature as { mode?: string }).mode ?? "add"} disabled={disabled} onChange={e => set({ mode: e.target.value })}>{(Object.keys(MODE_LABELS) as (keyof typeof MODE_LABELS)[]).map(mode => <option key={mode} value={mode}>{MODE_LABELS[mode]}</option>)}</select></label>
      {(["x", "y", "z"] as const).map(axis => <NumberField key={"at" + axis} name={"الموضع " + axis.toUpperCase()} value={(feature as { at?: Record<string, number> }).at?.[axis] ?? 0} disabled={disabled} onChange={value => set({ at: { x: 0, y: 0, z: 0, ...(feature as { at?: object }).at, [axis]: value ?? 0 } })}/>)}
      {(["x", "y", "z"] as const).map(axis => <NumberField key={"rot" + axis} name={"تدوير " + axis.toUpperCase() + "°"} value={(feature as { rotate?: Record<string, number> }).rotate?.[axis] ?? 0} disabled={disabled} onChange={value => set({ rotate: { x: 0, y: 0, z: 0, ...(feature as { rotate?: object }).rotate, [axis]: value ?? 0 } })}/>)}
    </>}
    {feature.op === "extrude" && <>
      <label>المقطع<select value={feature.profile.kind} disabled={disabled} onChange={e => {
        const kind = e.target.value;
        const profile = kind === "rect" ? { kind, w: 60, h: 40, r: 0 } : kind === "circle" ? { kind, r: 20 } : kind === "ring" ? { kind, ro: 25, ri: 15 } : kind === "polygon" ? { kind, sides: 6, r: 20 } : { kind: "points", points: [{ x: 0, y: 0 }, { x: 40, y: 0 }, { x: 0, y: 30 }] };
        set({ profile });
      }}><option value="rect">مستطيل</option><option value="circle">دائرة</option><option value="ring">حلقة</option><option value="polygon">مضلع منتظم</option><option value="points">نقاط</option></select></label>
      {feature.profile.kind !== "points" && Object.entries(feature.profile).filter(([key]) => key !== "kind").map(([key, value]) => <NumberField key={key} name={key} value={value as number} disabled={disabled} onChange={next => set({ profile: { ...feature.profile, [key]: next ?? 0 } })}/>)}
      {feature.profile.kind === "points" && <label className="wide">نقاط المقطع (x,y بكل سطر)<textarea rows={4} disabled={disabled} defaultValue={pointsText(feature.profile.points)} onBlur={e => { const points = parsePoints(e.target.value); if (points.length >= 3) set({ profile: { kind: "points", points } }); }}/></label>}
    </>}
    {feature.op === "sweep" && <>
      <label>المقطع<select value={feature.profile.kind} disabled={disabled} onChange={e => { const kind = e.target.value; set({ profile: kind === "rect" ? { kind, w: 20, h: 10 } : kind === "ring" ? { kind, ro: 10, ri: 7 } : kind === "polygon" ? { kind, sides: 6, r: 10 } : { kind: "circle", r: 8 } }); }}><option value="circle">دائرة</option><option value="ring">أنبوب (حلقة)</option><option value="rect">مستطيل</option><option value="polygon">مضلع منتظم</option></select></label>
      {feature.profile.kind !== "points" && Object.entries(feature.profile).filter(([key]) => key !== "kind").map(([key, value]) => <NumberField key={key} name={key} value={value as number} disabled={disabled} onChange={next => set({ profile: { ...feature.profile, [key]: next ?? 0 } })}/>)}
      <label>مستوى المسار<select value={feature.plane} disabled={disabled} onChange={e => set({ plane: e.target.value })}><option value="XZ">XZ (عمودي)</option><option value="XY">XY (أرضي)</option><option value="YZ">YZ</option></select></label>
      <label className="wide">نقاط المسار (x,y بكل سطر)<textarea rows={4} disabled={disabled} defaultValue={pointsText(feature.path)} onBlur={e => { const path = parsePoints(e.target.value); if (path.length >= 2) set({ path }); }}/></label>
    </>}
    {feature.op === "loft" && <label className="wide">المقاطع: بكل سطر «الارتفاع: مستطيل عرض×طول» أو «الارتفاع: دائرة نصف قطر»<textarea rows={4} disabled={disabled} defaultValue={feature.sections.map(sec => sec.z + ": " + (sec.profile.kind === "rect" ? "مستطيل " + sec.profile.w + "×" + sec.profile.h : sec.profile.kind === "circle" ? "دائرة " + sec.profile.r : sec.profile.kind === "polygon" ? "مضلع " + sec.profile.sides + " " + sec.profile.r : "دائرة 10")).join("\n")} onBlur={e => {
      const sections = e.target.value.split(/\n+/).map(line => { const m = line.match(/^\s*([-\d.]+)\s*:\s*(\S+)\s+([\d.]+)(?:\s*[×x*]\s*([\d.]+)|\s+([\d.]+))?/); if (!m) return null; const z = Number(m[1]), a = Number(m[3]), b = Number(m[4] ?? m[5]);
        const profile = /مستطيل|rect/i.test(m[2]) && b > 0 ? { kind: "rect" as const, w: a, h: b } : /مضلع|poly/i.test(m[2]) && b > 0 ? { kind: "polygon" as const, sides: Math.round(a), r: b } : { kind: "circle" as const, r: a };
        return Number.isFinite(z) && a > 0 ? { profile, z } : null; }).filter((x): x is NonNullable<typeof x> => Boolean(x));
      if (sections.length >= 2) set({ sections: sections.slice(0, 10) }); }}/></label>}
    {feature.op === "slice" && <><label>المستوى<select value={feature.plane} disabled={disabled} onChange={e => set({ plane: e.target.value })}><option value="XY">XY (أفقي)</option><option value="XZ">XZ</option><option value="YZ">YZ</option></select></label>
      <label>اللي بيضل<select value={feature.keep} disabled={disabled} onChange={e => set({ keep: e.target.value })}><option value="negative">تحت / قبل المستوى</option><option value="positive">فوق / بعد المستوى</option></select></label></>}
    {feature.op === "pattern" && <><label>النوع<select value={feature.kind} disabled={disabled} onChange={e => set(e.target.value === "polar" ? { kind: "polar", angle: 360, by: undefined } : { kind: "linear", by: feature.by ?? { x: 120, y: 0, z: 0 }, angle: undefined })}><option value="linear">صف مستقيم</option><option value="polar">حول محور Z</option></select></label>
      {feature.kind === "linear" && (["x", "y", "z"] as const).map(axis => <NumberField key={axis} name={"الخطوة " + axis.toUpperCase()} value={feature.by?.[axis] ?? 0} disabled={disabled} onChange={value => set({ by: { x: 0, y: 0, z: 0, ...feature.by, [axis]: value ?? 0 } })}/>)}
      {feature.kind === "polar" && <NumberField name="angle" label="الزاوية الكلية°" value={feature.angle ?? 360} disabled={disabled} onChange={value => set({ angle: value })}/>}</>}
    {feature.op === "revolve" && <label className="wide">مقطع الدوران (نصف القطر,الارتفاع بكل سطر)<textarea rows={5} disabled={disabled} defaultValue={pointsText(feature.points)} onBlur={e => { const points = parsePoints(e.target.value); if (points.length >= 3) set({ points }); }}/></label>}
    {feature.op === "mirror" && <><label>المستوى<select value={feature.plane} disabled={disabled} onChange={e => set({ plane: e.target.value })}><option value="YZ">YZ (يمين/يسار)</option><option value="XZ">XZ (أمام/خلف)</option><option value="XY">XY (فوق/تحت)</option></select></label>
      <label className="check"><input type="checkbox" checked={feature.keep} disabled={disabled} onChange={e => set({ keep: e.target.checked })}/>احتفظ بالأصل</label></>}
    {feature.op === "move" && (["x", "y", "z"] as const).map(axis => <NumberField key={axis} name={"إزاحة " + axis.toUpperCase()} value={feature.by[axis]} disabled={disabled} onChange={value => set({ by: { ...feature.by, [axis]: value ?? 0 } })}/>)}
    {feature.op === "rotate" && <label>المحور<select value={feature.axis} disabled={disabled} onChange={e => set({ axis: e.target.value })}><option value="x">X</option><option value="y">Y</option><option value="z">Z</option></select></label>}
  </div>;
}

/** True when `id` is `ancestor` or one of its descendants (so it cannot become its parent). */
function descends(solids: Solid[], id: string, ancestor: string): boolean {
  const byId = new Map(solids.map(solid => [solid.id, solid]));
  for (let current: string | undefined = id, guard = 0; current && guard < 60; current = byId.get(current)?.parent, guard++) if (current === ancestor) return true;
  return false;
}

/** Insert a standard part (bolt, nut, washer, bearing, gear, shaft, spring, IEC motor) from dimension tables. */
function StandardPartPicker({ onInsert, disabled }: { onInsert: (part: StandardPart) => void; disabled?: boolean }) {
  const [type, setType] = useState<StandardPart["type"]>("bolt");
  const [size, setSize] = useState<MetricSize>("M8");
  const [length, setLength] = useState(30);
  const [bearing, setBearing] = useState<BearingCode>("6204");
  const [gear, setGear] = useState({ module: 2, teeth: 20, width: 15, bore: 10 });
  const [shaft, setShaft] = useState("20x30, 25x60, 20x40");
  const [keyway, setKeyway] = useState(true);
  const [spring, setSpring] = useState({ wire: 2, coil: 20, pitch: 6, turns: 8 });
  const [frame, setFrame] = useState<IecFrame>("80");
  const [header, setHeader] = useState({ rows: 1 as 1 | 2, pins: 10, pitch: 2.54 as 2.54 | 2 | 1.27, female: false });
  const num = (value: number, set: (n: number) => void, label: string, min = 0.1) => <label>{label}<input type="number" step="any" min={min} aria-label={label} value={value} onChange={e => { const n = Number(e.target.value); if (Number.isFinite(n) && n >= min) set(n); }}/></label>;
  const steps = shaft.split(",").map(part => part.trim().split(/[x×*]/).map(Number)).filter(pair => pair.length === 2 && pair.every(n => Number.isFinite(n) && n > 0)).map(([d, l]) => ({ d, l }));
  const part = (): StandardPart | null => {
    switch (type) {
      case "bolt": return { type, size, length };
      case "nut": case "washer": return { type, size };
      case "bearing": return { type, code: bearing };
      case "gear": return gear.teeth >= 8 && gear.teeth <= 150 && gear.bore < gear.module * (gear.teeth - 2.5) ? { type, ...gear } : null;
      case "shaft": { if (!steps.length) return null; const top = steps[steps.length - 1]; return { type, steps, ...(keyway && top.d >= 8 ? { keyway: { b: Math.max(2, Math.round(top.d / 4)), t: Math.max(1.2, Math.round(top.d / 8 * 10) / 10), l: Math.max(5, top.l * 0.7) } } : {}) }; }
      case "spring": return spring.coil > spring.wire && spring.pitch > spring.wire ? { type, ...spring } : null;
      case "motor": return { type, frame };
      case "pinHeader": return { type, ...header };
    }
  };
  const ready = part();
  return <details className="solid-standard">
    <summary>قطع قياسية</summary>
    <div className="solid-fields">
      <label className="wide">النوع<select aria-label="نوع القطعة القياسية" value={type} onChange={e => setType(e.target.value as StandardPart["type"])}>{(Object.keys(STANDARD_PART_LABELS) as StandardPart["type"][]).map(key => <option key={key} value={key}>{STANDARD_PART_LABELS[key]}</option>)}</select></label>
      {(type === "bolt" || type === "nut" || type === "washer") && <label>المقاس<select aria-label="مقاس البرغي" value={size} onChange={e => setSize(e.target.value as MetricSize)}>{(Object.keys(METRIC_SIZES) as MetricSize[]).map(key => <option key={key} value={key}>{key}</option>)}</select></label>}
      {type === "bolt" && num(length, setLength, "الطول (mm)", 4)}
      {type === "bearing" && <label>الرقم<select aria-label="رقم الرولمان" value={bearing} onChange={e => setBearing(e.target.value as BearingCode)}>{(Object.keys(BEARINGS) as BearingCode[]).map(key => <option key={key} value={key}>{key} — {BEARINGS[key].d}×{BEARINGS[key].D}×{BEARINGS[key].B}</option>)}</select></label>}
      {type === "gear" && <>{num(gear.module, n => setGear(g => ({ ...g, module: n })), "الموديول")}{num(gear.teeth, n => setGear(g => ({ ...g, teeth: Math.round(n) })), "عدد الأسنان", 8)}{num(gear.width, n => setGear(g => ({ ...g, width: n })), "العرض (mm)")}{num(gear.bore, n => setGear(g => ({ ...g, bore: n })), "قطر الثقب (mm)", 0)}</>}
      {type === "shaft" && <><label className="wide">الدرجات: القطر×الطول، مفصولة بفاصلة<input aria-label="درجات العمود" value={shaft} onChange={e => setShaft(e.target.value)}/></label><label className="check"><input type="checkbox" checked={keyway} onChange={e => setKeyway(e.target.checked)}/>مجرى خابور بآخر درجة</label></>}
      {type === "spring" && <>{num(spring.wire, n => setSpring(v => ({ ...v, wire: n })), "قطر السلك")}{num(spring.coil, n => setSpring(v => ({ ...v, coil: n })), "قطر اللفة")}{num(spring.pitch, n => setSpring(v => ({ ...v, pitch: n })), "الخطوة")}{num(spring.turns, n => setSpring(v => ({ ...v, turns: n })), "عدد اللفات", 0.5)}</>}
      {type === "pinHeader" && <>
        <label>الصفوف<select aria-label="عدد الصفوف" value={header.rows} onChange={e => setHeader(h => ({ ...h, rows: Number(e.target.value) as 1 | 2 }))}><option value={1}>1</option><option value={2}>2</option></select></label>
        {num(header.pins, n => setHeader(h => ({ ...h, pins: Math.round(n) })), "الدبابيس بالصف", 1)}
        <label>الخطوة<select aria-label="خطوة الدبابيس" value={header.pitch} onChange={e => setHeader(h => ({ ...h, pitch: Number(e.target.value) as 2.54 | 2 | 1.27 }))}><option value={2.54}>2.54 mm</option><option value={2}>2.00 mm</option><option value={1.27}>1.27 mm</option></select></label>
        <label className="check"><input type="checkbox" checked={header.female} onChange={e => setHeader(h => ({ ...h, female: e.target.checked }))}/>أنثى (Socket)</label>
      </>}
      {type === "motor" && <label>المقاس<select aria-label="مقاس الموتور" value={frame} onChange={e => setFrame(e.target.value as IecFrame)}>{(Object.keys(IEC_FRAMES) as IecFrame[]).map(key => <option key={key} value={key}>IEC {key} — H{IEC_FRAMES[key].H}, Ø{IEC_FRAMES[key].D}×{IEC_FRAMES[key].E}</option>)}</select></label>}
    </div>
    {type === "gear" && <small className="solid-hint">قطر الخطوة {gear.module * gear.teeth} mm · القطر الخارجي {gear.module * (gear.teeth + 2)} mm</small>}
    {(type === "bolt" || type === "nut") && <small className="solid-hint">السن غير مرسوم؛ القطر هو القطر الاسمي.</small>}
    <button type="button" disabled={disabled || !ready} onClick={() => ready && onInsert(ready)}><Plus size={13}/> إدراج</button>
  </details>;
}

/** Start from a ready-made device (motor, pumps, heater, bulb, barber chair, clipper, motorcycle, car). */
function TemplatePicker({ onCreate, room }: { onCreate: (solids: Solid[], replace: boolean) => void; room: number }) {
  const [id, setId] = useState(DEVICE_TEMPLATES[0].id);
  const template = DEVICE_TEMPLATES.find(item => item.id === id)!;
  const [values, setValues] = useState<Record<string, Record<string, number>>>({});
  const v = { ...template.defaults, ...values[id] };
  const create = (replace: boolean) => {
    const made = buildDeviceTemplate(id, v, id.slice(0, 6) + Date.now().toString(36).slice(-5));
    if (!replace && made.length > room) return;
    onCreate(made, replace);
  };
  return <details className="solid-standard" open>
    <summary>أجهزة وقطع جاهزة (محركات، قطع سيارات، كابلات، كهرباء)</summary>
    <div className="solid-fields">
      <label className="wide">الجهاز<select aria-label="قالب الجهاز" value={id} onChange={e => setId(e.target.value)}>{[...new Set(DEVICE_TEMPLATES.map(item => item.category ?? ""))].map(group => <optgroup key={group} label={group}>{DEVICE_TEMPLATES.filter(item => (item.category ?? "") === group).map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</optgroup>)}</select></label>
      {template.fields.map(field => <label key={field.key}>{field.label}{field.options
        ? <select aria-label={field.label} value={v[field.key]} onChange={e => setValues(all => ({ ...all, [id]: { ...all[id], [field.key]: Number(e.target.value) } }))}>{field.options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</select>
        : <input type="number" aria-label={field.label} min={field.min} max={field.max} step={field.step ?? 1} value={v[field.key]} onChange={e => { const n = Number(e.target.value); if (Number.isFinite(n)) setValues(all => ({ ...all, [id]: { ...all[id], [field.key]: n } })); }}/>}</label>)}
    </div>
    <div className="solid-template-actions">
      <button type="button" onClick={() => create(true)}><Plus size={13}/> إنشاء (يستبدل الحالي)</button>
      <button type="button" disabled={room < 1} onClick={() => create(false)}><Plus size={13}/> إضافة للحالي</button>
    </div>
    <small className="solid-hint">نماذج مبسطة قابلة للتعديل بالقياسات؛ ليست رسومات تصنيع نهائية.</small>
  </details>;
}

/** Upload a STEP or STL file from any CAD program or manufacturer site and use it as a solid. */
function ImportFile({ projectId, onImported, disabled }: { projectId: string | null; onImported: (name: string, model: string, format: "step" | "stl", scale: number) => void; disabled?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [inches, setInches] = useState(false);
  const upload = async (file: File) => {
    setError("");
    if (file.size > 25 * 1024 * 1024) { setError("الملف أكبر من 25 MB."); return; }
    setBusy(true);
    try {
      const name = file.name.replace(/\.(step|stp|stl)$/i, "").slice(0, 100) || "قطعة مستوردة";
      const response = await fetch("/api/cad-models?" + new URLSearchParams({ name, ...(projectId ? { projectId } : {}) }), { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/octet-stream" }, body: file });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "تعذر رفع الملف.");
      onImported(name, data.model.id, data.model.format, inches ? 25.4 : 1);
    } catch (e) { setError(e instanceof Error ? e.message : "تعذر رفع الملف."); }
    finally { setBusy(false); }
  };
  return <div className="solid-import">
    <label className={"solid-import-button" + (busy || disabled ? " disabled" : "")}>
      {busy ? <Loader2 size={13} className="spin"/> : <Download size={13} style={{ transform: "rotate(180deg)" }}/>} {busy ? "جارٍ الرفع…" : "استيراد STEP / STL"}
      <input type="file" accept=".step,.stp,.stl,application/step,model/stl" aria-label="استيراد ملف STEP أو STL" disabled={busy || disabled} hidden onChange={e => { const file = e.target.files?.[0]; e.target.value = ""; if (file) void upload(file); }}/>
    </label>
    <label className="check"><input type="checkbox" checked={inches} onChange={e => setInches(e.target.checked)}/>الملف بالإنش</label>
    {error && <small className="solid-import-error" role="alert">{error}</small>}
  </div>;
}

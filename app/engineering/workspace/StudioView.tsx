"use client";
import { lockViolations } from "@/lib/element-locks";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { applyStudioLook } from "@/lib/three-studio";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { TransformControls } from "three/examples/jsm/controls/TransformControls.js";
import { Lock, Unlock, Box, Circle, Copy, Eye, EyeOff, Grid3x3, Maximize2, Minimize2, Move3d, Redo2, Rotate3d, Scaling, Square, Trash2, Undo2, Disc, Focus, Layers3, Shapes, BookOpen, Search } from "lucide-react";
import { build, buildCadOverlay } from "./EngineeringViewport";
import { nextStudioPartCode, partsFromDraftShapes } from "@/lib/studio-parts";
import { libraryItemToStudioPart, type LibraryItem } from "@/lib/library";

type Kind = Parameters<typeof build>[0];
type Dimensions = Parameters<typeof build>[1];
type PartParameters = Parameters<typeof build>[2];
type CustomPart = Parameters<typeof build>[3][number] & { specification: string; material?: string; locked?: boolean };
type CadShape = Parameters<typeof buildCadOverlay>[0][number];
type GizmoMode = "translate" | "rotate" | "scale";
type View = "iso" | "front" | "top" | "right";

import { roundStudio as round, clampStudio as clamp } from "@/lib/studio-parts";
const SHAPE_LABEL: Record<CustomPart["shape"], string> = { box: "صندوق", cylinder: "أسطوانة", ring: "حلقة" };

export default function StudioView({ kind, dimensions, parameters, customParts, cadShapes, cadThickness, onPartsChange, onSelect, isOwner = true }: {
  onSelect?: (code: string | null) => void;
  /** Only the owner may change, lock or unlock locked parts (the server enforces the same rule). */
  isOwner?: boolean;
  kind: Kind;
  dimensions: Dimensions;
  parameters: PartParameters;
  customParts: CustomPart[];
  cadShapes: CadShape[];
  cadThickness: number;
  onPartsChange: (parts: CustomPart[]) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const engine = useRef<{
    renderer: THREE.WebGLRenderer; scene: THREE.Scene; camera: THREE.PerspectiveCamera; orbit: OrbitControls;
    gizmo: TransformControls; content: THREE.Group; assembly: THREE.Group | null; grid: THREE.GridHelper; fitted: boolean;
  } | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const selectCallback = useRef(onSelect); selectCallback.current = onSelect;
  useEffect(() => { selectCallback.current?.(selected); }, [selected]);
  const [mode, setMode] = useState<GizmoMode>("translate");
  const [showGrid, setShowGrid] = useState(true);
  const [showSketch, setShowSketch] = useState(true);
  const [wireframe, setWireframe] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [past, setPast] = useState<CustomPart[][]>([]);
  const [future, setFuture] = useState<CustomPart[][]>([]);
  const [notice, setNotice] = useState("");
  const partsRef = useRef(customParts);
  partsRef.current = customParts;
  const selectedRef = useRef(selected);
  selectedRef.current = selected;
  const modeRef = useRef(mode);
  modeRef.current = mode;

  const onPartsChangeRef = useRef(onPartsChange);
  onPartsChangeRef.current = onPartsChange;
  const isOwnerRef = useRef(isOwner);
  isOwnerRef.current = isOwner;
  const apply = useCallback((next: CustomPart[]) => {
    const locked = lockViolations({ customParts: partsRef.current }, { customParts: next }, isOwnerRef.current);
    if (locked.length) { setNotice("هذه القطعة مقفلة من صاحب المشروع: " + locked.join("، ")); return; }
    setPast(value => [...value.slice(-49), partsRef.current]);
    setFuture([]);
    onPartsChangeRef.current(next);
  }, []);
  const updatePart = useCallback((code: string, change: (part: CustomPart) => CustomPart) => {
    apply(partsRef.current.map(part => part.code === code ? change(part) : part));
  }, [apply]);

  const undo = () => { if (!past.length) return; setFuture(value => [partsRef.current, ...value]); onPartsChange(past[past.length - 1]); setPast(value => value.slice(0, -1)); };
  const redo = () => { if (!future.length) return; setPast(value => [...value, partsRef.current]); onPartsChange(future[0]); setFuture(value => value.slice(1)); };

  // Scene, camera, controls: created once.
  useEffect(() => {
    const node = host.current;
    if (!node) return;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#0f1311");
    const camera = new THREE.PerspectiveCamera(38, 1, 0.01, 200);
    camera.position.set(2.4, 1.8, 2.8);
    const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });applyStudioLook(renderer,scene);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    node.appendChild(renderer.domElement);
    scene.add(new THREE.HemisphereLight("#e8e5dc", "#34382f", 2));
    const key = new THREE.DirectionalLight("#fff1cf", 3); key.position.set(4, 6, 5); key.castShadow = true; scene.add(key);
    const fill = new THREE.DirectionalLight("#a7b6c8", 1.1); fill.position.set(-4, 2, -3); scene.add(fill);
    const grid = new THREE.GridHelper(4, 40, "#625638", "#2b302a"); grid.position.y = -0.0005; scene.add(grid);
    const content = new THREE.Group(); scene.add(content);
    const orbit = new OrbitControls(camera, renderer.domElement); orbit.enableDamping = true;
    const gizmo = new TransformControls(camera, renderer.domElement);
    gizmo.setSize(0.85);
    scene.add(gizmo.getHelper());
    gizmo.addEventListener("dragging-changed", event => {
      orbit.enabled = !event.value;
      if (event.value) return;
      // Drag finished: write the pivot's transform back into the part (millimetres / degrees).
      const pivot = gizmo.object;
      const code = pivot?.userData.partCode as string | undefined;
      const assembly = engine.current?.assembly;
      if (!pivot || !code || !assembly) return;
      const s = assembly.userData.mmScale as number;
      const part = partsRef.current.find(item => item.code === code);
      if (!part) return;
      const next: CustomPart = { ...part };
      if (modeRef.current === "translate") {
        next.position = { x: clamp(round(pivot.position.x / s), -10000, 10000), y: clamp(round(pivot.position.y / s), -10000, 10000), z: clamp(round(pivot.position.z / s), -10000, 10000) };
      } else if (modeRef.current === "rotate") {
        const deg = (value: number) => round(THREE.MathUtils.radToDeg(value)) % 360;
        const rotation = { x: deg(pivot.rotation.x), y: deg(pivot.rotation.y), z: deg(pivot.rotation.z) };
        if (rotation.x || rotation.y || rotation.z) next.rotation = rotation; else delete next.rotation;
        if (!next.position) next.position = { x: round(pivot.position.x / s), y: round(pivot.position.y / s), z: round(pivot.position.z / s) };
      } else {
        const size = (value: number, factor: number) => clamp(round(value * Math.abs(factor)), 1, 10000);
        const width = size(part.dimensions.width, pivot.scale.x);
        const height = size(part.dimensions.height, pivot.scale.y);
        let depth = size(part.dimensions.depth, part.shape === "ring" ? pivot.scale.x : pivot.scale.z);
        if (part.shape === "ring" && depth >= width) depth = Math.max(1, round(width * 0.6));
        next.dimensions = { width, height, depth };
        if (!next.position) next.position = { x: round(pivot.position.x / s), y: round(pivot.position.y / s), z: round(pivot.position.z / s) };
      }
      apply(partsRef.current.map(item => item.code === code ? next : item));
    });
    engine.current = { renderer, scene, camera, orbit, gizmo, content, assembly: null, grid, fitted: false };

    // Click (without dragging) selects a part.
    let down: { x: number; y: number } | null = null;
    const raycaster = new THREE.Raycaster();
    const onDown = (event: PointerEvent) => { down = { x: event.clientX, y: event.clientY }; };
    const onUp = (event: PointerEvent) => {
      if (!down || Math.hypot(event.clientX - down.x, event.clientY - down.y) > 4 || gizmo.dragging) { down = null; return; }
      down = null;
      const rect = renderer.domElement.getBoundingClientRect();
      const pointer = new THREE.Vector2(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
      raycaster.setFromCamera(pointer, camera);
      const targets = engine.current?.assembly ? [engine.current.assembly] : [];
      const hit = raycaster.intersectObjects(targets, true).find(item => item.object instanceof THREE.Mesh);
      let object: THREE.Object3D | null = hit?.object ?? null;
      while (object && !object.userData.partCode) object = object.parent;
      setSelected((object?.userData.partCode as string | undefined) ?? null);
    };
    renderer.domElement.addEventListener("pointerdown", onDown);
    renderer.domElement.addEventListener("pointerup", onUp);

    const resize = () => {
      if (!node.clientWidth || !node.clientHeight) return;
      camera.aspect = node.clientWidth / node.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(node.clientWidth, node.clientHeight);
    };
    const observer = new ResizeObserver(resize); observer.observe(node); resize();
    let active = true, frame = 0;
    const draw = () => { if (!active) return; frame = requestAnimationFrame(draw); orbit.update(); renderer.render(scene, camera); };
    draw();
    return () => {
      active = false; cancelAnimationFrame(frame); observer.disconnect();
      renderer.domElement.removeEventListener("pointerdown", onDown);
      renderer.domElement.removeEventListener("pointerup", onUp);
      gizmo.detach(); gizmo.dispose(); orbit.dispose();
      scene.traverse(object => {
        if (object instanceof THREE.Mesh || object instanceof THREE.Line) {
          object.geometry.dispose();
          (Array.isArray(object.material) ? object.material : [object.material]).forEach(material => material.dispose());
        }
      });
      renderer.dispose(); renderer.domElement.remove(); engine.current = null;
    };
  }, [apply]);

  const fit = useCallback((view: View = "iso") => {
    const e = engine.current;
    if (!e) return;
    const bounds = new THREE.Box3().setFromObject(e.content);
    if (bounds.isEmpty()) bounds.set(new THREE.Vector3(-0.5, 0, -0.5), new THREE.Vector3(0.5, 0.5, 0.5));
    const center = bounds.getCenter(new THREE.Vector3());
    const radius = Math.max(0.2, bounds.getBoundingSphere(new THREE.Sphere()).radius);
    const distance = radius / Math.sin(THREE.MathUtils.degToRad(e.camera.fov / 2)) * 1.2;
    const direction = view === "front" ? new THREE.Vector3(0, 0, 1) : view === "top" ? new THREE.Vector3(0, 1, 0.0001) : view === "right" ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(1, 0.75, 1).normalize();
    e.camera.position.copy(center).add(direction.multiplyScalar(distance));
    e.camera.near = Math.max(0.001, distance / 1000); e.camera.far = Math.max(50, distance * 20); e.camera.updateProjectionMatrix();
    e.orbit.target.copy(center); e.orbit.update();
  }, []);

  // Content: rebuilt whenever the project data changes; the camera is kept.
  useEffect(() => {
    const e = engine.current;
    if (!e) return;
    e.gizmo.detach();
    e.content.traverse(object => {
      if (object instanceof THREE.Mesh || object instanceof THREE.Line) {
        object.geometry.dispose();
        (Array.isArray(object.material) ? object.material : [object.material]).forEach(material => material.dispose());
      }
    });
    e.content.clear();
    const assembly = build(kind, dimensions, parameters, customParts);
    const s = assembly.userData.mmScale as number;
    assembly.scale.setScalar(0.001 / s); // Studio works in metres: 1 unit = 1 m, like the Draft overlay.
    e.content.add(assembly);
    e.assembly = assembly;
    if (showSketch) e.content.add(buildCadOverlay(cadShapes, cadThickness));
    e.content.traverse(object => {
      if (object instanceof THREE.Mesh && !(object.material instanceof THREE.LineBasicMaterial)) {
        (Array.isArray(object.material) ? object.material : [object.material]).forEach(material => {
          if ("wireframe" in material) (material as THREE.MeshStandardMaterial).wireframe = wireframe;
        });
      }
    });
    const pivot = selected ? assembly.children.find(child => child.userData.partCode === selected && child.userData.partInstance === 0) : undefined;
    if (pivot) { e.gizmo.attach(pivot); e.gizmo.setMode(mode); }
    if (!e.fitted) { e.fitted = true; fit("iso"); }
  }, [kind, dimensions, parameters, customParts, cadShapes, cadThickness, showSketch, wireframe, selected, mode, fit]);

  useEffect(() => { if (engine.current) engine.current.grid.visible = showGrid; }, [showGrid]);
  useEffect(() => { if (selected && !customParts.some(part => part.code === selected)) setSelected(null); }, [customParts, selected]);
  useEffect(() => {
    if (!fullscreen) return;
    const previous = document.body.style.overflow; document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previous; };
  }, [fullscreen]);

  const addPart = (shape: CustomPart["shape"]) => {
    if (customParts.length >= 100) { setNotice("الحد الأقصى 100 مكوّن في المشروع."); return; }
    const code = nextStudioPartCode(customParts);
    const size = shape === "ring" ? { width: 120, height: 30, depth: 70 } : shape === "cylinder" ? { width: 100, height: 200, depth: 100 } : { width: 200, height: 200, depth: 200 };
    const offset = (customParts.length % 5) * 60;
    apply([...customParts, { code, name: SHAPE_LABEL[shape] + " " + code.slice(-3), quantity: 1, shape, dimensions: size, position: { x: offset, y: size.height / 2, z: offset }, specification: "" }]);
    setSelected(code); setNotice("");
  };
  const duplicate = () => {
    const part = customParts.find(item => item.code === selected);
    if (!part || customParts.length >= 100) return;
    const code = nextStudioPartCode(customParts);
    const position = part.position ?? { x: 0, y: part.dimensions.height / 2, z: 0 };
    apply([...customParts, { ...part, code, name: part.name.slice(0, 92) + " (نسخة)", position: { ...position, x: clamp(position.x + part.dimensions.width + 20, -10000, 10000) } }]);
    setSelected(code);
  };
  const remove = () => { if (!selected) return; apply(customParts.filter(part => part.code !== selected)); setSelected(null); };
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [libraryQuery, setLibraryQuery] = useState("");
  const [libraryItems, setLibraryItems] = useState<LibraryItem[]>([]);
  const [libraryBusy, setLibraryBusy] = useState(false);
  const searchLibrary = async (event?: React.FormEvent) => {
    event?.preventDefault();
    setLibraryBusy(true);
    try {
      const response = await fetch("/api/library?q=" + encodeURIComponent(libraryQuery.trim().slice(0, 120)), { credentials: "same-origin" });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "تعذر البحث في المكتبة.");
      setLibraryItems((data.items ?? []) as LibraryItem[]);
    } catch (error) { setNotice(error instanceof Error ? error.message : "تعذر البحث في المكتبة."); }
    finally { setLibraryBusy(false); }
  };
  const insertLibraryItem = (item: LibraryItem) => {
    const converted = libraryItemToStudioPart(item);
    if (!converted) { setNotice("هذا العنصر لا يملك شكلاً ثلاثي الأبعاد محدداً بدقة، لذلك لا يُدرج تلقائياً."); return; }
    if (customParts.length >= 100) { setNotice("الحد الأقصى 100 مكوّن في المشروع."); return; }
    // Library codes can be longer than part codes allow; every insertion gets its own project code.
    const code = nextStudioPartCode(customParts, "LIB");
    const offset = (customParts.length % 5) * 60;
    apply([...customParts, { ...converted, code, name: converted.name.slice(0, 100), position: { x: offset, y: converted.dimensions.height / 2, z: offset } }]);
    setSelected(code);
    setNotice("تم إدراج «" + converted.name + "» من المكتبة.");
  };
  const importDraft = () => {
    const created = partsFromDraftShapes(cadShapes, cadThickness, customParts);
    if (!created.length) { setNotice("لا توجد مستطيلات أو دوائر مغلقة في Draft لتحويلها، أو تم بلوغ الحد الأقصى للمكوّنات."); return; }
    apply([...customParts, ...created]);
    setSelected(created[0].code);
    setNotice("تم تحويل " + created.length + " شكل من Draft إلى قطع ثلاثية الأبعاد بسماكة " + cadThickness + " mm.");
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.target as HTMLElement | null)?.matches("input,textarea,select")) return;
      if (!host.current?.closest(".blora-studio")) return;
      const keyName = event.key.toLowerCase();
      if ((event.ctrlKey || event.metaKey) && keyName === "z") { event.preventDefault(); if (event.shiftKey) redo(); else undo(); return; }
      if ((event.ctrlKey || event.metaKey) && keyName === "y") { event.preventDefault(); redo(); return; }
      if ((event.ctrlKey || event.metaKey) && keyName === "d") { event.preventDefault(); duplicate(); return; }
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (keyName === "w" || keyName === "g") setMode("translate");
      else if (keyName === "e" || keyName === "r") setMode(keyName === "e" ? "rotate" : "scale");
      else if (keyName === "f") fit("iso");
      else if (event.key === "Delete") remove();
      else if (event.key === "Escape") { if (selected) setSelected(null); else if (fullscreen) setFullscreen(false); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const part = useMemo(() => customParts.find(item => item.code === selected) ?? null, [customParts, selected]);
  const numberField = (label: string, value: number, onCommit: (value: number) => void, options: { min?: number; max?: number; step?: number; aria: string }) =>
    <label key={options.aria}>{label}<input key={selected + options.aria + value} aria-label={options.aria} type="number" defaultValue={value} min={options.min} max={options.max} step={options.step ?? 1}
      onBlur={event => { const next = Number(event.currentTarget.value); if (Number.isFinite(next) && next !== value) onCommit(next); }}
      onKeyDown={event => { if (event.key === "Enter") event.currentTarget.blur(); }}/></label>;

  return <section className={"blora-studio" + (fullscreen ? " is-fullscreen" : "")} aria-label="مساحة النمذجة Studio">
    <header className="cad-titlebar blora-studio-titlebar">
      <div className="cad-titlebar-brand"><strong>BLORA CAD · Studio</strong><small>نمذجة ثلاثية الأبعاد على بيانات المشروع نفسها · mm</small></div>
      <span className="cad-view-toggles"><button type="button" aria-pressed={fullscreen} onClick={() => setFullscreen(value => !value)} title="ملء الشاشة (Esc للخروج)">{fullscreen ? <Minimize2 size={15}/> : <Maximize2 size={15}/>}{fullscreen ? "تصغير" : "ملء الشاشة"}</button></span>
    </header>
    <div className="cad-ribbon blora-studio-ribbon" role="toolbar" aria-label="أدوات Studio">
      <section className="cad-rb-panel"><div className="cad-rb-row">
        <button type="button" className={"cad-rb-big" + (mode === "translate" ? " active" : "")} aria-pressed={mode === "translate"} onClick={() => setMode("translate")} title="تحريك: اسحب الأسهم لتحريك المكوّن (W)"><Move3d size={22} strokeWidth={1.7}/><span>تحريك</span></button>
        <button type="button" className={"cad-rb-big" + (mode === "rotate" ? " active" : "")} aria-pressed={mode === "rotate"} onClick={() => setMode("rotate")} title="تدوير: اسحب الحلقات لتدوير المكوّن (E)"><Rotate3d size={22} strokeWidth={1.7}/><span>تدوير</span></button>
        <button type="button" className={"cad-rb-big" + (mode === "scale" ? " active" : "")} aria-pressed={mode === "scale"} onClick={() => setMode("scale")} title="تحجيم: اسحب المربعات لتغيير الأبعاد (R)"><Scaling size={22} strokeWidth={1.7}/><span>تحجيم</span></button>
      </div><footer>تحويل</footer></section>
      <section className="cad-rb-panel"><div className="cad-rb-row">
        <button type="button" className="cad-rb-big" onClick={() => addPart("box")} title="إضافة صندوق 200 × 200 × 200 mm"><Box size={22} strokeWidth={1.7}/><span>صندوق</span></button>
        <button type="button" className="cad-rb-big" onClick={() => addPart("cylinder")} title="إضافة أسطوانة"><Circle size={22} strokeWidth={1.7}/><span>أسطوانة</span></button>
        <button type="button" className="cad-rb-big" onClick={() => addPart("ring")} title="إضافة حلقة (قطر خارجي وداخلي)"><Disc size={22} strokeWidth={1.7}/><span>حلقة</span></button>
        <div className="cad-rb-smalls">
          <button type="button" className="cad-rb-small" onClick={importDraft} title="تحويل المستطيلات والدوائر المرسومة في Draft إلى قطع ثلاثية الأبعاد"><Shapes size={15} strokeWidth={1.7}/><span>من Draft</span></button>
          <button type="button" className={"cad-rb-small" + (libraryOpen ? " active" : "")} aria-expanded={libraryOpen} onClick={() => { setLibraryOpen(value => !value); if (!libraryItems.length) void searchLibrary(); }} title="إدراج قطع حقيقية من المكتبة الهندسية"><BookOpen size={15} strokeWidth={1.7}/><span>من المكتبة</span></button>
        </div>
      </div><footer>إضافة</footer></section>
      <section className="cad-rb-panel"><div className="cad-rb-row">
        <button type="button" className="cad-rb-big" disabled={!past.length} onClick={undo} title="تراجع عن آخر خطوة (Ctrl+Z)"><Undo2 size={22} strokeWidth={1.7}/><span>تراجع</span></button>
        <button type="button" className="cad-rb-big" disabled={!future.length} onClick={redo} title="إعادة الخطوة الملغاة (Ctrl+Y)"><Redo2 size={22} strokeWidth={1.7}/><span>إعادة</span></button>
        <div className="cad-rb-smalls">
          <button type="button" className="cad-rb-small" disabled={!part} onClick={duplicate} title="نسخ المكوّن المحدد (Ctrl+D)"><Copy size={15} strokeWidth={1.7}/><span>نسخ</span></button>
          <button type="button" className="cad-rb-small" disabled={!part} onClick={remove} title="حذف المكوّن المحدد (Delete)"><Trash2 size={15} strokeWidth={1.7}/><span>حذف</span></button>
        </div>
      </div><footer>تعديل</footer></section>
      <section className="cad-rb-panel"><div className="cad-rb-row">
        <button type="button" className="cad-rb-big" onClick={() => fit("iso")} title="عرض منظوري وملاءمة المشهد (F)"><Focus size={22} strokeWidth={1.7}/><span>منظور</span></button>
        <div className="cad-rb-smalls">
          <button type="button" className="cad-rb-small" onClick={() => fit("front")} title="عرض أمامي"><Square size={15} strokeWidth={1.7}/><span>أمامي</span></button>
          <button type="button" className="cad-rb-small" onClick={() => fit("top")} title="عرض من الأعلى"><Grid3x3 size={15} strokeWidth={1.7}/><span>علوي</span></button>
          <button type="button" className="cad-rb-small" onClick={() => fit("right")} title="عرض جانبي"><Box size={15} strokeWidth={1.7}/><span>جانبي</span></button>
        </div>
      </div><footer>الكاميرا</footer></section>
      <section className="cad-rb-panel"><div className="cad-rb-row"><div className="cad-rb-smalls">
        <button type="button" className={"cad-rb-small" + (showGrid ? " active" : "")} aria-pressed={showGrid} onClick={() => setShowGrid(value => !value)} title="إظهار/إخفاء الشبكة"><Grid3x3 size={15} strokeWidth={1.7}/><span>الشبكة</span></button>
        <button type="button" className={"cad-rb-small" + (showSketch ? " active" : "")} aria-pressed={showSketch} onClick={() => setShowSketch(value => !value)} title="إظهار/إخفاء رسم Draft المجسّم">{showSketch ? <Eye size={15}/> : <EyeOff size={15}/>}<span>رسم Draft</span></button>
        <button type="button" className={"cad-rb-small" + (wireframe ? " active" : "")} aria-pressed={wireframe} onClick={() => setWireframe(value => !value)} title="عرض الهيكل السلكي"><Layers3 size={15} strokeWidth={1.7}/><span>هيكل سلكي</span></button>
      </div></div><footer>عرض</footer></section>
      {notice && <span role="status" className="cad-modify-notice">{notice}</span>}
    </div>
    {libraryOpen && <div className="blora-studio-library" aria-label="إدراج من المكتبة الهندسية">
      <form onSubmit={searchLibrary}><input aria-label="بحث في المكتبة" value={libraryQuery} maxLength={120} placeholder="مثلاً: وردة M8، ISO 7089، 2020" onChange={event => setLibraryQuery(event.target.value)}/><button type="submit" disabled={libraryBusy}><Search size={14}/> بحث</button></form>
      <ul>{libraryItems.map(item => {
        const usable = libraryItemToStudioPart(item) !== null;
        return <li key={item.id}><span><b>{item.name}</b><small>{item.code}{item.source ? " · " + item.source.name : ""}</small></span>
          <button type="button" disabled={!usable} title={usable ? "إدراج في Studio" : "لا يوجد شكل ثلاثي الأبعاد محدد بدقة لهذا العنصر"} onClick={() => insertLibraryItem(item)}>{usable ? "إدراج" : "غير قابل للإدراج"}</button></li>;
      })}{!libraryItems.length && !libraryBusy && <li className="blora-studio-empty">لا توجد نتائج.</li>}</ul>
    </div>}
    <div className="blora-studio-body">
      <aside className="blora-studio-tree" aria-label="شجرة العناصر">
        <b>شجرة العناصر</b>
        <div className="blora-studio-tree-group"><small>التجميعة الأساسية</small><span>{kind}</span></div>
        <div className="blora-studio-tree-group"><small>رسم Draft</small><span>{cadShapes.length} عنصر · سماكة {cadThickness} mm</span></div>
        <small>المكوّنات ({customParts.length})</small>
        <ul>
          {customParts.map(item => <li key={item.code}>
            <button type="button" aria-pressed={item.code === selected} onClick={() => setSelected(item.code === selected ? null : item.code)}>
              <i style={{ background: item.color ?? "#c8a45d" }}/>{item.locked && <Lock size={12} aria-label="مقفلة"/>}{item.name}<small>{item.code} · {SHAPE_LABEL[item.shape]}{item.quantity !== 1 ? " × " + item.quantity : ""}</small>
            </button>
          </li>)}
          {!customParts.length && <li className="blora-studio-empty">لا توجد مكوّنات بعد. أضف صندوقاً أو أسطوانة أو حوّل رسم Draft.</li>}
        </ul>
      </aside>
      <div className="blora-studio-viewport" ref={host}/>
      <aside className="blora-studio-props" aria-label="خصائص المكوّن">
        <b>الخصائص</b>
        {part ? <fieldset className="blora-studio-props" disabled={!!part.locked && !isOwner}>
          {isOwner ? <button type="button" className="blora-studio-lock" aria-pressed={!!part.locked} onClick={() => updatePart(part.code, item => ({ ...item, locked: item.locked ? undefined : true }))} title="القطعة المقفلة لا يستطيع باقي الأعضاء تعديلها أو حذفها">{part.locked ? <><Unlock size={14}/> فك قفل القطعة</> : <><Lock size={14}/> قفل القطعة</>}</button>
            : part.locked && <p className="blora-studio-locked" role="status"><Lock size={14}/> مقفلة من صاحب المشروع؛ للقراءة فقط.</p>}
          <label>الاسم<input key={part.code + "name" + part.name} aria-label="اسم المكوّن" defaultValue={part.name} maxLength={100}
            onBlur={event => { const name = event.currentTarget.value.trim(); if (name && name !== part.name) updatePart(part.code, item => ({ ...item, name })); }}
            onKeyDown={event => { if (event.key === "Enter") event.currentTarget.blur(); }}/></label>
          <label>الشكل<select aria-label="شكل المكوّن" value={part.shape} onChange={event => updatePart(part.code, item => {
            const shape = event.target.value as CustomPart["shape"];
            const depth = shape === "ring" && item.dimensions.depth >= item.dimensions.width ? Math.max(1, round(item.dimensions.width * 0.6)) : item.dimensions.depth;
            return { ...item, shape, dimensions: { ...item.dimensions, depth } };
          })}><option value="box">صندوق</option><option value="cylinder">أسطوانة</option><option value="ring">حلقة</option></select></label>
          <fieldset><legend>الأبعاد (mm)</legend>
            {numberField(part.shape === "box" ? "العرض X" : "القطر", part.dimensions.width, value => updatePart(part.code, item => ({ ...item, dimensions: { ...item.dimensions, width: clamp(value, 1, 10000) } })), { min: 1, max: 10000, aria: "عرض المكوّن" })}
            {numberField(part.shape === "ring" ? "السماكة" : "الارتفاع Y", part.dimensions.height, value => updatePart(part.code, item => ({ ...item, dimensions: { ...item.dimensions, height: clamp(value, 1, 10000) } })), { min: 1, max: 10000, aria: "ارتفاع المكوّن" })}
            {numberField(part.shape === "ring" ? "القطر الداخلي" : "العمق Z", part.dimensions.depth, value => updatePart(part.code, item => {
              const depth = clamp(value, 1, 10000);
              if (item.shape === "ring" && depth >= item.dimensions.width) { setNotice("القطر الداخلي للحلقة يجب أن يكون أصغر من قطرها الخارجي."); return item; }
              return { ...item, dimensions: { ...item.dimensions, depth } };
            }), { min: 1, max: 10000, aria: "عمق المكوّن" })}
          </fieldset>
          <fieldset><legend>الموضع (mm)</legend>
            {(["x", "y", "z"] as const).map(axis => numberField(axis.toUpperCase(), part.position?.[axis] ?? 0, value => updatePart(part.code, item => ({ ...item, position: { ...(item.position ?? { x: 0, y: item.dimensions.height / 2, z: 0 }), [axis]: clamp(value, -10000, 10000) } })), { min: -10000, max: 10000, aria: "موضع " + axis.toUpperCase() }))}
          </fieldset>
          <fieldset><legend>الدوران (°)</legend>
            {(["x", "y", "z"] as const).map(axis => numberField(axis.toUpperCase(), part.rotation?.[axis] ?? 0, value => updatePart(part.code, item => {
              const rotation = { ...(item.rotation ?? { x: 0, y: 0, z: 0 }), [axis]: clamp(value, -360, 360) % 360 || 0 };
              const next = { ...item, position: item.position ?? { x: 0, y: item.dimensions.height / 2, z: 0 } };
              if (rotation.x || rotation.y || rotation.z) next.rotation = rotation; else delete next.rotation;
              return next;
            }), { min: -360, max: 360, step: 5, aria: "دوران " + axis.toUpperCase() }))}
          </fieldset>
          <label>اللون<input aria-label="لون المكوّن" type="color" value={part.color ?? "#c8a45d"} onChange={event => updatePart(part.code, item => ({ ...item, color: event.target.value.toLowerCase() }))}/></label>
          <label>المادة<input aria-label="مادة المكوّن" value={part.material ?? ""} maxLength={80} onChange={event => updatePart(part.code, item => ({ ...item, material: event.target.value }))}/></label>
          {numberField("الكمية", part.quantity, value => updatePart(part.code, item => ({ ...item, quantity: clamp(Math.round(value), 0, 100000) })), { min: 0, max: 100000, aria: "كمية المكوّن" })}
          <small>W تحريك · E تدوير · R تحجيم · F ملاءمة · Delete حذف · Esc إلغاء التحديد</small>
        </fieldset> : <p>انقر على مكوّن في المشهد أو في شجرة العناصر لعرض خصائصه وتحريكه.</p>}
      </aside>
    </div>
  </section>;
}

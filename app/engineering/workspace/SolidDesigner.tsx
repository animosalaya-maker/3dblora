"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { ArrowDown, ArrowUp, Box, Copy, Download, Eye, EyeOff, Loader2, Plus, Trash2 } from "lucide-react";
import { MATERIAL_DENSITY, SOLID_FEATURE_LABELS, isBodyFeature, solidDensity, solidFeatureSchema, type Solid, type SolidFeature, type SolidResult } from "@/lib/solid-model";

type Op = SolidFeature["op"];
const BODY_OPS: Op[] = ["box", "cylinder", "tube", "sphere", "cone", "extrude", "revolve"];
const MODIFIER_OPS: Op[] = ["hole", "holeCircle", "fillet", "chamfer", "shell", "mirror", "move", "rotate"];

/** Starting values for a new feature (mm). */
const DEFAULTS: Record<Op, SolidFeature> = {
  box: { op: "box", w: 100, d: 60, h: 20, mode: "add" },
  cylinder: { op: "cylinder", r: 20, h: 50, mode: "add" },
  tube: { op: "tube", ro: 25, ri: 20, h: 80, mode: "add" },
  sphere: { op: "sphere", r: 25, mode: "add" },
  cone: { op: "cone", r1: 30, r2: 10, h: 40, mode: "add" },
  extrude: { op: "extrude", profile: { kind: "polygon", sides: 6, r: 20 }, h: 15, mode: "add" },
  revolve: { op: "revolve", points: [{ x: 0, y: 0 }, { x: 20, y: 0 }, { x: 20, y: 40 }, { x: 10, y: 40 }, { x: 10, y: 70 }, { x: 0, y: 70 }], mode: "add" },
  hole: { op: "hole", x: 0, y: 0, r: 5 },
  holeCircle: { op: "holeCircle", count: 6, pitchR: 30, r: 3 },
  fillet: { op: "fillet", r: 2 },
  chamfer: { op: "chamfer", d: 1 },
  shell: { op: "shell", t: 2 },
  mirror: { op: "mirror", plane: "YZ", keep: true },
  move: { op: "move", by: { x: 0, y: 0, z: 10 } },
  rotate: { op: "rotate", axis: "z", angle: 90 }
};

const FIELD_LABELS: Record<string, string> = {
  w: "العرض", d: "العمق", h: "الارتفاع", r: "نصف القطر", ro: "نصف القطر الخارجي", ri: "نصف القطر الداخلي", r1: "نصف قطر القاعدة", r2: "نصف قطر الرأس",
  x: "X", y: "Y", count: "العدد", pitchR: "نصف قطر الدائرة", depth: "العمق (فارغ = نافذ)", t: "سماكة الجدار", angle: "الزاوية°", sides: "عدد الأضلاع", cx: "مركز X", cy: "مركز Y"
};

const MODE_LABELS = { new: "جسم جديد", add: "إضافة", cut: "قص", intersect: "تقاطع" } as const;
const COLORS = ["#9fb3c8", "#d4a373", "#8fbc8f", "#c9a0dc", "#e9c46a", "#e76f51", "#6fa8dc", "#b0b0b0"];

let nextRequest = 1;

/** Parametric solid modelling (feature tree on the left, OpenCascade geometry rendered on the right). */
export function SolidDesigner({ solids, onChange, readOnly = false }: { solids: Solid[]; onChange: (next: Solid[]) => void; readOnly?: boolean }) {
  const [selected, setSelected] = useState<string | null>(solids[0]?.id ?? null);
  const [results, setResults] = useState<Record<string, SolidResult>>({});
  const [loading, setLoading] = useState(false);
  const [engineError, setEngineError] = useState("");
  const [exporting, setExporting] = useState("");
  const worker = useRef<Worker | null>(null);
  const pending = useRef(new Map<number, (data: { results?: SolidResult[]; bytes?: Uint8Array; error?: string }) => void>());
  const host = useRef<HTMLDivElement>(null);
  const three = useRef<{ group: THREE.Group; fit: () => void } | null>(null);
  const fitted = useRef(false);

  const call = useCallback((message: object) => new Promise<{ results?: SolidResult[]; bytes?: Uint8Array; error?: string }>(resolve => {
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
    scene.background = new THREE.Color("#12161b");
    const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    element.appendChild(renderer.domElement);
    const camera = new THREE.PerspectiveCamera(40, 1, 0.5, 100000);
    camera.position.set(220, 180, 260);
    const controls = new OrbitControls(camera, renderer.domElement);
    scene.add(new THREE.HemisphereLight("#ffffff", "#2a2f38", 1.3));
    const key = new THREE.DirectionalLight("#ffffff", 1.4); key.position.set(300, 500, 200); scene.add(key);
    const grid = new THREE.GridHelper(1000, 50, "#2f3a46", "#1e252d"); scene.add(grid);
    const group = new THREE.Group(); group.rotation.x = -Math.PI / 2; scene.add(group);
    const fit = () => {
      const box = new THREE.Box3().setFromObject(group);
      if (box.isEmpty()) return;
      const size = box.getSize(new THREE.Vector3()).length(), center = box.getCenter(new THREE.Vector3());
      controls.target.copy(center);
      camera.position.copy(center.clone().add(new THREE.Vector3(0.9, 0.7, 1.1).multiplyScalar(size)));
      camera.near = size / 200; camera.far = size * 50; camera.updateProjectionMatrix();
      grid.scale.setScalar(Math.max(0.2, size / 600));
      grid.position.y = box.min.y;
    };
    three.current = { group, fit };
    let frame = 0;
    const resize = () => { const w = element.clientWidth || 600, h = element.clientHeight || 400; renderer.setSize(w, h, false); renderer.domElement.style.width = "100%"; renderer.domElement.style.height = "100%"; camera.aspect = w / h; camera.updateProjectionMatrix(); };
    resize();
    const observer = new ResizeObserver(resize); observer.observe(element);
    const loop = () => { frame = requestAnimationFrame(loop); controls.update(); renderer.render(scene, camera); };
    loop();
    return () => {
      cancelAnimationFrame(frame); observer.disconnect(); controls.dispose();
      scene.traverse(object => { if (object instanceof THREE.Mesh || object instanceof THREE.LineSegments) { object.geometry.dispose(); (Array.isArray(object.material) ? object.material : [object.material]).forEach(m => m.dispose()); } });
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
    solids.forEach((solid, index) => {
      const result = results[solid.id];
      if (!result?.mesh || solid.hidden) return;
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.BufferAttribute(result.mesh.vertices, 3));
      geometry.setAttribute("normal", new THREE.BufferAttribute(result.mesh.normals, 3));
      geometry.setIndex(new THREE.BufferAttribute(result.mesh.triangles, 1));
      const color = solid.color ?? COLORS[index % COLORS.length];
      const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color, metalness: 0.25, roughness: 0.55, emissive: solid.id === selected ? "#3a2a00" : "#000000", side: THREE.DoubleSide }));
      view.group.add(mesh);
      if (result.edges?.length) {
        const edges = new THREE.BufferGeometry();
        edges.setAttribute("position", new THREE.BufferAttribute(result.edges, 3));
        view.group.add(new THREE.LineSegments(edges, new THREE.LineBasicMaterial({ color: solid.id === selected ? "#ffd27a" : "#20262d" })));
      }
    });
    if (!fitted.current && Object.keys(results).length) { view.fit(); fitted.current = true; }
  }, [results, solids, selected]);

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
      <ul className="solid-list" aria-label="المجسمات">
        {solids.map(item => <li key={item.id} className={item.id === selected ? "active" : ""}>
          <button type="button" className="solid-pick" onClick={() => setSelected(item.id)}><i style={{ background: item.color ?? "#9fb3c8" }}/>{item.name}{results[item.id]?.error && <em>!</em>}</button>
          <button type="button" aria-label={(item.hidden ? "إظهار " : "إخفاء ") + item.name} onClick={() => update(item.id, s => ({ ...s, hidden: !s.hidden }))}>{item.hidden ? <EyeOff size={14}/> : <Eye size={14}/>}</button>
          <button type="button" aria-label={"نسخ " + item.name} disabled={readOnly || solids.length >= 50} onClick={() => { const id = "S" + Date.now().toString(36); onChange([...solids, { ...item, id, name: item.name + " (نسخة)", features: [...item.features, { op: "move", by: { x: 50, y: 0, z: 0 } }] }]); setSelected(id); }}><Copy size={14}/></button>
          <button type="button" aria-label={"حذف " + item.name} disabled={readOnly} onClick={() => { onChange(solids.filter(s => s.id !== item.id)); if (selected === item.id) setSelected(null); }}><Trash2 size={14}/></button>
        </li>)}
        {!solids.length && <li className="solid-empty">ابدأ بمجسم جديد من الأزرار فوق.</li>}
      </ul>
      {solid && <div className="solid-props">
        <label>الاسم<input value={solid.name} maxLength={100} disabled={readOnly} onChange={e => update(solid.id, s => ({ ...s, name: e.target.value || s.name }))}/></label>
        <label>اللون<input type="color" value={solid.color ?? "#9fb3c8"} disabled={readOnly} onChange={e => update(solid.id, s => ({ ...s, color: e.target.value }))}/></label>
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
          <button type="button" onClick={() => three.current?.fit()}><Box size={14}/> ملاءمة</button>
          <button type="button" disabled={!solid || Boolean(exporting)} onClick={() => solid && void download("step", [solid])}><Download size={14}/> STEP</button>
          <button type="button" disabled={!solid || Boolean(exporting)} onClick={() => solid && void download("stl", [solid])}><Download size={14}/> STL</button>
          <button type="button" disabled={!solids.length || Boolean(exporting)} onClick={() => void download("step", solids.filter(s => !s.hidden))}><Download size={14}/> STEP للكل</button>
        </span>
      </div>
      {(engineError || result?.error) && <div className="solid-error" role="alert">{engineError || (result?.featureIndex !== undefined ? "الخطوة " + (result.featureIndex + 1) + ": " : "") + result?.error}</div>}
      <div ref={host} className="solid-canvas"/>
    </div>
  </section>;
}

function NumberField({ name, value, onChange, disabled, optional }: { name: string; value: number | undefined; onChange: (value: number | undefined) => void; disabled?: boolean; optional?: boolean }) {
  const [text, setText] = useState(value === undefined ? "" : String(value));
  useEffect(() => { setText(value === undefined ? "" : String(value)); }, [value]);
  return <label>{FIELD_LABELS[name] ?? name}<input type="number" step="any" aria-label={FIELD_LABELS[name] ?? name} value={text} disabled={disabled}
    onChange={e => { setText(e.target.value); const n = Number(e.target.value); if (e.target.value === "" && optional) onChange(undefined); else if (e.target.value !== "" && Number.isFinite(n)) onChange(n); }}/></label>;
}

function FeatureFields({ feature, onChange, disabled }: { feature: SolidFeature; onChange: (next: SolidFeature) => void; disabled?: boolean }) {
  const set = (patch: Record<string, unknown>) => onChange({ ...feature, ...patch } as SolidFeature);
  const record = feature as unknown as Record<string, unknown>;
  const numbers = Object.keys(DEFAULTS[feature.op]).filter(key => typeof (DEFAULTS[feature.op] as unknown as Record<string, unknown>)[key] === "number");
  const optionalNumbers = feature.op === "hole" || feature.op === "holeCircle" ? ["depth", ...(feature.op === "holeCircle" ? ["cx", "cy"] : [])] : [];
  const pointsText = (points: { x: number; y: number }[]) => points.map(p => p.x + "," + p.y).join("\n");
  const parsePoints = (text: string) => text.split(/\n+/).map(line => line.split(/[,\s]+/).map(Number)).filter(pair => pair.length >= 2 && pair.every(Number.isFinite)).map(([x, y]) => ({ x, y }));
  return <div className="solid-fields">
    {[...numbers, ...optionalNumbers].map(name => <NumberField key={name} name={name} value={record[name] as number | undefined} disabled={disabled} optional={optionalNumbers.includes(name)} onChange={value => set({ [name]: value })}/>)}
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
    {feature.op === "revolve" && <label className="wide">مقطع الدوران (نصف القطر,الارتفاع بكل سطر)<textarea rows={5} disabled={disabled} defaultValue={pointsText(feature.points)} onBlur={e => { const points = parsePoints(e.target.value); if (points.length >= 3) set({ points }); }}/></label>}
    {feature.op === "mirror" && <><label>المستوى<select value={feature.plane} disabled={disabled} onChange={e => set({ plane: e.target.value })}><option value="YZ">YZ (يمين/يسار)</option><option value="XZ">XZ (أمام/خلف)</option><option value="XY">XY (فوق/تحت)</option></select></label>
      <label className="check"><input type="checkbox" checked={feature.keep} disabled={disabled} onChange={e => set({ keep: e.target.checked })}/>احتفظ بالأصل</label></>}
    {feature.op === "move" && (["x", "y", "z"] as const).map(axis => <NumberField key={axis} name={"إزاحة " + axis.toUpperCase()} value={feature.by[axis]} disabled={disabled} onChange={value => set({ by: { ...feature.by, [axis]: value ?? 0 } })}/>)}
    {feature.op === "rotate" && <label>المحور<select value={feature.axis} disabled={disabled} onChange={e => set({ axis: e.target.value })}><option value="x">X</option><option value="y">Y</option><option value="z">Z</option></select></label>}
  </div>;
}

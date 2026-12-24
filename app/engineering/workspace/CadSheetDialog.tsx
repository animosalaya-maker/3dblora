"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Copy, Download, Move, Plus, Printer, Scan, Trash2, X, Hand } from "lucide-react";
import type { CadExportShape, CadExportStyles } from "@/lib/cad-drawing-export";
import { MAX_SHEETS, MAX_VIEWPORTS, PAPER_SIZES, PRINT_SCALES, clampViewport, defaultViewport, planViewport, scaleLabel, sheetGeometry, sheetPrimitives, sheetScaleText, titleBlockCells, type CadLayoutSheet, type CadPaper, type CadSheet, type CadViewport } from "@/lib/cad-layout";

let fontCache: Promise<{ regular: Uint8Array; bold: Uint8Array } | undefined> | undefined;
const loadFonts = () => fontCache ??= Promise.all(["/fonts/NotoSansArabic-Regular.ttf", "/fonts/NotoSansArabic-Bold.ttf"].map(url => fetch(url).then(r => { if (!r.ok) throw new Error(url); return r.arrayBuffer(); })))
  .then(([regular, bold]) => ({ regular: new Uint8Array(regular), bold: new Uint8Array(bold) }))
  .catch(() => { fontCache = undefined; return undefined; });
const AR = /[\u0600-\u06ff]/;

/**
 * Layouts (paper space): several sheets, each a framed paper with a title block and several viewports (MVIEW),
 * every viewport with its own scale, centre and hidden layers. Exports a multi-page vector PDF or prints it.
 */
export default function CadSheetDialog({ shapes, styles, layers, sheets: saved, onChange, onClose }: { shapes: CadExportShape[]; styles: CadExportStyles; layers: string[]; sheets: CadLayoutSheet[]; onChange: (sheets: CadLayoutSheet[]) => void; onClose: () => void }) {
  const [sheets, setSheets] = useState<CadLayoutSheet[]>(saved);
  const [current, setCurrent] = useState(saved[0]?.id ?? 1);
  const sheet = sheets.find(s => s.id === current) ?? sheets[0];
  const [vpId, setVpId] = useState(sheet?.viewports[0]?.id ?? 0);
  const [dragMode, setDragMode] = useState<"frame" | "pan">("frame");
  const [busy, setBusy] = useState(""), [error, setError] = useState("");
  useEffect(() => { onChange(sheets); }, [sheets, onChange]);
  useEffect(() => { const esc = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); }; window.addEventListener("keydown", esc); return () => window.removeEventListener("keydown", esc); }, [onClose]);

  const updateSheet = (patch: Partial<CadLayoutSheet>) => setSheets(all => all.map(s => {
    if (s.id !== sheet.id) return s;
    const next = { ...s, ...patch };
    return patch.paper || patch.orientation ? { ...next, viewports: next.viewports.map(v => clampViewport(v, next)) } : next;
  }));
  const set = <K extends keyof CadSheet>(key: K, value: CadSheet[K]) => updateSheet({ [key]: value } as Partial<CadLayoutSheet>);
  const vp = sheet.viewports.find(v => v.id === vpId) ?? sheet.viewports[0];
  const updateVp = (id: number, patch: Partial<CadViewport>) => updateSheet({ viewports: sheet.viewports.map(v => v.id === id ? clampViewport({ ...v, ...patch }, sheet) : v) });

  const addSheet = (copy: boolean) => {
    if (sheets.length >= MAX_SHEETS) return;
    const id = Math.max(0, ...sheets.map(s => s.id)) + 1;
    const base: CadLayoutSheet = copy ? { ...sheet, viewports: sheet.viewports.map(v => ({ ...v })) } : { ...sheet, title: "", drawingNo: "", viewports: [defaultViewport({ ...sheet, scale: 0 })] };
    setSheets(all => [...all, { ...base, id, name: "Layout" + id }]);
    setCurrent(id); setVpId(base.viewports[0]?.id ?? 1);
  };
  const removeSheet = () => { if (sheets.length < 2) return; const rest = sheets.filter(s => s.id !== sheet.id); setSheets(rest); setCurrent(rest[0].id); setVpId(rest[0].viewports[0]?.id ?? 0); };
  const addViewport = () => {
    if (sheet.viewports.length >= MAX_VIEWPORTS) return;
    const id = Math.max(0, ...sheet.viewports.map(v => v.id)) + 1, { viewport: area } = sheetGeometry(sheet);
    const w = Math.round(area.w / 3), h = Math.round(area.h / 2.5);
    const v: CadViewport = clampViewport({ id, title: "تفصيل " + String.fromCharCode(64 + Math.min(26, sheet.viewports.length)), x: area.x + area.w - w, y: area.y, w, h, scale: 0, hiddenLayers: [] }, sheet);
    updateSheet({ viewports: [...sheet.viewports, v] }); setVpId(id);
  };

  // preview: live layout, drag the selected viewport (move its frame or pan its contents), resize from the corner
  const svg = useRef<SVGSVGElement>(null);
  const geo = sheetGeometry(sheet);
  const plans = useMemo(() => sheet.viewports.map(v => { const c = clampViewport(v, sheet), plan = planViewport(shapes, c); return { vp: c, plan, prims: sheetPrimitives(plan.visible, styles, sheet, plan) }; }), [shapes, styles, sheet]);
  const drag = useRef<{ kind: "move" | "pan" | "resize"; id: number; start: { x: number; y: number }; vp: CadViewport; scale: number; centre: { x: number; y: number } } | null>(null);
  const toPaper = (e: React.PointerEvent) => { const m = svg.current?.getScreenCTM(); if (!m || !svg.current) return { x: 0, y: 0 }; const p = svg.current.createSVGPoint(); p.x = e.clientX; p.y = e.clientY; const q = p.matrixTransform(m.inverse()); return { x: q.x, y: q.y }; };
  const startDrag = (e: React.PointerEvent, id: number, kind: "move" | "pan" | "resize") => {
    e.stopPropagation(); setVpId(id);
    const entry = plans.find(p => p.vp.id === id); if (!entry) return;
    drag.current = { kind, id, start: toPaper(e), vp: entry.vp, scale: entry.plan.scale, centre: entry.plan.centre };
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
  };
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current; if (!d) return;
    const p = toPaper(e), dx = p.x - d.start.x, dy = p.y - d.start.y;
    if (d.kind === "move") updateVp(d.id, { x: Math.round(d.vp.x + dx), y: Math.round(d.vp.y + dy) });
    else if (d.kind === "resize") updateVp(d.id, { w: Math.round(Math.max(10, d.vp.w + dx)), h: Math.round(Math.max(10, d.vp.h + dy)) });
    else updateVp(d.id, { cx: Math.round(d.centre.x - dx * d.scale), cy: Math.round(d.centre.y - dy * d.scale), scale: d.vp.scale || d.scale });
  };
  const endDrag = () => { drag.current = null; };

  const makePdf = async (only?: CadLayoutSheet) => {
    const { buildCadLayoutPdf } = await import("@/lib/cad-layout");
    const bytes = await buildCadLayoutPdf(shapes, styles, only ? [only] : sheets, await loadFonts());
    return new Blob([bytes.slice().buffer], { type: "application/pdf" });
  };
  const fileName = (sheet.drawingNo || sheet.title || "blora-drawing").replace(/[^\p{L}\p{N} _.-]+/gu, "").trim().slice(0, 60) || "blora-drawing";
  const download = async (only?: CadLayoutSheet) => {
    setBusy(only ? "one" : "pdf"); setError("");
    try { const url = URL.createObjectURL(await makePdf(only)); const a = document.createElement("a"); a.href = url; a.download = fileName + (only ? "-" + only.name : "") + ".pdf"; a.click(); setTimeout(() => URL.revokeObjectURL(url), 4000); }
    catch { setError("ما زبط تجهيز ملف PDF. جرّب مرة تانية."); } finally { setBusy(""); }
  };
  const print = async () => {
    setBusy("print"); setError("");
    try {
      const url = URL.createObjectURL(await makePdf());
      const frame = document.createElement("iframe");
      frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
      frame.src = url;
      frame.onload = () => { try { frame.contentWindow?.focus(); frame.contentWindow?.print(); } catch { window.open(url, "_blank"); } setTimeout(() => { frame.remove(); URL.revokeObjectURL(url); }, 60_000); };
      document.body.appendChild(frame);
    } catch { setError("ما زبطت الطباعة. نزّل الملف PDF واطبعه منه."); } finally { setBusy(""); }
  };

  const field = (key: "title" | "drawingNo" | "company" | "drawnBy" | "checkedBy" | "material" | "date", label: string, max = 80) =>
    <label key={key}>{label}<input value={sheet[key]} maxLength={max} onChange={e => set(key, e.target.value)} {...(key === "date" ? { type: "date", lang: "en" } : {})}/></label>;
  const scaleText = sheetScaleText(shapes, sheet);
  const cells = titleBlockCells(sheet, scaleText, geo.titleBlock, (sheets.indexOf(sheet) + 1) + "/" + sheets.length);
  const vpPlan = plans.find(p => p.vp.id === vp?.id);
  const tooBig = vpPlan && vpPlan.plan.bounds && vp.cx === undefined && (vpPlan.plan.bounds.w / vpPlan.plan.scale > vp.w + 0.01 || vpPlan.plan.bounds.h / vpPlan.plan.scale > vp.h + 0.01);

  return <div className="cad-sheet-overlay" role="presentation" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
    <div className="cad-sheet-dialog" role="dialog" aria-modal="true" aria-label="ورقة الطباعة">
      <header><strong>ورقة الطباعة</strong>
        <nav className="cad-sheet-tabs" role="tablist" aria-label="أوراق الطباعة">{sheets.map(s => <button key={s.id} type="button" role="tab" aria-selected={s.id === sheet.id} className={s.id === sheet.id ? "active" : ""} onClick={() => { setCurrent(s.id); setVpId(s.viewports[0]?.id ?? 0); }}>{s.name}</button>)}
          <button type="button" title="ورقة جديدة" aria-label="ورقة جديدة" disabled={sheets.length >= MAX_SHEETS} onClick={() => addSheet(false)}><Plus size={14}/></button>
          <button type="button" title="نسخ الورقة" aria-label="نسخ الورقة" disabled={sheets.length >= MAX_SHEETS} onClick={() => addSheet(true)}><Copy size={13}/></button></nav>
        <span>{sheet.paper} · {scaleText}</span><button type="button" aria-label="إغلاق" onClick={onClose}><X size={16}/></button></header>
      <div className="cad-sheet-body">
        <form className="cad-sheet-form" onSubmit={e => { e.preventDefault(); void download(); }}>
          <fieldset><legend>الورقة</legend>
            <label>الاسم<input value={sheet.name} maxLength={40} onChange={e => updateSheet({ name: e.target.value || "Layout" })}/></label>
            <label>المقاس<select value={sheet.paper} onChange={e => set("paper", e.target.value as CadPaper)}>{(Object.keys(PAPER_SIZES) as CadPaper[]).map(p => <option key={p} value={p}>{p} ({PAPER_SIZES[p][1]}×{PAPER_SIZES[p][0]})</option>)}</select></label>
            <label>الاتجاه<select value={sheet.orientation} onChange={e => set("orientation", e.target.value as CadSheet["orientation"])}><option value="landscape">عرضي</option><option value="portrait">طولي</option></select></label>
            <label className="cad-check"><input type="checkbox" checked={sheet.monochrome} onChange={e => set("monochrome", e.target.checked)}/> أسود وأبيض</label>
            {sheets.length > 1 && <button type="button" className="cad-sheet-danger" onClick={removeSheet}><Trash2 size={13}/> حذف هالورقة</button>}
          </fieldset>
          <fieldset><legend>المناظر</legend>
            <div className="cad-vp-list">{sheet.viewports.map(v => <button key={v.id} type="button" className={v.id === vp?.id ? "active" : ""} onClick={() => setVpId(v.id)}>{v.title || "منظر " + v.id}</button>)}
              <button type="button" title="منظر جديد" aria-label="منظر جديد" disabled={sheet.viewports.length >= MAX_VIEWPORTS} onClick={addViewport}><Plus size={13}/></button></div>
            {vp && <>
              <label>العنوان<input value={vp.title} maxLength={60} placeholder="مثلاً: تفصيل A" onChange={e => updateVp(vp.id, { title: e.target.value })}/></label>
              <label>المقياس<select value={vp.scale} onChange={e => updateVp(vp.id, { scale: Number(e.target.value) })}><option value={0}>تلقائي{vpPlan ? " (" + scaleLabel(vpPlan.plan.scale) + ")" : ""}</option>{PRINT_SCALES.map(n => <option key={n} value={n}>{scaleLabel(n)}</option>)}</select></label>
              <span className="cad-inline cad-vp-box">{(["x", "y", "w", "h"] as const).map(k => <label key={k}>{({ x: "يسار", y: "فوق", w: "عرض", h: "ارتفاع" })[k]}<input type="number" lang="en" value={Math.round(vp[k])} onChange={e => { const n = Number(e.target.value); if (Number.isFinite(n)) updateVp(vp.id, { [k]: n }); }}/></label>)}</span>
              <details><summary>الطبقات الظاهرة بهالمنظر</summary>{layers.map(l => <label key={l} className="cad-check"><input type="checkbox" checked={!vp.hiddenLayers.includes(l)} onChange={e => updateVp(vp.id, { hiddenLayers: e.target.checked ? vp.hiddenLayers.filter(x => x !== l) : [...vp.hiddenLayers, l] })}/> {l}</label>)}</details>
              <div className="cad-sheet-row">
                <button type="button" onClick={() => updateVp(vp.id, { cx: undefined, cy: undefined })} title="رجّع الرسمة لنص المنظر"><Scan size={13}/> توسيط</button>
                {sheet.viewports.length > 1 && <button type="button" className="cad-sheet-danger" onClick={() => { const rest = sheet.viewports.filter(v => v.id !== vp.id); updateSheet({ viewports: rest }); setVpId(rest[0].id); }}><Trash2 size={13}/> حذف المنظر</button>}
              </div>
            </>}
          </fieldset>
          <fieldset><legend>جدول العنوان</legend>
            {field("title", "عنوان الرسم")}{field("drawingNo", "رقم الرسم", 40)}{field("company", "الجهة")}{field("material", "المادة", 60)}{field("drawnBy", "رسم", 60)}{field("checkedBy", "تدقيق", 60)}{field("date", "التاريخ", 20)}
          </fieldset>
          {tooBig && <p className="cad-sheet-warn">الرسمة أكبر من المنظر بهالمقياس. صغّر المقياس أو كبّر المنظر.</p>}
          {!shapes.length && <p className="cad-sheet-warn">الرسم فاضي.</p>}
          {error && <p className="cad-sheet-warn" role="alert">{error}</p>}
          <div className="cad-sheet-actions">
            <button type="submit" disabled={Boolean(busy)}><Download size={15}/> {busy === "pdf" ? "عم يجهّز…" : sheets.length > 1 ? "PDF كل الأوراق" : "تنزيل PDF"}</button>
            <button type="button" onClick={() => void print()} disabled={Boolean(busy)}><Printer size={15}/> {busy === "print" ? "عم يجهّز…" : "طباعة"}</button>
          </div>
          {sheets.length > 1 && <div className="cad-sheet-actions"><button type="button" onClick={() => void download(sheet)} disabled={Boolean(busy)}><Download size={14}/> {busy === "one" ? "عم يجهّز…" : "PDF هالورقة بس"}</button></div>}
          <small>اطبع بحجم «الحجم الفعلي 100%» لحتى يطلع المقياس صحيح.</small>
        </form>
        <div className="cad-sheet-preview" aria-label="معاينة الورقة">
          <div className="cad-sheet-mode" role="group" aria-label="سحب المنظر">
            <button type="button" aria-pressed={dragMode === "frame"} onClick={() => setDragMode("frame")}><Move size={13}/> تحريك المنظر</button>
            <button type="button" aria-pressed={dragMode === "pan"} onClick={() => setDragMode("pan")}><Hand size={13}/> تحريك الرسمة جوّاه</button>
          </div>
          <svg ref={svg} viewBox={`0 0 ${geo.width} ${geo.height}`} preserveAspectRatio="xMidYMid meet" onPointerMove={onMove} onPointerUp={endDrag} onPointerCancel={endDrag}>
            <defs>{plans.map(({ vp: v }) => <clipPath key={v.id} id={"vpclip" + sheet.id + "-" + v.id}><rect x={v.x} y={v.y} width={v.w} height={v.h}/></clipPath>)}</defs>
            <rect x={0} y={0} width={geo.width} height={geo.height} fill="#fff"/>
            {plans.map(({ vp: v, plan, prims }) => <g key={v.id}>
              <g clipPath={`url(#vpclip${sheet.id}-${v.id})`}>
                {prims.strokes.map((s, i) => <path key={i} d={s.d} fill="none" stroke={s.color} strokeWidth={Math.max(s.width, 0.18)} strokeDasharray={s.dash?.join(" ")}/>)}
                {prims.texts.map((t, i) => <text key={"t" + i} x={t.x} y={t.y} fontSize={t.size} fill={t.color} transform={`rotate(${-t.rotation} ${t.x} ${t.y})`} direction={AR.test(t.text) ? "rtl" : "ltr"} textAnchor={AR.test(t.text) ? "end" : "start"}>{t.text}</text>)}
              </g>
              {v.title && <><text x={v.x + v.w / 2} y={v.y + v.h + 4.2} fontSize={3.2} fontWeight={700} textAnchor="middle">{v.title}</text><text x={v.x + v.w / 2} y={v.y + v.h + 7.6} fontSize={2.4} fill="#555" textAnchor="middle">{scaleLabel(plan.scale)}</text></>}
              <rect className={"cad-vp-hit" + (v.id === vp?.id ? " active" : "")} x={v.x} y={v.y} width={v.w} height={v.h} fill="transparent" onPointerDown={e => startDrag(e, v.id, dragMode === "frame" ? "move" : "pan")} style={{ cursor: dragMode === "frame" ? "move" : "grab" }}/>
              {v.id === vp?.id && <rect className="cad-vp-handle" x={v.x + v.w - 2.5} y={v.y + v.h - 2.5} width={5} height={5} onPointerDown={e => startDrag(e, v.id, "resize")}/>}
            </g>)}
            <rect x={geo.frame.x} y={geo.frame.y} width={geo.frame.w} height={geo.frame.h} fill="none" stroke="#000" strokeWidth={0.7} pointerEvents="none"/>
            <g pointerEvents="none">{cells.map(c => <g key={c.label}><rect x={c.box.x} y={c.box.y} width={c.box.w} height={c.box.h} fill="#fff" stroke="#000" strokeWidth={c.big ? 0.5 : 0.25}/>
              <text x={c.box.x + c.box.w - 1.2} y={c.box.y + 2.6} fontSize={1.9} fill="#666" textAnchor="start" direction="rtl">{c.label}</text>
              <text x={c.box.x + c.box.w - 1.5} y={c.box.y + c.box.h - (c.big ? 2.6 : 1.4)} fontSize={c.big ? 4.2 : 2.8} fontWeight={c.big ? 700 : 400} fill="#000" textAnchor="start" direction="rtl">{c.value}</text></g>)}</g>
          </svg>
        </div>
      </div>
    </div>
  </div>;
}

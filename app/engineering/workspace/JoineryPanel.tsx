"use client";
import { useMemo, useState } from "react";
import { DoorOpen, Download, Plus, Printer, Trash2 } from "lucide-react";
import { CELL_TYPES, FACADE_PRESETS, GLASSES, SYSTEMS, computeFacade, cuttingPlan, defaultFacade, elevationSvg, facadeSolids, installation, installationSvg, normalizeFacade, systemById, type CellType, type Facade } from "@/lib/joinery";
import type { Solid } from "@/lib/solid-model";

const n0 = (v: number) => (Math.round(v * 10) / 10).toString();
function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob(["\ufeff" + text], { type }));
  const a = document.createElement("a"); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** The prefix of a front's solids, from its frame id ("J…-frame"). */
export const facadePrefix = (frameId: string) => frameId.replace(/frame$/, "");

/** Door / window / shopfront designer: system, size, columns and cells, then cut list, cutting plan, glass, hardware and prices. */
export function JoineryPanel({ solids, onChange, frameId, onClose, readOnly }: { solids: Solid[]; onChange: (next: Solid[], select?: string) => void; frameId: string | null; onClose: () => void; readOnly?: boolean }) {
  const existing = frameId ? solids.find(s => s.id === frameId)?.joinery : undefined;
  const [spec, setSpec] = useState<Facade>(existing ?? defaultFacade());
  const [tab, setTab] = useState<"cuts" | "bars" | "glass" | "hardware" | "cost" | "install">("cuts");
  const f = useMemo(() => normalizeFacade(spec), [spec]);
  const res = useMemo(() => computeFacade(f), [f]);
  const system = systemById(f.system);
  const plan = useMemo(() => cuttingPlan(res.pieces, system.bar), [res, system.bar]);
  const svg = useMemo(() => elevationSvg(f), [f]);
  const install = useMemo(() => installation(f), [f]);
  const installSvg = useMemo(() => installationSvg(f), [f]);
  const set = (patch: Partial<Facade>) => setSpec(s => ({ ...s, ...patch }));
  const setCol = (i: number, patch: Partial<Facade["columns"][number]>) => setSpec(s => ({ ...s, columns: s.columns.map((c, k) => k === i ? { ...c, ...patch } : c) }));
  const setCell = (i: number, k: number, patch: Partial<Facade["columns"][number]["cells"][number]>) => setCol(i, { cells: f.columns[i].cells.map((x, j) => j === k ? { ...x, ...patch } : x) });

  const apply = () => {
    const prefix = frameId ? facadePrefix(frameId) : "J" + Date.now().toString(36) + "-";
    const made = facadeSolids(f, prefix);
    const others = solids.filter(s => !s.id.startsWith(prefix));
    if (others.length + made.length > 120) return;
    onChange([...others, ...made], prefix + "frame");
  };
  const remove = () => { if (frameId) { onChange(solids.filter(s => !s.id.startsWith(facadePrefix(frameId)))); onClose(); } };

  const prices = f.prices ?? {};
  const profileCost = system.material === "alu" ? (prices.profilePerKg ?? 0) * res.weights.profiles : (prices.profilePerM ?? 0) * res.pieces.reduce((s, p) => s + p.length / 1000 * p.qty, 0);
  const glassArea = res.glass.reduce((s, g) => s + g.w * g.h / 1e6 * g.qty, 0);
  const glassCost = (prices.glassPerM2 ?? 0) * glassArea;
  const sets = res.openings.filter(o => o.type !== "fixed" && o.type !== "panel").length;
  const hardwareCost = (prices.hardwareSet ?? 0) * sets;

  const csv = () => {
    const rows = [["الجدول", "البروفايل / الوصف", "الطول أو المقاس (مم)", "زاوية القص", "العدد", "المكان"]];
    for (const p of res.pieces) rows.push(["تقطيع", p.profile, n0(p.length), p.angles, String(p.qty), p.where]);
    for (const g of res.glass) rows.push([g.panel ? "حشوة" : "بلور", g.panel ? "حشوة" : f.glass, `${g.w}×${g.h}`, "", String(g.qty), g.where]);
    for (const h of res.hardware) rows.push(["إكسسوار", h.item, "", "", String(h.qty), ""]);
    for (const g of res.gaskets) rows.push(["جوان", g.item, n0(g.m * 1000), "", "", ""]);
    for (const s of res.steel ?? []) rows.push(["تسليح فولاذ", "U 1.5 مم", n0(s.length), "90°/90°", String(s.qty), ""]);
    download("cut-list.csv", rows.map(r => r.map(c => `"${c.replace(/"/g, '""')}"`).join(",")).join("\n"), "text/csv;charset=utf-8");
  };
  const print = () => {
    const w = window.open("", "_blank"); if (!w) return;
    const table = (head: string[], body: string[][]) => `<table><tr>${head.map(h => `<th>${h}</th>`).join("")}</tr>${body.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join("")}</tr>`).join("")}</table>`;
    w.document.write(`<!doctype html><html dir="rtl"><head><meta charset="utf-8"><title>${system.label}</title><style>body{font-family:sans-serif;margin:16px}table{border-collapse:collapse;width:100%;margin:10px 0;font-size:12px}td,th{border:1px solid #999;padding:4px 6px;text-align:start}svg{width:100%;height:auto;max-height:60vh}h2{margin:16px 0 4px}</style></head><body>
      <h1>${system.label} — ${f.width}×${f.height} مم</h1>${svg}
      <h2>قائمة التقطيع</h2>${table(["البروفايل", "الطول", "الزاوية", "العدد", "المكان"], res.pieces.map(p => [p.profile, n0(p.length), p.angles, String(p.qty), p.where]))}
      <h2>ترتيب القص على أطوال ${system.bar} مم</h2>${table(["البروفايل", "القطع", "الهدر"], plan.bars.map(b => [b.profile, b.cuts.map(n0).join(" + "), n0(b.waste)]))}
      <h2>البلور</h2>${table(["المقاس", "العدد", "المكان"], res.glass.map(g => [`${g.w}×${g.h}${g.panel ? " (حشوة)" : ""}`, String(g.qty), g.where]))}
      <h2>الإكسسوارات</h2>${table(["الصنف", "العدد"], res.hardware.map(h => [h.item, String(h.qty)]))}
      <h2>التركيب</h2>${installSvg}<ol>${install.steps.map(x => `<li>${x}</li>`).join("")}</ol>
      <p>الوزن: بروفايلات ${res.weights.profiles} كغ · بلور ${res.weights.glass} كغ · المجموع ${res.weights.total} كغ</p>
      <p style="color:#666">القيم الافتراضية للخصومات نموذجية من كتالوجات السوق؛ طابقها مع كتالوج مورّدك قبل القص.</p></body></html>`);
    w.document.close(); w.focus(); w.print();
  };

  return <div className="production-panel joinery-panel" aria-label="تصميم الواجهات والأبواب والشبابيك">
    <div className="production-head">
      <b><DoorOpen size={15}/> واجهة / باب / شباك</b>
      <span>
        <button type="button" disabled={readOnly} onClick={apply}>{frameId ? "حدّث الرسم" : "ارسم بالمشهد"}</button>
        <button type="button" onClick={csv}><Download size={13}/> CSV</button>
        <button type="button" onClick={print}><Printer size={13}/> طباعة للورشة</button>
        {frameId && <button type="button" disabled={readOnly} onClick={remove}><Trash2 size={13}/> حذف</button>}
        <button type="button" onClick={onClose}>إغلاق</button>
      </span>
    </div>
    <div className="joinery-grid">
      <div className="joinery-form">
        <label>جاهز<select value="" onChange={e => { const p = FACADE_PRESETS.find(x => x.id === e.target.value); if (p) setSpec(s => normalizeFacade({ ...s, ...p.make(s.width, s.height) })); }}><option value="">اختر شكل جاهز…</option>{FACADE_PRESETS.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}</select></label>
        <label>النظام<select value={f.system} onChange={e => set({ system: e.target.value })}>{SYSTEMS.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}</select></label>
        <label>البلور<select value={f.glass} onChange={e => set({ glass: e.target.value })}>{GLASSES.map(g => <option key={g.id} value={g.id}>{g.label}</option>)}</select></label>
        <div className="joinery-row">
          <label>العرض الكلي (مم)<input type="number" lang="en" min={300} max={20000} value={f.width} onChange={e => { const v = Number(e.target.value); if (v >= 300) set({ width: v }); }}/></label>
          <label>الارتفاع الكلي (مم)<input type="number" lang="en" min={300} max={6000} value={f.height} onChange={e => { const v = Number(e.target.value); if (v >= 300) set({ height: v }); }}/></label>
          <label>اللون<input type="color" value={f.color} onChange={e => set({ color: e.target.value })}/></label>
        </div>
        <div className="joinery-cols">
          {f.columns.map((c, i) => <fieldset key={i}>
            <legend>عمود {i + 1}</legend>
            <label>العرض<input type="number" lang="en" min={150} value={n0(c.w)} onChange={e => { const v = Number(e.target.value); if (v >= 150) setCol(i, { w: v }); }}/></label>
            {c.cells.map((cell, k) => <div key={k} className="joinery-cell">
              <input type="number" lang="en" aria-label={`ارتفاع الخانة ${k + 1}`} min={150} value={n0(cell.h)} onChange={e => { const v = Number(e.target.value); if (v >= 150) setCell(i, k, { h: v }); }}/>
              <select aria-label={`نوع الخانة ${k + 1}`} value={cell.type} onChange={e => setCell(i, k, { type: e.target.value as CellType })}>{(Object.keys(CELL_TYPES) as CellType[]).map(t => <option key={t} value={t}>{CELL_TYPES[t]}</option>)}</select>
              {(cell.type === "window" || cell.type === "tilt" || cell.type === "door") && <select aria-label="جهة المفصلات" value={cell.hinge ?? "left"} onChange={e => setCell(i, k, { hinge: e.target.value as "left" | "right" })}><option value="left">مفصلات يسار</option><option value="right">مفصلات يمين</option></select>}
              {c.cells.length > 1 && <button type="button" aria-label="حذف الخانة" onClick={() => setCol(i, { cells: c.cells.filter((_, j) => j !== k) })}><Trash2 size={12}/></button>}
            </div>)}
            <span className="joinery-actions">
              {c.cells.length < 8 && <button type="button" onClick={() => setCol(i, { cells: [{ h: 500, type: "fixed" }, ...c.cells.map((x, j) => j === 0 ? { ...x, h: Math.max(150, x.h - 500) } : x)] })}><Plus size={12}/> خانة فوق</button>}
              {f.columns.length > 1 && <button type="button" onClick={() => setSpec(s => ({ ...s, columns: s.columns.filter((_, k) => k !== i) }))}><Trash2 size={12}/> حذف العمود</button>}
            </span>
          </fieldset>)}
          {f.columns.length < 16 && <button type="button" onClick={() => setSpec(s => { const w = s.width / (s.columns.length + 1); return normalizeFacade({ ...s, columns: [...s.columns.map(c => ({ ...c, w })), { w, cells: [{ h: s.height, type: "fixed" }] }] }); })}><Plus size={12}/> عمود</button>}
        </div>
        {res.warnings.length > 0 && <ul className="joinery-warn">{res.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>}
      </div>
      <div className="joinery-out">
        <div className="joinery-drawing" dangerouslySetInnerHTML={{ __html: svg }}/>
        <div className="joinery-tabs" role="tablist">
          {([["cuts", "التقطيع"], ["bars", "ترتيب القص"], ["glass", "البلور"], ["hardware", "الإكسسوارات"], ["cost", "الوزن والسعر"], ["install", "التركيب"]] as const).map(([k, label]) => <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{label}</button>)}
        </div>
        {tab === "cuts" && <table className="solid-bom-table"><thead><tr><th>البروفايل</th><th>الطول</th><th>الزاوية</th><th>العدد</th><th>المكان</th></tr></thead><tbody>{res.pieces.map((p, i) => <tr key={i}><td>{p.profile}</td><td dir="ltr">{n0(p.length)}</td><td dir="ltr">{p.angles}</td><td>{p.qty}</td><td><small>{p.where}</small></td></tr>)}{(res.steel ?? []).length > 0 && <tr><td colSpan={5}><small>تسليح فولاذ U: {res.steel!.map(s => `${n0(s.length)}×${s.qty}`).join(" · ")}</small></td></tr>}</tbody></table>}
        {tab === "bars" && <table className="solid-bom-table"><thead><tr><th>البروفايل</th><th>عدد الأطوال ({system.bar} مم)</th><th>المتر المستعمل</th><th>الهدر</th></tr></thead><tbody>{plan.byProfile.map((b, i) => <tr key={i}><td>{b.profile}</td><td>{b.bars}</td><td dir="ltr">{b.used} m</td><td dir="ltr">{b.waste}%</td></tr>)}</tbody>
          <tfoot><tr><td colSpan={4}>{plan.bars.map((b, i) => <div key={i} className="joinery-bar"><b>{b.profile}</b> <span dir="ltr">{b.cuts.map(n0).join(" + ")}</span> <small>هدر {n0(b.waste)}</small></div>)}</td></tr></tfoot></table>}
        {tab === "glass" && <table className="solid-bom-table"><thead><tr><th>المقاس</th><th>العدد</th><th>المساحة م²</th><th>المكان</th></tr></thead><tbody>{res.glass.map((g, i) => <tr key={i}><td dir="ltr">{g.w}×{g.h}{g.panel ? " (حشوة)" : ""}</td><td>{g.qty}</td><td dir="ltr">{(g.w * g.h / 1e6 * g.qty).toFixed(2)}</td><td><small>{g.where}</small></td></tr>)}</tbody></table>}
        {tab === "hardware" && <table className="solid-bom-table"><tbody>{res.hardware.map((h, i) => <tr key={i}><td>{h.item}</td><td>{h.qty}</td></tr>)}{res.gaskets.map((g, i) => <tr key={"g" + i}><td>{g.item}</td><td dir="ltr">{g.m} m</td></tr>)}</tbody></table>}
        {tab === "install" && <div className="joinery-install">
          <div className="joinery-drawing" dangerouslySetInnerHTML={{ __html: installSvg }}/>
          <p>فتحة الحيط <b dir="ltr">{install.opening.w} × {install.opening.h}</b> مم · فراغ التركيب {install.opening.gapSide} مم · براغي التثبيت {install.anchors.reduce((s, a) => s + a.at.length, 0)}</p>
          <table className="solid-bom-table"><tbody>
            {install.hinges.map((h, i) => <tr key={"h" + i}><td>مفصلات {h.side === "left" ? "يسار" : "يمين"} — {h.where}</td><td dir="ltr">{h.fromBottom.join(" / ")} mm</td></tr>)}
            {install.handles.map((h, i) => <tr key={"k" + i}><td>{h.kind} — {h.where}</td><td dir="ltr">{h.height} mm</td></tr>)}
          </tbody></table>
          <ol>{install.steps.map((x, i) => <li key={i}>{x}</li>)}</ol>
        </div>}
        {tab === "cost" && <div className="joinery-cost">
          <p>الوزن: بروفايلات <b>{res.weights.profiles}</b> كغ · بلور <b>{res.weights.glass}</b> كغ · المجموع <b>{res.weights.total}</b> كغ · بلور {glassArea.toFixed(2)} م²</p>
          <div className="joinery-row">
            {system.material === "alu"
              ? <label>سعر الألمنيوم للكيلو<input type="number" lang="en" min={0} value={prices.profilePerKg ?? ""} onChange={e => set({ prices: { ...prices, profilePerKg: Number(e.target.value) || 0 } })}/></label>
              : <label>سعر بروفايل PVC للمتر<input type="number" lang="en" min={0} value={prices.profilePerM ?? ""} onChange={e => set({ prices: { ...prices, profilePerM: Number(e.target.value) || 0 } })}/></label>}
            <label>سعر البلور للمتر المربع<input type="number" lang="en" min={0} value={prices.glassPerM2 ?? ""} onChange={e => set({ prices: { ...prices, glassPerM2: Number(e.target.value) || 0 } })}/></label>
            <label>سعر طقم الإكسسوار لكل درفة<input type="number" lang="en" min={0} value={prices.hardwareSet ?? ""} onChange={e => set({ prices: { ...prices, hardwareSet: Number(e.target.value) || 0 } })}/></label>
          </div>
          <p>بروفايلات {n0(profileCost)} + بلور {n0(glassCost)} + إكسسوار {n0(hardwareCost)} = <b>{n0(profileCost + glassCost + hardwareCost)}</b> (بعملتك)</p>
        </div>}
        <p className="solid-hint">خصومات النظام قيم نموذجية من كتالوجات السوق التركي لكل نوع؛ طابقها مع كتالوج مورّدك قبل القص.</p>
      </div>
    </div>
  </div>;
}

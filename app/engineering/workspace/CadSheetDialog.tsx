"use client";
import { useEffect, useMemo, useState } from "react";
import { Download, Printer, X } from "lucide-react";
import type { CadExportShape, CadExportStyles } from "@/lib/cad-drawing-export";
import { DEFAULT_SHEET, PAPER_SIZES, PRINT_SCALES, planSheet, scaleLabel, sheetPrimitives, titleBlockCells, type CadPaper, type CadSheet } from "@/lib/cad-layout";

let fontCache: Promise<{ regular: Uint8Array; bold: Uint8Array } | undefined> | undefined;
const loadFonts = () => fontCache ??= Promise.all(["/fonts/NotoSansArabic-Regular.ttf", "/fonts/NotoSansArabic-Bold.ttf"].map(url => fetch(url).then(r => { if (!r.ok) throw new Error(url); return r.arrayBuffer(); })))
  .then(([regular, bold]) => ({ regular: new Uint8Array(regular), bold: new Uint8Array(bold) }))
  .catch(() => { fontCache = undefined; return undefined; });

/** Layout / plot: the drawing on a framed paper sheet at a true 1:N scale with a title block, as a vector PDF. */
export default function CadSheetDialog({ shapes, styles, sheet: saved, onChange, onClose }: { shapes: CadExportShape[]; styles: CadExportStyles; sheet?: CadSheet; onChange: (sheet: CadSheet) => void; onClose: () => void }) {
  const [sheet, setSheet] = useState<CadSheet>(() => ({ ...DEFAULT_SHEET, date: new Date().toISOString().slice(0, 10), ...saved }));
  const [busy, setBusy] = useState(""), [error, setError] = useState("");
  const set = <K extends keyof CadSheet>(key: K, value: CadSheet[K]) => setSheet(v => ({ ...v, [key]: value }));
  useEffect(() => { onChange(sheet); }, [sheet, onChange]);
  useEffect(() => { const esc = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); }; window.addEventListener("keydown", esc); return () => window.removeEventListener("keydown", esc); }, [onClose]);
  const plan = useMemo(() => planSheet(shapes, sheet), [shapes, sheet]);
  const prims = useMemo(() => sheetPrimitives(shapes, styles, sheet, plan), [shapes, styles, sheet, plan]);
  const cells = titleBlockCells(sheet, plan.scale, plan.titleBlock);

  const makePdf = async () => {
    const { buildCadSheetPdf } = await import("@/lib/cad-layout");
    const bytes = await buildCadSheetPdf(shapes, styles, sheet, await loadFonts());
    return new Blob([bytes.slice().buffer], { type: "application/pdf" });
  };
  const fileName = (sheet.drawingNo || sheet.title || "blora-drawing").replace(/[^\p{L}\p{N} _.-]+/gu, "").trim().slice(0, 60) || "blora-drawing";
  const download = async () => {
    setBusy("pdf"); setError("");
    try { const url = URL.createObjectURL(await makePdf()); const a = document.createElement("a"); a.href = url; a.download = fileName + ".pdf"; a.click(); setTimeout(() => URL.revokeObjectURL(url), 4000); }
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

  return <div className="cad-sheet-overlay" role="presentation" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
    <div className="cad-sheet-dialog" role="dialog" aria-modal="true" aria-label="ورقة الطباعة">
      <header><strong>ورقة الطباعة</strong><span>{sheet.paper} · {scaleLabel(plan.scale)}</span><button type="button" aria-label="إغلاق" onClick={onClose}><X size={16}/></button></header>
      <div className="cad-sheet-body">
        <form className="cad-sheet-form" onSubmit={e => { e.preventDefault(); void download(); }}>
          <fieldset><legend>الورقة</legend>
            <label>المقاس<select value={sheet.paper} onChange={e => set("paper", e.target.value as CadPaper)}>{(Object.keys(PAPER_SIZES) as CadPaper[]).map(p => <option key={p} value={p}>{p} ({PAPER_SIZES[p][1]}×{PAPER_SIZES[p][0]})</option>)}</select></label>
            <label>الاتجاه<select value={sheet.orientation} onChange={e => set("orientation", e.target.value as CadSheet["orientation"])}><option value="landscape">عرضي</option><option value="portrait">طولي</option></select></label>
            <label>المقياس<select value={sheet.scale} onChange={e => set("scale", Number(e.target.value))}><option value={0}>تلقائي (يملا الورقة)</option>{PRINT_SCALES.map(n => <option key={n} value={n}>{scaleLabel(n)}</option>)}</select></label>
            <label className="cad-check"><input type="checkbox" checked={sheet.monochrome} onChange={e => set("monochrome", e.target.checked)}/> أسود وأبيض</label>
          </fieldset>
          <fieldset><legend>جدول العنوان</legend>
            {field("title", "عنوان الرسم")}{field("drawingNo", "رقم الرسم", 40)}{field("company", "الجهة")}{field("material", "المادة", 60)}{field("drawnBy", "رسم", 60)}{field("checkedBy", "تدقيق", 60)}{field("date", "التاريخ", 20)}
          </fieldset>
          {!plan.fits && <p className="cad-sheet-warn">الرسم أكبر من الورقة بهالمقياس. اختار مقياس أصغر أو ورقة أكبر.</p>}
          {!plan.bounds && <p className="cad-sheet-warn">الرسم فاضي.</p>}
          {error && <p className="cad-sheet-warn" role="alert">{error}</p>}
          <div className="cad-sheet-actions">
            <button type="submit" disabled={Boolean(busy)}><Download size={15}/> {busy === "pdf" ? "عم يجهّز…" : "تنزيل PDF"}</button>
            <button type="button" onClick={() => void print()} disabled={Boolean(busy)}><Printer size={15}/> {busy === "print" ? "عم يجهّز…" : "طباعة"}</button>
          </div>
          <small>اطبع بحجم «الحجم الفعلي 100%» لحتى يطلع المقياس صحيح.</small>
        </form>
        <div className="cad-sheet-preview" aria-label="معاينة الورقة">
          <svg viewBox={`0 0 ${plan.width} ${plan.height}`} preserveAspectRatio="xMidYMid meet">
            <rect x={0} y={0} width={plan.width} height={plan.height} fill="#fff"/>
            {prims.strokes.map((s, i) => <path key={i} d={s.d} fill="none" stroke={s.color} strokeWidth={Math.max(s.width, 0.18)} strokeDasharray={s.dash?.join(" ")}/>)}
            {prims.texts.map((t, i) => <text key={"t" + i} x={t.x} y={t.y} fontSize={t.size} fill={t.color} transform={`rotate(${-t.rotation} ${t.x} ${t.y})`} direction={/[\u0600-\u06ff]/.test(t.text) ? "rtl" : "ltr"} textAnchor={/[\u0600-\u06ff]/.test(t.text) ? "end" : "start"}>{t.text}</text>)}
            <rect x={plan.frame.x} y={plan.frame.y} width={plan.frame.w} height={plan.frame.h} fill="none" stroke="#000" strokeWidth={0.7}/>
            {cells.map(c => <g key={c.label}><rect x={c.box.x} y={c.box.y} width={c.box.w} height={c.box.h} fill="none" stroke="#000" strokeWidth={c.big ? 0.5 : 0.25}/>
              <text x={c.box.x + c.box.w - 1.2} y={c.box.y + 2.6} fontSize={1.9} fill="#666" textAnchor="start" direction="rtl">{c.label}</text>
              <text x={c.box.x + c.box.w - 1.5} y={c.box.y + c.box.h - (c.big ? 2.6 : 1.4)} fontSize={c.big ? 4.2 : 2.8} fontWeight={c.big ? 700 : 400} fill="#000" textAnchor="start" direction="rtl">{c.value}</text></g>)}
          </svg>
        </div>
      </div>
    </div>
  </div>;
}

"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, Download, FileText, Layers3, Ruler } from "lucide-react";
import { buildCabinetCutListDetailed, buildCabinetMaterialsList, type cabinetModelSchema } from "@/lib/cutlist";
import { buildCabinetSheetLayout, defaultCabinetSheetOptions, type CabinetSheetOptions } from "@/lib/cabinet-manufacturing-export";

type CabinetModel = {
  width: number;
  height: number;
  depth: number;
  doors: number;
  shelves: number;
  thickness: number;
  finish: "oak" | "walnut" | "black";
};

const initialModel: CabinetModel = {
  width: 1800,
  height: 2100,
  depth: 600,
  doors: 2,
  shelves: 4,
  thickness: 18,
  finish: "walnut"
};

export default function CabinetManufacturingPage() {
  const [projectName, setProjectName] = useState("خزانة جديدة");
  const [model, setModel] = useState<CabinetModel>(initialModel);
  const [options, setOptions] = useState<CabinetSheetOptions>(defaultCabinetSheetOptions);
  const [busy, setBusy] = useState<"pdf" | "dxf" | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const cutList = useMemo(() => buildCabinetCutListDetailed(model), [model]);
  const materials = useMemo(() => buildCabinetMaterialsList(model), [model]);
  const layout = useMemo(() => buildCabinetSheetLayout(cutList.parts, options), [cutList, options]);

  function updateModel<K extends keyof CabinetModel>(key: K, value: CabinetModel[K]) {
    setModel(current => ({ ...current, [key]: value }));
  }

  function updateOption<K extends keyof CabinetSheetOptions>(key: K, value: CabinetSheetOptions[K]) {
    setOptions(current => ({ ...current, [key]: value }));
  }

  async function exportFile(format: "pdf" | "dxf") {
    setBusy(format);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/cabinet/manufacturing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        cache: "no-store",
        body: JSON.stringify({ format, projectName, model, options })
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error || "تعذر تصدير ملف التصنيع.");
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = (projectName || "belora-cabinet").replace(/[^a-zA-Z0-9-_\u0600-\u06FF]+/g, "-") +
        (format === "pdf" ? "-manufacturing.pdf" : "-sheet-layout.dxf");
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setMessage(format === "pdf" ? "تم إنشاء ملف تصنيع الخزانة PDF." : "تم إنشاء مخطط توزيع الألواح DXF.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "تعذر تصدير ملف التصنيع.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <main className="engineering-shell">
      <header className="engineering-header">
        <Link href="/engineering" className="engineering-brand"><span>B</span><b>BELORA</b><small>MANUFACTURING STUDIO</small></Link>
        <Link href="/engineering" className="engineering-back"><ArrowRight size={16} /> أقسام الهندسة</Link>
      </header>

      <section className="engineering-hero">
        <div className="engineering-eyebrow"><Layers3 size={15} /> FURNITURE MANUFACTURING</div>
        <h1>تصنيع الخزائن <em>وقوائم القص</em></h1>
        <p>أدخل أبعاد الخزانة والخامة، وراجع القطع والمواد وتوزيع الألواح قبل تصدير ملفات الورشة.</p>
      </section>

      <section className="engineering-card engineering-department">
        <h2>بيانات المشروع</h2>
        <label>اسم المشروع<input value={projectName} maxLength={120} onChange={event => setProjectName(event.target.value)} /></label>
        <div className="engineering-dimensions">
          <label>العرض (mm)<input type="number" min="300" max="6000" step="1" value={model.width} onChange={event => updateModel("width", Number(event.target.value))} /></label>
          <label>الارتفاع (mm)<input type="number" min="300" max="4000" step="1" value={model.height} onChange={event => updateModel("height", Number(event.target.value))} /></label>
          <label>العمق (mm)<input type="number" min="200" max="1500" step="1" value={model.depth} onChange={event => updateModel("depth", Number(event.target.value))} /></label>
          <label>سماكة الألواح (mm)<input type="number" min="12" max="40" step="1" value={model.thickness} onChange={event => updateModel("thickness", Number(event.target.value))} /></label>
          <label>عدد الأبواب<input type="number" min="1" max="12" step="1" value={model.doors} onChange={event => updateModel("doors", Number(event.target.value))} /></label>
          <label>عدد الرفوف<input type="number" min="0" max="20" step="1" value={model.shelves} onChange={event => updateModel("shelves", Number(event.target.value))} /></label>
          <label>الخامة<select value={model.finish} onChange={event => updateModel("finish", event.target.value as CabinetModel["finish"])}><option value="oak">بلوط</option><option value="walnut">جوز</option><option value="black">أسود</option></select></label>
        </div>
      </section>

      <section className="engineering-card engineering-department">
        <h2><Ruler size={18} /> إعدادات لوح الخام</h2>
        <div className="engineering-dimensions">
          <label>عرض اللوح (mm)<input type="number" min="100" max="10000" value={options.sheetWidthMm} onChange={event => updateOption("sheetWidthMm", Number(event.target.value))} /></label>
          <label>طول اللوح (mm)<input type="number" min="100" max="10000" value={options.sheetHeightMm} onChange={event => updateOption("sheetHeightMm", Number(event.target.value))} /></label>
          <label>الهامش (mm)<input type="number" min="0" max="100" value={options.marginMm} onChange={event => updateOption("marginMm", Number(event.target.value))} /></label>
          <label>الفاصل بين القطع (mm)<input type="number" min="0" max="50" value={options.gapMm} onChange={event => updateOption("gapMm", Number(event.target.value))} /></label>
        </div>
        <label><input type="checkbox" checked={!!options.allowRotation} onChange={event => updateOption("allowRotation", event.target.checked)} /> السماح بتدوير الألواح 90° (تحقق من اتجاه العروق قبل التفعيل)</label>
      </section>

      <section className="engineering-card engineering-department">
        <div className="engineering-part-row"><strong>ملخص التوزيع</strong><span>{layout.sheets.length} ألواح مطلوبة · {layout.unplaced.length} قطع غير موضوعة</span></div>
        <div className="engineering-grid">
          <div><b>{cutList.parts.length}</b><p>أنواع قطع</p></div>
          <div><b>{cutList.parts.reduce((sum, part) => sum + part.quantity, 0)}</b><p>إجمالي القطع</p></div>
          <div><b>{materials.length}</b><p>بنود مواد وإكسسوارات</p></div>
        </div>
        <h3>قائمة القص</h3>
        <div className="engineering-table-wrap"><table><thead><tr><th>القطعة</th><th>الكمية</th><th>الطول</th><th>العرض</th><th>السماكة</th><th>الخامة</th><th>تلبيس الحواف</th></tr></thead><tbody>{cutList.parts.map((part, index) => <tr key={part.part + index}><td>{part.part}</td><td>{part.quantity}</td><td>{part.lengthMm}</td><td>{part.widthMm}</td><td>{part.thicknessMm}</td><td>{part.material}</td><td>{part.edgeBanding}</td></tr>)}</tbody></table></div>
        <h3>المواد والإكسسوارات</h3>
        <div className="engineering-table-wrap"><table><thead><tr><th>البند</th><th>الكمية</th><th>الوحدة</th><th>الأساس</th><th>المواصفات</th></tr></thead><tbody>{materials.map(item => <tr key={item.code}><td>{item.item}</td><td>{item.quantity}</td><td>{item.unit}</td><td>{item.basis === "calculated" ? "محسوب" : "تقديري"}</td><td>{item.specification}</td></tr>)}</tbody></table></div>
        {layout.unplaced.length > 0 && <p className="engineering-error">هناك {layout.unplaced.length} قطع لم تدخل في الألواح المحددة. راجع أبعاد اللوح أو القطع قبل التصدير.</p>}
        <p className="engineering-hint">قائمة القص والتوزيع تقديرية وفق نموذج خزانة أولي. يجب مراجعة الوصلات، الخلوص، اتجاه العروق، نوع المفصلات، سماكة المنشار والتفاوتات قبل اعتماد التصنيع. DXF يصدّر حدوداً اسمية ولا يحتوي مسارات CNC أو تعويض أداة.</p>
        <div className="engineering-work-actions">
          <button type="button" onClick={() => exportFile("pdf")} disabled={busy !== null}>{busy === "pdf" ? "جارٍ إنشاء PDF..." : <><FileText size={16} /> تصدير ملف التصنيع PDF</>}</button>
          <button type="button" onClick={() => exportFile("dxf")} disabled={busy !== null}>{busy === "dxf" ? "جارٍ إنشاء DXF..." : <><Download size={16} /> تصدير توزيع الألواح DXF</>}</button>
        </div>
        {message && <p className="engineering-success" role="status">{message}</p>}
        {error && <p className="engineering-error" role="alert">{error}</p>}
      </section>
    </main>
  );
}

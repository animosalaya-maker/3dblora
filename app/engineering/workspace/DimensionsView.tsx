"use client";
import { useMemo } from "react";
import { Download } from "lucide-react";
import { getCadShapeMetrics } from "@/lib/cad-drawing-geometry";
import type { Solid } from "@/lib/solid-model";

type Shape = { id: number; type: string; points: { x: number; y: number }[]; layer: string; text?: string };
type Part = { code: string; name: string; quantity: number; shape: string; dimensions: { width: number; height: number; depth: number }; material?: string; specification?: string };
type Row = { group: string; name: string; kind: string; size: string; qty: string; material: string; extra: string };

const SHAPE_LABELS: Record<string, string> = { line: "خط", rect: "مستطيل", circle: "دائرة", arc: "قوس", poly: "مضلع", pen: "خط حر", dimension: "بُعد", text: "نص" };
const n = (v: number) => (Math.round(v * 10) / 10).toString();

/** Bounding size of a solid from its features (no kernel needed): good for a quick table. */
function solidSize(solid: Solid): string {
  let minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (const f of solid.features) {
    const at = (f as { at?: { x: number; y: number; z: number } }).at ?? { x: 0, y: 0, z: 0 };
    let hx = 0, hy = 0, h = 0, z0 = 0;
    switch (f.op) {
      case "box": hx = f.w / 2; hy = f.d / 2; h = f.h; break;
      case "cylinder": hx = hy = f.r; h = f.h; break;
      case "tube": hx = hy = f.ro; h = f.h; break;
      case "sphere": hx = hy = f.r; h = 2 * f.r; z0 = -f.r; break;
      case "cone": hx = hy = Math.max(f.r1, f.r2); h = f.h; break;
      case "extrude": { const p = f.profile; const r = p.kind === "rect" ? Math.max(p.w, p.h) / 2 : p.kind === "points" ? Math.max(...p.points.map(q => Math.hypot(q.x, q.y))) : p.kind === "ring" ? p.ro : p.r; hx = hy = r; h = f.h; break; }
      case "revolve": hx = hy = Math.max(...f.points.map(q => q.x)); h = Math.max(...f.points.map(q => q.y)); z0 = Math.min(...f.points.map(q => q.y)); h -= z0; break;
      case "spring": hx = hy = f.D / 2 + f.d / 2; h = f.pitch * f.turns; break;
      default: continue;
    }
    if ((f as { mode?: string }).mode === "cut") continue;
    const r = Math.max(hx, hy, h / 2);
    const rotated = Boolean((f as { rotate?: unknown }).rotate);
    minX = Math.min(minX, at.x - (rotated ? r : hx)); maxX = Math.max(maxX, at.x + (rotated ? r : hx));
    minY = Math.min(minY, at.y - (rotated ? r : hy)); maxY = Math.max(maxY, at.y + (rotated ? r : hy));
    minZ = Math.min(minZ, at.z + z0 - (rotated ? r : 0)); maxZ = Math.max(maxZ, at.z + z0 + (rotated ? r : h));
  }
  if (!Number.isFinite(minX)) return "—";
  return `${n(maxX - minX)} × ${n(maxY - minY)} × ${n(maxZ - minZ)}`;
}

/** Every dimension in the project in one table: overall size, custom parts, 2D drawing items and solids. */
export function DimensionsView({ dimensions, customParts, cadShapes, solids, onSelectShape }: {
  dimensions: { width: number; height: number; depth: number }; customParts: Part[]; cadShapes: Shape[]; solids: Solid[]; onSelectShape?: (id: number) => void;
}) {
  const rows = useMemo<Row[]>(() => {
    const out: Row[] = [{ group: "المشروع", name: "الأبعاد الكلية", kind: "—", size: `${n(dimensions.width)} × ${n(dimensions.height)} × ${n(dimensions.depth)}`, qty: "1", material: "", extra: "" }];
    for (const p of customParts) out.push({ group: "القطع", name: `${p.code} · ${p.name}`, kind: p.shape === "cylinder" ? "أسطوانة" : p.shape === "ring" ? "حلقة" : "صندوق", size: `${n(p.dimensions.width)} × ${n(p.dimensions.height)} × ${n(p.dimensions.depth)}`, qty: String(p.quantity), material: p.material ?? "", extra: p.specification ?? "" });
    for (const s of cadShapes) {
      if (s.text?.startsWith("mep-run")) continue;
      const m = getCadShapeMetrics(s);
      const size = m.diameter !== undefined ? "Ø " + n(m.diameter) : m.width !== undefined ? `${n(m.width)} × ${n(m.height ?? 0)}` : m.length !== undefined ? n(m.length) : m.height !== undefined ? n(m.height) : "—";
      out.push({ group: "الرسم 2D", name: `#${s.id}${s.text && !s.text.startsWith("mep") ? " · " + s.text.slice(0, 30) : ""}`, kind: SHAPE_LABELS[s.type] ?? s.type, size, qty: "1", material: s.layer, extra: m.area !== undefined ? "المساحة " + n(m.area) + " mm²" : m.perimeter !== undefined ? "المحيط " + n(m.perimeter) : "" });
    }
    for (const s of solids) out.push({ group: "المجسمات", name: s.name, kind: s.joint ? (s.joint.type === "revolute" ? "يدور" : "ينزلق") : "ثابت", size: solidSize(s), qty: String(s.quantity ?? 1), material: s.material ?? "", extra: "" });
    return out;
  }, [dimensions, customParts, cadShapes, solids]);

  const csv = () => {
    const cell = (v: string) => /[",\n]/.test(v) ? "\"" + v.replace(/"/g, "\"\"") + "\"" : v;
    const text = "\uFEFF" + [["Group", "Item", "Type", "Size (mm)", "Qty", "Material / layer", "Notes"], ...rows.map(r => [r.group, r.name, r.kind, r.size, r.qty, r.material, r.extra])].map(r => r.map(cell).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a"); a.href = url; a.download = "dimensions.csv"; document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
  };

  return <section className="dimensions-view" aria-label="جدول المقاسات">
    <div className="dimensions-head"><b>كل المقاسات</b><small>{rows.length} عنصر · بالملليمتر</small><button type="button" onClick={csv}><Download size={13}/> Excel (CSV)</button></div>
    <div className="dimensions-scroll"><table>
      <thead><tr><th>القسم</th><th>العنصر</th><th>النوع</th><th>المقاس (mm)</th><th>العدد</th><th>المادة / الطبقة</th><th>ملاحظات</th></tr></thead>
      <tbody>{rows.map((r, i) => <tr key={i} className={r.group === "الرسم 2D" && onSelectShape ? "clickable" : ""} onClick={() => { if (r.group === "الرسم 2D" && onSelectShape) onSelectShape(Number(r.name.slice(1).split(" ")[0])); }}>
        <td>{r.group}</td><td data-no-translate>{r.name}</td><td>{r.kind}</td><td dir="ltr">{r.size}</td><td>{r.qty}</td><td>{r.material || "—"}</td><td>{r.extra}</td></tr>)}</tbody>
    </table></div>
  </section>;
}

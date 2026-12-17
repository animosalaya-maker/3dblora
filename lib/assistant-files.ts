import { parseCadDxfImport } from "./cad-drawing-import";

/** Counts, layers and extents of a DXF drawing, for the assistant (geometry stays in the browser). */
export function summarizeDxfForAssistant(text: string): string {
  const parsed = parseCadDxfImport(text);
  if (!parsed) return "تعذرت قراءة الملف كـ DXF نصي (ASCII).";
  const counts = new Map<string, number>();
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const shape of parsed.shapes) {
    counts.set(shape.type, (counts.get(shape.type) ?? 0) + 1);
    for (const point of shape.points) { minX = Math.min(minX, point.x); maxX = Math.max(maxX, point.x); minY = Math.min(minY, point.y); maxY = Math.max(maxY, point.y); }
  }
  const texts = parsed.shapes.filter(shape => shape.type === "text" && shape.text).slice(0, 15).map(shape => shape.text!.replace(/\s+/g, " ").slice(0, 60));
  const lines = [
    "العناصر: " + [...counts].map(([type, count]) => type + " × " + count).join("، "),
    "الطبقات: " + parsed.layers.slice(0, 20).join("، "),
    Number.isFinite(minX) ? "الأبعاد الكلية التقريبية: " + (maxX - minX).toFixed(1) + " × " + (maxY - minY).toFixed(1) + " mm" : "",
    texts.length ? "نصوص في المخطط: " + texts.join(" | ") : "",
    parsed.warnings?.length ? "ملاحظات القراءة: " + parsed.warnings.slice(0, 3).join(" ") : ""
  ];
  return lines.filter(Boolean).join("\n");
}

export type LibraryMeasurement = { name: string; value: number | string; unit?: { symbol: string } };
export type LibraryItem = {
  id: string; code: string; name: string; description: string; studioShape: string | null;
  specialty?: { code: string; name: string };
  type?: { code: string; name: string };
  material?: { code: string; name: string } | null;
  standard?: { code: string; title: string } | null;
  source?: { code: string; name: string; url: string };
  license?: { code: string; name: string; termsUrl?: string | null };
  accuracy?: { code: string; label: string; note: string };
  unit?: { code: string; symbol: string; label: string };
  measurements: LibraryMeasurement[];
};
export type LibraryFilters = { q?: string; specialty?: string; type?: string; material?: string; standard?: string; source?: string; size?: number };
export type StudioPart = {
  code: string; name: string; quantity: number; shape: "box" | "cylinder" | "ring";
  dimensions: { width: number; height: number; depth: number }; material?: string; specification: string;
};
export function matchesLibraryFilters(item: LibraryItem, filters: LibraryFilters): boolean {
  const q = filters.q?.trim().toLocaleLowerCase();
  if (q && ![item.name, item.code, item.description].some(value => value.toLocaleLowerCase().includes(q))) return false;
  if (filters.specialty && item.specialty?.code !== filters.specialty) return false;
  if (filters.type && item.type?.code !== filters.type) return false;
  if (filters.material && item.material?.code !== filters.material) return false;
  if (filters.standard && item.standard?.code !== filters.standard) return false;
  if (filters.source && item.source?.code !== filters.source) return false;
  if (filters.size !== undefined && !item.measurements.some(m => Number(m.value) === filters.size)) return false;
  return true;
}
function measurement(item: LibraryItem, ...names: string[]): number | null {
  const found = item.measurements.find(m => names.includes(m.name));
  if (!found || found.unit?.symbol !== "mm") return null;
  const value = Number(found.value);
  return Number.isFinite(value) && value > 0 ? value : null;
}
/** Convert only geometries represented by explicit dimensions. Unsupported/ambiguous profiles intentionally return null. */
export function libraryItemToStudioPart(item: LibraryItem): StudioPart | null {
  const shape = item.studioShape;
  let dimensions: StudioPart["dimensions"];
  if (shape === "box") {
    const width = measurement(item, "width", "العرض");
    const height = measurement(item, "height", "الارتفاع");
    const depth = measurement(item, "depth", "العمق");
    if (width === null || height === null || depth === null) return null;
    dimensions = { width, height, depth };
  } else if (shape === "cylinder") {
    const diameter = measurement(item, "diameter", "القطر");
    const length = measurement(item, "length", "الطول");
    if (diameter === null || length === null) return null;
    dimensions = { width: diameter, height: length, depth: diameter };
  } else if (shape === "ring") {
    const outer = measurement(item, "outerDiameter", "القطر الخارجي الاسمي");
    const inner = measurement(item, "innerDiameter", "القطر الداخلي الاسمي");
    const thickness = measurement(item, "thickness", "السماكة الاسمية");
    if (outer === null || inner === null || thickness === null || inner >= outer) return null;
    dimensions = { width: outer, height: thickness, depth: inner };
  } else return null;
  const specification = [
    item.standard?.code ? `مرجع المقاس: ${item.standard.code}` : null,
    item.material?.name ? `المادة المرجعية: ${item.material.name}` : null,
    item.source?.name ? `المصدر: ${item.source.name}` : null,
    item.accuracy?.note ?? null
  ].filter(Boolean).join(" · ");
  return { code: item.code, name: item.name, quantity: 1, shape, dimensions, ...(item.material?.name ? { material: item.material.name } : {}), specification: specification.slice(0, 300) };
}

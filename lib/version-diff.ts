// Readable comparison between two saved versions of an engineering project.

type Vec = { x: number; y: number; z: number };
type Part = { code: string; name: string; quantity: number; shape: string; dimensions: { width: number; height: number; depth: number }; position?: Vec; rotation?: Vec; color?: string; material?: string; specification?: string };
type Shape = { id: number; type: string; layer: string };
export type DiffModel = {
  productName?: string;
  dimensions?: { width: number; height: number; depth: number };
  parameters?: Record<string, number | undefined>;
  customParts?: Part[];
  cadDrawing?: { shapes?: Shape[]; layers?: string[] };
  notes?: string;
};
export type DiffLine = { kind: "added" | "removed" | "changed"; area: "product" | "dimensions" | "parameters" | "parts" | "drawing" | "notes"; text: string };

const DIM_LABELS: Record<string, string> = { width: "العرض", height: "الارتفاع", depth: "العمق" };
const num = (value: number) => (Math.round(value * 100) / 100).toString();
const vec = (value?: Vec) => value ? num(value.x) + "، " + num(value.y) + "، " + num(value.z) : "0، 0، 0";
const sameVec = (a?: Vec, b?: Vec) => vec(a) === vec(b);

function partChanges(before: Part, after: Part): string[] {
  const changes: string[] = [];
  if (before.name !== after.name) changes.push("الاسم «" + before.name + "» ← «" + after.name + "»");
  if (before.quantity !== after.quantity) changes.push("الكمية " + before.quantity + " ← " + after.quantity);
  if (before.shape !== after.shape) changes.push("الشكل " + before.shape + " ← " + after.shape);
  for (const key of ["width", "height", "depth"] as const) {
    if (before.dimensions[key] !== after.dimensions[key]) changes.push(DIM_LABELS[key] + " " + num(before.dimensions[key]) + " ← " + num(after.dimensions[key]) + " mm");
  }
  if (!sameVec(before.position, after.position)) changes.push("الموضع (" + vec(before.position) + ") ← (" + vec(after.position) + ")");
  if (!sameVec(before.rotation, after.rotation)) changes.push("الدوران (" + vec(before.rotation) + ") ← (" + vec(after.rotation) + ")°");
  if ((before.color ?? "") !== (after.color ?? "")) changes.push("اللون " + (before.color || "افتراضي") + " ← " + (after.color || "افتراضي"));
  if ((before.material ?? "") !== (after.material ?? "")) changes.push("المادة " + (before.material || "—") + " ← " + (after.material || "—"));
  if ((before.specification ?? "") !== (after.specification ?? "")) changes.push("المواصفة تغيّرت");
  return changes;
}

/** Lists what changed from `before` to `after`: dimensions, parameters, each part (by code), drawing and notes. */
export function diffVersions(before: DiffModel, after: DiffModel): DiffLine[] {
  const lines: DiffLine[] = [];
  if ((before.productName ?? "") !== (after.productName ?? "")) lines.push({ kind: "changed", area: "product", text: "اسم المنتج «" + (before.productName ?? "") + "» ← «" + (after.productName ?? "") + "»" });
  for (const key of ["width", "height", "depth"] as const) {
    const a = before.dimensions?.[key], b = after.dimensions?.[key];
    if (a !== b) lines.push({ kind: "changed", area: "dimensions", text: DIM_LABELS[key] + " العام " + (a === undefined ? "—" : num(a)) + " ← " + (b === undefined ? "—" : num(b)) + " mm" });
  }
  const keys = new Set([...Object.keys(before.parameters ?? {}), ...Object.keys(after.parameters ?? {})]);
  for (const key of [...keys].sort()) {
    const a = before.parameters?.[key], b = after.parameters?.[key];
    if (a === b) continue;
    if (a === undefined) lines.push({ kind: "added", area: "parameters", text: key + " = " + num(b!) });
    else if (b === undefined) lines.push({ kind: "removed", area: "parameters", text: key + " (كان " + num(a) + ")" });
    else lines.push({ kind: "changed", area: "parameters", text: key + " " + num(a) + " ← " + num(b) });
  }
  const oldParts = new Map((before.customParts ?? []).map(part => [part.code, part]));
  const newParts = new Map((after.customParts ?? []).map(part => [part.code, part]));
  for (const [code, part] of newParts) {
    const old = oldParts.get(code);
    if (!old) { lines.push({ kind: "added", area: "parts", text: code + " «" + part.name + "» " + num(part.dimensions.width) + "×" + num(part.dimensions.height) + "×" + num(part.dimensions.depth) + " mm" }); continue; }
    const changes = partChanges(old, part);
    if (changes.length) lines.push({ kind: "changed", area: "parts", text: code + ": " + changes.join("، ") });
  }
  for (const [code, part] of oldParts) if (!newParts.has(code)) lines.push({ kind: "removed", area: "parts", text: code + " «" + part.name + "»" });
  const oldShapes = new Map((before.cadDrawing?.shapes ?? []).map(shape => [shape.id, shape]));
  const newShapes = new Map((after.cadDrawing?.shapes ?? []).map(shape => [shape.id, shape]));
  const addedShapes = [...newShapes.keys()].filter(id => !oldShapes.has(id)).length;
  const removedShapes = [...oldShapes.keys()].filter(id => !newShapes.has(id)).length;
  const changedShapes = [...newShapes].filter(([id, shape]) => oldShapes.has(id) && JSON.stringify(oldShapes.get(id)) !== JSON.stringify(shape)).length;
  if (addedShapes) lines.push({ kind: "added", area: "drawing", text: addedShapes + " عنصر رسم جديد" });
  if (removedShapes) lines.push({ kind: "removed", area: "drawing", text: removedShapes + " عنصر رسم محذوف" });
  if (changedShapes) lines.push({ kind: "changed", area: "drawing", text: changedShapes + " عنصر رسم معدّل" });
  const oldLayers = new Set(before.cadDrawing?.layers ?? []), newLayers = new Set(after.cadDrawing?.layers ?? []);
  for (const layer of newLayers) if (!oldLayers.has(layer)) lines.push({ kind: "added", area: "drawing", text: "طبقة " + layer });
  for (const layer of oldLayers) if (!newLayers.has(layer)) lines.push({ kind: "removed", area: "drawing", text: "طبقة " + layer });
  if ((before.notes ?? "") !== (after.notes ?? "")) lines.push({ kind: "changed", area: "notes", text: "الملاحظات تغيّرت" });
  return lines;
}

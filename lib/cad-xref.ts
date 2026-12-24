import type { CadExportShape } from "./cad-drawing-export";
import type { CadLayerStyle } from "./cad-styles";
import { cadLayerStylesSchema, cadShapeSchema } from "./engineering";

/**
 * External references (XREF): another project's 2D drawing attached to this one at an insertion point,
 * scale and rotation. The referenced drawing stays in its own project; a copy (cache) is kept here so the
 * reference still shows offline or when the other project can't be opened, and is refreshed on reload.
 * Only the referenced project's own shapes are attached (no nested references), so cycles are impossible.
 */
export type CadXref = {
  id: number;
  projectId: string;
  name: string;
  x: number; y: number; scale: number; rotation: number;
  visible: boolean;
  /** Fade the reference on screen (AutoCAD XDWGFADECTL). */
  fade: boolean;
  cache: { shapes: CadExportShape[]; layerStyles?: Record<string, CadLayerStyle>; loadedAt: string };
};
export const MAX_XREFS = 20, MAX_XREF_SHAPES = 5000;
/** The copies travel with this project's saves (1 MB request limit), so their size is capped. */
export const MAX_XREF_CACHE_BYTES = 300_000, MAX_XREF_TOTAL_BYTES = 450_000;
export const xrefCacheBytes = (cache: CadXref["cache"]) => JSON.stringify(cache).length;
export const XREF_NAME = /^[\p{L}\p{N} _.()-]{1,60}$/u;

/** Model point of the referenced drawing → this drawing. */
export function xrefTransform(x: Pick<CadXref, "x" | "y" | "scale" | "rotation">) {
  const a = x.rotation * Math.PI / 180, c = Math.cos(a) * x.scale, s = Math.sin(a) * x.scale;
  return (p: { x: number; y: number }) => ({ x: Math.round((x.x + p.x * c - p.y * s) * 1000) / 1000, y: Math.round((x.y + p.x * s + p.y * c) * 1000) / 1000 });
}

/** The reference's shapes placed in this drawing, on layers named "reference|layer" (as AutoCAD names xref layers). */
export function xrefShapes(x: CadXref, idBase = -1_000_000 * (x.id + 1)): CadExportShape[] {
  const t = xrefTransform(x), styles = x.cache.layerStyles ?? {};
  return x.cache.shapes.map((s, i) => {
    const ls = styles[s.layer] ?? {}, color = s.color ?? ls.color, linetype = s.linetype ?? ls.linetype, lineweight = s.lineweight ?? ls.lineweight;
    // the reference keeps its own look: its layer styles are resolved onto the shapes
    return { ...s, id: idBase - i, group: undefined, layer: x.name + "|" + s.layer, points: s.points.map(t), ...(color ? { color } : {}), ...(linetype ? { linetype } : {}), ...(lineweight ? { lineweight } : {}) };
  });
}

/** All visible references, for display, snapping and export (plot includes references). */
export const allXrefShapes = (xrefs: CadXref[] = []) => xrefs.filter(x => x.visible).flatMap(x => xrefShapes(x));

/** Layer styles of the references under their "reference|layer" names. */
export const xrefLayerStyles = (xrefs: CadXref[] = []) => Object.fromEntries(xrefs.flatMap(x => Object.entries(x.cache.layerStyles ?? {}).map(([k, v]) => [x.name + "|" + k, v])));

/** BIND: the reference becomes ordinary shapes of this drawing (new ids, layers "reference$0$layer" like AutoCAD bind). */
export function bindXref(x: CadXref, nextId: () => number): CadExportShape[] {
  return xrefShapes(x).map(s => ({ ...s, id: nextId(), layer: s.layer.replace("|", "$0$") }));
}

/** Pulls the drawing out of a project API response; null when the project has no 2D drawing. */
export function drawingFromProject(project: unknown): CadXref["cache"] | null {
  const model = (project as { model?: { cadDrawing?: { shapes?: unknown; layerStyles?: unknown } } } | null)?.model;
  const shapes = model?.cadDrawing?.shapes;
  if (!Array.isArray(shapes) || !shapes.length) return null;
  // only what this project's own schema accepts goes into the cache (it is saved with this project)
  const valid = shapes.flatMap(s => { const r = cadShapeSchema.safeParse(s); return r.success ? [r.data as CadExportShape] : []; }).slice(0, MAX_XREF_SHAPES);
  if (!valid.length) return null;
  const styles = cadLayerStylesSchema.safeParse(model?.cadDrawing?.layerStyles);
  return { shapes: valid, ...(styles.success ? { layerStyles: styles.data as Record<string, CadLayerStyle> } : {}), loadedAt: new Date().toISOString() };
}

/** A unique reference name from a project name. */
export function xrefName(projectName: string, taken: string[]) {
  const base = (projectName.replace(/[^\p{L}\p{N} _.()-]+/gu, " ").replace(/\s+/g, " ").trim() || "مرجع").slice(0, 50);
  let name = base, i = 2;
  while (taken.includes(name)) name = base + " (" + i++ + ")";
  return name;
}

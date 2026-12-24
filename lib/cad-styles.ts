// Line types, line weights and colours (ByLayer or per object), blocks with attributes, and the dimension style,
// as in AutoCAD. Pure helpers shared by the 2D board, the DXF/SVG exports and the model schema.
import type { CadEditableShape, CadPoint } from "./cad-drawing-geometry";
import { CadModifyError } from "./cad-drawing-modify";

export const LINETYPES = ["continuous", "dashed", "hidden", "center", "phantom", "dot", "dashdot"] as const;
export type CadLinetype = typeof LINETYPES[number];
export const LINETYPE_LABELS: Record<CadLinetype, string> = { continuous: "متصل", dashed: "متقطع", hidden: "مخفي", center: "محوري", phantom: "شبح", dot: "منقّط", dashdot: "شرطة ونقطة" };
/** Dash pattern on screen (px, the board draws non-scaling strokes). */
export const LINETYPE_DASH: Record<CadLinetype, string | undefined> = { continuous: undefined, dashed: "10 6", hidden: "5 4", center: "18 5 4 5", phantom: "18 5 4 5 4 5", dot: "1.5 4", dashdot: "10 4 1.5 4" };
/** DXF LTYPE definitions in drawing units (mm): name, description, pattern (dash > 0, gap < 0, dot 0). */
export const LINETYPE_DXF: Record<CadLinetype, { name: string; text: string; pattern: number[] }> = {
  continuous: { name: "CONTINUOUS", text: "Solid line", pattern: [] },
  dashed: { name: "DASHED", text: "Dashed __ __ __", pattern: [12.7, -6.35] },
  hidden: { name: "HIDDEN", text: "Hidden _ _ _", pattern: [6.35, -3.175] },
  center: { name: "CENTER", text: "Center ____ _ ____", pattern: [31.75, -6.35, 6.35, -6.35] },
  phantom: { name: "PHANTOM", text: "Phantom ____ _ _ ____", pattern: [31.75, -6.35, 6.35, -6.35, 6.35, -6.35] },
  dot: { name: "DOT", text: "Dot . . . .", pattern: [0, -6.35] },
  dashdot: { name: "DASHDOT", text: "Dash dot __ . __", pattern: [12.7, -6.35, 0, -6.35] }
};
/** ISO 128 / AutoCAD line weights (mm). */
export const LINEWEIGHTS = [0.13, 0.18, 0.25, 0.35, 0.5, 0.7, 1, 1.4, 2] as const;
/** Screen width (px) for a line weight. */
export const lineweightPx = (mm?: number) => mm ? Math.max(1, Math.min(8, mm * 4)) : 1.8;

export type CadStyled = { linetype?: CadLinetype; lineweight?: number; color?: string };
export type CadLayerStyle = CadStyled & { locked?: boolean };
export type CadStyledShape = CadEditableShape & CadStyled & { group?: number };

/** The effective style: the object's own, otherwise its layer's (ByLayer). */
export function effectiveStyle(shape: CadStyledShape, layer?: CadLayerStyle, defaultColor = "#d7e0e7"): { color: string; dash?: string; width: number; linetype: CadLinetype; lineweight?: number } {
  const linetype = shape.linetype ?? layer?.linetype ?? "continuous", lineweight = shape.lineweight ?? layer?.lineweight;
  return { color: shape.color ?? layer?.color ?? defaultColor, dash: LINETYPE_DASH[linetype], width: lineweightPx(lineweight), linetype, lineweight };
}

// ------------------------------------------------------------------------------------------------ dimension style
export type CadDimStyle = { precision: number; suffix: string; textHeight: number; ticks: boolean };
export const DEFAULT_DIM_STYLE: CadDimStyle = { precision: 1, suffix: " mm", textHeight: 13, ticks: true };
export const formatDimension = (value: number, style: CadDimStyle = DEFAULT_DIM_STYLE) => value.toFixed(Math.max(0, Math.min(4, Math.round(style.precision)))) + style.suffix;

// ------------------------------------------------------------------------------------------------ blocks
export type CadBlock = { name: string; base: CadPoint; shapes: Omit<CadStyledShape, "group">[] };
const round = (n: number) => Math.round(n * 1000) / 1000;
export const BLOCK_NAME = /^[\p{L}\p{N} _.-]{1,60}$/u;

/** BLOCK: turns the selection into a block definition (stored relative to its base point); the selection becomes one instance. */
export function createBlock(shapes: CadStyledShape[], ids: number[], name: string, base: CadPoint, groupId: number): { block: CadBlock; shapes: CadStyledShape[] } {
  const clean = name.trim();
  if (!BLOCK_NAME.test(clean)) throw new CadModifyError("اسم البلوك: حروف وأرقام ومسافات بس، لحد 60 حرف.");
  const selected = shapes.filter(s => ids.includes(s.id));
  if (!selected.length) throw new CadModifyError("حدد العناصر اللي بدك تعملها بلوك.");
  const block: CadBlock = { name: clean, base: { x: 0, y: 0 }, shapes: selected.map(({ group: _group, ...s }) => ({ ...s, points: s.points.map(p => ({ x: round(p.x - base.x), y: round(p.y - base.y) })) })) };
  return { block, shapes: shapes.map(s => ids.includes(s.id) ? { ...s, group: groupId } : s) };
}

/** Attribute names used in a block's texts as {{name}}. */
export const blockAttributes = (block: CadBlock) => [...new Set(block.shapes.flatMap(s => s.type === "text" && s.text ? [...s.text.matchAll(/\{\{([^{}]{1,40})\}\}/g)].map(m => m[1].trim()) : []))];

/** INSERT: a copy of the block at `at`, scaled and turned, with its attributes filled in; all parts share one group. */
export function insertBlock(block: CadBlock, at: CadPoint, nextId: () => number, groupId: number, options: { scale?: number; rotation?: number; values?: Record<string, string> } = {}): CadStyledShape[] {
  const k = options.scale && options.scale > 0 ? options.scale : 1, a = (options.rotation ?? 0) * Math.PI / 180, c = Math.cos(a) * k, s = Math.sin(a) * k;
  return block.shapes.map(sh => ({
    ...sh, id: nextId(), group: groupId,
    points: sh.points.map(p => ({ x: round(at.x + p.x * c - p.y * s), y: round(at.y + p.x * s + p.y * c) })),
    ...(sh.type === "text" && sh.text ? { text: sh.text.replace(/\{\{([^{}]{1,40})\}\}/g, (_m, key: string) => (options.values?.[key.trim()] ?? "").trim() || key.trim()) } : {})
  }));
}

/** EXPLODE a block instance: its parts become ordinary objects again. */
export const explodeGroup = (shapes: CadStyledShape[], group: number): CadStyledShape[] => shapes.map(s => s.group === group ? (({ group: _g, ...rest }) => rest)(s) : s);

/** All ids of the block instances touched by `ids` (picking one part selects the whole block). */
export const withGroups = (shapes: CadStyledShape[], ids: number[]): number[] => {
  const groups = new Set(shapes.filter(s => ids.includes(s.id) && s.group !== undefined).map(s => s.group));
  return groups.size ? [...new Set([...ids, ...shapes.filter(s => s.group !== undefined && groups.has(s.group)).map(s => s.id)])] : ids;
};

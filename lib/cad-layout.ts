import { maxOf, minOf } from "./array-bounds";
import type { PDFFont, PDFPage } from "pdf-lib";
import { cadTextCorners, cadTextFrame } from "./cad-text";
import { DEFAULT_DIM_STYLE, effectiveStyle, formatDimension, linetypeDef } from "./cad-styles";
import type { CadExportShape, CadExportStyles } from "./cad-drawing-export";
import { pdfVisualRuns } from "./pdf-arabic";

// ------------------------------------------------------------------------------------------------ sheet (paper space)
export const PAPER_SIZES = { A4: [297, 210], A3: [420, 297], A2: [594, 420], A1: [841, 594], A0: [1189, 841] } as const;
export type CadPaper = keyof typeof PAPER_SIZES;
/** Standard drawing scales 1:N (ISO 5455), smallest first. */
export const PRINT_SCALES = [1, 2, 2.5, 5, 10, 20, 25, 50, 75, 100, 200, 250, 500, 1000, 2000] as const;
export type CadSheet = {
  paper: CadPaper;
  orientation: "landscape" | "portrait";
  /** 1:N; 0 = pick the largest standard scale that fits. */
  scale: number;
  title: string;
  drawingNo: string;
  company: string;
  drawnBy: string;
  checkedBy: string;
  date: string;
  material: string;
  monochrome: boolean;
};
export const DEFAULT_SHEET: CadSheet = { paper: "A3", orientation: "landscape", scale: 0, title: "", drawingNo: "", company: "BLORA CAD", drawnBy: "", checkedBy: "", date: "", material: "", monochrome: true };

type Box = { x: number; y: number; w: number; h: number };
/** Page layout in paper mm, origin top-left, y down. ISO 5457 frame: 20 mm binding margin on the left, 10 mm elsewhere. */
export function sheetGeometry(sheet: Pick<CadSheet, "paper" | "orientation">): { width: number; height: number; frame: Box; titleBlock: Box; viewport: Box } {
  const [a, b] = PAPER_SIZES[sheet.paper];
  const [width, height] = sheet.orientation === "landscape" ? [a, b] : [b, a];
  const frame = { x: 20, y: 10, w: width - 30, h: height - 20 };
  const tbW = Math.min(180, frame.w), tbH = 36;
  const titleBlock = { x: frame.x + frame.w - tbW, y: frame.y + frame.h - tbH, w: tbW, h: tbH };
  const pad = 6;
  const viewport = { x: frame.x + pad, y: frame.y + pad, w: frame.w - pad * 2, h: frame.h - tbH - pad * 2 };
  return { width, height, frame, titleBlock, viewport };
}

const valid = (s: CadExportShape) => s.points.length >= 2 && s.points.every(p => Number.isFinite(p.x) && Number.isFinite(p.y));

/** Extents of the drawing in model units (mm). */
export function drawingBounds(shapes: CadExportShape[]): Box | null {
  const pts = shapes.filter(valid).flatMap(s => {
    if (s.type === "text") return cadTextCorners(s.points, s.text ?? "");
    if (s.type === "circle") { const [c, e] = [s.points[0], s.points[s.points.length - 1]], r = Math.hypot(e.x - c.x, e.y - c.y); return [{ x: c.x - r, y: c.y - r }, { x: c.x + r, y: c.y + r }]; }
    return s.points;
  });
  if (!pts.length) return null;
  const xs = pts.map(p => p.x), ys = pts.map(p => p.y);
  const x = minOf(xs), y = minOf(ys);
  return { x, y, w: maxOf(xs) - x, h: maxOf(ys) - y };
}

/** Largest standard scale (smallest N) at which the drawing fits the viewport. */
export function fitScale(bounds: Box | null, viewport: Box): number {
  if (!bounds) return 1;
  return PRINT_SCALES.find(n => bounds.w / n <= viewport.w && bounds.h / n <= viewport.h) ?? Math.ceil(Math.max(bounds.w / viewport.w, bounds.h / viewport.h));
}

export const scaleLabel = (n: number) => n >= 1 ? "1:" + n : Math.round(1 / n) + ":1";

/** Model → paper (mm, y down), centred in the viewport at 1:N (on `centre`, else on the drawing). */
export function sheetTransform(bounds: Box | null, viewport: Box, n: number, centre?: { x: number; y: number }) {
  const cx = centre?.x ?? (bounds ? bounds.x + bounds.w / 2 : 0), cy = centre?.y ?? (bounds ? bounds.y + bounds.h / 2 : 0);
  const ox = viewport.x + viewport.w / 2, oy = viewport.y + viewport.h / 2;
  return (p: { x: number; y: number }) => ({ x: ox + (p.x - cx) / n, y: oy + (p.y - cy) / n });
}

/** Everything the PDF and the on-screen preview need. */
export function planSheet(shapes: CadExportShape[], sheet: CadSheet) {
  const geo = sheetGeometry(sheet);
  const bounds = drawingBounds(shapes);
  const scale = sheet.scale > 0 ? sheet.scale : fitScale(bounds, geo.viewport);
  const fits = !bounds || (bounds.w / scale <= geo.viewport.w + 0.01 && bounds.h / scale <= geo.viewport.h + 0.01);
  return { ...geo, bounds, scale, fits, toPaper: sheetTransform(bounds, geo.viewport, scale) };
}

// ------------------------------------------------------------------------------------------------ layouts: several sheets, several viewports
/** A window onto model space placed on a sheet (MVIEW): paper box in mm, its own scale, centre and frozen layers. */
export type CadViewport = { id: number; title: string; x: number; y: number; w: number; h: number; scale: number; cx?: number; cy?: number; hiddenLayers: string[] };
export type CadLayoutSheet = CadSheet & { id: number; name: string; viewports: CadViewport[] };
export const MAX_SHEETS = 20, MAX_VIEWPORTS = 12;

export const defaultViewport = (sheet: Pick<CadSheet, "paper" | "orientation" | "scale">, id = 1): CadViewport => {
  const v = sheetGeometry(sheet).viewport;
  return { id, title: "", ...v, scale: sheet.scale, hiddenLayers: [] };
};
/** Layout sheets saved in a drawing; an old single `sheet` (or nothing) becomes one sheet with one full viewport. */
export function layoutSheets(saved: { sheets?: CadLayoutSheet[]; sheet?: CadSheet }, today = ""): CadLayoutSheet[] {
  if (saved.sheets?.length) return saved.sheets;
  const base: CadSheet = { ...DEFAULT_SHEET, date: today, ...saved.sheet };
  return [{ ...base, id: 1, name: "Layout1", viewports: [defaultViewport(base)] }];
}
/** Keeps viewports inside the frame when the paper changes. */
export function clampViewport(vp: CadViewport, sheet: Pick<CadSheet, "paper" | "orientation">): CadViewport {
  const { frame } = sheetGeometry(sheet);
  const w = Math.max(10, Math.min(vp.w, frame.w)), h = Math.max(10, Math.min(vp.h, frame.h));
  return { ...vp, w, h, x: Math.max(frame.x, Math.min(vp.x, frame.x + frame.w - w)), y: Math.max(frame.y, Math.min(vp.y, frame.y + frame.h - h)) };
}
/** One viewport: the visible shapes, the scale (fit when 0) and model → paper transform. */
export function planViewport(shapes: CadExportShape[], vp: CadViewport) {
  const visible = shapes.filter(s => !vp.hiddenLayers.includes(s.layer));
  const box = { x: vp.x, y: vp.y, w: vp.w, h: vp.h };
  const bounds = drawingBounds(visible);
  const scale = vp.scale > 0 ? vp.scale : fitScale(bounds, { ...box, w: box.w - 4, h: box.h - 4 });
  const centre = vp.cx !== undefined && vp.cy !== undefined ? { x: vp.cx, y: vp.cy } : undefined;
  return { box, visible, bounds, scale, toPaper: sheetTransform(bounds, box, scale, centre), centre: centre ?? (bounds ? { x: bounds.x + bounds.w / 2, y: bounds.y + bounds.h / 2 } : { x: 0, y: 0 }) };
}
/** The scale shown in the title block: the common one, or "As shown" when viewports differ. */
export function sheetScaleText(shapes: CadExportShape[], sheet: CadLayoutSheet) {
  const scales = [...new Set(sheet.viewports.map(v => planViewport(shapes, v).scale))];
  return scales.length === 1 ? scaleLabel(scales[0]) : scales.length ? "كما هو موضح · As shown" : "—";
}

// ------------------------------------------------------------------------------------------------ title block
export type TitleCell = { label: string; value: string; box: Box; big?: boolean };
export function titleBlockCells(sheet: CadSheet, scale: number | string, tb: Box, sheetNo = "1/1"): TitleCell[] {
  const c = tb.w / 180, row = tb.h / 4;
  const cell = (x: number, y: number, w: number, h: number) => ({ x: tb.x + x * c, y: tb.y + y * row, w: w * c, h: h * row });
  return [
    { label: "الجهة · Company", value: sheet.company, box: cell(0, 0, 70, 2), big: true },
    { label: "عنوان الرسم · Title", value: sheet.title, box: cell(70, 0, 110, 2), big: true },
    { label: "رقم الرسم · Dwg No.", value: sheet.drawingNo, box: cell(0, 2, 50, 1) },
    { label: "المادة · Material", value: sheet.material, box: cell(50, 2, 50, 1) },
    { label: "المقياس · Scale", value: typeof scale === "number" ? scaleLabel(scale) : scale, box: cell(100, 2, 30, 1) },
    { label: "الورقة · Sheet", value: sheet.paper + " · " + sheetNo, box: cell(130, 2, 50, 1) },
    { label: "رسم · Drawn", value: sheet.drawnBy, box: cell(0, 3, 50, 1) },
    { label: "تدقيق · Checked", value: sheet.checkedBy, box: cell(50, 3, 50, 1) },
    { label: "التاريخ · Date", value: sheet.date, box: cell(100, 3, 50, 1) },
    { label: "الوحدة · Units", value: "mm", box: cell(150, 3, 30, 1) }
  ];
}

// ------------------------------------------------------------------------------------------------ drawing → paper primitives
export type SheetStroke = { d: string; width: number; dash?: number[]; color: string };
export type SheetText = { x: number; y: number; size: number; rotation: number; text: string; color: string };

const luminance = (hex: string) => { const n = parseInt(hex.slice(1), 16); return (0.2126 * (n >> 16 & 255) + 0.7152 * (n >> 8 & 255) + 0.0722 * (n & 255)) / 255; };
/** Screen colours are for a dark canvas: on white paper light colours print black (monochrome prints everything black). */
export const printColor = (hex: string | undefined, mono: boolean) => !hex || mono || !/^#[0-9a-f]{6}$/i.test(hex) || luminance(hex) > 0.75 ? "#000000" : hex.toLowerCase();
const f = (n: number) => String(Math.round(n * 1000) / 1000);

/** Strokes (SVG path data in paper mm) and texts of the drawing, with true line weights and line types. */
export function sheetPrimitives(shapes: CadExportShape[], styles: CadExportStyles, sheet: Pick<CadSheet, "monochrome">, plan: { toPaper: (p: { x: number; y: number }) => { x: number; y: number }; scale: number }) {
  const dim = styles.dimStyle ?? DEFAULT_DIM_STYLE, T = plan.toPaper, n = plan.scale;
  const strokes: SheetStroke[] = [], texts: SheetText[] = [];
  for (const s of shapes.filter(valid)) {
    const st = effectiveStyle(s, styles.layerStyles?.[s.layer], undefined, styles.linetypes);
    const color = printColor(s.color ?? styles.layerStyles?.[s.layer]?.color, sheet.monochrome);
    const width = st.lineweight ?? (s.type === "dimension" ? 0.18 : 0.25);
    const pattern = linetypeDef(st.linetype, styles.linetypes).pattern.map(v => Math.max(Math.abs(v), 0.15));
    const dash = pattern.length && s.type !== "dimension" ? pattern : undefined;
    const pts = s.points.map(T), [a, b] = [pts[0], pts[pts.length - 1]];
    const push = (d: string, w = width, ds = dash) => strokes.push({ d, width: w, dash: ds, color });
    if (s.type === "text") {
      if (!s.text) continue;
      const fr = cadTextFrame(s.points), at = T(fr.anchor);
      s.text.split("\n").forEach((line, i) => texts.push({ x: at.x, y: at.y + i * fr.height * 1.4 / n, size: fr.height / n, rotation: fr.rotation, text: line, color }));
    } else if (s.type === "rect") {
      const x1 = Math.min(a.x, b.x), y1 = Math.min(a.y, b.y), x2 = Math.max(a.x, b.x), y2 = Math.max(a.y, b.y);
      push(`M${f(x1)} ${f(y1)}H${f(x2)}V${f(y2)}H${f(x1)}Z`);
    } else if (s.type === "circle") {
      const r = Math.hypot(b.x - a.x, b.y - a.y);
      if (r > 0) push(`M${f(a.x - r)} ${f(a.y)}A${f(r)} ${f(r)} 0 1 0 ${f(a.x + r)} ${f(a.y)}A${f(r)} ${f(r)} 0 1 0 ${f(a.x - r)} ${f(a.y)}Z`);
    } else if (s.type === "line" || s.type === "dimension") {
      push(`M${f(a.x)} ${f(a.y)}L${f(b.x)} ${f(b.y)}`);
      if (s.type === "dimension") {
        const len = Math.hypot(s.points[1].x - s.points[0].x, s.points[1].y - s.points[0].y);
        const ang = Math.atan2(b.y - a.y, b.x - a.x), ux = Math.cos(ang), uy = Math.sin(ang), t = 1;
        if (dim.ticks) for (const p of [a, b]) push(`M${f(p.x - (ux - uy) * t)} ${f(p.y - (uy + ux) * t)}L${f(p.x + (ux - uy) * t)} ${f(p.y + (uy + ux) * t)}`, 0.25, undefined);
        let deg = -ang * 180 / Math.PI; if (deg > 90) deg -= 180; if (deg <= -90) deg += 180;
        const size = Math.max(1.8, Math.min(7, dim.textHeight / n)), label = formatDimension(len, dim);
        const r = deg * Math.PI / 180, w = label.length * size * 0.55;
        // centred above the line: half the label back along it, one gap up off it (paper y down)
        texts.push({ x: (a.x + b.x) / 2 - Math.cos(r) * w / 2 - Math.sin(r) * 1, y: (a.y + b.y) / 2 + Math.sin(r) * w / 2 - Math.cos(r) * 1, size, rotation: deg, text: label, color });
      }
    } else {
      push("M" + pts.map(p => f(p.x) + " " + f(p.y)).join("L") + (s.type === "poly" ? "Z" : ""));
    }
  }
  return { strokes, texts };
}

// ------------------------------------------------------------------------------------------------ PDF
const MM = 72 / 25.4;
const hasArabic = (t: string) => /[\u0600-\u06ff\u0750-\u077f\ufb50-\ufdff\ufe70-\ufeff]/.test(t);
type Fonts = { regular: Uint8Array; bold: Uint8Array };

/** One-sheet PDF (legacy single sheet): the whole drawing in one viewport. */
export async function buildCadSheetPdf(shapes: CadExportShape[], styles: CadExportStyles, sheet: CadSheet, fonts?: Fonts): Promise<Uint8Array> {
  return buildCadLayoutPdf(shapes, styles, layoutSheets({ sheet }), fonts);
}

/** Vector PDF, one page per layout sheet: frame, title block, every viewport clipped to its box at its true 1:N scale. */
export async function buildCadLayoutPdf(shapes: CadExportShape[], styles: CadExportStyles, sheets: CadLayoutSheet[], fonts?: Fonts): Promise<Uint8Array> {
  const lib = await import("pdf-lib");
  const { PDFDocument, StandardFonts, rgb, degrees, pushGraphicsState, popGraphicsState, rectangle, clip, endPath } = lib;
  const pdf = await PDFDocument.create();
  pdf.setTitle(sheets[0]?.title || "BLORA CAD drawing"); pdf.setCreator("BLORA CAD"); pdf.setProducer("BLORA CAD");
  const latin = await pdf.embedFont(StandardFonts.Helvetica), latinBold = await pdf.embedFont(StandardFonts.HelveticaBold);
  let arabic: PDFFont | undefined, arabicBold: PDFFont | undefined;
  if (fonts) {
    const fontkit = (await import("@pdf-lib/fontkit")).default;
    pdf.registerFontkit(fontkit);
    [arabic, arabicBold] = await Promise.all([pdf.embedFont(fonts.regular, { subset: true }), pdf.embedFont(fonts.bold, { subset: true })]);
  }
  const hex = (h: string) => { const v = parseInt(h.slice(1), 16); return rgb((v >> 16 & 255) / 255, (v >> 8 & 255) / 255, (v & 255) / 255); };
  const black = rgb(0, 0, 0), grey = rgb(0.35, 0.35, 0.35);
  const latinSafe = (v: string) => v.replace(/[^\x20-\x7e\u00b0\u00b1\u00b2\u00b3\u00b5\u00b7\u00d7\u00d8\u00f8]/g, "?");

  sheets.slice(0, MAX_SHEETS).forEach((sheet, sheetIndex) => {
    const geo = sheetGeometry(sheet);
    const page = pdf.addPage([geo.width * MM, geo.height * MM]);
    // paper-mm path (y down) → PDF: translate to the top-left corner and scale by MM; widths and dashes scale with it
    const path = (d: string, width: number, color = black, dash?: number[], fill?: ReturnType<typeof rgb>) => page.drawSvgPath(d, { x: 0, y: geo.height * MM, scale: MM, borderWidth: width, borderColor: color, borderDashArray: dash, borderLineCap: dash ? 1 : 0, ...(fill ? { color: fill } : {}) });
    // Mixed Arabic/Latin: fontkit shapes each Arabic run (GSUB); runs are laid out right to left (pdfVisualRuns).
    const text = (t: string, x: number, y: number, size: number, opts: { bold?: boolean; rotation?: number; color?: ReturnType<typeof rgb>; align?: "left" | "right" | "center" } = {}) => {
      if (!t) return;
      const pt = size * MM;
      const runs = (arabic ? pdfVisualRuns(t) : [t]).map(run => {
        const isAr = Boolean(arabic) && hasArabic(run);
        const font = isAr ? (opts.bold ? arabicBold! : arabic!) : (opts.bold ? latinBold : latin);
        const value = isAr ? run : latinSafe(run);
        return { font, value, w: font.widthOfTextAtSize(value, pt) / MM };
      });
      const total = runs.reduce((sum, r) => sum + r.w, 0);
      const r = (opts.rotation ?? 0) * Math.PI / 180;
      let dx = opts.align === "right" ? -total : opts.align === "center" ? -total / 2 : 0;
      for (const run of runs) {
        page.drawText(run.value, { x: (x + Math.cos(r) * dx) * MM, y: (geo.height - y + Math.sin(r) * dx) * MM, size: pt, font: run.font, color: opts.color ?? black, rotate: degrees(opts.rotation ?? 0) });
        dx += run.w;
      }
    };
    // viewports, each clipped to its own box
    let firstScale = 0;
    for (const raw of sheet.viewports.slice(0, MAX_VIEWPORTS)) {
      const vp = clampViewport(raw, sheet), plan = planViewport(shapes, vp);
      if (!firstScale) firstScale = plan.scale;
      page.pushOperators(pushGraphicsState(), rectangle(vp.x * MM, (geo.height - vp.y - vp.h) * MM, vp.w * MM, vp.h * MM), clip(), endPath());
      const { strokes, texts } = sheetPrimitives(plan.visible, styles, sheet, plan);
      for (const s of strokes) path(s.d, s.width, hex(s.color), s.dash);
      for (const t of texts) text(t.text, t.x, t.y, t.size, { rotation: t.rotation, color: hex(t.color) });
      page.pushOperators(popGraphicsState());
      if (vp.title) {
        text(vp.title, vp.x + vp.w / 2, vp.y + vp.h + 4.2, 3.2, { align: "center", bold: true });
        text(scaleLabel(plan.scale), vp.x + vp.w / 2, vp.y + vp.h + 7.6, 2.4, { align: "center", color: grey });
      }
    }
    // frame, title block
    const { frame: fr, titleBlock: tb } = geo;
    path(`M${fr.x} ${fr.y}h${fr.w}v${fr.h}h${-fr.w}Z`, 0.7);
    for (const c of titleBlockCells(sheet, sheetScaleText(shapes, sheet), tb, (sheetIndex + 1) + "/" + sheets.length)) {
      path(`M${f(c.box.x)} ${f(c.box.y)}h${f(c.box.w)}v${f(c.box.h)}h${f(-c.box.w)}Z`, c.big ? 0.5 : 0.25);
      text(c.label, c.box.x + c.box.w - 1.2, c.box.y + 2.6, 1.9, { align: "right", color: grey });
      text(c.value, c.box.x + c.box.w - 1.5, c.box.y + c.box.h - (c.big ? 2.6 : 1.4), c.big ? 4.2 : 2.8, { align: "right", bold: c.big });
    }
    path(`M${tb.x} ${tb.y}h${tb.w}v${tb.h}h${-tb.w}Z`, 0.7);
    // scale bar of the first viewport
    if (!firstScale) return;
    const nice = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000];
    const step = nice.find(v => v / firstScale >= 8) ?? nice[nice.length - 1], seg = step / firstScale, bx = fr.x + 6, by = fr.y + fr.h - 8;
    if (seg * 4 < tb.x - bx - 6) {
      for (let i = 0; i < 4; i++) {
        const d = `M${f(bx + i * seg)} ${f(by - 1.5)}h${f(seg)}v1.5h${f(-seg)}Z`;
        path(d, 0.2, black, undefined, i % 2 === 0 ? black : undefined);
        text(String(i * step), bx + i * seg, by + 3.2, 2, { align: "center" });
      }
      text(String(4 * step) + " mm", bx + 4 * seg, by + 3.2, 2, { align: "center" });
      text(scaleLabel(firstScale), bx, by - 3, 2.5, { bold: true });
    }
  });
  return pdf.save();
}

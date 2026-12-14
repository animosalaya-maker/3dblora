import { PDFDocument, rgb } from "pdf-lib";
import { drawPdfText, embedArabicPdfFonts } from "./pdf-fonts";
import type { CutPart, MaterialRequirement, CutListResult } from "./cutlist";
import { buildCadDrawingDxf, type CadExportShape } from "./cad-drawing-export";

export type CabinetSheetOptions = {
  sheetWidthMm: number;
  sheetHeightMm: number;
  marginMm: number;
  gapMm: number;
  /** Allow 90-degree panel rotation when material grain/orientation permits. */
  allowRotation?: boolean;
};

export const defaultCabinetSheetOptions: CabinetSheetOptions = {
  sheetWidthMm: 2440,
  sheetHeightMm: 1220,
  marginMm: 10,
  gapMm: 4,
  allowRotation: false
};

export type PlacedCabinetPart = CutPart & {
  unitIndex: number;
  x: number;
  y: number;
  placedWidthMm?: number;
  placedHeightMm?: number;
  rotated?: boolean;
};

export type CabinetSheetLayout = {
  options: CabinetSheetOptions;
  sheets: Array<{ number: number; parts: PlacedCabinetPart[] }>;
  unplaced: Array<{ code: string; part: string; unitIndex: number; reason: string }>;
};

function validateSheetOptions(options: CabinetSheetOptions): void {
  if (!Number.isFinite(options.sheetWidthMm) || options.sheetWidthMm < 100 || options.sheetWidthMm > 10000 ||
      !Number.isFinite(options.sheetHeightMm) || options.sheetHeightMm < 100 || options.sheetHeightMm > 10000 ||
      !Number.isFinite(options.marginMm) || options.marginMm < 0 || options.marginMm > 100 ||
      !Number.isFinite(options.gapMm) || options.gapMm < 0 || options.gapMm > 50 ||
      (options.allowRotation !== undefined && typeof options.allowRotation !== "boolean")) {
    throw new RangeError("Invalid cabinet sheet layout settings.");
  }
  if (options.sheetWidthMm <= options.marginMm * 2 || options.sheetHeightMm <= options.marginMm * 2) {
    throw new RangeError("Sheet margins leave no usable area.");
  }
}

type FreeSheetRect = { x: number; y: number; width: number; height: number };

function splitFreeRectangles(freeRects: FreeSheetRect[], used: FreeSheetRect): FreeSheetRect[] {
  const next: FreeSheetRect[] = [];
  for (const free of freeRects) {
    const intersects = used.x < free.x + free.width && used.x + used.width > free.x &&
      used.y < free.y + free.height && used.y + used.height > free.y;
    if (!intersects) { next.push(free); continue; }
    if (used.x > free.x) next.push({ x: free.x, y: free.y, width: used.x - free.x, height: free.height });
    if (used.x + used.width < free.x + free.width) next.push({ x: used.x + used.width, y: free.y, width: free.x + free.width - (used.x + used.width), height: free.height });
    if (used.y > free.y) next.push({ x: free.x, y: free.y, width: free.width, height: used.y - free.y });
    if (used.y + used.height < free.y + free.height) next.push({ x: free.x, y: used.y + used.height, width: free.width, height: free.y + free.height - (used.y + used.height) });
  }
  const valid = next.filter(rect => rect.width > 0 && rect.height > 0);
  return valid.filter((rect, index) => !valid.some((other, otherIndex) =>
    index !== otherIndex && rect.x >= other.x && rect.y >= other.y &&
    rect.x + rect.width <= other.x + other.width && rect.y + rect.height <= other.y + other.height
  ));
}

/** MaxRects-style best-short-side-fit layout. The kerf gap is reserved between parts. */
function buildRotatableSheetLayout(parts: CutPart[], options: CabinetSheetOptions): CabinetSheetLayout {
  const usableWidth = options.sheetWidthMm - options.marginMm * 2;
  const usableHeight = options.sheetHeightMm - options.marginMm * 2;
  const items = parts.flatMap((part, partIndex) => Array.from({ length: part.quantity }, (_, index) => ({
    part, partIndex, unitIndex: index + 1
  }))).sort((a, b) => {
    const areaA = a.part.lengthMm * a.part.widthMm;
    const areaB = b.part.lengthMm * b.part.widthMm;
    return areaB - areaA || Math.max(b.part.lengthMm, b.part.widthMm) - Math.max(a.part.lengthMm, a.part.widthMm) || a.partIndex - b.partIndex;
  });
  const sheets: CabinetSheetLayout["sheets"] = [];
  const unplaced: CabinetSheetLayout["unplaced"] = [];
  let freeRects: FreeSheetRect[] = [{ x: options.marginMm, y: options.marginMm, width: usableWidth, height: usableHeight }];
  let current = { number: 1, parts: [] as PlacedCabinetPart[] };
  const finishSheet = () => {
    if (current.parts.length) sheets.push(current);
    current = { number: current.number + 1, parts: [] };
    freeRects = [{ x: options.marginMm, y: options.marginMm, width: usableWidth, height: usableHeight }];
  };

  for (const item of items) {
    const orientations = options.allowRotation
      ? [{ width: item.part.lengthMm, height: item.part.widthMm, rotated: false }, { width: item.part.widthMm, height: item.part.lengthMm, rotated: true }]
      : [{ width: item.part.lengthMm, height: item.part.widthMm, rotated: false }];
    type Placement = { x: number; y: number; width: number; height: number; rotated: boolean; short: number; long: number };
    const findBest = (): Placement | null => {
      let candidate: Placement | null = null;
      const sheetRight = options.sheetWidthMm - options.marginMm;
      const sheetBottom = options.sheetHeightMm - options.marginMm;
      for (const free of freeRects) for (const orientation of orientations) {
        // A clearance gap is needed beside another part, but not between a part and the sheet edge.
        const reachesRightEdge = free.x + free.width >= sheetRight - 1e-9;
        const reachesBottomEdge = free.y + free.height >= sheetBottom - 1e-9;
        const reservedGapX = reachesRightEdge ? 0 : options.gapMm;
        const reservedGapY = reachesBottomEdge ? 0 : options.gapMm;
        const packedWidth = orientation.width + reservedGapX;
        const packedHeight = orientation.height + reservedGapY;
        if (packedWidth > free.width + 1e-9 || packedHeight > free.height + 1e-9) continue;
        const leftoverWidth = free.width - packedWidth;
        const leftoverHeight = free.height - packedHeight;
        const short = Math.min(leftoverWidth, leftoverHeight);
        const long = Math.max(leftoverWidth, leftoverHeight);
        if (!candidate || short < candidate.short || (short === candidate.short && long < candidate.long) ||
          (short === candidate.short && long === candidate.long && (free.y < candidate.y || (free.y === candidate.y && free.x < candidate.x)))) {
          candidate = { x: free.x, y: free.y, width: orientation.width, height: orientation.height, rotated: orientation.rotated, short, long };
        }
      }
      return candidate;
    };
    let placement = findBest();
    if (!placement && current.parts.length) {
      finishSheet();
      placement = findBest();
    }
    if (!placement) {
      unplaced.push({ code: item.part.part, part: item.part.part, unitIndex: item.unitIndex, reason: "Part exceeds usable sheet dimensions in every allowed orientation." });
      continue;
    }
    current.parts.push({
      ...item.part, unitIndex: item.unitIndex, x: placement.x, y: placement.y,
      placedWidthMm: placement.width, placedHeightMm: placement.height, rotated: placement.rotated
    });
    // Reserve clearance only inside the usable sheet; the outer margin is not a part-to-part gap.
    freeRects = splitFreeRectangles(freeRects, {
      x: placement.x, y: placement.y,
      width: Math.min(placement.width + options.gapMm, options.sheetWidthMm - options.marginMm - placement.x),
      height: Math.min(placement.height + options.gapMm, options.sheetHeightMm - options.marginMm - placement.y)
    });
  }
  if (current.parts.length) sheets.push(current);
  return { options, sheets, unplaced };
}

/**
 * Conservative row-based placement remains the default to preserve grain direction.
 * Opt-in rotation uses a MaxRects best-short-side-fit heuristic; neither mode creates CNC toolpaths.
 */
export function buildCabinetSheetLayout(
  parts: CutPart[],
  options: CabinetSheetOptions = defaultCabinetSheetOptions
): CabinetSheetLayout {
  validateSheetOptions(options);
  if (options.allowRotation) return buildRotatableSheetLayout(parts, options);
  const sheets: CabinetSheetLayout["sheets"] = [];
  const unplaced: CabinetSheetLayout["unplaced"] = [];
  const usableWidth = options.sheetWidthMm - options.marginMm * 2;
  const usableHeight = options.sheetHeightMm - options.marginMm * 2;
  let current = { number: 1, parts: [] as PlacedCabinetPart[] };
  let x = options.marginMm;
  let y = options.marginMm;
  let rowHeight = 0;

  const finishSheet = () => {
    if (current.parts.length) sheets.push(current);
    current = { number: current.number + 1, parts: [] };
    x = options.marginMm;
    y = options.marginMm;
    rowHeight = 0;
  };

  for (const part of parts) {
    for (let unitIndex = 1; unitIndex <= part.quantity; unitIndex++) {
      const width = part.lengthMm;
      const height = part.widthMm;
      if (width > usableWidth || height > usableHeight) {
        unplaced.push({
          code: part.part,
          part: part.part,
          unitIndex,
          reason: "Part exceeds usable sheet dimensions without rotation."
        });
        continue;
      }

      if (x + width > options.sheetWidthMm - options.marginMm) {
        x = options.marginMm;
        y += rowHeight + options.gapMm;
        rowHeight = 0;
      }
      if (y + height > options.sheetHeightMm - options.marginMm) {
        finishSheet();
      }
      if (x + width > options.sheetWidthMm - options.marginMm ||
          y + height > options.sheetHeightMm - options.marginMm) {
        unplaced.push({
          code: part.part,
          part: part.part,
          unitIndex,
          reason: "Part could not be placed on the configured sheet."
        });
        continue;
      }

      current.parts.push({ ...part, unitIndex, x, y, placedWidthMm: width, placedHeightMm: height, rotated: false });
      x += width + options.gapMm;
      rowHeight = Math.max(rowHeight, height);
    }
  }
  if (current.parts.length) sheets.push(current);
  return { options, sheets, unplaced };
}

const safeLabel = (value: string, max = 160) =>
  value.replace(/[\u0000-\u001F\u007F]/g, " ").slice(0, max);

const dxfSafeLabel = (value: string, max = 160) => {
  let output = "";
  for (const character of value.replace(/[\r\n]+/g, " ")) {
    const codePoint = character.codePointAt(0) ?? 0x20;
    let encoded: string;
    if (codePoint < 0x20 || codePoint === 0x7f) encoded = " ";
    else if (codePoint >= 0x20 && codePoint <= 0x7e && codePoint !== 0x5c) encoded = character;
    else if (codePoint === 0x5c) encoded = "\\\\";
    else if (codePoint <= 0xffff) encoded = "\\U+" + codePoint.toString(16).toUpperCase().padStart(4, "0");
    else {
      const scalar = codePoint - 0x10000;
      const high = 0xd800 + (scalar >> 10);
      const low = 0xdc00 + (scalar & 0x3ff);
      encoded = "\\U+" + high.toString(16).toUpperCase().padStart(4, "0") +
        "\\U+" + low.toString(16).toUpperCase().padStart(4, "0");
    }
    if (output.length + encoded.length > max) break;
    output += encoded;
  }
  return output;
};

function textEntity(x: number, y: number, value: string): string[] {
  return ["0", "TEXT", "8", "0", "10", String(x), "20", String(-y), "30", "0", "40", "8", "1", dxfSafeLabel(value)];
}

export function buildCabinetSheetDxf(
  parts: CutPart[],
  options: CabinetSheetOptions = defaultCabinetSheetOptions
): string {
  const layout = buildCabinetSheetLayout(parts, options);
  const shapes: CadExportShape[] = [];
  const annotations: string[][] = [];
  const sheetGap = 100;

  layout.sheets.forEach((sheet, sheetIndex) => {
    const offsetY = sheetIndex * (options.sheetHeightMm + sheetGap);
    shapes.push({
      id: shapes.length + 1,
      type: "rect",
      layer: "SHEET",
      points: [{ x: 0, y: offsetY }, { x: options.sheetWidthMm, y: offsetY + options.sheetHeightMm }]
    });
    annotations.push(textEntity(options.marginMm, offsetY + options.marginMm + 16,
      "SHEET " + sheet.number + " - " + options.sheetWidthMm + "x" + options.sheetHeightMm + " MM"));
    sheet.parts.forEach((part) => {
      const top = offsetY + part.y;
      shapes.push({
        id: shapes.length + 1,
        type: "rect",
        layer: "CUT_OUTER",
        points: [{ x: part.x, y: top }, { x: part.x + (part.placedWidthMm ?? part.lengthMm), y: top + (part.placedHeightMm ?? part.widthMm) }]
      });
      const placedWidth = part.placedWidthMm ?? part.lengthMm;
      const placedHeight = part.placedHeightMm ?? part.widthMm;
      annotations.push(textEntity(part.x + 3, top + Math.min(placedHeight - 3, 12),
        part.part + " #" + part.unitIndex + " " + placedWidth + "x" + placedHeight + " MM" + (part.rotated ? " ROTATED" : "") + " THK " + part.thicknessMm + " MM"));
    });
  });

  layout.unplaced.forEach((item, index) => {
    annotations.push(textEntity(0, -30 - index * 12, "UNPLACED " + item.part + " #" + item.unitIndex + " - " + item.reason));
  });
  annotations.push(textEntity(0, -12,
    options.allowRotation ? "BELORA CABINET CUT LAYOUT - MAXRECTS HEURISTIC WITH ROTATION - NO CNC TOOLPATH" : "BELORA CABINET CUT LAYOUT - ROW PLACEMENT ONLY - NO ROTATION OR CNC TOOLPATH"));
  annotations.push(textEntity(0, -24,
    "GAP " + options.gapMm + " MM - MARGIN " + options.marginMm + " MM - VERIFY KERF, GRAIN AND STOCK"));

  const dxf = buildCadDrawingDxf(shapes);
  const end = "0\r\nENDSEC\r\n0\r\nEOF\r\n";
  const index = dxf.lastIndexOf(end);
  if (index < 0) throw new Error("Unable to assemble cabinet sheet DXF.");
  return dxf.slice(0, index) + annotations.flat().join("\r\n") + "\r\n" + dxf.slice(index);
}

export async function buildCabinetManufacturingPdf(
  projectName: string,
  result: CutListResult,
  materials: MaterialRequirement[],
  options: CabinetSheetOptions = defaultCabinetSheetOptions
): Promise<Uint8Array> {
  const layout = buildCabinetSheetLayout(result.parts, options);
  const pdf = await PDFDocument.create();
  pdf.setTitle("BELORA Cabinet Manufacturing - " + safeLabel(projectName));
  pdf.setSubject("Preliminary cabinet cut list, material requirements and sheet layout");
  pdf.setCreator("BELORA");
  const { regular, bold } = await embedArabicPdfFonts(pdf);
  const ink = rgb(0.12, 0.13, 0.12);
  const muted = rgb(0.38, 0.39, 0.36);
  const gold = rgb(0.72, 0.58, 0.32);
  const paper = rgb(0.98, 0.975, 0.95);
  const addHeader = (page: ReturnType<typeof pdf.addPage>, title: string) => {
    page.drawRectangle({ x: 0, y: 0, width: 842, height: 595, color: paper });
    drawPdfText(page, "BELORA", { x: 36, y: 552, size: 20, font: bold, color: gold });
    drawPdfText(page, title, { x: 36, y: 528, size: 9, font: bold, color: muted });
    drawPdfText(page, safeLabel(projectName) || "Cabinet project", { x: 36, y: 500, size: 14, font: bold, color: ink });
  };

  let page = pdf.addPage([842, 595]);
  addHeader(page, "CABINET MANUFACTURING SUMMARY");
  drawPdfText(page, "UNITS: MM | SHEET: " + options.sheetWidthMm + " x " + options.sheetHeightMm +
    " | MARGIN: " + options.marginMm + " | GAP: " + options.gapMm, { x: 36, y: 470, size: 8, font: regular, color: muted });
  drawPdfText(page, "CUT PART TYPES: " + result.parts.length, { x: 36, y: 438, size: 10, font: bold, color: ink });
  drawPdfText(page, "TOTAL PANELS: " + result.parts.reduce((sum, part) => sum + part.quantity, 0), { x: 36, y: 418, size: 10, font: bold, color: ink });
  drawPdfText(page, (options.allowRotation ? "SHEETS REQUIRED (MAXRECTS ROTATION): " : "SHEETS REQUIRED (ROW LAYOUT): ") + layout.sheets.length, { x: 36, y: 398, size: 10, font: bold, color: ink });
  drawPdfText(page, "UNPLACED UNITS: " + layout.unplaced.length, { x: 36, y: 378, size: 10, font: bold, color: layout.unplaced.length ? gold : ink });
  drawPdfText(page, "ASSUMPTIONS", { x: 36, y: 342, size: 9, font: bold, color: gold });
  result.assumptions.slice(0, 6).forEach((item, index) => {
    drawPdfText(page, "- " + safeLabel(item, 170), { x: 42, y: 322 - index * 17, size: 7, font: regular, color: ink });
  });
  drawPdfText(page, "MANUFACTURING WARNINGS", { x: 36, y: 205, size: 9, font: bold, color: gold });
  result.warnings.slice(0, 7).forEach((item, index) => {
    drawPdfText(page, "- " + safeLabel(item, 170), { x: 42, y: 185 - index * 16, size: 7, font: regular, color: muted });
  });
  const additionalNotes = [
    ...result.assumptions.slice(6).map(item => ({ kind: "ASSUMPTION", item })),
    ...result.warnings.slice(7).map(item => ({ kind: "WARNING", item }))
  ];
  const notesPerPage = 28;
  for (let offset = 0; offset < additionalNotes.length; offset += notesPerPage) {
    page = pdf.addPage([842, 595]);
    addHeader(page, "ADDITIONAL ASSUMPTIONS AND WARNINGS - PAGE " + (Math.floor(offset / notesPerPage) + 1));
    additionalNotes.slice(offset, offset + notesPerPage).forEach((note, index) => {
      const y = 468 - index * 15;
      drawPdfText(page, note.kind, { x: 36, y, size: 7, font: bold, color: note.kind === "WARNING" ? gold : muted });
      drawPdfText(page, safeLabel(note.item, 170), { x: 130, y, size: 7, font: regular, color: ink });
    });
  }
  drawPdfText(page, options.allowRotation ? "MAXRECTS ROTATION HEURISTIC ONLY; NOT AN OPTIMIZED CNC TOOLPATH." : "LAYOUT IS A SIMPLE ROW PLACEMENT, NOT OPTIMIZED NESTING OR A CNC TOOLPATH.", { x: 36, y: 40, size: 7, font: bold, color: muted });

  const rowsPerPage = 24;
  for (let offset = 0; offset < result.parts.length; offset += rowsPerPage) {
    page = pdf.addPage([842, 595]);
    addHeader(page, "CUT LIST - PAGE " + (Math.floor(offset / rowsPerPage) + 1));
    const headings = ["PART", "QTY", "LENGTH", "WIDTH", "THICKNESS", "MATERIAL", "EDGE BANDING"];
    const xs = [36, 300, 350, 410, 470, 540, 690];
    headings.forEach((heading, index) => drawPdfText(page, heading, { x: xs[index], y: 468, size: 7, font: bold, color: gold }));
    result.parts.slice(offset, offset + rowsPerPage).forEach((part, index) => {
      const y = 448 - index * 15;
      const values = [part.part, String(part.quantity), String(part.lengthMm), String(part.widthMm), String(part.thicknessMm), part.material, part.edgeBanding];
      values.forEach((value, col) => drawPdfText(page, safeLabel(value, col === 0 ? 36 : 22), { x: xs[col], y, size: 7, font: regular, color: ink }));
    });
  }

  for (let offset = 0; offset < materials.length; offset += rowsPerPage) {
    page = pdf.addPage([842, 595]);
    addHeader(page, "MATERIALS AND HARDWARE - PAGE " + (Math.floor(offset / rowsPerPage) + 1));
    const headings = ["CODE", "ITEM", "QTY", "UNIT", "BASIS", "SPECIFICATION"];
    const xs = [36, 150, 370, 425, 490, 570];
    headings.forEach((heading, index) => drawPdfText(page, heading, { x: xs[index], y: 468, size: 7, font: bold, color: gold }));
    materials.slice(offset, offset + rowsPerPage).forEach((item, index) => {
      const y = 448 - index * 15;
      const values = [item.code, item.item, String(item.quantity), item.unit, item.basis, item.specification];
      values.forEach((value, col) => drawPdfText(page, safeLabel(value, col === 5 ? 38 : 28), { x: xs[col], y, size: 7, font: regular, color: ink }));
    });
  }

  layout.sheets.forEach((sheet) => {
    page = pdf.addPage([842, 595]);
    addHeader(page, "SHEET LAYOUT - SHEET " + sheet.number);
    const diagramX = 48;
    const diagramY = 130;
    const diagramWidth = 746;
    const diagramHeight = 320;
    const scale = Math.min(diagramWidth / options.sheetWidthMm, diagramHeight / options.sheetHeightMm);
    const width = options.sheetWidthMm * scale;
    const height = options.sheetHeightMm * scale;
    const originX = diagramX + (diagramWidth - width) / 2;
    const originY = diagramY + (diagramHeight - height) / 2;
    page.drawRectangle({ x: originX, y: originY, width, height, borderColor: gold, borderWidth: 1.2 });
    sheet.parts.forEach((part) => {
      const x = originX + part.x * scale;
      const placedWidth = part.placedWidthMm ?? part.lengthMm;
      const placedHeight = part.placedHeightMm ?? part.widthMm;
      const y = originY + height - (part.y + placedHeight) * scale;
      page.drawRectangle({ x, y, width: placedWidth * scale, height: placedHeight * scale, borderColor: ink, borderWidth: 0.8 });
      if (placedWidth * scale > 35 && placedHeight * scale > 12) {
        drawPdfText(page, safeLabel(part.part + " #" + part.unitIndex + (part.rotated ? " R" : ""), 28), { x: x + 2, y: y + Math.max(2, placedHeight * scale / 2 - 3), size: 6, font: regular, color: ink, maxWidth: Math.max(20, placedWidth * scale - 4) });
      }
    });
    drawPdfText(page, options.allowRotation ? "MAXRECTS HEURISTIC WITH ROTATION - NOT A CNC TOOLPATH." : "ROW LAYOUT ONLY - NO ROTATION OR CNC TOOLPATH.", { x: 36, y: 40, size: 7, font: bold, color: muted });
  });

  const unplacedRowsPerPage = 28;
  for (let offset = 0; offset < layout.unplaced.length; offset += unplacedRowsPerPage) {
    page = pdf.addPage([842, 595]);
    addHeader(page, "UNPLACED PARTS - REVIEW REQUIRED - PAGE " + (Math.floor(offset / unplacedRowsPerPage) + 1));
    layout.unplaced.slice(offset, offset + unplacedRowsPerPage).forEach((item, index) => {
      drawPdfText(page, safeLabel(item.part + " #" + item.unitIndex + " - " + item.reason, 110), { x: 36, y: 468 - index * 14, size: 7, font: regular, color: ink });
    });
  }
  return pdf.save();
}

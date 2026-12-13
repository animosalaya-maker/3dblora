import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import type { CutPart, MaterialRequirement, CutListResult } from "./cutlist";
import { buildCadDrawingDxf, type CadExportShape } from "./cad-drawing-export";

export type CabinetSheetOptions = {
  sheetWidthMm: number;
  sheetHeightMm: number;
  marginMm: number;
  gapMm: number;
};

export const defaultCabinetSheetOptions: CabinetSheetOptions = {
  sheetWidthMm: 2440,
  sheetHeightMm: 1220,
  marginMm: 10,
  gapMm: 4
};

export type PlacedCabinetPart = CutPart & {
  unitIndex: number;
  x: number;
  y: number;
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
      !Number.isFinite(options.gapMm) || options.gapMm < 0 || options.gapMm > 50) {
    throw new RangeError("Invalid cabinet sheet layout settings.");
  }
  if (options.sheetWidthMm <= options.marginMm * 2 || options.sheetHeightMm <= options.marginMm * 2) {
    throw new RangeError("Sheet margins leave no usable area.");
  }
}

/**
 * Conservative row-based sheet placement. Parts are not rotated, preserving the
 * modeled length/width orientation and avoiding assumptions about wood grain.
 * This is a layout aid, not an optimized nesting or CNC toolpath.
 */
export function buildCabinetSheetLayout(
  parts: CutPart[],
  options: CabinetSheetOptions = defaultCabinetSheetOptions
): CabinetSheetLayout {
  validateSheetOptions(options);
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

      current.parts.push({ ...part, unitIndex, x, y });
      x += width + options.gapMm;
      rowHeight = Math.max(rowHeight, height);
    }
  }
  if (current.parts.length) sheets.push(current);
  return { options, sheets, unplaced };
}

const safeLabel = (value: string, max = 72) =>
  value.replace(/[^\x20-\x7E]/g, " ").replace(/[\r\n]+/g, " ").slice(0, max);

function textEntity(x: number, y: number, value: string): string[] {
  return ["0", "TEXT", "8", "ANNOTATIONS", "10", String(x), "20", String(-y), "30", "0", "40", "8", "1", safeLabel(value)];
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
        points: [{ x: part.x, y: top }, { x: part.x + part.lengthMm, y: top + part.widthMm }]
      });
      annotations.push(textEntity(part.x + 3, top + Math.min(part.widthMm - 3, 12),
        part.part + " #" + part.unitIndex + " " + part.lengthMm + "x" + part.widthMm + "x" + part.thicknessMm + " MM"));
    });
  });

  layout.unplaced.forEach((item, index) => {
    annotations.push(textEntity(0, -30 - index * 12, "UNPLACED " + item.part + " #" + item.unitIndex + " - " + item.reason));
  });
  annotations.push(textEntity(0, -12,
    "BELORA CABINET CUT LAYOUT - ROW PLACEMENT ONLY - NO ROTATION OR CNC TOOLPATH"));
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
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const ink = rgb(0.12, 0.13, 0.12);
  const muted = rgb(0.38, 0.39, 0.36);
  const gold = rgb(0.72, 0.58, 0.32);
  const paper = rgb(0.98, 0.975, 0.95);
  const addHeader = (page: ReturnType<typeof pdf.addPage>, title: string) => {
    page.drawRectangle({ x: 0, y: 0, width: 842, height: 595, color: paper });
    page.drawText("BELORA", { x: 36, y: 552, size: 20, font: bold, color: gold });
    page.drawText(title, { x: 36, y: 528, size: 9, font: bold, color: muted });
    page.drawText(safeLabel(projectName) || "Cabinet project", { x: 36, y: 500, size: 14, font: bold, color: ink });
  };

  let page = pdf.addPage([842, 595]);
  addHeader(page, "CABINET MANUFACTURING SUMMARY");
  page.drawText("UNITS: MM | SHEET: " + options.sheetWidthMm + " x " + options.sheetHeightMm +
    " | MARGIN: " + options.marginMm + " | GAP: " + options.gapMm, { x: 36, y: 470, size: 8, font: regular, color: muted });
  page.drawText("CUT PART TYPES: " + result.parts.length, { x: 36, y: 438, size: 10, font: bold, color: ink });
  page.drawText("TOTAL PANELS: " + result.parts.reduce((sum, part) => sum + part.quantity, 0), { x: 36, y: 418, size: 10, font: bold, color: ink });
  page.drawText("SHEETS REQUIRED (ROW LAYOUT): " + layout.sheets.length, { x: 36, y: 398, size: 10, font: bold, color: ink });
  page.drawText("UNPLACED UNITS: " + layout.unplaced.length, { x: 36, y: 378, size: 10, font: bold, color: layout.unplaced.length ? gold : ink });
  page.drawText("ASSUMPTIONS", { x: 36, y: 342, size: 9, font: bold, color: gold });
  result.assumptions.slice(0, 6).forEach((item, index) => {
    page.drawText("- " + safeLabel(item, 118), { x: 42, y: 322 - index * 17, size: 7, font: regular, color: ink });
  });
  page.drawText("MANUFACTURING WARNINGS", { x: 36, y: 205, size: 9, font: bold, color: gold });
  result.warnings.slice(0, 7).forEach((item, index) => {
    page.drawText("- " + safeLabel(item, 118), { x: 42, y: 185 - index * 16, size: 7, font: regular, color: muted });
  });
  page.drawText("LAYOUT IS A SIMPLE ROW PLACEMENT, NOT OPTIMIZED NESTING OR A CNC TOOLPATH.", { x: 36, y: 40, size: 7, font: bold, color: muted });

  const rowsPerPage = 24;
  for (let offset = 0; offset < result.parts.length; offset += rowsPerPage) {
    page = pdf.addPage([842, 595]);
    addHeader(page, "CUT LIST - PAGE " + (Math.floor(offset / rowsPerPage) + 1));
    const headings = ["PART", "QTY", "LENGTH", "WIDTH", "THICKNESS", "MATERIAL", "EDGE BANDING"];
    const xs = [36, 300, 350, 410, 470, 540, 690];
    headings.forEach((heading, index) => page.drawText(heading, { x: xs[index], y: 468, size: 7, font: bold, color: gold }));
    result.parts.slice(offset, offset + rowsPerPage).forEach((part, index) => {
      const y = 448 - index * 15;
      const values = [part.part, String(part.quantity), String(part.lengthMm), String(part.widthMm), String(part.thicknessMm), part.material, part.edgeBanding];
      values.forEach((value, col) => page.drawText(safeLabel(value, col === 0 ? 36 : 22), { x: xs[col], y, size: 7, font: regular, color: ink }));
    });
  }

  for (let offset = 0; offset < materials.length; offset += rowsPerPage) {
    page = pdf.addPage([842, 595]);
    addHeader(page, "MATERIALS AND HARDWARE - PAGE " + (Math.floor(offset / rowsPerPage) + 1));
    const headings = ["CODE", "ITEM", "QTY", "UNIT", "BASIS", "SPECIFICATION"];
    const xs = [36, 150, 370, 425, 490, 570];
    headings.forEach((heading, index) => page.drawText(heading, { x: xs[index], y: 468, size: 7, font: bold, color: gold }));
    materials.slice(offset, offset + rowsPerPage).forEach((item, index) => {
      const y = 448 - index * 15;
      const values = [item.code, item.item, String(item.quantity), item.unit, item.basis, item.specification];
      values.forEach((value, col) => page.drawText(safeLabel(value, col === 5 ? 38 : 28), { x: xs[col], y, size: 7, font: regular, color: ink }));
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
      const y = originY + height - (part.y + part.widthMm) * scale;
      page.drawRectangle({ x, y, width: part.lengthMm * scale, height: part.widthMm * scale, borderColor: ink, borderWidth: 0.8 });
      if (part.lengthMm * scale > 35 && part.widthMm * scale > 12) {
        page.drawText(safeLabel(part.part + " #" + part.unitIndex, 28), { x: x + 2, y: y + Math.max(2, part.widthMm * scale / 2 - 3), size: 6, font: regular, color: ink, maxWidth: Math.max(20, part.lengthMm * scale - 4) });
      }
    });
    page.drawText("ROW LAYOUT ONLY - NO ROTATION, OPTIMIZATION OR CNC TOOLPATH.", { x: 36, y: 40, size: 7, font: bold, color: muted });
  });

  if (layout.unplaced.length) {
    page = pdf.addPage([842, 595]);
    addHeader(page, "UNPLACED PARTS - REVIEW REQUIRED");
    layout.unplaced.slice(0, 28).forEach((item, index) => {
      page.drawText(safeLabel(item.part + " #" + item.unitIndex + " - " + item.reason, 110), { x: 36, y: 468 - index * 14, size: 7, font: regular, color: ink });
    });
  }
  return pdf.save();
}

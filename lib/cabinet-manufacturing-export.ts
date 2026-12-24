import { PDFDocument, rgb } from "pdf-lib";
import { drawPdfText, embedArabicPdfFonts } from "./pdf-fonts";
import type { CutPart, MaterialRequirement, CutListResult } from "./cutlist";
import { type CadExportShape } from "./cad-drawing-export";
import { buildCadDrawingDxfFull } from "./cad-dxf-full";
import { cadTextPoints } from "./cad-text";

import { buildCabinetSheetLayout, defaultCabinetSheetOptions, type CabinetSheetOptions } from "./cabinet-sheet-layout";
export { buildCabinetSheetLayout, defaultCabinetSheetOptions } from "./cabinet-sheet-layout";
export type { CabinetSheetOptions, CabinetSheetLayout, PlacedCabinetPart } from "./cabinet-sheet-layout";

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

let annotationId = -1;
/** A note as a drawing text (y down, as the shapes); written into the DXF with the drawing. */
function textEntity(x: number, y: number, value: string): CadExportShape {
  return { id: annotationId--, type: "text", layer: "0", text: dxfSafeLabel(value) || "-", points: cadTextPoints({ x, y }, 8) };
}

export function buildCabinetSheetDxf(
  parts: CutPart[],
  options: CabinetSheetOptions = defaultCabinetSheetOptions
): string {
  const layout = buildCabinetSheetLayout(parts, options);
  const shapes: CadExportShape[] = [];
  const annotations: CadExportShape[] = [];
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
      "SHEET " + sheet.number + " - " + options.sheetWidthMm + "x" + options.sheetHeightMm + " MM - " + sheet.material + " - THK " + sheet.thicknessMm + " MM"));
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
    options.allowRotation ? "BLORA CAD CABINET CUT LAYOUT - MAXRECTS HEURISTIC WITH ROTATION - NO CNC TOOLPATH" : "BLORA CAD CABINET CUT LAYOUT - ROW PLACEMENT ONLY - NO ROTATION OR CNC TOOLPATH"));
  annotations.push(textEntity(0, -24,
    "GAP " + options.gapMm + " MM - MARGIN " + options.marginMm + " MM - VERIFY KERF, GRAIN AND STOCK"));

  // complete AutoCAD 2000 DXF (handles, subclass markers): the light writer is not accepted by strict readers
  return buildCadDrawingDxfFull([...shapes, ...annotations]);
}

export async function buildCabinetManufacturingPdf(
  projectName: string,
  result: CutListResult,
  materials: MaterialRequirement[],
  options: CabinetSheetOptions = defaultCabinetSheetOptions
): Promise<Uint8Array> {
  const layout = buildCabinetSheetLayout(result.parts, options);
  const pdf = await PDFDocument.create();
  pdf.setTitle("BLORA CAD Cabinet Manufacturing - " + safeLabel(projectName));
  pdf.setSubject("Preliminary cabinet cut list, material requirements and sheet layout");
  pdf.setCreator("BLORA CAD");
  const { regular, bold } = await embedArabicPdfFonts(pdf);
  const ink = rgb(0.12, 0.13, 0.12);
  const muted = rgb(0.38, 0.39, 0.36);
  const gold = rgb(0.72, 0.58, 0.32);
  const paper = rgb(0.98, 0.975, 0.95);
  const addHeader = (page: ReturnType<typeof pdf.addPage>, title: string) => {
    page.drawRectangle({ x: 0, y: 0, width: 842, height: 595, color: paper });
    drawPdfText(page, "BLORA CAD", { x: 36, y: 552, size: 20, font: bold, color: gold });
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
    addHeader(page, "SHEET LAYOUT - SHEET " + sheet.number + " - " + sheet.material + " - " + sheet.thicknessMm + " MM");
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

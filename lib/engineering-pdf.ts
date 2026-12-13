import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import type { EngineeringProjectModel } from "./engineering";
import { buildEngineeringPartsList } from "./engineering-parts";

const safeText = (value: string, max = 48) => value.replace(/[^\x20-\x7E]/g, "?").slice(0, max);

export async function buildEngineeringPdf(model: EngineeringProjectModel, projectName: string): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle("BELORA - " + safeText(projectName));
  pdf.setSubject("Preliminary engineering concept sheet");
  pdf.setCreator("BELORA");
  const page = pdf.addPage([842, 595]);
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const gold = rgb(0.72, 0.58, 0.32);
  const ink = rgb(0.12, 0.13, 0.12);
  const muted = rgb(0.38, 0.39, 0.36);
  const paper = rgb(0.98, 0.975, 0.95);
  page.drawRectangle({ x: 0, y: 0, width: 842, height: 595, color: paper });
  page.drawText("BELORA", { x: 40, y: 548, size: 22, font: bold, color: gold });
  page.drawText("ENGINEERING CONCEPT SHEET", { x: 40, y: 526, size: 9, font: bold, color: muted });
  page.drawText(safeText(projectName, 56) || "Engineering project", { x: 40, y: 493, size: 16, font: bold, color: ink });
  page.drawText("DISCIPLINE: " + model.kind.toUpperCase(), { x: 40, y: 472, size: 9, font: bold, color: muted });
  page.drawText("UNITS: " + model.units.toUpperCase() + "  |  SCHEMATIC ONLY", { x: 40, y: 456, size: 8, font: regular, color: muted });

  const { width, height, depth } = model.dimensions;
  const frontScale = Math.min(230 / width, 150 / height);
  const fw = width * frontScale, fh = height * frontScale;
  const fx = 48, fy = 245;
  page.drawText("FRONT ENVELOPE", { x: fx, y: fy + fh + 15, size: 9, font: bold, color: ink });
  page.drawRectangle({ x: fx, y: fy, width: fw, height: fh, borderColor: ink, borderWidth: 1.2 });
  page.drawText("W: " + width + " mm", { x: fx, y: fy - 15, size: 8, font: regular, color: muted });
  page.drawText("H: " + height + " mm", { x: fx, y: fy + fh + 2, size: 8, font: regular, color: muted });

  const sideScale = Math.min(100 / depth, 150 / height);
  const sw = depth * sideScale, sh = height * sideScale, sx = 335, sy = 245;
  page.drawText("SIDE ENVELOPE", { x: sx, y: sy + sh + 15, size: 9, font: bold, color: ink });
  page.drawRectangle({ x: sx, y: sy, width: sw, height: sh, borderColor: ink, borderWidth: 1.2 });
  page.drawText("D: " + depth + " mm", { x: sx, y: sy - 15, size: 8, font: regular, color: muted });

  const p = model.parameters;
  const details = model.kind === "wheelchair"
    ? ["REAR WHEEL DIA: " + (p.wheelDiameter ?? "N/A") + " mm", "SEAT WIDTH: " + (p.seatWidth ?? "N/A") + " mm", "CASTER DIA: " + (p.casterDiameter ?? "N/A") + " mm"]
    : model.kind === "electronics"
      ? ["BOARD THICKNESS: " + (p.boardThickness ?? "N/A") + " mm", "PCB LAYERS: " + (p.pcbLayers ?? "N/A"), "CONNECTORS: " + (p.connectorCount ?? "N/A")]
      : ["SHAFT DIA: " + (p.shaftDiameter ?? "N/A") + " mm", "FLANGE DIA: " + (p.flangeDiameter ?? "N/A") + " mm", "MOUNTING HOLES: " + (p.boltHoleCount ?? "N/A")];
  page.drawText("KEY PARAMETERS", { x: 500, y: 450, size: 9, font: bold, color: ink });
  details.forEach((line, i) => page.drawText(line, { x: 500, y: 431 - i * 15, size: 8, font: regular, color: muted }));

  page.drawText("CONCEPT PARTS LIST", { x: 500, y: 365, size: 9, font: bold, color: ink });
  const parts = buildEngineeringPartsList(model);
  const columns = [500, 585, 770];
  ["PART CODE", "QTY", "STATUS"].forEach((label, i) => page.drawText(label, { x: columns[i], y: 345, size: 7, font: bold, color: gold }));
  parts.forEach((part, i) => {
    const y = 327 - i * 16;
    page.drawText(safeText(part.code, 14), { x: columns[0], y, size: 7, font: regular, color: ink });
    page.drawText(typeof part.quantity === "number" ? String(part.quantity) : "N/A", { x: columns[1], y, size: 7, font: regular, color: ink });
    page.drawText("CONCEPT", { x: columns[2], y, size: 7, font: regular, color: muted });
  });

  page.drawLine({ start: { x: 40, y: 70 }, end: { x: 802, y: 70 }, thickness: 0.7, color: gold });
  page.drawText("PRELIMINARY CONCEPT ONLY - NOT CERTIFIED FOR MANUFACTURING, MEDICAL USE OR SAFETY-CRITICAL APPLICATIONS.", {
    x: 40, y: 52, size: 7, font: bold, color: muted
  });
  page.drawText("Verify loads, materials, tolerances, clearances, fasteners and applicable standards with a qualified engineer.", {
    x: 40, y: 37, size: 7, font: regular, color: muted
  });
  return pdf.save();
}

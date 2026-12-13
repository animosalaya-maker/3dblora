import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import type { EngineeringProjectModel } from "./engineering";
import {
  buildManufacturingAssemblySteps,
  buildManufacturingCutList,
  buildManufacturingSummary,
  type ManufacturingOptions,
  defaultManufacturingOptions
} from "./manufacturing";

const safeText = (value: string, max = 64) =>
  value.replace(/[^\\x20-\\x7E]/g, "?").slice(0, max);

export async function buildManufacturingPdf(
  model: EngineeringProjectModel,
  projectName: string,
  options: ManufacturingOptions = defaultManufacturingOptions
): Promise<Uint8Array> {
  const items = buildManufacturingCutList(model, options);
  const summary = buildManufacturingSummary(items, options);
  const steps = buildManufacturingAssemblySteps(items);
  const pdf = await PDFDocument.create();
  pdf.setTitle("BELORA Manufacturing - " + safeText(projectName));
  pdf.setSubject("Preliminary manufacturing cut list and material estimate");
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
    page.drawText(title, { x: 36, y: 529, size: 9, font: bold, color: muted });
    page.drawText(safeText(projectName) || "Engineering project", { x: 36, y: 502, size: 14, font: bold, color: ink });
  };
  const page = pdf.addPage([842, 595]);
  addHeader(page, "MANUFACTURING ESTIMATE AND CUT LIST");
  page.drawText("DISCIPLINE: " + model.kind.toUpperCase() + " | UNITS: MM | PRELIMINARY ONLY", { x: 36, y: 480, size: 8, font: regular, color: muted });
  const metrics = [
    ["MATERIAL", safeText(options.materialName, 28)],
    ["WASTE ALLOWANCE", options.wastePercent + "%"],
    ["CUT KERF", options.kerfMm + " mm"],
    ["ESTIMATED UNITS", String(summary.estimatedUnitCount)],
    ["UNRESOLVED PART TYPES", String(summary.unresolvedItemTypes)],
    ["GROSS AREA", summary.grossCutAreaM2.toFixed(4) + " m2"],
    ["GROSS VOLUME", summary.grossVolumeM3.toFixed(6) + " m3"],
    ["ESTIMATED MASS", summary.estimatedMassKg.toFixed(3) + " kg"],
    ["ESTIMATED COST", summary.estimatedCost === null ? "Not provided" : summary.estimatedCost.toFixed(2)]
  ];
  metrics.forEach((entry, index) => {
    const x = 36 + (index % 3) * 260;
    const y = 438 - Math.floor(index / 3) * 58;
    page.drawText(entry[0], { x, y, size: 7, font: bold, color: gold });
    page.drawText(entry[1], { x, y: y - 16, size: 10, font: regular, color: ink });
  });
  page.drawText("CUT LIST", { x: 36, y: 252, size: 10, font: bold, color: ink });
  page.drawText("CODE", { x: 36, y: 230, size: 7, font: bold, color: gold });
  page.drawText("QTY", { x: 145, y: 230, size: 7, font: bold, color: gold });
  page.drawText("BLANK (MM)", { x: 195, y: 230, size: 7, font: bold, color: gold });
  page.drawText("THK", { x: 300, y: 230, size: 7, font: bold, color: gold });
  page.drawText("MASS KG", { x: 350, y: 230, size: 7, font: bold, color: gold });
  page.drawText("STATUS", { x: 430, y: 230, size: 7, font: bold, color: gold });
  const first = 11;
  items.slice(0, first).forEach((item, index) => {
    const y = 212 - index * 14;
    page.drawText(safeText(item.code, 18), { x: 36, y, size: 7, font: regular, color: ink });
    page.drawText(String(item.quantity), { x: 145, y, size: 7, font: regular, color: ink });
    page.drawText(item.blankWidthMm === null ? "TBD" : item.blankWidthMm + " x " + item.blankHeightMm, { x: 195, y, size: 7, font: regular, color: ink });
    page.drawText(item.thicknessMm === null ? "TBD" : String(item.thicknessMm), { x: 300, y, size: 7, font: regular, color: ink });
    page.drawText(item.estimatedMassKg === null ? "TBD" : item.estimatedMassKg.toFixed(3), { x: 350, y, size: 7, font: regular, color: ink });
    page.drawText(item.status.toUpperCase(), { x: 430, y, size: 7, font: regular, color: item.status === "estimated" ? ink : gold });
  });
  page.drawLine({ start: { x: 36, y: 56 }, end: { x: 806, y: 56 }, thickness: 0.7, color: gold });
  page.drawText("PRELIMINARY ESTIMATE ONLY. NO AUTOMATIC NESTING OR KERF COMPENSATION. VERIFY MATERIAL GRADE, GRAIN, TOLERANCES AND MACHINE SETTINGS.", { x: 36, y: 40, size: 6, font: bold, color: muted });

  const remaining = items.slice(first);
  for (let offset = 0; offset < remaining.length; offset += 28) {
    const continuation = pdf.addPage([842, 595]);
    addHeader(continuation, "MANUFACTURING CUT LIST - CONTINUED");
    remaining.slice(offset, offset + 28).forEach((item, index) => {
      const y = 468 - index * 14;
      continuation.drawText(safeText(item.code, 18), { x: 36, y, size: 7, font: regular, color: ink });
      continuation.drawText(String(item.quantity), { x: 145, y, size: 7, font: regular, color: ink });
      continuation.drawText(item.blankWidthMm === null ? "TBD" : item.blankWidthMm + " x " + item.blankHeightMm, { x: 195, y, size: 7, font: regular, color: ink });
      continuation.drawText(item.thicknessMm === null ? "TBD" : String(item.thicknessMm), { x: 300, y, size: 7, font: regular, color: ink });
      continuation.drawText(item.estimatedMassKg === null ? "TBD" : item.estimatedMassKg.toFixed(3), { x: 350, y, size: 7, font: regular, color: ink });
      continuation.drawText(item.status.toUpperCase(), { x: 430, y, size: 7, font: regular, color: item.status === "estimated" ? ink : gold });
    });
  }

  const assembly = pdf.addPage([842, 595]);
  addHeader(assembly, "ASSEMBLY AND WORKSHOP TRAVELER");
  assembly.drawText("SEQUENCE IS A GENERIC CHECKLIST; CONFIRM THE REAL ASSEMBLY ORDER AND FASTENERS.", { x: 36, y: 480, size: 7, font: bold, color: muted });
  steps.slice(0, 20).forEach((step, index) => {
    const y = 454 - index * 18;
    assembly.drawText(String(step.sequence).padStart(2, "0"), { x: 36, y, size: 8, font: bold, color: gold });
    assembly.drawText(safeText(step.code + " - " + step.name, 46), { x: 70, y, size: 8, font: bold, color: ink });
    assembly.drawText("QTY " + step.quantity + " | " + step.status.toUpperCase(), { x: 430, y, size: 7, font: regular, color: muted });
  });
  assembly.drawLine({ start: { x: 36, y: 56 }, end: { x: 806, y: 56 }, thickness: 0.7, color: gold });
  assembly.drawText("BLOCKED ITEMS REQUIRE COMPLETE GEOMETRY OR QUANTITY BEFORE PRODUCTION.", { x: 36, y: 40, size: 7, font: bold, color: muted });
  return pdf.save();
}

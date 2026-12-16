import { PDFDocument, rgb, type PDFPage } from "pdf-lib";
import { drawPdfText, embedArabicPdfFonts } from "./pdf-fonts";
import type { EngineeringProjectModel } from "./engineering";
import {
  buildManufacturingAssemblySteps,
  buildManufacturingCutList,
  buildManufacturingSummary,
  type ManufacturingOptions,
  defaultManufacturingOptions
} from "./manufacturing";

export const manufacturingCutListContinuationColumns = [
  ["CODE", 36], ["QTY", 145], ["BLANK (MM)", 195],
  ["LENGTH / THK", 300], ["MASS KG", 350], ["STATUS", 430]
] as const;

const safeText = (value: string, max = 64) =>
  value.replace(/[\u0000-\u001F\u007F]/g, " ").slice(0, max);

export function buildManufacturingProfileDimensionLabel(input: {
  shape: string;
  blankWidthMm: number | null;
  blankHeightMm: number | null;
  thicknessMm: number | null;
  innerDiameterMm?: number | null;
}): string {
  const blank = input.blankWidthMm === null || input.blankHeightMm === null
    ? "TBD"
    : input.blankWidthMm + " x " + input.blankHeightMm;
  const thickness = input.thicknessMm === null
    ? "TBD"
    : (input.shape === "cylinder" ? "LENGTH " : input.shape === "ring" ? "AXIAL THK " : "THK ") + input.thicknessMm + " mm";
  const inner = input.shape === "ring"
    ? " | INNER DIA " + (input.innerDiameterMm ?? "TBD") + " mm"
    : "";
  return "BLANK " + blank + " mm | " + thickness + inner;
}

export async function buildManufacturingPdf(
  model: EngineeringProjectModel,
  projectName: string,
  options: ManufacturingOptions = defaultManufacturingOptions
): Promise<Uint8Array> {
  const items = buildManufacturingCutList(model, options);
  const summary = buildManufacturingSummary(items, options);
  const steps = buildManufacturingAssemblySteps(items);
  const pdf = await PDFDocument.create();
  pdf.setTitle("BLORA CAD Manufacturing - " + safeText(projectName));
  pdf.setSubject("Preliminary manufacturing cut list and material estimate");
  pdf.setCreator("BLORA CAD");
  const { regular, bold } = await embedArabicPdfFonts(pdf);
  const ink = rgb(0.12, 0.13, 0.12);
  const muted = rgb(0.38, 0.39, 0.36);
  const gold = rgb(0.72, 0.58, 0.32);
  const paper = rgb(0.98, 0.975, 0.95);
  const addHeader = (page: PDFPage, title: string) => {
    page.drawRectangle({ x: 0, y: 0, width: 842, height: 595, color: paper });
    drawPdfText(page, "BLORA CAD", { x: 36, y: 552, size: 20, font: bold, color: gold });
    drawPdfText(page, title, { x: 36, y: 529, size: 9, font: bold, color: muted });
    drawPdfText(page, safeText(projectName) || "Engineering project", { x: 36, y: 502, size: 14, font: bold, color: ink });
  };
  const drawContinuationCutListHeader = (target: PDFPage) => {
    manufacturingCutListContinuationColumns.forEach(([label, x]) =>
      drawPdfText(target, label, { x, y: 480, size: 7, font: bold, color: gold })
    );
    target.drawLine({ start: { x: 36, y: 472 }, end: { x: 806, y: 472 }, thickness: 0.5, color: gold });
  };

  const page = pdf.addPage([842, 595]);
  addHeader(page, "MANUFACTURING ESTIMATE AND CUT LIST");
  drawPdfText(page, "DISCIPLINE: " + model.kind.toUpperCase() + " | UNITS: MM | PRELIMINARY ONLY", { x: 36, y: 480, size: 8, font: regular, color: muted });
  const metrics = [
    ["MATERIAL", safeText(options.materialName, 28)],
    ["WASTE ALLOWANCE", options.wastePercent + "%"],
    ["CUT KERF", options.kerfMm + " mm"],
    ["ESTIMATED UNITS", String(summary.estimatedUnitCount)],
    ["UNRESOLVED PART TYPES", String(summary.unresolvedItemTypes)],
    ["STOCK AREA + WASTE", summary.grossCutAreaM2.toFixed(4) + " m2"],
    ["KERF LOSS VOLUME", Math.max(0, summary.grossVolumeM3 - summary.netVolumeM3 - summary.wasteVolumeM3).toFixed(6) + " m3"],
    ["WASTE ALLOWANCE VOLUME", summary.wasteVolumeM3.toFixed(6) + " m3"],
    ["GROSS VOLUME", summary.grossVolumeM3.toFixed(6) + " m3"],
    ["ESTIMATED MASS", summary.estimatedMassKg.toFixed(3) + " kg"],
    ["ESTIMATED COST", summary.estimatedCost === null ? "Not provided" : summary.estimatedCost.toFixed(2)]
  ];
  metrics.forEach((entry, index) => {
    const x = 36 + (index % 3) * 260;
    const y = 438 - Math.floor(index / 3) * 45;
    drawPdfText(page, entry[0], { x, y, size: 7, font: bold, color: gold });
    drawPdfText(page, entry[1], { x, y: y - 16, size: 10, font: regular, color: ink });
  });
  drawPdfText(page, "CUT LIST", { x: 36, y: 252, size: 10, font: bold, color: ink });
  drawPdfText(page, "CODE", { x: 36, y: 230, size: 7, font: bold, color: gold });
  drawPdfText(page, "QTY", { x: 145, y: 230, size: 7, font: bold, color: gold });
  drawPdfText(page, "BLANK (MM)", { x: 195, y: 230, size: 7, font: bold, color: gold });
  drawPdfText(page, "LENGTH / THK", { x: 300, y: 230, size: 7, font: bold, color: gold });
  drawPdfText(page, "MASS KG", { x: 350, y: 230, size: 7, font: bold, color: gold });
  drawPdfText(page, "STATUS", { x: 430, y: 230, size: 7, font: bold, color: gold });
  const first = 11;
  items.slice(0, first).forEach((item, index) => {
    const y = 212 - index * 14;
    drawPdfText(page, safeText(item.code, 18), { x: 36, y, size: 7, font: regular, color: ink });
    drawPdfText(page, String(item.quantity), { x: 145, y, size: 7, font: regular, color: ink });
    drawPdfText(page, item.blankWidthMm === null ? "TBD" : item.blankWidthMm + " x " + item.blankHeightMm, { x: 195, y, size: 7, font: regular, color: ink });
    drawPdfText(page, item.thicknessMm === null ? "TBD" : (item.shape === "cylinder" ? "L " : item.shape === "ring" ? "AX " : "") + item.thicknessMm, { x: 300, y, size: 7, font: regular, color: ink });
    drawPdfText(page, item.estimatedMassKg === null ? "TBD" : item.estimatedMassKg.toFixed(3), { x: 350, y, size: 7, font: regular, color: ink });
    drawPdfText(page, item.status.toUpperCase(), { x: 430, y, size: 7, font: regular, color: item.status === "estimated" ? ink : gold });
  });
  page.drawLine({ start: { x: 36, y: 56 }, end: { x: 806, y: 56 }, thickness: 0.7, color: gold });
  drawPdfText(page, "PRELIMINARY ESTIMATE ONLY. NO AUTOMATIC NESTING OR KERF COMPENSATION. VERIFY MATERIAL GRADE, GRAIN, TOLERANCES AND MACHINE SETTINGS.", { x: 36, y: 40, size: 6, font: bold, color: muted });

  const remaining = items.slice(first);
  for (let offset = 0; offset < remaining.length; offset += 28) {
    const continuation = pdf.addPage([842, 595]);
    addHeader(continuation, "MANUFACTURING CUT LIST - CONTINUED");
    drawContinuationCutListHeader(continuation);
    remaining.slice(offset, offset + 28).forEach((item, index) => {
      const y = 458 - index * 14;
      drawPdfText(continuation, safeText(item.code, 18), { x: 36, y, size: 7, font: regular, color: ink });
      drawPdfText(continuation, String(item.quantity), { x: 145, y, size: 7, font: regular, color: ink });
      drawPdfText(continuation, item.blankWidthMm === null ? "TBD" : item.blankWidthMm + " x " + item.blankHeightMm, { x: 195, y, size: 7, font: regular, color: ink });
      drawPdfText(continuation, item.thicknessMm === null ? "TBD" : (item.shape === "cylinder" ? "L " : item.shape === "ring" ? "AX " : "") + item.thicknessMm, { x: 300, y, size: 7, font: regular, color: ink });
      drawPdfText(continuation, item.estimatedMassKg === null ? "TBD" : item.estimatedMassKg.toFixed(3), { x: 350, y, size: 7, font: regular, color: ink });
      drawPdfText(continuation, item.status.toUpperCase(), { x: 430, y, size: 7, font: regular, color: item.status === "estimated" ? ink : gold });
    });
  }

  const profileItems = items.filter(item => item.status === "estimated" && item.quantity !== 0 && item.blankWidthMm !== null && item.blankHeightMm !== null);
  for (let offset = 0; offset < profileItems.length; offset += 6) {
    const profilePage = pdf.addPage([842, 595]);
    addHeader(profilePage, "NOMINAL 2D CUT PROFILES - NOT NESTED");
    profileItems.slice(offset, offset + 6).forEach((item, index) => {
      const column = index % 2;
      const row = Math.floor(index / 2);
      const cellX = 48 + column * 390;
      const cellY = 410 - row * 125;
      const boxW = 300;
      const boxH = 82;
      const scale = Math.min(boxW / Math.max(1, item.blankWidthMm ?? 1), boxH / Math.max(1, item.blankHeightMm ?? 1));
      const width = (item.blankWidthMm ?? 0) * scale;
      const height = (item.blankHeightMm ?? 0) * scale;
      const x = cellX + (boxW - width) / 2;
      const y = cellY - height / 2;
      if (item.shape === "box") {
        profilePage.drawRectangle({ x, y, width, height, borderColor: gold, borderWidth: 1.2 });
      } else if (item.shape === "cylinder") {
        // Cylinder cross-sections may be elliptical; preserve both nominal axes in the PDF.
        profilePage.drawEllipse({
          x: cellX + boxW / 2,
          y: cellY,
          xScale: width / 2,
          yScale: height / 2,
          borderColor: gold,
          borderWidth: 1.2
        });
      } else {
        profilePage.drawCircle({ x: cellX + boxW / 2, y: cellY, size: width / 2, borderColor: gold, borderWidth: 1.2 });
        if (item.shape === "ring") {
          const source = model.customParts.find(part => part.code === item.code);
          if (source) profilePage.drawCircle({ x: cellX + boxW / 2, y: cellY, size: source.dimensions.depth / 2 * scale, borderColor: ink, borderWidth: 1 });
        }
      }
      drawPdfText(profilePage, safeText(item.code + " | QTY " + item.quantity, 38), { x: cellX, y: cellY + 50, size: 8, font: bold, color: ink });
      const source = model.customParts.find(part => part.code === item.code);
      drawPdfText(profilePage, buildManufacturingProfileDimensionLabel({
        shape: item.shape,
        blankWidthMm: item.blankWidthMm,
        blankHeightMm: item.blankHeightMm,
        thicknessMm: item.thicknessMm,
        innerDiameterMm: item.shape === "ring" ? source?.dimensions.depth : null
      }), { x: cellX, y: cellY - 55, size: 7, font: regular, color: muted });
    });
    drawPdfText(profilePage, "PROFILES ARE NOMINAL. APPLY MACHINE-SPECIFIC KERF AND VERIFY TOOLPATH BEFORE CUTTING.", { x: 36, y: 40, size: 7, font: bold, color: muted });
  }

  const travelerRows = steps.flatMap(step => step.operations.map((operation, operationIndex) => ({
    step,
    operation,
    operationIndex
  })));
  const travelerPageSize = 24;
  for (let offset = 0; offset < travelerRows.length; offset += travelerPageSize) {
    const assembly = pdf.addPage([842, 595]);
    addHeader(assembly, "PART PROCESSING WORKFLOW - PAGE " + (Math.floor(offset / travelerPageSize) + 1));
    drawPdfText(assembly, "PRELIMINARY SHAPE-BASED OPERATIONS ONLY; PRODUCT ASSEMBLY ORDER AND JOINTS ARE NOT DEFINED.", { x: 36, y: 480, size: 7, font: bold, color: muted });
    travelerRows.slice(offset, offset + travelerPageSize).forEach(({ step, operation, operationIndex }, index) => {
      const y = 454 - index * 16;
      drawPdfText(assembly, String(step.sequence).padStart(2, "0") + "." + (operationIndex + 1), { x: 36, y, size: 8, font: bold, color: gold });
      drawPdfText(assembly, safeText(step.code + " - " + step.name, 42), { x: 82, y, size: 7, font: bold, color: ink });
      drawPdfText(assembly, "QTY " + step.quantity, { x: 390, y, size: 7, font: regular, color: ink });
      drawPdfText(assembly, safeText(operation, 72), { x: 455, y, size: 7, font: regular, color: muted });
      drawPdfText(assembly, step.status.toUpperCase(), { x: 720, y, size: 7, font: bold, color: step.status === "blocked" ? gold : ink });
    });
    assembly.drawLine({ start: { x: 36, y: 56 }, end: { x: 806, y: 56 }, thickness: 0.7, color: gold });
    drawPdfText(assembly, "BLOCKED ITEMS REQUIRE COMPLETE GEOMETRY OR QUANTITY BEFORE PRODUCTION.", { x: 36, y: 40, size: 7, font: bold, color: muted });
  }
  return pdf.save();
}

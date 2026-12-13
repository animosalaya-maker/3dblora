import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import type { EngineeringProjectModel } from "./engineering";
import { buildEngineeringPartsList } from "./engineering-parts";
import { buildEngineeringCutList, buildEngineeringMaterialSummary, defaultEngineeringMaterialOptions } from "./engineering-manufacturing";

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
  const firstPagePartLimit = 15;
  const continuationPagePartLimit = 25;
  const drawPartRow = (target: typeof page, part: typeof parts[number], index: number, startY: number) => {
    const y = startY - index * 16;
    target.drawText(safeText(part.code, 14), { x: columns[0], y, size: 7, font: regular, color: ink });
    target.drawText(typeof part.quantity === "number" ? String(part.quantity) : "N/A", { x: columns[1], y, size: 7, font: regular, color: ink });
    target.drawText("CONCEPT", { x: columns[2], y, size: 7, font: regular, color: muted });
  };

  parts.slice(0, firstPagePartLimit).forEach((part, index) => drawPartRow(page, part, index, 327));

  const remainingParts = parts.slice(firstPagePartLimit);
  const continuationPageCount = Math.ceil(remainingParts.length / continuationPagePartLimit);
  for (let pageIndex = 0; pageIndex < continuationPageCount; pageIndex++) {
    const continuation = pdf.addPage([842, 595]);
    continuation.drawRectangle({ x: 0, y: 0, width: 842, height: 595, color: paper });
    continuation.drawText("BELORA", { x: 40, y: 548, size: 22, font: bold, color: gold });
    continuation.drawText("ENGINEERING CONCEPT SHEET - PARTS LIST CONTINUED", { x: 40, y: 526, size: 9, font: bold, color: muted });
    continuation.drawText(safeText(projectName, 56) || "Engineering project", { x: 40, y: 493, size: 16, font: bold, color: ink });
    continuation.drawText("DISCIPLINE: " + model.kind.toUpperCase() + "  |  PAGE " + (pageIndex + 2) + " OF " + (continuationPageCount + 1), { x: 40, y: 472, size: 9, font: bold, color: muted });
    continuation.drawText("PART CODE", { x: columns[0], y: 435, size: 7, font: bold, color: gold });
    continuation.drawText("QTY", { x: columns[1], y: 435, size: 7, font: bold, color: gold });
    continuation.drawText("STATUS", { x: columns[2], y: 435, size: 7, font: bold, color: gold });
    const start = pageIndex * continuationPagePartLimit;
    remainingParts.slice(start, start + continuationPagePartLimit).forEach((part, index) => drawPartRow(continuation, part, index, 414));
    continuation.drawLine({ start: { x: 40, y: 70 }, end: { x: 802, y: 70 }, thickness: 0.7, color: gold });
    continuation.drawText("PRELIMINARY CONCEPT ONLY - NOT CERTIFIED FOR MANUFACTURING, MEDICAL USE OR SAFETY-CRITICAL APPLICATIONS.", {
      x: 40, y: 52, size: 7, font: bold, color: muted
    });
  }

  page.drawLine({ start: { x: 40, y: 70 }, end: { x: 802, y: 70 }, thickness: 0.7, color: gold });
  page.drawText("PRELIMINARY CONCEPT ONLY - NOT CERTIFIED FOR MANUFACTURING, MEDICAL USE OR SAFETY-CRITICAL APPLICATIONS.", {
    x: 40, y: 52, size: 7, font: bold, color: muted
  });
  page.drawText("Verify loads, materials, tolerances, clearances, fasteners and applicable standards with a qualified engineer.", {
    x: 40, y: 37, size: 7, font: regular, color: muted
  });
  if (model.customParts.some(part => part.position !== undefined)) {
    const assemblyPage = pdf.addPage([842, 595]);
    assemblyPage.drawRectangle({ x: 0, y: 0, width: 842, height: 595, color: paper });
    assemblyPage.drawText("BELORA", { x: 40, y: 548, size: 22, font: bold, color: gold });
    assemblyPage.drawText("CUSTOM PARTS ASSEMBLY LAYOUT", { x: 40, y: 526, size: 9, font: bold, color: muted });
    assemblyPage.drawText(safeText(projectName, 56) || "Engineering project", { x: 40, y: 493, size: 16, font: bold, color: ink });
    assemblyPage.drawText("TOP VIEW · " + model.units.toUpperCase() + " · CONCEPT ONLY", {
      x: 40, y: 472, size: 8, font: regular, color: muted
    });

    const positionedParts = model.customParts.map((part, index) => ({
      ...part,
      originX: part.position?.x ?? 0,
      originY: part.position?.y ?? (-180 - index * 2600)
    }));
    const minX = Math.min(...positionedParts.map(part => part.originX));
    const minY = Math.min(...positionedParts.map(part => part.originY));
    const maxX = Math.max(...positionedParts.map(part => part.originX + part.dimensions.width));
    const maxY = Math.max(...positionedParts.map(part => part.originY + part.dimensions.height));
    const scale = Math.min(690 / Math.max(1, maxX - minX), 300 / Math.max(1, maxY - minY));
    const layoutWidth = (maxX - minX) * scale;
    const layoutHeight = (maxY - minY) * scale;
    const offsetX = 76 + (690 - layoutWidth) / 2;
    const offsetY = 125 + (300 - layoutHeight) / 2;

    positionedParts.forEach(part => {
      const x = offsetX + (part.originX - minX) * scale;
      const y = offsetY + (part.originY - minY) * scale;
      const width = part.dimensions.width * scale;
      const height = part.dimensions.height * scale;
      if (part.shape === "ring") {
        assemblyPage.drawCircle({ x: x + width / 2, y: y + height / 2, size: width / 2, borderColor: gold, borderWidth: 1.4 });
        assemblyPage.drawCircle({ x: x + width / 2, y: y + height / 2, size: part.dimensions.depth * scale / 2, borderColor: ink, borderWidth: 1 });
      } else {
        assemblyPage.drawRectangle({ x, y, width, height, borderColor: gold, borderWidth: 1.4 });
        if (part.shape === "cylinder") {
          assemblyPage.drawLine({
            start: { x: x + width / 2, y: y - 4 },
            end: { x: x + width / 2, y: y + height + 4 },
            thickness: 0.8, color: ink
          });
        }
      }
      const labelY = Math.min(448, y + height + 8);
      assemblyPage.drawText(safeText(part.code + " · " + part.name + " ×" + part.quantity, 46), {
        x: Math.max(45, Math.min(740, x)), y: labelY, size: 7, font: bold, color: ink
      });
      const details = part.position?.z !== undefined
        ? "Z: " + part.position.z + " " + model.units
        : part.dimensions.width + " × " + part.dimensions.height + " × " + part.dimensions.depth + " " + model.units;
      assemblyPage.drawText(safeText(details, 48), {
        x: Math.max(45, Math.min(740, x)), y: Math.max(96, y - 12), size: 6, font: regular, color: muted
      });
    });
    assemblyPage.drawLine({ start: { x: 40, y: 70 }, end: { x: 802, y: 70 }, thickness: 0.7, color: gold });
    assemblyPage.drawText("POSITIONS USE SAVED X/Y COORDINATES; UNPOSITIONED PARTS USE THE DEFAULT SEPARATED LAYOUT.", {
      x: 40, y: 52, size: 7, font: regular, color: muted
    });
  }

  if (model.cadDrawing?.shapes.length) {
    const drawingPage = pdf.addPage([842, 595]);
    drawingPage.drawRectangle({ x: 0, y: 0, width: 842, height: 595, color: paper });
    drawingPage.drawText("BELORA", { x: 40, y: 548, size: 22, font: bold, color: gold });
    drawingPage.drawText("SAVED CAD DRAWING", { x: 40, y: 526, size: 9, font: bold, color: muted });
    drawingPage.drawText(safeText(projectName, 56) || "Engineering project", { x: 40, y: 493, size: 16, font: bold, color: ink });
    drawingPage.drawText("2D GEOMETRY  |  UNITS: " + model.units.toUpperCase() + "  |  " + model.cadDrawing.shapes.length + " SHAPES", {
      x: 40, y: 472, size: 8, font: regular, color: muted
    });
    const validShapes = model.cadDrawing.shapes.filter(shape =>
      shape.points.length >= 2 && shape.points.every(point => Number.isFinite(point.x) && Number.isFinite(point.y))
    );
    const allPoints = validShapes.flatMap(shape => shape.points);
    if (allPoints.length) {
      const minX = Math.min(...allPoints.map(point => point.x));
      const maxX = Math.max(...allPoints.map(point => point.x));
      const minY = Math.min(...allPoints.map(point => point.y));
      const maxY = Math.max(...allPoints.map(point => point.y));
      const scale = Math.min(700 / Math.max(1, maxX - minX), 340 / Math.max(1, maxY - minY));
      const mapPoint = (point: { x: number; y: number }) => ({
        x: 71 + (point.x - minX) * scale,
        y: 430 - (point.y - minY) * scale
      });
      for (const shape of validShapes) {
        const points = shape.points.map(mapPoint);
        if (shape.type === "rect") {
          const a = points[0], b = points[points.length - 1];
          drawingPage.drawRectangle({
            x: Math.min(a.x, b.x), y: Math.min(a.y, b.y),
            width: Math.abs(b.x - a.x), height: Math.abs(b.y - a.y),
            borderColor: gold, borderWidth: 1.2
          });
        } else if (shape.type === "circle") {
          const a = points[0], b = points[points.length - 1];
          const radius = Math.hypot(b.x - a.x, b.y - a.y);
          if (radius > 0) drawingPage.drawCircle({ x: a.x, y: a.y, size: radius, borderColor: gold, borderWidth: 1.2 });
        } else {
          for (let index = 1; index < points.length; index++) {
            drawingPage.drawLine({
              start: points[index - 1], end: points[index],
              thickness: shape.type === "dimension" ? 1.4 : 1,
              color: shape.type === "dimension" ? ink : gold
            });
          }
          if (shape.type === "poly" && points.length > 2) {
            drawingPage.drawLine({ start: points[points.length - 1], end: points[0], thickness: 1, color: gold });
          }
          if (shape.type === "dimension") {
            const a = points[0], b = points[points.length - 1];
            const length = Math.hypot(shape.points[shape.points.length - 1].x - shape.points[0].x, shape.points[shape.points.length - 1].y - shape.points[0].y);
            drawingPage.drawText(length.toFixed(1) + " " + model.units, {
              x: (a.x + b.x) / 2 + 4, y: (a.y + b.y) / 2 + 4, size: 7, font: regular, color: ink
            });
          }
        }
      }
      drawingPage.drawText("CAD layers: " + (model.cadDrawing.layers.map(layer => safeText(layer, 18)).join(", ") || "0"), {
        x: 40, y: 92, size: 7, font: regular, color: muted
      });
    } else {
      drawingPage.drawText("No valid CAD geometry was available for preview.", {
        x: 60, y: 300, size: 10, font: regular, color: muted
      });
    }
    drawingPage.drawLine({ start: { x: 40, y: 70 }, end: { x: 802, y: 70 }, thickness: 0.7, color: gold });
    drawingPage.drawText("PRELIMINARY CAD CONCEPT ONLY - VERIFY DIMENSIONS BEFORE MANUFACTURING.", {
      x: 40, y: 52, size: 7, font: bold, color: muted
    });
  }

  if (model.customParts.length) {
    const cutItems = buildEngineeringCutList(model, defaultEngineeringMaterialOptions);
    const materialSummary = buildEngineeringMaterialSummary(cutItems, defaultEngineeringMaterialOptions);
    const rowsPerPage = 20;
    const pageCount = Math.max(1, Math.ceil(cutItems.length / rowsPerPage));
    for (let pageIndex = 0; pageIndex < pageCount; pageIndex++) {
      const manufacturingPage = pdf.addPage([842, 595]);
      manufacturingPage.drawRectangle({ x: 0, y: 0, width: 842, height: 595, color: paper });
      manufacturingPage.drawText("BELORA", { x: 40, y: 548, size: 22, font: bold, color: gold });
      manufacturingPage.drawText("PRELIMINARY MANUFACTURING CUT LIST", { x: 40, y: 526, size: 9, font: bold, color: muted });
      manufacturingPage.drawText(safeText(projectName, 56) || "Engineering project", { x: 40, y: 493, size: 16, font: bold, color: ink });
      manufacturingPage.drawText("MATERIAL: " + safeText(materialSummary.material, 30) + " | DENSITY: " + materialSummary.densityKgM3 + " kg/m3 | WASTE: " + materialSummary.wastePercent + "% | KERF: " + materialSummary.kerfMm + " mm", {
        x: 40, y: 472, size: 7, font: regular, color: muted
      });
      const columnX = [40, 130, 205, 275, 345, 415, 485, 565, 660];
      const headings = ["CODE / PART", "QTY", "BLANK W", "BLANK L", "INNER DIA", "THICK", "CUT LEN", "MASS KG", "STATUS"];
      headings.forEach((heading, index) => manufacturingPage.drawText(heading, { x: columnX[index], y: 438, size: 7, font: bold, color: gold }));
      const rows = cutItems.slice(pageIndex * rowsPerPage, (pageIndex + 1) * rowsPerPage);
      rows.forEach((item, index) => {
        const y = 418 - index * 15;
        const values = [
          safeText(item.code + " " + item.name, 27),
          typeof item.quantity === "number" ? String(item.quantity) : "N/A",
          item.blankWidthMm === null ? "-" : item.blankWidthMm.toFixed(1),
          item.blankLengthMm === null ? "-" : item.blankLengthMm.toFixed(1),
          item.innerDiameterMm === null ? "-" : item.innerDiameterMm.toFixed(1),
          item.thicknessMm === null ? "-" : item.thicknessMm.toFixed(1),
          item.cutLengthMm === null ? "-" : item.cutLengthMm.toFixed(1),
          item.estimatedMassKg === null ? "-" : item.estimatedMassKg.toFixed(4),
          item.status === "estimated" ? "ESTIMATE" : item.status === "quantity-required" ? "QTY NEEDED" : "GEOMETRY NEEDED"
        ];
        values.forEach((value, column) => manufacturingPage.drawText(value, {
          x: columnX[column], y, size: 6.5, font: regular, color: ink
        }));
      });
      if (pageIndex === 0) {
        const summaryY = Math.max(105, 400 - rows.length * 15 - 24);
        manufacturingPage.drawText("ESTIMATED MASS: " + materialSummary.estimatedMassKg.toFixed(4) + " kg", {
          x: 40, y: summaryY, size: 8, font: bold, color: ink
        });
        manufacturingPage.drawText("GROSS MATERIAL VOLUME: " + materialSummary.grossVolumeM3.toFixed(6) + " m3 | UNRESOLVED COMPONENT TYPES: " + materialSummary.unresolvedTypes, {
          x: 300, y: summaryY, size: 7, font: regular, color: muted
        });
      }
      manufacturingPage.drawLine({ start: { x: 40, y: 70 }, end: { x: 802, y: 70 }, thickness: 0.7, color: gold });
      manufacturingPage.drawText("PRELIMINARY ESTIMATE ONLY. Confirm stock sizes, grain direction, machining allowance, tolerances, material grade and process with the workshop.", {
        x: 40, y: 52, size: 6.5, font: bold, color: muted
      });
      manufacturingPage.drawText("PAGE " + (pageIndex + 1) + " OF " + pageCount, { x: 740, y: 30, size: 7, font: regular, color: muted });
    }
  }

  return pdf.save();
}

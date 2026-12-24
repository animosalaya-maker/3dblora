import { allXrefShapes, type CadXref } from "./cad-xref";
import { PDFDocument, StandardFonts, degrees, rgb } from "pdf-lib";
import { cadTextCorners, cadTextFrame } from "./cad-text";
import { drawPdfText, embedArabicPdfFonts } from "./pdf-fonts";
import type { EngineeringProjectModel } from "./engineering";
import { buildEngineeringPartsList } from "./engineering-parts";
import { convertEngineeringModelUnits } from "./engineering-units";

const safeText = (value: string, max = 48) => value.replace(/[^\x20-\x7E]/g, "?").slice(0, max);

/** Preserves saved X/Z placements and stacks unpositioned parts below their lowest Z bound with a fixed gap. */
export function buildEngineeringAssemblyTopViewLayout(parts: EngineeringProjectModel["customParts"]) {
  const positionedMinZ = Math.min(
    ...parts
      .filter(part => part.position !== undefined)
      .map(part => part.position!.z - (part.shape === "ring" ? part.dimensions.width : part.dimensions.depth) / 2),
    0
  );
  let unpositionedCursorZ = parts.some(part => part.position !== undefined)
    ? positionedMinZ - 180
    : -180;

  return parts.map(part => {
    const topViewDepthMm = part.shape === "ring" ? part.dimensions.width : part.dimensions.depth;
    const originZ = part.position
      ? part.position.z - topViewDepthMm / 2
      : unpositionedCursorZ - topViewDepthMm;
    if (!part.position) unpositionedCursorZ = originZ - 180;

    return {
      ...part,
      topViewWidthMm: part.dimensions.width,
      topViewDepthMm,
      originX: part.position ? part.position.x - part.dimensions.width / 2 : 0,
      originZ
    };
  });
}

export async function buildEngineeringPdf(sourceModel: EngineeringProjectModel, projectName: string): Promise<Uint8Array> {
  const model = sourceModel.units === "mm" ? sourceModel : convertEngineeringModelUnits(sourceModel, "mm");
  const pdf = await PDFDocument.create();
  pdf.setTitle("BLORA CAD - " + safeText(projectName));
  pdf.setSubject("Preliminary engineering concept sheet");
  pdf.setCreator("BLORA CAD");
  const page = pdf.addPage([842, 595]);
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const gold = rgb(0.72, 0.58, 0.32);
  const ink = rgb(0.12, 0.13, 0.12);
  const muted = rgb(0.38, 0.39, 0.36);
  const paper = rgb(0.98, 0.975, 0.95);
  page.drawRectangle({ x: 0, y: 0, width: 842, height: 595, color: paper });
  page.drawText("BLORA CAD", { x: 40, y: 548, size: 22, font: bold, color: gold });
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
    continuation.drawText("BLORA CAD", { x: 40, y: 548, size: 22, font: bold, color: gold });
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
    assemblyPage.drawText("BLORA CAD", { x: 40, y: 548, size: 22, font: bold, color: gold });
    assemblyPage.drawText("CUSTOM PARTS ASSEMBLY LAYOUT", { x: 40, y: 526, size: 9, font: bold, color: muted });
    assemblyPage.drawText(safeText(projectName, 56) || "Engineering project", { x: 40, y: 493, size: 16, font: bold, color: ink });
    assemblyPage.drawText("TOP VIEW · " + model.units.toUpperCase() + " · CONCEPT ONLY", {
      x: 40, y: 472, size: 8, font: regular, color: muted
    });

    const positionedParts = buildEngineeringAssemblyTopViewLayout(model.customParts);
    const minX = Math.min(...positionedParts.map(part => part.originX));
    const minZ = Math.min(...positionedParts.map(part => part.originZ));
    const maxX = Math.max(...positionedParts.map(part => part.originX + part.topViewWidthMm));
    const maxZ = Math.max(...positionedParts.map(part => part.originZ + part.topViewDepthMm));
    const scale = Math.min(690 / Math.max(1, maxX - minX), 300 / Math.max(1, maxZ - minZ));
    const layoutWidth = (maxX - minX) * scale;
    const layoutDepth = (maxZ - minZ) * scale;
    const offsetX = 76 + (690 - layoutWidth) / 2;
    const offsetY = 125 + (300 - layoutDepth) / 2;

    positionedParts.forEach(part => {
      const x = offsetX + (part.originX - minX) * scale;
      const y = offsetY + (part.originZ - minZ) * scale;
      const width = part.topViewWidthMm * scale;
      const depth = part.topViewDepthMm * scale;
      if (part.shape === "ring") {
        assemblyPage.drawCircle({ x: x + width / 2, y: y + depth / 2, size: width / 2, borderColor: gold, borderWidth: 1.4 });
        assemblyPage.drawCircle({ x: x + width / 2, y: y + depth / 2, size: part.dimensions.depth * scale / 2, borderColor: ink, borderWidth: 1 });
      } else if (part.shape === "cylinder") {
        assemblyPage.drawEllipse({ x: x + width / 2, y: y + depth / 2, xScale: width / 2, yScale: depth / 2, borderColor: gold, borderWidth: 1.4 });
      } else {
        assemblyPage.drawRectangle({ x, y, width, height: depth, borderColor: gold, borderWidth: 1.4 });
      }
      const labelY = Math.min(448, y + depth + 8);
      assemblyPage.drawText(safeText(part.code + " · " + part.name + " ×" + part.quantity, 46), {
        x: Math.max(45, Math.min(740, x)), y: labelY, size: 7, font: bold, color: ink
      });
      const details = "W: " + part.dimensions.width + " × D: " + part.dimensions.depth + " × H: " + part.dimensions.height + " " + model.units +
        (part.position?.y !== undefined ? " | Y: " + part.position.y : "");
      assemblyPage.drawText(safeText(details, 48), {
        x: Math.max(45, Math.min(740, x)), y: Math.max(96, y - 12), size: 6, font: regular, color: muted
      });
    });
    assemblyPage.drawLine({ start: { x: 40, y: 70 }, end: { x: 802, y: 70 }, thickness: 0.7, color: gold });
    assemblyPage.drawText("TOP VIEW USES SAVED X/Z CENTER COORDINATES; UNPOSITIONED PARTS USE THE DEFAULT SEPARATED LAYOUT.", {
      x: 40, y: 52, size: 7, font: regular, color: muted
    });
  }

  if (model.cadDrawing?.shapes.length) {
    const drawingPage = pdf.addPage([842, 595]);
    drawingPage.drawRectangle({ x: 0, y: 0, width: 842, height: 595, color: paper });
    drawingPage.drawText("BLORA CAD", { x: 40, y: 548, size: 22, font: bold, color: gold });
    drawingPage.drawText("SAVED CAD DRAWING", { x: 40, y: 526, size: 9, font: bold, color: muted });
    drawingPage.drawText(safeText(projectName, 56) || "Engineering project", { x: 40, y: 493, size: 16, font: bold, color: ink });
    drawingPage.drawText("2D GEOMETRY  |  UNITS: " + model.units.toUpperCase() + "  |  " + model.cadDrawing.shapes.length + " SHAPES", {
      x: 40, y: 472, size: 8, font: regular, color: muted
    });
    const validShapes = [...model.cadDrawing.shapes, ...allXrefShapes(model.cadDrawing.xrefs as CadXref[] | undefined)].filter(shape =>
      shape.points.length >= 2 && shape.points.every(point => Number.isFinite(point.x) && Number.isFinite(point.y))
    );
    const allPoints = validShapes.flatMap(shape => shape.type === "text" ? cadTextCorners(shape.points, shape.text ?? "") : shape.points);
    // Drawing text may be Arabic; the Noto Sans Arabic font is embedded only when needed.
    const textFont = validShapes.some(shape => shape.type === "text") ? (await embedArabicPdfFonts(pdf)).regular : null;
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
        if (shape.type === "text") {
          if (!textFont || !shape.text) continue;
          const { anchor, height, rotation } = cadTextFrame(shape.points);
          const size = Math.max(2, height * scale);
          const angle = rotation * Math.PI / 180;
          const origin = mapPoint(anchor);
          shape.text.split("\n").forEach((line, index) => {
            const drop = index * size * 1.4;
            drawPdfText(drawingPage, line, {
              x: origin.x + Math.sin(angle) * drop, y: origin.y - Math.cos(angle) * drop,
              size, font: textFont, color: ink, rotate: degrees(rotation)
            });
          });
          continue;
        }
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

  return pdf.save();
}

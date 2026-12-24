import type { EngineeringProjectModel } from "./engineering";
import { type CadExportShape } from "./cad-drawing-export";
import { buildCadDrawingDxfFull } from "./cad-dxf-full";
import { cadTextPoints } from "./cad-text";
import { buildManufacturingCutList, type ManufacturingOptions, defaultManufacturingOptions } from "./manufacturing";

const safeLabel = (value: string, max = 64) => {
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
  return { id: annotationId--, type: "text", layer: "0", text: safeLabel(value) || "-", points: cadTextPoints({ x, y }, 10) };
}

/** Flat nominal profiles only. Kerf is documented, not compensated or auto-nested. */
export function buildManufacturingDxf(
  model: EngineeringProjectModel,
  options: ManufacturingOptions = defaultManufacturingOptions
): string {
  const items = buildManufacturingCutList(model, options);
  const shapes: CadExportShape[] = [];
  const annotations: CadExportShape[] = [];
  const layoutWidth = 5000;
  const gap = 40;
  let cursorX = 0;
  let cursorY = 0;
  let rowHeight = 0;

  const maxProfileInstances = 5000;
  const profileCount = items.reduce((total, item) =>
    total + (item.status === "estimated" && typeof item.quantity === "number" ? item.quantity : 0), 0);
  if (profileCount > maxProfileInstances) {
    throw new RangeError("DXF export supports up to " + maxProfileInstances + " physical profiles per file. Split the quantity into smaller exports.");
  }

  for (const item of items) {
    if (item.status === "not-included") {
      annotations.push(textEntity(0, cursorY - 30, "NOT INCLUDED " + item.code + " - ZERO QUANTITY"));
      cursorY -= 35;
      cursorX = 0;
      rowHeight = 0;
      continue;
    }
    if (item.status !== "estimated" || typeof item.quantity !== "number" || item.quantity === 0 ||
        item.blankWidthMm === null || item.blankHeightMm === null) {
      annotations.push(textEntity(0, cursorY - 30, "BLOCKED " + item.code + " - COMPLETE GEOMETRY OR QUANTITY"));
      cursorY -= 35;
      cursorX = 0;
      rowHeight = 0;
      continue;
    }

    const width = item.blankWidthMm;
    const height = item.blankHeightMm;
    const dimensionLabel = item.shape === "cylinder" ? "LENGTH" : item.shape === "ring" ? "AXIAL THK" : "THK";
    const innerRadius = item.shape === "ring"
      ? (model.customParts.find(part => part.code === item.code)?.dimensions.depth ?? 0) / 2
      : 0;

    for (let unitIndex = 1; unitIndex <= item.quantity; unitIndex++) {
      if (cursorX > 0 && cursorX + width > layoutWidth) {
        cursorX = 0;
        cursorY += rowHeight + gap;
        rowHeight = 0;
      }
      const x = cursorX;
      const y = cursorY;
      if (item.shape === "box") {
        shapes.push({ id: shapes.length + 1, type: "rect", layer: "CUT_OUTER", points: [{ x, y }, { x: x + width, y: y + height }] });
      } else if (item.shape === "cylinder") {
        const center = { x: x + width / 2, y: y + height / 2 };
        if (Math.abs(width - height) <= 1e-9) {
          shapes.push({ id: shapes.length + 1, type: "circle", layer: "CUT_OUTER", points: [center, { x: x + width, y: center.y }] });
        } else {
          const ellipsePoints = Array.from({ length: 64 }, (_, index) => {
            const angle = index * Math.PI * 2 / 64;
            return {
              x: center.x + Math.cos(angle) * width / 2,
              y: center.y + Math.sin(angle) * height / 2
            };
          });
          shapes.push({ id: shapes.length + 1, type: "poly", layer: "CUT_OUTER", points: ellipsePoints });
          if (unitIndex === 1) {
            annotations.push(textEntity(x, y - 28, "ELLIPTICAL PROFILE APPROXIMATED WITH 64 SEGMENTS"));
          }
        }
      } else if (item.shape === "ring") {
        const outer = { x: x + width / 2, y: y + height / 2 };
        shapes.push({ id: shapes.length + 1, type: "circle", layer: "CUT_OUTER", points: [outer, { x: x + width, y: outer.y }] });
        if (innerRadius > 0) shapes.push({ id: shapes.length + 1, type: "circle", layer: "CUT_INNER", points: [outer, { x: outer.x + innerRadius, y: outer.y }] });
      }

      if (unitIndex === 1) {
        const innerDiameterLabel = item.shape === "ring" ? " INNER DIA " + (innerRadius * 2) + " MM" : "";
        annotations.push(textEntity(x, y - 16, item.code + " QTY " + item.quantity + " BLANK " + width + "x" + height + " " + dimensionLabel + " " + (item.thicknessMm ?? 0) + " MM" + innerDiameterLabel));
      }
      cursorX += width + gap;
      rowHeight = Math.max(rowHeight, height);
    }
  }

  annotations.push(textEntity(0, cursorY + rowHeight + 80, "BLORA CAD MANUFACTURING PROFILE LAYOUT - NOMINAL SIZES IN MM"));
  annotations.push(textEntity(0, cursorY + rowHeight + 60, "MATERIAL: " + options.materialName + " | KERF: " + options.kerfMm + " MM | WASTE: " + options.wastePercent + "%"));
  annotations.push(textEntity(0, cursorY + rowHeight + 40, "NOT NESTED. NO KERF COMPENSATION. VERIFY STOCK, TOOLPATH, TOLERANCES AND FIXTURES."));
  // complete AutoCAD 2000 DXF (handles, subclass markers): the light writer is not accepted by strict readers
  return buildCadDrawingDxfFull([...shapes, ...annotations]);
}

import type { CutPart } from "./cutlist";
import { buildCabinetSheetLayout, type CabinetSheetLayout } from "./cabinet-sheet-layout";

export type FurnitureManufacturingSettings = {
  kerfMm: number;
  edgeBandingThicknessMm: 0.4 | 1 | 2;
  sheetWidthMm: number;
  sheetHeightMm: number;
};

export const defaultFurnitureManufacturingSettings: FurnitureManufacturingSettings = {
  kerfMm: 3,
  edgeBandingThicknessMm: 0.4,
  sheetWidthMm: 2800,
  sheetHeightMm: 2070
};

export type FurnitureManufacturingPart = CutPart & {
  finalLengthMm: number;
  finalWidthMm: number;
  grain: "length" | "width" | "none";
};

export type FurnitureManufacturingPlan = {
  parts: FurnitureManufacturingPart[];
  layout: CabinetSheetLayout;
  wastePercent: number;
  unplacedAreaMm2: number;
};

/** Convert finished dimensions to saw dimensions by subtracting tape from each explicitly taped edge. */
export function prepareFurnitureManufacturingParts(
  parts: CutPart[],
  edgeBandingThicknessMm: FurnitureManufacturingSettings["edgeBandingThicknessMm"]
): FurnitureManufacturingPart[] {
  if (![0.4, 1, 2].includes(edgeBandingThicknessMm)) throw new RangeError("Unsupported edge-banding thickness.");
  return parts.map(part => {
    const edges = part.edgeBandingEdges ?? (
      /all visible edges/i.test(part.edgeBanding) ? { length: 2, width: 2 } :
      /front|lower visible/i.test(part.edgeBanding) ? { length: 1, width: 0 } :
      { length: 0, width: 0 }
    );
    if (!Number.isInteger(edges.length) || edges.length < 0 || edges.length > 2 ||
        !Number.isInteger(edges.width) || edges.width < 0 || edges.width > 2) {
      throw new RangeError("Invalid edge-banding edge count for " + part.part + ".");
    }
    // Tape on an edge parallel to the part length reduces its width; tape on a width edge reduces its length.
    const cutLengthMm = part.lengthMm - edges.width * edgeBandingThicknessMm;
    const cutWidthMm = part.widthMm - edges.length * edgeBandingThicknessMm;
    if (cutLengthMm <= 0 || cutWidthMm <= 0) throw new RangeError("Edge banding leaves no usable cut size for " + part.part + ".");
    return {
      ...part,
      grain: part.grain ?? "length",
      finalLengthMm: part.lengthMm,
      finalWidthMm: part.widthMm,
      lengthMm: cutLengthMm,
      widthMm: cutWidthMm
    };
  });
}

export function buildFurnitureManufacturingPlan(
  parts: CutPart[],
  settings: FurnitureManufacturingSettings
): FurnitureManufacturingPlan {
  if (!Number.isFinite(settings.kerfMm) || settings.kerfMm < 0 || settings.kerfMm > 20) {
    throw new RangeError("Kerf must be between 0 and 20 mm.");
  }
  const prepared = prepareFurnitureManufacturingParts(parts, settings.edgeBandingThicknessMm);
  const layout = buildCabinetSheetLayout(prepared, {
    sheetWidthMm: settings.sheetWidthMm,
    sheetHeightMm: settings.sheetHeightMm,
    marginMm: 10,
    gapMm: settings.kerfMm,
    allowRotation: true,
    allowFractionalParts: true
  });
  const sheetArea = settings.sheetWidthMm * settings.sheetHeightMm * layout.sheets.length;
  const placedArea = layout.sheets.reduce((total, sheet) =>
    total + sheet.parts.reduce((sum, part) => sum + part.lengthMm * part.widthMm, 0), 0);
  const unplacedAreaMm2 = layout.unplaced.reduce((total, item) => {
    const part = prepared.find(candidate => candidate.part === item.part);
    return total + (part ? part.lengthMm * part.widthMm : 0);
  }, 0);
  return {
    parts: prepared,
    layout,
    wastePercent: sheetArea > 0 ? Math.max(0, (1 - placedArea / sheetArea) * 100) : 0,
    unplacedAreaMm2
  };
}

function dxfText(value: string): string {
  return value.replace(/[\r\n]/g, " ").slice(0, 120);
}

/** DXF sheet drawings show only successfully placed parts; this is not a CNC toolpath. */
export function buildFurnitureSheetDxf(layout: CabinetSheetLayout): string {
  const lines = ["0", "SECTION", "2", "HEADER", "9", "$INSUNITS", "70", "4", "0", "ENDSEC", "0", "SECTION", "2", "ENTITIES"];
  const line = (x1: number, y1: number, x2: number, y2: number) => {
    lines.push("0", "LINE", "8", "SHEETS", "10", String(x1), "20", String(y1), "30", "0", "11", String(x2), "21", String(y2), "31", "0");
  };
  const textEntity = (x: number, y: number, height: number, value: string) => {
    lines.push("0", "TEXT", "8", "LABELS", "10", String(x), "20", String(y), "30", "0", "40", String(height), "1", dxfText(value));
  };
  for (const sheet of layout.sheets) {
    const ox = (sheet.number - 1) * (layout.options.sheetWidthMm + 100);
    const width = layout.options.sheetWidthMm;
    const height = layout.options.sheetHeightMm;
    line(ox, 0, ox + width, 0); line(ox + width, 0, ox + width, height);
    line(ox + width, height, ox, height); line(ox, height, ox, 0);
    textEntity(ox + 20, height - 35, 18, "SHEET " + sheet.number + " · " + sheet.material + " · " + sheet.thicknessMm + "mm");
    for (const part of sheet.parts) {
      const x = ox + part.x;
      const y = part.y;
      const w = part.placedWidthMm ?? part.lengthMm;
      const h = part.placedHeightMm ?? part.widthMm;
      line(x, y, x + w, y); line(x + w, y, x + w, y + h);
      line(x + w, y + h, x, y + h); line(x, y + h, x, y);
      textEntity(x + 4, y + Math.min(h - 4, Math.max(8, h / 2)), Math.min(16, Math.max(6, h / 5)),
        part.part + " " + part.lengthMm + "x" + part.widthMm + " #" + part.unitIndex + (part.rotated ? " R90" : ""));
    }
  }
  lines.push("0", "ENDSEC", "0", "EOF");
  return lines.join("\r\n") + "\r\n";
}

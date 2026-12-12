import { z } from "zod";

export const cabinetModelSchema = z.object({
  width: z.number().int().min(300).max(6000),
  height: z.number().int().min(300).max(4000),
  depth: z.number().int().min(200).max(1500),
  doors: z.number().int().min(1).max(12),
  shelves: z.number().int().min(0).max(20),
  thickness: z.number().int().min(12).max(40),
  finish: z.enum(["oak", "walnut", "black"])
}).strict();

export type CutPart = {
  part: string;
  quantity: number;
  lengthMm: number;
  widthMm: number;
  thicknessMm: number;
  material: string;
  edgeBanding: string;
};

export type CutListResult = {
  parts: CutPart[];
  assumptions: string[];
  warnings: string[];
};

/**
 * Preliminary carcass model:
 * - two full-height sides; top and bottom fit between the sides
 * - 6 mm back panel fits inside the carcass opening
 * - overlay doors use a 3 mm perimeter and inter-door gap
 * - shelves fit between sides and stop at the back panel
 * This is a planning estimate, not a joinery or CNC-ready cut plan.
 */
export function buildCabinetCutListDetailed(input: unknown): CutListResult {
  const spec = cabinetModelSchema.parse(input);
  const innerWidth = spec.width - 2 * spec.thickness;
  const innerHeight = spec.height - 2 * spec.thickness;
  const backThickness = 6;
  const doorGap = 3;
  const doorWidth = Math.floor((spec.width - doorGap * (spec.doors + 1)) / spec.doors);
  const doorHeight = spec.height - 2 * doorGap;

  if (innerWidth <= 0 || innerHeight <= 0 || doorWidth <= 0 || doorHeight <= 0 || spec.depth <= backThickness) {
    throw new Error("Cabinet dimensions do not leave valid panel sizes.");
  }

  const parts: CutPart[] = [
    { part: "Side panel", quantity: 2, lengthMm: spec.height, widthMm: spec.depth, thicknessMm: spec.thickness, material: spec.finish, edgeBanding: "Front long edge" },
    { part: "Top panel", quantity: 1, lengthMm: innerWidth, widthMm: spec.depth, thicknessMm: spec.thickness, material: spec.finish, edgeBanding: "Front edge" },
    { part: "Bottom panel", quantity: 1, lengthMm: innerWidth, widthMm: spec.depth, thicknessMm: spec.thickness, material: spec.finish, edgeBanding: "Front edge" },
    { part: "Back panel", quantity: 1, lengthMm: innerHeight, widthMm: innerWidth, thicknessMm: backThickness, material: "6mm-back-board", edgeBanding: "None" },
    { part: "Overlay door", quantity: spec.doors, lengthMm: doorHeight, widthMm: doorWidth, thicknessMm: spec.thickness, material: spec.finish, edgeBanding: "All visible edges" }
  ];
  if (spec.shelves > 0) {
    parts.push({ part: "Shelf", quantity: spec.shelves, lengthMm: innerWidth, widthMm: spec.depth - backThickness, thicknessMm: spec.thickness, material: spec.finish, edgeBanding: "Front edge" });
  }

  return {
    parts,
    assumptions: [
      "Carcass uses two full-height side panels; top and bottom panels fit between them.",
      "Back panel is a 6 mm board fitted inside the carcass opening.",
      "Doors are equal-width overlay fronts with a nominal 3 mm perimeter and inter-door gap.",
      "Shelves span the clear internal width and stop at the back panel."
    ],
    warnings: [
      "Confirm the actual back-panel groove/rebate and its machining allowance before cutting.",
      "Door dimensions do not include hinge cup, overlay, handle, or site-clearance adjustments.",
      "Shelf support positions, load limits, center dividers, plinths, and wall fixing are not modeled.",
      "Edge-banding thickness, saw kerf, grain direction, and sheet optimization are not included."
    ]
  };
}

export function buildCabinetCutList(input: unknown): CutPart[] {
  return buildCabinetCutListDetailed(input).parts;
}

export function cutListCsv(parts: CutPart[]) {
  const rows = [
    ["Part", "Quantity", "Length (mm)", "Width (mm)", "Thickness (mm)", "Material", "Edge banding"],
    ...parts.map((p) => [p.part, String(p.quantity), String(p.lengthMm), String(p.widthMm), String(p.thicknessMm), p.material, p.edgeBanding])
  ];
  return "\uFEFF" + rows.map((row) => row.map((cell) => '"' + cell.replaceAll('"', '""') + '"').join(",")).join("\r\n");
}

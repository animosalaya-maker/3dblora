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

export function buildCabinetCutList(input: unknown): CutPart[] {
  const spec = cabinetModelSchema.parse(input);
  const innerWidth = spec.width - 2 * spec.thickness;
  const doorGap = 3;
  const doorWidth = Math.floor((spec.width - doorGap * (spec.doors + 1)) / spec.doors);
  const parts: CutPart[] = [
    { part: "Side panel", quantity: 2, lengthMm: spec.height, widthMm: spec.depth, thicknessMm: spec.thickness, material: spec.finish, edgeBanding: "Front long edge" },
    { part: "Top panel", quantity: 1, lengthMm: innerWidth, widthMm: spec.depth, thicknessMm: spec.thickness, material: spec.finish, edgeBanding: "Front edge" },
    { part: "Bottom panel", quantity: 1, lengthMm: innerWidth, widthMm: spec.depth, thicknessMm: spec.thickness, material: spec.finish, edgeBanding: "Front edge" },
    { part: "Back panel", quantity: 1, lengthMm: spec.height, widthMm: innerWidth, thicknessMm: Math.max(3, Math.min(8, spec.thickness)), material: "back-board", edgeBanding: "None" },
    { part: "Door", quantity: spec.doors, lengthMm: spec.height - 2 * spec.thickness, widthMm: doorWidth, thicknessMm: spec.thickness, material: spec.finish, edgeBanding: "All visible edges" }
  ];
  if (spec.shelves > 0) {
    parts.push({ part: "Shelf", quantity: spec.shelves, lengthMm: innerWidth, widthMm: spec.depth - spec.thickness, thicknessMm: spec.thickness, material: spec.finish, edgeBanding: "Front edge" });
  }
  return parts;
}

export function cutListCsv(parts: CutPart[]) {
  const rows = [
    ["Part", "Quantity", "Length (mm)", "Width (mm)", "Thickness (mm)", "Material", "Edge banding"],
    ...parts.map((p) => [p.part, String(p.quantity), String(p.lengthMm), String(p.widthMm), String(p.thicknessMm), p.material, p.edgeBanding])
  ];
  return "\uFEFF" + rows.map((row) => row.map((cell) => '"' + cell.replaceAll('"', '""') + '"').join(",")).join("\r\n");
}

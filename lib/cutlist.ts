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
  grain?: "length" | "width" | "none";
  /** Number of taped edges parallel to the named finished dimension. */
  edgeBandingEdges?: { length: number; width: number };
};

export type CutListResult = {
  parts: CutPart[];
  assumptions: string[];
  warnings: string[];
};

export type MaterialRequirement = {
  code: string;
  item: string;
  quantity: number;
  unit: "piece" | "meter" | "sheet";
  specification: string;
  basis: "calculated" | "estimated";
};

export function buildCabinetMaterialsList(input: unknown): MaterialRequirement[] {
  const spec = cabinetModelSchema.parse(input);
  const cut = buildCabinetCutListDetailed(spec);
  const hingesPerDoor = spec.height <= 900 ? 2 : spec.height <= 1800 ? 3 : 4;
  const hinges = spec.doors * hingesPerDoor;
  const shelfSupports = spec.shelves * 4;
  const doorHandles = spec.doors;
  const hingeScrews = hinges * 4;
  const shelfSupportScrews = shelfSupports;
  const doorWidths = getDoorWidths(spec);
  const visibleEdgeBandingMm =
    doorWidths.reduce((total, width) => total + 2 * ((spec.height - 6) + width), 0) +
    2 * spec.height + 2 * (spec.width - 2 * spec.thickness) + spec.shelves * (spec.width - 2 * spec.thickness);
  return [
    ...cut.parts.map((part, index) => ({
      code: "PANEL-" + String(index + 1).padStart(2, "0"),
      item: part.part,
      quantity: part.quantity,
      unit: "piece" as const,
      specification: part.lengthMm + " × " + part.widthMm + " × " + part.thicknessMm + " mm · " + part.material,
      basis: "calculated" as const
    })),
    { code: "HW-HINGE", item: "مفصلة باب", quantity: hinges, unit: "piece", specification: hingesPerDoor + " لكل باب كتقدير أولي حسب ارتفاع الخزانة فقط؛ لا يعتمد قبل مراجعة جدول الشركة المصنّعة ووزن/عرض الباب", basis: "estimated" },
    { code: "HW-HANDLE", item: "مقبض باب", quantity: doorHandles, unit: "piece", specification: "مقبض واحد لكل باب؛ قابل للتغيير حسب التصميم", basis: "estimated" },
    { code: "HW-SHELF-PIN", item: "حامل رف", quantity: shelfSupports, unit: "piece", specification: "4 حوامل لكل رف كتقدير؛ يلزم التحقق من الحمولة ونوع الحامل وطريقة تثبيته", basis: "estimated" },
    { code: "HW-SCREW-HINGE", item: "برغي تثبيت المفصلات", quantity: hingeScrews, unit: "piece", specification: "مخصص 4 براغٍ لكل مفصلة كتقدير؛ العدد والطول ونوع الرأس حسب المفصلة ولوح الباب وصفائح التثبيت", basis: "estimated" },
    { code: "HW-SCREW-SHELF", item: "برغي تثبيت حوامل الرفوف", quantity: shelfSupportScrews, unit: "piece", specification: "مخصص برغي واحد لكل حامل كتقدير؛ تحقق من عدد ونوع البراغي المطلوبة للحامل", basis: "estimated" },
    { code: "MAT-EDGE", item: "شريط تلبيس الحواف", quantity: Math.ceil(visibleEdgeBandingMm / 1000), unit: "meter", specification: "تقدير لطول الحواف الظاهرة دون هدر القص", basis: "estimated" }
  ];
}

/**
 * Preliminary carcass model:
 * - two full-height sides; top and bottom fit between the sides
 * - 6 mm back panel fits inside the carcass opening
 * - overlay doors use a 3 mm perimeter and inter-door gap
 * - shelves fit between sides and stop at the back panel
 * This is a planning estimate, not a joinery or CNC-ready cut plan.
 */
function getDoorWidths(spec: z.infer<typeof cabinetModelSchema>): number[] {
  const totalDoorWidth = spec.width - 3 * (spec.doors + 1);
  const baseWidth = Math.floor(totalDoorWidth / spec.doors);
  const extraMillimeters = totalDoorWidth - baseWidth * spec.doors;
  return Array.from({ length: spec.doors }, (_, index) => baseWidth + (index < extraMillimeters ? 1 : 0));
}

export function buildCabinetCutListDetailed(input: unknown): CutListResult {
  const spec = cabinetModelSchema.parse(input);
  const innerWidth = spec.width - 2 * spec.thickness;
  const innerHeight = spec.height - 2 * spec.thickness;
  const backThickness = 6;
  const doorGap = 3;
  const doorWidths = getDoorWidths(spec);
  const doorHeight = spec.height - 2 * doorGap;

  if (innerWidth <= 0 || innerHeight <= 0 || doorWidths.some(width => width <= 0) || doorHeight <= 0 || spec.depth <= backThickness) {
    throw new Error("Cabinet dimensions do not leave valid panel sizes.");
  }

  const parts: CutPart[] = [
    { part: "Side panel", quantity: 2, lengthMm: spec.height, widthMm: spec.depth, thicknessMm: spec.thickness, material: spec.finish, edgeBanding: "Front long edge", grain: "length", edgeBandingEdges: { length: 1, width: 0 } },
    { part: "Top panel", quantity: 1, lengthMm: innerWidth, widthMm: spec.depth, thicknessMm: spec.thickness, material: spec.finish, edgeBanding: "Front edge", grain: "length", edgeBandingEdges: { length: 1, width: 0 } },
    { part: "Bottom panel", quantity: 1, lengthMm: innerWidth, widthMm: spec.depth, thicknessMm: spec.thickness, material: spec.finish, edgeBanding: "Front edge", grain: "length", edgeBandingEdges: { length: 1, width: 0 } },
    { part: "Back panel", quantity: 1, lengthMm: innerHeight, widthMm: innerWidth, thicknessMm: backThickness, material: "6mm-back-board", edgeBanding: "None", grain: "none", edgeBandingEdges: { length: 0, width: 0 } },
  ];
  const doorGroups = new Map<number, number>();
  for (const width of doorWidths) doorGroups.set(width, (doorGroups.get(width) ?? 0) + 1);
  for (const [width, quantity] of doorGroups) {
    parts.push({
      part: "Overlay door",
      quantity,
      lengthMm: doorHeight,
      widthMm: width,
      thicknessMm: spec.thickness,
      material: spec.finish,
      edgeBanding: "All visible edges", grain: "length", edgeBandingEdges: { length: 2, width: 2 }
    });
  }
  if (spec.shelves > 0) {
    parts.push({ part: "Shelf", quantity: spec.shelves, lengthMm: innerWidth, widthMm: spec.depth - backThickness, thicknessMm: spec.thickness, material: spec.finish, edgeBanding: "Front edge", grain: "length", edgeBandingEdges: { length: 1, width: 0 } });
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
      "Edge-banding thickness, saw kerf, grain direction, and sheet optimization are not included.",
      "Hardware quantities are planning allowances only: hinge count uses cabinet height, not door mass/width or a manufacturer chart; verify hinges, mounting plates, screws, and shelf supports before purchasing."
    ]
  };
}

export function buildCabinetCutList(input: unknown): CutPart[] {
  return buildCabinetCutListDetailed(input).parts;
}

/**
 * Escape CSV syntax and neutralize spreadsheet formula prefixes in exported text.
 * Prefixing with an apostrophe keeps user-controlled labels inert in common spreadsheet apps.
 */
function csvCell(value: string): string {
  const safe = /^\s*[=+\-@]/.test(value) ? "'" + value : value;
  return '"' + safe.replaceAll('"', '""') + '"';
}

export function cutListCsv(parts: CutPart[]) {
  const rows = [
    ["Part", "Quantity", "Length (mm)", "Width (mm)", "Thickness (mm)", "Material", "Edge banding"],
    ...parts.map((p) => [p.part, String(p.quantity), String(p.lengthMm), String(p.widthMm), String(p.thicknessMm), p.material, p.edgeBanding])
  ];
  return "\uFEFF" + rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
}


export function materialsListCsv(items: MaterialRequirement[]): string {
  const rows = [
    ["Code", "Item", "Quantity", "Unit", "Specification", "Basis"],
    ...items.map((item) => [item.code, item.item, String(item.quantity), item.unit, item.specification, item.basis])
  ];
  return "\uFEFF" + rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
}

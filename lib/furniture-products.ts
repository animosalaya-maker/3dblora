import type { CutListResult } from "./cutlist";
import type { CutPart } from "./cutlist";

export type FurnitureFinish = "oak" | "walnut" | "black";

export type TableSpec = {
  kind: "table";
  widthMm: number;
  depthMm: number;
  heightMm: number;
  topThicknessMm: number;
  legSectionMm: number;
  legInsetMm: number;
  finish: FurnitureFinish;
};

export type ChairSpec = {
  kind: "chair";
  widthMm: number;
  depthMm: number;
  heightMm: number;
  seatHeightMm: number;
  seatThicknessMm: number;
  legSectionMm: number;
  backrestThicknessMm: number;
  finish: FurnitureFinish;
};

export type BedSpec = {
  kind: "bed";
  widthMm: number;
  lengthMm: number;
  headboardHeightMm: number;
  platformHeightMm: number;
  railThicknessMm: number;
  slatCount: number;
  finish: FurnitureFinish;
};

export type ShelfSpec = {
  kind: "shelf";
  widthMm: number;
  heightMm: number;
  depthMm: number;
  boardThicknessMm: number;
  shelfCount: number;
  finish: FurnitureFinish;
};

export type FurnitureProductSpec = TableSpec | ChairSpec | BedSpec | ShelfSpec;

const isIntegerInRange = (value: number, min: number, max: number) =>
  Number.isSafeInteger(value) && value >= min && value <= max;

/** Validates configurable furniture dimensions before geometry or cut-list generation. */
export function validateFurnitureProduct(spec: FurnitureProductSpec): string[] {
  const errors: string[] = [];
  if (!spec || typeof spec !== "object") return ["بيانات تصميم الأثاث غير صالحة."];
  if (!["oak", "walnut", "black"].includes(spec.finish)) errors.push("الخامة غير مدعومة.");

  if (spec.kind === "table") {
    const fields: Array<[number, number, number, string]> = [
      [spec.widthMm, 400, 3000, "عرض الطاولة"],
      [spec.depthMm, 300, 1500, "عمق الطاولة"],
      [spec.heightMm, 350, 1200, "ارتفاع الطاولة"],
      [spec.topThicknessMm, 12, 80, "سماكة سطح الطاولة"],
      [spec.legSectionMm, 30, 150, "مقطع أرجل الطاولة"],
      [spec.legInsetMm, 0, 250, "إزاحة الأرجل"]
    ];
    for (const [value, min, max, label] of fields) {
      if (!Number.isFinite(value) || !isIntegerInRange(value, min, max)) {
        errors.push(label + " يجب أن تكون عدداً صحيحاً بين " + min + " و" + max + " مم.");
      }
    }
    if (Number.isFinite(spec.widthMm) && Number.isFinite(spec.legSectionMm) &&
        Number.isFinite(spec.legInsetMm) && spec.widthMm - 2 * (spec.legInsetMm + spec.legSectionMm) < 100) {
      errors.push("المسافة الصافية بين الأرجل على العرض يجب ألا تقل عن 100 مم.");
    }
    if (Number.isFinite(spec.depthMm) && Number.isFinite(spec.legSectionMm) &&
        Number.isFinite(spec.legInsetMm) && spec.depthMm - 2 * (spec.legInsetMm + spec.legSectionMm) < 100) {
      errors.push("المسافة الصافية بين الأرجل على العمق يجب ألا تقل عن 100 مم.");
    }
    if (Number.isFinite(spec.heightMm) && Number.isFinite(spec.topThicknessMm) &&
        spec.heightMm - spec.topThicknessMm < 250) {
      errors.push("ارتفاع الأرجل الصافي يجب ألا يقل عن 250 مم.");
    }
  } else if (spec.kind === "bed") {
    const fields: Array<[number, number, number, string]> = [
      [spec.widthMm, 800, 2400, "عرض السرير"],
      [spec.lengthMm, 1800, 2400, "طول السرير"],
      [spec.headboardHeightMm, 500, 1800, "ارتفاع رأس السرير"],
      [spec.platformHeightMm, 150, 700, "ارتفاع قاعدة السرير"],
      [spec.railThicknessMm, 18, 80, "سماكة جوانب السرير"]
    ];
    for (const [value, min, max, label] of fields) {
      if (!Number.isSafeInteger(value) || value < min || value > max) errors.push(label + " يجب أن تكون عدداً صحيحاً بين " + min + " و" + max + " مم.");
    }
    if (!Number.isSafeInteger(spec.slatCount) || spec.slatCount < 4 || spec.slatCount > 40) errors.push("عدد عوارض قاعدة السرير يجب أن يكون بين 4 و40.");
    if (spec.headboardHeightMm < spec.platformHeightMm + 250) errors.push("يجب أن يتجاوز رأس السرير القاعدة بما لا يقل عن 250 مم.");
  } else if (spec.kind === "shelf") {
    const fields: Array<[number, number, number, string]> = [
      [spec.widthMm, 200, 2400, "عرض وحدة الرفوف"],
      [spec.heightMm, 300, 2800, "ارتفاع وحدة الرفوف"],
      [spec.depthMm, 120, 800, "عمق وحدة الرفوف"],
      [spec.boardThicknessMm, 12, 50, "سماكة ألواح الرفوف"]
    ];
    for (const [value, min, max, label] of fields) {
      if (!Number.isSafeInteger(value) || value < min || value > max) errors.push(label + " يجب أن تكون عدداً صحيحاً بين " + min + " و" + max + " مم.");
    }
    if (!Number.isSafeInteger(spec.shelfCount) || spec.shelfCount < 1 || spec.shelfCount > 20) errors.push("عدد الرفوف يجب أن يكون بين 1 و20.");
    if (spec.heightMm >= 300 && spec.shelfCount > 0 && spec.heightMm / (spec.shelfCount + 1) < 100) errors.push("المسافة الرأسية بين الرفوف يجب ألا تقل عن 100 مم.");
  } else if (spec.kind === "chair") {
    const fields: Array<[number, number, number, string]> = [
      [spec.widthMm, 350, 900, "عرض الكرسي"],
      [spec.depthMm, 350, 900, "عمق الكرسي"],
      [spec.heightMm, 650, 1400, "ارتفاع الكرسي"],
      [spec.seatHeightMm, 350, 550, "ارتفاع المقعد"],
      [spec.seatThicknessMm, 12, 60, "سماكة المقعد"],
      [spec.legSectionMm, 25, 80, "مقطع الأرجل"],
      [spec.backrestThicknessMm, 12, 50, "سماكة الظهر"]
    ];
    for (const [value, min, max, label] of fields) {
      if (!Number.isFinite(value) || !isIntegerInRange(value, min, max)) {
        errors.push(label + " يجب أن تكون عدداً صحيحاً بين " + min + " و" + max + " مم.");
      }
    }
    if (Number.isFinite(spec.heightMm) && Number.isFinite(spec.seatHeightMm) &&
        spec.heightMm - spec.seatHeightMm < 150) {
      errors.push("ارتفاع مسند الظهر فوق المقعد يجب ألا يقل عن 150 مم.");
    }
    if (Number.isFinite(spec.widthMm) && Number.isFinite(spec.legSectionMm) &&
        spec.widthMm - 2 * spec.legSectionMm < 200) {
      errors.push("العرض الصافي للمقعد بين الأرجل يجب ألا يقل عن 200 مم.");
    }
  } else {
    errors.push("نوع قطعة الأثاث غير مدعوم.");
  }
  return errors;
}

function materialPart(part: string, quantity: number, lengthMm: number, widthMm: number,
  thicknessMm: number, material: string, edgeBanding: string, grain: "length" | "width" | "none" = "length"): CutPart {
  const edgeBandingEdges = /all visible edges/i.test(edgeBanding)
    ? { length: 2, width: 2 }
    : /front|lower visible/i.test(edgeBanding) ? { length: 1, width: 0 } : { length: 0, width: 0 };
  return { part, quantity, lengthMm, widthMm, thicknessMm, material, edgeBanding, grain, edgeBandingEdges };
}

/**
 * Produces a first-pass, dimension-driven panel/solid-stock list for tables and chairs.
 * Joinery, structural load ratings, grain, kerf and machine operations are not inferred.
 */
export function buildFurnitureProductCutList(input: FurnitureProductSpec): CutListResult {
  const errors = validateFurnitureProduct(input);
  if (errors.length) throw new RangeError(errors.join(" "));
  const parts: CutPart[] = [];

  if (input.kind === "table") {
    const legLength = input.heightMm - input.topThicknessMm;
    const apronHeight = Math.max(80, Math.min(140, Math.round(input.heightMm * 0.12)));
    const clearWidth = input.widthMm - 2 * (input.legInsetMm + input.legSectionMm);
    const clearDepth = input.depthMm - 2 * (input.legInsetMm + input.legSectionMm);
    parts.push(
      materialPart("Table top", 1, input.widthMm, input.depthMm, input.topThicknessMm, input.finish + "-panel", "All visible edges"),
      materialPart("Table leg", 4, legLength, input.legSectionMm, input.legSectionMm, input.finish + "-solid-stock", "Solid stock; grain direction required"),
      materialPart("Long apron", 2, clearWidth, apronHeight, input.legSectionMm, input.finish + "-solid-stock", "Lower visible edge"),
      materialPart("Short apron", 2, clearDepth, apronHeight, input.legSectionMm, input.finish + "-solid-stock", "Lower visible edge")
    );
    return {
      parts,
      assumptions: [
        "Four straight square-section legs support one rectangular top.",
        "Four aprons are placed between the legs; apron height is a planning default derived from table height.",
        "Leg inset is measured from each outside edge to the outside face of the leg."
      ],
      warnings: [
        "This is a dimension-driven concept cut list, not a verified joinery drawing or structural design.",
        "Confirm apron joints, fasteners, corner blocks, edge treatment and actual stock dimensions before cutting.",
        "No live-load, stability, tipping, deflection, grain or moisture calculations are included.",
        "CNC machining allowance, grain matching and machine-specific toolpaths are not included; kerf and sheet nesting are estimated in the manufacturing panel."
      ]
    };
  }

  if (input.kind === "bed") {
    const innerWidth = input.widthMm - 2 * input.railThicknessMm;
    const innerLength = input.lengthMm - 2 * input.railThicknessMm;
    const slatWidth = Math.floor(innerLength / input.slatCount);
    parts.push(
      materialPart("Bed side rail", 2, input.lengthMm, input.platformHeightMm, input.railThicknessMm, input.finish + "-solid-stock", "Confirm rail profile and joints"),
      materialPart("Bed end rail", 2, innerWidth, input.platformHeightMm, input.railThicknessMm, input.finish + "-solid-stock", "Confirm rail profile and joints"),
      materialPart("Headboard panel", 1, input.widthMm, input.headboardHeightMm, Math.max(12, Math.round(input.railThicknessMm / 2)), input.finish + "-panel", "Visible face"),
      materialPart("Bed slat", input.slatCount, innerWidth, Math.max(50, slatWidth - 5), 18, input.finish + "-solid-stock", "Slat section is a planning assumption"),
      materialPart("Centre support rail", 1, innerLength, 60, 40, input.finish + "-solid-stock", "Required for wide spans; verify support legs")
    );
    return {
      parts,
      assumptions: [
        "Bed uses two side rails, two end rails, one headboard panel, evenly spaced slats and one centre support rail.",
        "Slat thickness is assumed to be 18 mm and slat gaps are not represented as a structural calculation.",
        "Platform height is used as the nominal rail height for this preliminary cut list."
      ],
      warnings: [
        "This is a concept cut list, not a certified bed frame or mattress support design.",
        "Verify span capacity, slat spacing, centre support legs, fasteners, joints and mattress compatibility before fabrication.",
        "No load, fatigue, deflection, tipping or material-grade calculations are included.",
        "CNC machining allowance, grain matching and machine-specific toolpaths are not included; kerf and sheet nesting are estimated in the manufacturing panel."
      ]
    };
  }

  if (input.kind === "shelf") {
    const sideHeight = input.heightMm;
    const innerWidth = input.widthMm - 2 * input.boardThicknessMm;
    parts.push(
      materialPart("Shelf side panel", 2, sideHeight, input.depthMm, input.boardThicknessMm, input.finish + "-panel", "Visible front edge"),
      materialPart("Top panel", 1, innerWidth, input.depthMm, input.boardThicknessMm, input.finish + "-panel", "Visible front edge"),
      materialPart("Bottom panel", 1, innerWidth, input.depthMm, input.boardThicknessMm, input.finish + "-panel", "Visible front edge"),
      materialPart("Adjustable shelf", input.shelfCount, innerWidth, input.depthMm, input.boardThicknessMm, input.finish + "-panel", "Verify pin-hole system and load"),
      materialPart("Back panel", 1, sideHeight, innerWidth, Math.max(3, Math.round(input.boardThicknessMm / 2)), input.finish + "-back-panel", "Thin backing; fastening method not specified", "none")
    );
    return {
      parts,
      assumptions: [
        "Shelf unit uses two full-height sides, top and bottom panels, the requested number of shelves and one thin back panel.",
        "Top and bottom panels fit between the side panels.",
        "The back panel is a preliminary thin panel; groove, rebate and fixing details are not modeled."
      ],
      warnings: [
        "This is a concept cut list, not a wall-fixing or structural shelf certification.",
        "Verify shelf span/load, panel material grade, back fixing, wall anchors and anti-tip restraints before use.",
        "No load, deflection, tipping or wall substrate calculations are included.",
        "Saw kerf, machining allowance, grain direction and optimized stock nesting are not included."
      ]
    };
  }

  const frontLegLength = input.seatHeightMm - input.seatThicknessMm;
  const backLegLength = input.heightMm;
  const clearSeatWidth = input.widthMm - 2 * input.legSectionMm;
  const railHeight = Math.max(50, Math.min(90, Math.round(input.seatHeightMm * 0.16)));
  parts.push(
    materialPart("Chair seat", 1, input.widthMm, input.depthMm, input.seatThicknessMm, input.finish + "-panel", "All visible edges"),
    materialPart("Front chair leg", 2, frontLegLength, input.legSectionMm, input.legSectionMm, input.finish + "-solid-stock", "Solid stock; grain direction required"),
    materialPart("Rear chair upright", 2, backLegLength, input.legSectionMm, input.legSectionMm, input.finish + "-solid-stock", "Solid stock; grain direction required"),
    materialPart("Side seat rail", 2, input.depthMm - 2 * input.legSectionMm, railHeight, input.legSectionMm, input.finish + "-solid-stock", "Hidden joint edges"),
    materialPart("Front and rear seat rail", 2, clearSeatWidth, railHeight, input.legSectionMm, input.finish + "-solid-stock", "Hidden joint edges"),
    materialPart("Backrest slat", 3, input.heightMm - input.seatHeightMm, Math.max(45, Math.floor(clearSeatWidth / 3)), input.backrestThicknessMm, input.finish + "-solid-stock", "Visible edges")
  );
  return {
    parts,
    assumptions: [
      "Chair uses a flat rectangular seat, four legs, four seat rails and three horizontal backrest slats.",
      "Rear uprights extend to the overall chair height; front legs end at the underside of the seat.",
      "Rail height and backrest slat width are planning defaults, not user-approved joinery dimensions."
    ],
    warnings: [
      "This is a concept cut list, not a certified chair design or proof of safe load capacity.",
      "Verify ergonomics, backrest angle, joint geometry, fasteners, bracing and stability before fabrication.",
      "No structural, fatigue, tipping, grain or moisture calculations are included.",
      "Saw kerf, machining allowance, grain matching and optimized stock nesting are not included."
    ]
  };
}

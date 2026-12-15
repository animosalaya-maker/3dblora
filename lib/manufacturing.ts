import { z } from "zod";
import type { EngineeringProjectModel } from "./engineering";
import { buildEngineeringPartsList, type EngineeringPart } from "./engineering-parts";


export const manufacturingOptionsSchema = z.object({
  materialName: z.string().trim().min(1).max(80),
  densityKgM3: z.number().finite().positive().max(30000),
  costPerKg: z.number().finite().min(0).max(1e7).nullable(),
  wastePercent: z.number().finite().min(0).max(100),
  kerfMm: z.number().finite().min(0).max(10)
}).strict();


export type ManufacturingOptions = {
  materialName: string;
  densityKgM3: number;
  costPerKg: number | null;
  wastePercent: number;
  kerfMm: number;
};

export type ManufacturingCutItem = {
  code: string;
  name: string;
  quantity: number | "غير محدد";
  shape: "box" | "cylinder" | "ring" | "unknown";
  blankWidthMm: number | null;
  blankHeightMm: number | null;
  thicknessMm: number | null;
  netCutAreaMm2: number | null;
  stockBlankAreaMm2: number | null;
  netVolumeMm3: number | null;
  estimatedKerfLossMm3: number | null;
  estimatedWasteVolumeMm3: number | null;
  estimatedGrossVolumeMm3: number | null;
  estimatedMassKg: number | null;
  estimatedCost: number | null;
  material: string;
  status: "estimated" | "geometry-required" | "quantity-required" | "not-included";
};

export type ManufacturingSummary = {
  material: string;
  wastePercent: number;
  kerfMm: number;
  cutItemTypes: number;
  estimatedUnitCount: number;
  unresolvedItemTypes: number;
  netCutAreaM2: number;
  grossCutAreaM2: number;
  netVolumeM3: number;
  grossVolumeM3: number;
  wasteVolumeM3: number;
  estimatedMassKg: number;
  estimatedCost: number | null;
  status: "preliminary-estimate";
};

export const defaultManufacturingOptions: ManufacturingOptions = {
  materialName: "Unspecified material",
  densityKgM3: 7850,
  costPerKg: null,
  wastePercent: 10,
  kerfMm: 2
};

function validateOptions(options: ManufacturingOptions): void {
  if (!options.materialName.trim() || options.materialName.length > 80) {
    throw new RangeError("Material name must contain 1 to 80 characters.");
  }
  if (!Number.isFinite(options.densityKgM3) || options.densityKgM3 <= 0 || options.densityKgM3 > 30000) {
    throw new RangeError("Material density must be between 0 and 30000 kg/m³.");
  }
  if (options.costPerKg !== null && (!Number.isFinite(options.costPerKg) || options.costPerKg < 0 || options.costPerKg > 1e7)) {
    throw new RangeError("Material cost per kg is outside the supported range.");
  }
  if (!Number.isFinite(options.wastePercent) || options.wastePercent < 0 || options.wastePercent > 100) {
    throw new RangeError("Waste allowance must be between 0 and 100 percent.");
  }
  if (!Number.isFinite(options.kerfMm) || options.kerfMm < 0 || options.kerfMm > 10) {
    throw new RangeError("Cut kerf must be between 0 and 10 mm.");
  }
}

function getCutGeometry(part: EngineeringPart) {
  // Dimensions alone do not identify a cut profile. Never infer a ring (the fallback below)\n  // when a custom part has no supported shape explicitly selected.\n  if (!part.shape || !["box", "cylinder", "ring"].includes(part.shape) || !part.dimensions) return null;
  const { width, height, depth } = part.dimensions;
  if (![width, height, depth].every(value => Number.isFinite(value) && value > 0 && value <= 10000)) return null;
  if (part.shape === "ring" && depth >= width) return null;

  const area = part.shape === "box"
    ? width * depth
    : part.shape === "cylinder"
      ? Math.PI * (width / 2) * (depth / 2)
      : Math.PI * ((width / 2) ** 2 - (depth / 2) ** 2);
  const volume = part.shape === "box"
    ? width * height * depth
    : part.shape === "cylinder"
      ? Math.PI * (width / 2) * (depth / 2) * height
      : Math.PI * ((width / 2) ** 2 - (depth / 2) ** 2) * height;
  return { width, height, depth, area, volume, shape: part.shape };
}

/** Generates one manufacturing blank row per component type; missing geometry stays explicitly unresolved. */
export function buildManufacturingCutList(
  model: EngineeringProjectModel,
  options: ManufacturingOptions = defaultManufacturingOptions
): ManufacturingCutItem[] {
  validateOptions(options);
  // Manufacturing geometry and export dimensions are currently defined in millimetres only.
  // Reject inch-based models rather than silently labelling inch values as mm.
  if (model.units !== "mm") {
    throw new RangeError("Manufacturing estimates and exports currently require model units in millimetres (mm). Convert the model to mm before exporting.");
  }
  return buildEngineeringPartsList(model).map(part => {
    if (part.quantity === 0) {
      return {
        code: part.code, name: part.name, quantity: 0, shape: part.shape ?? "unknown",
        blankWidthMm: null, blankHeightMm: null, thicknessMm: null,
        netCutAreaMm2: null, stockBlankAreaMm2: null, netVolumeMm3: null, estimatedKerfLossMm3: null, estimatedWasteVolumeMm3: null, estimatedGrossVolumeMm3: null,
        estimatedMassKg: null, estimatedCost: null, material: options.materialName,
        status: "not-included"
      };
    }
    if (typeof part.quantity !== "number") {
      return {
        code: part.code, name: part.name, quantity: part.quantity, shape: part.shape ?? "unknown",
        blankWidthMm: null, blankHeightMm: null, thicknessMm: null,
        netCutAreaMm2: null, stockBlankAreaMm2: null, netVolumeMm3: null, estimatedKerfLossMm3: null, estimatedWasteVolumeMm3: null, estimatedGrossVolumeMm3: null,
        estimatedMassKg: null, estimatedCost: null, material: options.materialName,
        status: "quantity-required"
      };
    }
    const geometry = getCutGeometry(part);
    if (!geometry) {
      return {
        code: part.code, name: part.name, quantity: part.quantity, shape: part.shape ?? "unknown",
        blankWidthMm: null, blankHeightMm: null, thicknessMm: null,
        netCutAreaMm2: null, stockBlankAreaMm2: null, netVolumeMm3: null, estimatedKerfLossMm3: null, estimatedWasteVolumeMm3: null, estimatedGrossVolumeMm3: null,
        estimatedMassKg: null, estimatedCost: null, material: options.materialName,
        status: "geometry-required"
      };
    }
    const netArea = geometry.area * part.quantity;
    const stockBlankArea = (geometry.shape === "box"
      ? geometry.width * geometry.depth
      : geometry.shape === "ring"
        ? Math.PI * (geometry.width / 2) ** 2
        : geometry.area) * part.quantity;
    const netVolume = geometry.volume * part.quantity;
    // Flat panels and annular profiles lose material along their cut paths.
    // Round/elliptical bar stock is sawn across its cross-section.
    const kerfLoss = geometry.shape === "box"
      ? 2 * (geometry.width + geometry.depth) * options.kerfMm * geometry.height * part.quantity
      : geometry.shape === "ring"
        ? Math.PI * (geometry.width + geometry.depth) * options.kerfMm * geometry.height * part.quantity
        : geometry.area * options.kerfMm * part.quantity;
    const wasteVolume = (netVolume + kerfLoss) * options.wastePercent / 100;
    const grossVolume = netVolume + kerfLoss + wasteVolume;
    const mass = grossVolume / 1e9 * options.densityKgM3;
    return {
      code: part.code, name: part.name, quantity: part.quantity, shape: geometry.shape,
      blankWidthMm: geometry.shape === "box" ? geometry.width : geometry.width,
      blankHeightMm: geometry.shape === "ring" ? geometry.width : geometry.depth,
      thicknessMm: geometry.height,
      netCutAreaMm2: netArea,
      stockBlankAreaMm2: stockBlankArea,
      netVolumeMm3: netVolume,
      estimatedKerfLossMm3: kerfLoss,
      estimatedWasteVolumeMm3: wasteVolume,
      estimatedGrossVolumeMm3: grossVolume,
      estimatedMassKg: mass,
      estimatedCost: options.costPerKg === null ? null : mass * options.costPerKg,
      material: options.materialName,
      status: "estimated"
    };
  });
}

export function buildManufacturingSummary(
  items: ManufacturingCutItem[],
  options: ManufacturingOptions = defaultManufacturingOptions
): ManufacturingSummary {
  validateOptions(options);
  const ready = items.filter(item => item.status === "estimated");
  const sum = (key: "netCutAreaMm2" | "stockBlankAreaMm2" | "netVolumeMm3" | "estimatedKerfLossMm3" | "estimatedWasteVolumeMm3" | "estimatedGrossVolumeMm3" | "estimatedMassKg" | "estimatedCost") =>
    ready.reduce((total, item) => total + (item[key] ?? 0), 0);
  return {
    material: options.materialName,
    wastePercent: options.wastePercent,
    kerfMm: options.kerfMm,
    cutItemTypes: ready.length,
    estimatedUnitCount: ready.reduce((total, item) => total + (typeof item.quantity === "number" ? item.quantity : 0), 0),
    unresolvedItemTypes: items.filter(item => item.status === "geometry-required" || item.status === "quantity-required").length,
    netCutAreaM2: sum("netCutAreaMm2") / 1e6,
    grossCutAreaM2: sum("stockBlankAreaMm2") / 1e6 * (1 + options.wastePercent / 100),
    netVolumeM3: sum("netVolumeMm3") / 1e9,
    grossVolumeM3: sum("estimatedGrossVolumeMm3") / 1e9,
    wasteVolumeM3: sum("estimatedWasteVolumeMm3") / 1e9,
    estimatedMassKg: sum("estimatedMassKg"),
    estimatedCost: options.costPerKg === null ? null : sum("estimatedCost"),
    status: "preliminary-estimate"
  };
}

function csvCell(value: string | number): string {
  // Numeric measurements are data, not formulas; only neutralize user-controlled text.
  const text = String(value);
  const safe = typeof value === "number" || !/^\s*[=+\-@]/.test(text) ? text : "'" + text;
  return '"' + safe.replace(/"/g, '""') + '"';
}

export function manufacturingCutListCsv(items: ManufacturingCutItem[]): string {
  const rows = [
    ["Part code", "Part", "Quantity", "Shape", "Blank width (mm)", "Blank height (mm)", "Thickness (mm)", "Net profile area (mm2)", "Stock blank area (mm2)", "Net volume (mm3)", "Kerf loss (mm3)", "Waste allowance volume (mm3)", "Gross volume incl. kerf and waste (mm3)", "Estimated mass (kg)", "Estimated cost", "Material", "Status"],
    ...items.map(item => [item.code, item.name, item.quantity, item.shape, item.blankWidthMm ?? "", item.blankHeightMm ?? "", item.thicknessMm ?? "", item.netCutAreaMm2 ?? "", item.stockBlankAreaMm2 ?? "", item.netVolumeMm3 ?? "", item.estimatedKerfLossMm3 ?? "", item.estimatedWasteVolumeMm3 ?? "", item.estimatedGrossVolumeMm3 ?? "", item.estimatedMassKg ?? "", item.estimatedCost ?? "", item.material, item.status])
  ];
  return "\uFEFF" + rows.map(row => row.map(value => csvCell(value)).join(",")).join("\r\n");
}

export function manufacturingAssemblyStepsCsv(items: ManufacturingCutItem[]): string {
  const steps = buildManufacturingAssemblySteps(items);
  const rows = [["Sequence", "Part code", "Part", "Quantity", "Operations", "Status"], ...steps.map(step => [step.sequence, step.code, step.name, step.quantity, step.operations.join("; "), step.status])];
  return "\uFEFF" + rows.map(row => row.map(value => csvCell(value)).join(",")).join("\r\n");
}

export function manufacturingSummaryCsv(summary: ManufacturingSummary): string {
  const rows = [
    ["Material", "Waste (%)", "Kerf (mm)", "Cut item types", "Estimated units", "Unresolved types", "Net cut area (m2)", "Gross cut area (m2)", "Net volume (m3)", "Kerf loss (m3)", "Waste allowance volume (m3)", "Gross volume (m3)", "Estimated mass (kg)", "Estimated cost", "Status"],
    [summary.material, summary.wastePercent, summary.kerfMm, summary.cutItemTypes, summary.estimatedUnitCount, summary.unresolvedItemTypes, summary.netCutAreaM2, summary.grossCutAreaM2, summary.netVolumeM3, Math.max(0, summary.grossVolumeM3 - summary.netVolumeM3 - summary.wasteVolumeM3), summary.wasteVolumeM3, summary.grossVolumeM3, summary.estimatedMassKg, summary.estimatedCost ?? "Not provided", summary.status]
  ];
  return "\uFEFF" + rows.map(row => row.map(value => csvCell(value)).join(",")).join("\r\n");
}

/** Shape-aware preliminary part workflows; these are not a validated product assembly sequence. */
export function buildManufacturingAssemblySteps(items: ManufacturingCutItem[]) {
  return items.map((item, index) => {
    let operations: string[];
    if (item.status === "not-included") {
      operations = ["No production required; quantity is zero"];
    } else if (item.status !== "estimated") {
      operations = ["Complete missing quantity or geometry", "Approve the component drawing before production"];
    } else if (item.shape === "box") {
      operations = [
        "Verify material grade, stock thickness and drawing revision",
        "Cut rectangular blank to the listed width and height",
        "Machine only the holes, slots and features shown on the approved drawing",
        "Deburr; inspect width, height and thickness",
        "Record inspection and confirm fit against the approved assembly drawing"
      ];
    } else if (item.shape === "cylinder" && item.blankWidthMm !== null && item.blankHeightMm !== null && Math.abs(item.blankWidthMm - item.blankHeightMm) > 1e-9) {
      operations = [
        "Verify elliptical stock material grade and major/minor axes",
        "Cut elliptical stock to the listed axial length",
        "Machine the elliptical outside profile and end faces to the approved drawing",
        "Deburr; inspect both profile axes and overall length",
        "Record inspection and confirm fit against the approved assembly drawing"
      ];
    } else if (item.shape === "cylinder") {
      operations = [
        "Verify round-stock material grade and diameter",
        "Cut round stock to the listed length",
        "Face ends and machine the outside diameter to the approved drawing",
        "Deburr; inspect diameter and overall length",
        "Record inspection and confirm fit against the approved assembly drawing"
      ];
    } else if (item.shape === "ring") {
      operations = [
        "Verify ring stock material grade and outside/inside diameters",
        "Prepare annular blank using the listed nominal diameters",
        "Machine the bore, outside diameter and faces to the approved drawing",
        "Deburr; inspect bore, outside diameter and thickness",
        "Record inspection and confirm fit against the approved assembly drawing"
      ];
    } else {
      operations = ["Confirm manufacturing geometry and process with the responsible engineer"];
    }
    return {
      sequence: index + 1,
      code: item.code,
      name: item.name,
      quantity: item.quantity,
      operations,
      status: item.status === "estimated" ? "preliminary" as const : item.status === "not-included" ? "not-included" as const : "blocked" as const
    };
  });
}

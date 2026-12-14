import type { EngineeringProjectModel } from "./engineering";
import { buildEngineeringPartsList, type EngineeringPart } from "./engineering-parts";

export type EngineeringMaterialOptions = {
  materialName: string;
  densityKgM3: number;
  costPerKg: number | null;
  wastePercent: number;
  kerfMm: number;
};

export type EngineeringCutItem = {
  code: string;
  name: string;
  quantity: number | "غير محدد";
  shape: "box" | "cylinder" | "ring" | "unknown";
  blankWidthMm: number | null;
  blankLengthMm: number | null;
  innerDiameterMm: number | null;
  thicknessMm: number | null;
  cutLengthMm: number | null;
  netVolumeMm3: number | null;
  kerfLossMm3: number | null;
  grossVolumeMm3: number | null;
  estimatedMassKg: number | null;
  estimatedCost: number | null;
  material: string;
  status: "estimated" | "geometry-required" | "quantity-required" | "not-included";
};

export type EngineeringMaterialSummary = {
  material: string;
  densityKgM3: number;
  wastePercent: number;
  kerfMm: number;
  componentTypes: number;
  estimatedUnits: number;
  unresolvedTypes: number;
  netVolumeM3: number;
  kerfLossM3: number;
  grossVolumeM3: number;
  estimatedMassKg: number;
  estimatedCost: number | null;
  status: "preliminary-estimate";
};

export const defaultEngineeringMaterialOptions: EngineeringMaterialOptions = {
  materialName: "Steel (reference density)",
  densityKgM3: 7850,
  costPerKg: null,
  wastePercent: 10,
  kerfMm: 2
};

function validateOptions(options: EngineeringMaterialOptions): void {
  if (!options.materialName.trim() || options.materialName.length > 80) throw new RangeError("Material name must contain 1 to 80 characters.");
  if (!Number.isFinite(options.densityKgM3) || options.densityKgM3 <= 0 || options.densityKgM3 > 30000) throw new RangeError("Material density must be between 0 and 30000 kg/m³.");
  if (options.costPerKg !== null && (!Number.isFinite(options.costPerKg) || options.costPerKg < 0 || options.costPerKg > 1e7)) throw new RangeError("Material cost per kg is outside the supported range.");
  if (!Number.isFinite(options.wastePercent) || options.wastePercent < 0 || options.wastePercent > 100) throw new RangeError("Waste allowance must be between 0 and 100 percent.");
  if (!Number.isFinite(options.kerfMm) || options.kerfMm < 0 || options.kerfMm > 10) throw new RangeError("Cut kerf must be between 0 and 10 mm.");
}

function geometry(part: EngineeringPart) {
  if (!part.shape || !part.dimensions) return null;
  const { width, height, depth } = part.dimensions;
  if (![width, height, depth].every(value => Number.isFinite(value) && value > 0 && value <= 10000)) return null;
  if (part.shape === "ring" && depth >= width) return null;
  const volume = part.shape === "box"
    ? width * height * depth
    : part.shape === "cylinder"
      ? Math.PI * (width / 2) ** 2 * height
      : Math.PI * ((width / 2) ** 2 - (depth / 2) ** 2) * height;
  const cutLength = part.shape === "box"
    ? 2 * (width + depth)
    : part.shape === "cylinder"
      ? height
      : Math.PI * (width + depth);
  const kerfLossPerUnit = part.shape === "cylinder"
    ? Math.PI * (width / 2) ** 2
    : cutLength * height;
  return { width, height, depth, volume, cutLength, kerfLossPerUnit, shape: part.shape };
}

function csvCell(value: string | number): string {
  const raw = String(value);
  const firstNonWhitespace = raw.trimStart().charAt(0);
  const safe = ["=", "+", "-", "@"].includes(firstNonWhitespace) ? "'" + raw : raw;
  return '"' + safe.replace(/"/g, '""') + '"';
}

/** Calculates preliminary material estimates only for custom parts with explicit dimensions.
 * Standard discipline components remain unresolved until their manufacturing geometry is defined.
 */
export function buildEngineeringCutList(
  model: EngineeringProjectModel,
  options: EngineeringMaterialOptions = defaultEngineeringMaterialOptions
): EngineeringCutItem[] {
  validateOptions(options);
  return buildEngineeringPartsList(model).map((part) => {
    const shape = part.shape ?? "unknown";
    if (typeof part.quantity !== "number") {
      return { code: part.code, name: part.name, quantity: part.quantity, shape, blankWidthMm: null, blankLengthMm: null, innerDiameterMm: null, thicknessMm: null, cutLengthMm: null, netVolumeMm3: null, kerfLossMm3: null, grossVolumeMm3: null, estimatedMassKg: null, estimatedCost: null, material: options.materialName, status: "quantity-required" };
    }
    if (part.quantity === 0) {
      return { code: part.code, name: part.name, quantity: 0, shape, blankWidthMm: null, blankLengthMm: null, innerDiameterMm: null, thicknessMm: null, cutLengthMm: null, netVolumeMm3: null, kerfLossMm3: null, grossVolumeMm3: null, estimatedMassKg: null, estimatedCost: null, material: options.materialName, status: "not-included" };
    }
    const g = geometry(part);
    if (!g) {
      return { code: part.code, name: part.name, quantity: part.quantity, shape, blankWidthMm: null, blankLengthMm: null, innerDiameterMm: null, thicknessMm: null, cutLengthMm: null, netVolumeMm3: null, kerfLossMm3: null, grossVolumeMm3: null, estimatedMassKg: null, estimatedCost: null, material: options.materialName, status: "geometry-required" };
    }
    const netVolumeMm3 = g.volume * part.quantity;
    const cutLengthMm = g.cutLength * part.quantity;
    const kerfLossMm3 = g.kerfLossPerUnit * options.kerfMm * part.quantity;
    const grossVolumeMm3 = (netVolumeMm3 + kerfLossMm3) * (1 + options.wastePercent / 100);
    const estimatedMassKg = grossVolumeMm3 / 1e9 * options.densityKgM3;
    return {
      code: part.code, name: part.name, quantity: part.quantity, shape: g.shape,
      blankWidthMm: g.width, blankLengthMm: g.shape === "box" ? g.depth : g.shape === "cylinder" ? g.height : g.width,
      innerDiameterMm: g.shape === "ring" ? g.depth : null, thicknessMm: g.shape === "cylinder" ? null : g.height, cutLengthMm, netVolumeMm3, kerfLossMm3, grossVolumeMm3,
      estimatedMassKg, estimatedCost: options.costPerKg === null ? null : estimatedMassKg * options.costPerKg,
      material: options.materialName, status: "estimated"
    };
  });
}

export function buildEngineeringMaterialSummary(
  items: EngineeringCutItem[],
  options: EngineeringMaterialOptions = defaultEngineeringMaterialOptions
): EngineeringMaterialSummary {
  validateOptions(options);
  const ready = items.filter(item => item.status === "estimated");
  const sum = (key: "netVolumeMm3" | "kerfLossMm3" | "grossVolumeMm3" | "estimatedMassKg" | "estimatedCost") =>
    ready.reduce((total, item) => total + (item[key] ?? 0), 0);
  return {
    material: options.materialName, densityKgM3: options.densityKgM3, wastePercent: options.wastePercent, kerfMm: options.kerfMm,
    componentTypes: ready.length, estimatedUnits: ready.reduce((total, item) => total + (typeof item.quantity === "number" ? item.quantity : 0), 0),
    unresolvedTypes: items.filter(item => item.status === "geometry-required" || item.status === "quantity-required").length,
    netVolumeM3: sum("netVolumeMm3") / 1e9, kerfLossM3: sum("kerfLossMm3") / 1e9, grossVolumeM3: sum("grossVolumeMm3") / 1e9,
    estimatedMassKg: sum("estimatedMassKg"), estimatedCost: options.costPerKg === null ? null : sum("estimatedCost"),
    status: "preliminary-estimate"
  };
}

export function engineeringCutListCsv(items: EngineeringCutItem[]): string {
  const rows = [
    ["Code", "Part", "Quantity", "Shape", "Blank width / outer diameter (mm)", "Blank length (mm)", "Inner diameter (mm)", "Thickness (mm)", "Cut length (mm)", "Net volume (mm3)", "Kerf loss (mm3)", "Gross volume (mm3)", "Estimated mass (kg)", "Estimated cost", "Material", "Status"],
    ...items.map(item => [item.code, item.name, item.quantity, item.shape, item.blankWidthMm ?? "", item.blankLengthMm ?? "", item.innerDiameterMm ?? "", item.thicknessMm ?? "", item.cutLengthMm ?? "", item.netVolumeMm3 ?? "", item.kerfLossMm3 ?? "", item.grossVolumeMm3 ?? "", item.estimatedMassKg ?? "", item.estimatedCost ?? "", item.material, item.status])
  ];
  return "\uFEFF" + rows.map(row => row.map(value => csvCell(String(value))).join(",")).join("\r\n");
}

export function engineeringMaterialSummaryCsv(summary: EngineeringMaterialSummary): string {
  const rows = [
    ["Material", "Density (kg/m3)", "Waste (%)", "Kerf (mm)", "Component types", "Estimated units", "Unresolved types", "Net volume (m3)", "Kerf loss (m3)", "Gross volume (m3)", "Estimated mass (kg)", "Estimated cost", "Status"],
    [summary.material, summary.densityKgM3, summary.wastePercent, summary.kerfMm, summary.componentTypes, summary.estimatedUnits, summary.unresolvedTypes, summary.netVolumeM3, summary.kerfLossM3, summary.grossVolumeM3, summary.estimatedMassKg, summary.estimatedCost ?? "Not provided", summary.status]
  ];
  return "\uFEFF" + rows.map(row => row.map(value => csvCell(String(value))).join(",")).join("\r\n");
}

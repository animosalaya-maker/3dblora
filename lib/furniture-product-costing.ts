import type { CutPart } from "./cutlist";

export type FurnitureCostInputs = {
  currency: string;
  panelPricePerM2: number | null;
  solidPricePerM3: number | null;
  hardwareAllowance: number | null;
  wastePercent: number;
};

export type FurnitureCostLine = {
  code: "PANELS" | "SOLID_STOCK" | "HARDWARE";
  label: string;
  quantity: number;
  unit: "m²" | "m³" | "allowance";
  unitPrice: number | null;
  total: number | null;
};

export type FurnitureCostEstimate = {
  currency: string;
  panelAreaM2: number;
  solidVolumeM3: number;
  lines: FurnitureCostLine[];
  pricedSubtotal: number;
  missingPrices: string[];
  fullyPriced: boolean;
  status: "preliminary-estimate";
};

function checkedPrice(value: number | null, label: string): number | null {
  if (value === null) return null;
  if (!Number.isFinite(value) || value < 0 || value > 1e9) {
    throw new RangeError(label + " must be a finite non-negative amount.");
  }
  return value;
}

/** Uses user-entered rates only; no currency, supplier quote or hardware cost is assumed. */
export function estimateFurnitureProductCost(parts: CutPart[], inputs: FurnitureCostInputs): FurnitureCostEstimate {
  const currency = inputs.currency.trim().toUpperCase();
  if (!/^[A-Z]{3,8}$/.test(currency)) throw new RangeError("Currency must be a 3 to 8 character code.");
  if (!Number.isFinite(inputs.wastePercent) || inputs.wastePercent < 0 || inputs.wastePercent > 50) {
    throw new RangeError("Waste percentage must be between 0 and 50.");
  }
  if (!Array.isArray(parts) || parts.length > 500) throw new RangeError("Furniture cut list is invalid.");
  let panelAreaMm2 = 0;
  let solidVolumeMm3 = 0;
  let totalUnits = 0;
  for (const part of parts) {
    if (!Number.isSafeInteger(part.quantity) || part.quantity < 1 || part.quantity > 5000 ||
        !Number.isSafeInteger(part.lengthMm) || part.lengthMm < 1 || part.lengthMm > 10000 ||
        !Number.isSafeInteger(part.widthMm) || part.widthMm < 1 || part.widthMm > 10000 ||
        !Number.isSafeInteger(part.thicknessMm) || part.thicknessMm < 1 || part.thicknessMm > 1000) {
      throw new RangeError("Furniture cut-list dimensions and quantities must be positive whole numbers.");
    }
    totalUnits += part.quantity;
    if (totalUnits > 5000) throw new RangeError("Furniture cost estimate exceeds 5000 individual parts.");
    const area = part.quantity * part.lengthMm * part.widthMm;
    if (part.material.endsWith("-panel")) panelAreaMm2 += area;
    else if (part.material.endsWith("-solid-stock")) solidVolumeMm3 += area * part.thicknessMm;
    else throw new RangeError("Furniture material type must identify panel or solid stock: " + part.material);
  }
  const factor = 1 + inputs.wastePercent / 100;
  const panelAreaM2 = panelAreaMm2 / 1e6 * factor;
  const solidVolumeM3 = solidVolumeMm3 / 1e9 * factor;
  if (!Number.isFinite(panelAreaM2) || !Number.isFinite(solidVolumeM3)) throw new RangeError("Furniture material quantities exceed supported calculation limits.");
  const panelPrice = checkedPrice(inputs.panelPricePerM2, "Panel price");
  const solidPrice = checkedPrice(inputs.solidPricePerM3, "Solid-stock price");
  const hardware = checkedPrice(inputs.hardwareAllowance, "Hardware allowance");
  const lines: FurnitureCostLine[] = [
    { code: "PANELS", label: "ألواح ومسطحات", quantity: panelAreaM2, unit: "m²", unitPrice: panelPrice, total: panelPrice === null ? null : panelAreaM2 * panelPrice },
    { code: "SOLID_STOCK", label: "خشب مصمت ومقاطع", quantity: solidVolumeM3, unit: "m³", unitPrice: solidPrice, total: solidPrice === null ? null : solidVolumeM3 * solidPrice },
    { code: "HARDWARE", label: "مخصص الإكسسوارات والتجميع", quantity: 1, unit: "allowance", unitPrice: hardware, total: hardware }
  ];
  const missingPrices = lines.filter(line => line.total === null).map(line => line.code);
  return {
    currency, panelAreaM2, solidVolumeM3, lines,
    pricedSubtotal: lines.reduce((sum, line) => sum + (line.total ?? 0), 0),
    missingPrices, fullyPriced: missingPrices.length === 0,
    status: "preliminary-estimate"
  };
}

import type { MaterialRequirement } from "./cutlist";

export type CabinetCostInputs = {
  currency: string;
  sheetCount: number;
  sheetUnitPrice: number | null;
  unitPrices: Record<string, number | null | undefined>;
  unplacedSheetParts?: number;
};

export type CabinetCostLine = {
  code: string;
  item: string;
  quantity: number;
  unit: string;
  unitPrice: number | null;
  total: number | null;
  basis: "calculated" | "estimated";
};

export type CabinetCostEstimate = {
  currency: string;
  lines: CabinetCostLine[];
  pricedSubtotal: number;
  missingPriceCodes: string[];
  fullyPriced: boolean;
  unresolvedSheetParts: number;
  status: "preliminary-estimate";
};

function validPrice(value: number | null | undefined, label: string): number | null {
  if (value === null || value === undefined) return null;
  if (!Number.isFinite(value) || value < 0 || value > 1e9) {
    throw new RangeError(label + " must be a finite non-negative amount.");
  }
  return value;
}

/**
 * Calculates a user-priced cabinet takeoff. Panel sheet count is supplied by the
 * caller and may be an area-only lower bound; this function never presents it as
 * an optimized nesting result or a final supplier quote.
 */
export function estimateCabinetCost(
  materials: MaterialRequirement[],
  inputs: CabinetCostInputs
): CabinetCostEstimate {
  const currency = inputs.currency.trim().toUpperCase();
  if (!/^[A-Z]{3,8}$/.test(currency)) {
    throw new RangeError("Currency must be a 3 to 8 character currency code.");
  }
  if (!Number.isInteger(inputs.sheetCount) || inputs.sheetCount < 0 || inputs.sheetCount > 10000) {
    throw new RangeError("Sheet count must be a whole number between 0 and 10000.");
  }

  const unresolvedSheetParts = inputs.unplacedSheetParts ?? 0;
  if (!Number.isInteger(unresolvedSheetParts) || unresolvedSheetParts < 0 || unresolvedSheetParts > 5000) {
    throw new RangeError("Unplaced sheet part count must be a whole number between 0 and 5000.");
  }
  const sheetPrice = validPrice(inputs.sheetUnitPrice, "Sheet unit price");
  const lines: CabinetCostLine[] = [{
    code: "MAT-SHEET",
    item: "ألواح خام قياسية",
    quantity: inputs.sheetCount,
    unit: "sheet",
    unitPrice: sheetPrice,
    total: sheetPrice === null ? null : inputs.sheetCount * sheetPrice,
    basis: "estimated"
  }];

  for (const item of materials) {
    // Individual panel pieces are represented by the raw-sheet line above.
    if (item.code.startsWith("PANEL-")) continue;
    if (!Number.isFinite(item.quantity) || item.quantity < 0) {
      throw new RangeError("Material quantity must be finite and non-negative: " + item.code);
    }
    const unitPrice = validPrice(inputs.unitPrices[item.code], item.code);
    lines.push({
      code: item.code,
      item: item.item,
      quantity: item.quantity,
      unit: item.unit,
      unitPrice,
      total: unitPrice === null ? null : item.quantity * unitPrice,
      basis: item.basis
    });
  }

  const missingPriceCodes = lines.filter(line => line.unitPrice === null).map(line => line.code);
  const pricedSubtotal = lines.reduce((sum, line) => sum + (line.total ?? 0), 0);
  return {
    currency,
    lines,
    pricedSubtotal,
    missingPriceCodes,
    fullyPriced: missingPriceCodes.length === 0 && unresolvedSheetParts === 0,
    unresolvedSheetParts,
    status: "preliminary-estimate"
  };
}

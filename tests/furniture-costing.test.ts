import test from "node:test";
import assert from "node:assert/strict";
import { estimateCabinetCost } from "../lib/furniture-costing";
import type { MaterialRequirement } from "../lib/cutlist";

const materials: MaterialRequirement[] = [
  { code: "PANEL-01", item: "Side panel", quantity: 2, unit: "piece", specification: "18 mm", basis: "calculated" },
  { code: "HW-HINGE", item: "مفصلة باب", quantity: 8, unit: "piece", specification: "concealed", basis: "estimated" },
  { code: "MAT-EDGE", item: "شريط تلبيس", quantity: 12, unit: "meter", specification: "edge", basis: "estimated" }
];

test("cabinet cost estimate prices sheet stock and hardware without double-counting panel pieces", () => {
  const estimate = estimateCabinetCost(materials, {
    currency: "usd",
    sheetCount: 3,
    sheetUnitPrice: 20,
    unitPrices: { "HW-HINGE": 2, "MAT-EDGE": 0.5 }
  });

  assert.equal(estimate.currency, "USD");
  assert.equal(estimate.fullyPriced, true);
  assert.deepEqual(estimate.missingPriceCodes, []);
  assert.equal(estimate.lines.length, 3);
  assert.equal(estimate.pricedSubtotal, 3 * 20 + 8 * 2 + 12 * 0.5);
});

test("missing supplier prices remain explicitly unpriced", () => {
  const estimate = estimateCabinetCost(materials, {
    currency: "EUR",
    sheetCount: 2,
    sheetUnitPrice: 15,
    unitPrices: { "HW-HINGE": 1.25 }
  });

  assert.equal(estimate.fullyPriced, false);
  assert.deepEqual(estimate.missingPriceCodes, ["MAT-EDGE"]);
  assert.equal(estimate.lines.find(line => line.code === "MAT-EDGE")?.total, null);
});

test("unplaced panels prevent the estimate from being marked fully priced", () => {
  const estimate = estimateCabinetCost(materials, {
    currency: "USD",
    sheetCount: 2,
    sheetUnitPrice: 20,
    unitPrices: { "HW-HINGE": 2, "MAT-EDGE": 0.5 },
    unplacedSheetParts: 1
  });

  assert.equal(estimate.unresolvedSheetParts, 1);
  assert.equal(estimate.fullyPriced, false);
});

test("cabinet cost estimate rejects invalid prices, currency and sheet counts", () => {
  assert.throws(() => estimateCabinetCost(materials, {
    currency: "USD", sheetCount: 1.5, sheetUnitPrice: 10, unitPrices: {}
  }), /Sheet count/);
  assert.throws(() => estimateCabinetCost(materials, {
    currency: "US", sheetCount: 1, sheetUnitPrice: 10, unitPrices: {}
  }), /Currency/);
  assert.throws(() => estimateCabinetCost(materials, {
    currency: "USD", sheetCount: 1, sheetUnitPrice: Number.NaN, unitPrices: {}
  }), /finite non-negative/);
});

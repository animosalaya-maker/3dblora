import test from "node:test";
import assert from "node:assert/strict";
import { buildFurnitureProductCutList, type TableSpec } from "../lib/furniture-products";
import { estimateFurnitureProductCost } from "../lib/furniture-product-costing";

const table: TableSpec = {
  kind: "table", widthMm: 1200, depthMm: 700, heightMm: 750,
  topThicknessMm: 30, legSectionMm: 60, legInsetMm: 50, finish: "oak"
};
const parts = buildFurnitureProductCutList(table).parts;

test("furniture cost estimate separates panel area from solid-stock volume", () => {
  const estimate = estimateFurnitureProductCost(parts, {
    currency: "TRY", panelPricePerM2: 100, solidPricePerM3: 5000,
    hardwareAllowance: 75, wastePercent: 10
  });
  assert.ok(estimate.panelAreaM2 > 0.9);
  assert.ok(estimate.solidVolumeM3 > 0);
  assert.equal(estimate.fullyPriced, true);
  assert.equal(estimate.missingPrices.length, 0);
  assert.ok(estimate.pricedSubtotal > 75);
});

test("missing user prices remain visible and are not fabricated", () => {
  const estimate = estimateFurnitureProductCost(parts, {
    currency: "EUR", panelPricePerM2: 100, solidPricePerM3: null,
    hardwareAllowance: null, wastePercent: 0
  });
  assert.deepEqual(estimate.missingPrices, ["SOLID_STOCK", "HARDWARE"]);
  assert.equal(estimate.fullyPriced, false);
  assert.equal(estimate.lines.find(line => line.code === "SOLID_STOCK")?.total, null);
});

test("cost estimate rejects invalid currency, rates, waste and cut-list dimensions", () => {
  assert.throws(() => estimateFurnitureProductCost(parts, {
    currency: "US", panelPricePerM2: 1, solidPricePerM3: 1, hardwareAllowance: 0, wastePercent: 0
  }));
  assert.throws(() => estimateFurnitureProductCost(parts, {
    currency: "USD", panelPricePerM2: -1, solidPricePerM3: 1, hardwareAllowance: 0, wastePercent: 0
  }));
  assert.throws(() => estimateFurnitureProductCost(parts, {
    currency: "USD", panelPricePerM2: 1, solidPricePerM3: 1, hardwareAllowance: 0, wastePercent: 51
  }));
  assert.throws(() => estimateFurnitureProductCost([{ ...parts[0], quantity: 1.5 }], {
    currency: "USD", panelPricePerM2: 1, solidPricePerM3: 1, hardwareAllowance: 0, wastePercent: 0
  }));
});

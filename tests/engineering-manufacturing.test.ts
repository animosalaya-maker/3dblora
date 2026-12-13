import test from "node:test";
import assert from "node:assert/strict";
import { engineeringProjectModelSchema, type EngineeringProjectModel } from "../lib/engineering";
import {
  buildEngineeringCutList,
  buildEngineeringMaterialSummary,
  defaultEngineeringMaterialOptions,
  engineeringCutListCsv
} from "../lib/engineering-manufacturing";

const model: EngineeringProjectModel = {
  schemaVersion: 1,
  domain: "engineering",
  kind: "custom-product",
  units: "mm",
  dimensions: { width: 200, height: 100, depth: 80 },
  parameters: {},
  customParts: [
    { code: "PLATE-01", name: "Plate", quantity: 2, shape: "box", dimensions: { width: 100, height: 5, depth: 50 }, specification: "Steel plate" },
    { code: "PIN-01", name: "Pin", quantity: 3, shape: "cylinder", dimensions: { width: 20, height: 40, depth: 20 }, specification: "Round bar" },
    { code: "RING-01", name: "Ring", quantity: 1, shape: "ring", dimensions: { width: 50, height: 8, depth: 30 }, specification: "Spacer" }
  ],
  notes: ""
};

test("cut list calculates box, cylinder and ring material volumes", () => {
  const items = buildEngineeringCutList(model);
  assert.equal(items.length, 3);
  assert.equal(items[0].netVolumeMm3, 50000);
  assert.equal(items[0].thicknessMm, 5);
  assert.ok(Math.abs((items[1].netVolumeMm3 ?? 0) - Math.PI * 100 * 40 * 3) < 1e-8);
  assert.ok(Math.abs((items[2].netVolumeMm3 ?? 0) - Math.PI * (625 - 225) * 8) < 1e-8);
  assert.equal(items[2].innerDiameterMm, 30);
  assert.equal(items[1].blankLengthMm, 40);
  assert.equal(items[1].thicknessMm, null);
  assert.equal(items.every(item => item.status === "estimated"), true);
});

test("material summary applies kerf, waste, density and optional cost", () => {
  const options = { ...defaultEngineeringMaterialOptions, materialName: "Steel", densityKgM3: 7850, costPerKg: 4, wastePercent: 10, kerfMm: 2 };
  const items = buildEngineeringCutList(model, options);
  const summary = buildEngineeringMaterialSummary(items, options);
  const net = items.reduce((sum, item) => sum + (item.netVolumeMm3 ?? 0), 0);
  const kerf = items.reduce((sum, item) => sum + (item.kerfLossMm3 ?? 0), 0);
  assert.ok(kerf > 0);
  assert.ok(Math.abs((items[1].kerfLossMm3 ?? 0) - Math.PI * 100 * 2 * 3) < 1e-8);
  assert.ok(Math.abs(summary.grossVolumeM3 - (net + kerf) * 1.1 / 1e9) < 1e-12);
  assert.ok(Math.abs(summary.estimatedMassKg - summary.grossVolumeM3 * 7850) < 1e-12);
  assert.ok(Math.abs((summary.estimatedCost ?? 0) - summary.estimatedMassKg * 4) < 1e-12);
});

test("standard discipline components without manufacturing geometry stay unresolved", () => {
  const standard: EngineeringProjectModel = { ...model, kind: "bicycle", customParts: [] };
  const items = buildEngineeringCutList(standard);
  assert.ok(items.length > 0);
  assert.ok(items.every(item => item.status === "geometry-required" || item.status === "quantity-required"));
  assert.equal(buildEngineeringMaterialSummary(items).unresolvedTypes, items.length);
});

test("invalid material inputs are rejected", () => {
  assert.throws(() => buildEngineeringCutList(model, { ...defaultEngineeringMaterialOptions, densityKgM3: 0 }), RangeError);
  assert.throws(() => buildEngineeringCutList(model, { ...defaultEngineeringMaterialOptions, costPerKg: -1 }), RangeError);
  assert.throws(() => buildEngineeringCutList(model, { ...defaultEngineeringMaterialOptions, wastePercent: 101 }), RangeError);
  assert.throws(() => buildEngineeringCutList(model, { ...defaultEngineeringMaterialOptions, kerfMm: -1 }), RangeError);
});

test("cut list CSV neutralizes spreadsheet formulas", () => {
  const unsafe = { ...model, customParts: [{ ...model.customParts[0], name: "=HYPERLINK(1)" }] };
  const csv = engineeringCutListCsv(buildEngineeringCutList(unsafe));
  assert.ok(csv.includes("'=HYPERLINK"));
  assert.ok(csv.includes("estimated"));
  assert.ok(csv.startsWith("\uFEFF"));
  assert.ok(csv.includes("\r\n"));
  assert.equal(csv.includes("\\uFEFF"), false);
});

test("furniture panels longer than 2000 mm remain valid and estimable", () => {
  const panelModel: EngineeringProjectModel = {
    ...model,
    customParts: [{
      ...model.customParts[0],
      name: "Wardrobe side panel",
      quantity: 2,
      dimensions: { width: 2400, height: 18, depth: 600 }
    }]
  };
  const validation = engineeringProjectModelSchema.safeParse(panelModel);
  assert.equal(validation.success, true);
  const [panel] = buildEngineeringCutList(panelModel);
  assert.equal(panel.status, "estimated");
  assert.equal(panel.blankWidthMm, 2400);
  assert.equal(panel.blankLengthMm, 600);
  assert.equal(panel.thicknessMm, 18);
  assert.equal(panel.netVolumeMm3, 2400 * 18 * 600 * 2);
});

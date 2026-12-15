import test from "node:test";
import { PDFDocument } from "pdf-lib";
import { buildManufacturingPdf, manufacturingCutListContinuationColumns } from "../lib/manufacturing-pdf";
import assert from "node:assert/strict";
import { buildManufacturingAssemblySteps, buildManufacturingCutList, buildManufacturingSummary, defaultManufacturingOptions, manufacturingCutListCsv, manufacturingSummaryCsv } from "../lib/manufacturing";
import { engineeringProjectModelSchema, type EngineeringProjectModel } from "../lib/engineering";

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

test("cut list computes blank profiles, quantities, and material volume for supported shapes", () => {
  const items = buildManufacturingCutList(model);
  assert.equal(items.length, 3);
  assert.equal(items[0].blankWidthMm, 100);
  assert.equal(items[0].blankHeightMm, 50);
  assert.equal(items[0].thicknessMm, 5);
  assert.equal(items[0].netVolumeMm3, 50000);
  assert.equal(items[0].stockBlankAreaMm2, 10000);
  assert.equal(items[0].estimatedKerfLossMm3, 2 * (100 + 50) * 2 * 5 * 2);
  assert.equal(items[1].netVolumeMm3, Math.PI * 100 * 40 * 3);
  assert.equal(items[2].netVolumeMm3, Math.PI * (625 - 225) * 8);
  // Round bar is sawn across its section; annular sheet profiles lose kerf along both circular cut paths.
  assert.ok(Math.abs((items[1].estimatedKerfLossMm3 ?? 0) - Math.PI * 100 * 2 * 3) < 1e-9);
  const ringKerf = Math.PI * (50 + 30) * 2 * 8;
  assert.ok(Math.abs((items[2].estimatedKerfLossMm3 ?? 0) - ringKerf) < 1e-9);
});

test("round stock blank area uses circular stock rather than a square bounding box", () => {
  const items = buildManufacturingCutList(model);
  assert.ok(Math.abs((items[1].stockBlankAreaMm2 ?? 0) - Math.PI * 100 * 3) < 1e-9);
  assert.ok(Math.abs((items[2].stockBlankAreaMm2 ?? 0) - Math.PI * 625) < 1e-9);
});

test("material summary applies waste, density, and optional unit cost", () => {
  const options = { ...defaultManufacturingOptions, materialName: "Steel", densityKgM3: 7850, costPerKg: 4, wastePercent: 10 };
  const items = buildManufacturingCutList(model, options);
  const summary = buildManufacturingSummary(items, options);
  const netVolume = items.reduce((sum, item) => sum + (item.netVolumeMm3 ?? 0), 0) / 1e9;
  const kerfLoss = items.reduce((sum, item) => sum + (item.estimatedKerfLossMm3 ?? 0), 0) / 1e9;
  const wasteVolume = (netVolume + kerfLoss) * 0.1;
  assert.ok(Math.abs(summary.wasteVolumeM3 - wasteVolume) < 1e-12);
  assert.ok(Math.abs(summary.grossVolumeM3 - (netVolume + kerfLoss + wasteVolume)) < 1e-12);
  assert.ok(Math.abs(summary.estimatedMassKg - summary.grossVolumeM3 * 7850) < 1e-12);
  assert.ok(Math.abs((summary.estimatedCost ?? 0) - summary.estimatedMassKg * 4) < 1e-12);
});

test("standard parts without dimensions are blocked instead of assigned invented cut sizes", () => {
  const standard: EngineeringProjectModel = { ...model, kind: "bicycle", customParts: [] };
  const items = buildManufacturingCutList(standard);
  assert.ok(items.length > 0);
  assert.ok(items.every(item => item.status === "geometry-required" || item.status === "quantity-required"));
  assert.equal(buildManufacturingSummary(items).unresolvedItemTypes, items.length);
});

test("manufacturing estimates reject inch-based models instead of misreporting inches as millimetres", () => {
  const inchModel: EngineeringProjectModel = { ...model, units: "inch" };
  assert.equal(engineeringProjectModelSchema.safeParse(inchModel).success, true);
  assert.throws(
    () => buildManufacturingCutList(inchModel),
    /require model units in millimetres/
  );
});


test("custom parts with dimensions but no explicit shape remain unresolved", () => {
  const unspecified = { ...model, customParts: [{ ...model.customParts[0], shape: undefined }] } as unknown as EngineeringProjectModel;
  const [item] = buildManufacturingCutList(unspecified);
  assert.equal(item.status, "geometry-required");
  assert.equal(item.shape, "unknown");
  assert.equal(item.netVolumeMm3, null);
  assert.equal(buildManufacturingSummary([item]).unresolvedItemTypes, 1);
});

test("manufacturing options reject invalid density, cost, waste, and kerf", () => {
  assert.throws(() => buildManufacturingCutList(model, { ...defaultManufacturingOptions, densityKgM3: 0 }), RangeError);
  assert.throws(() => buildManufacturingCutList(model, { ...defaultManufacturingOptions, costPerKg: -1 }), RangeError);
  assert.throws(() => buildManufacturingCutList(model, { ...defaultManufacturingOptions, wastePercent: 101 }), RangeError);
  assert.throws(() => buildManufacturingCutList(model, { ...defaultManufacturingOptions, kerfMm: -1 }), RangeError);
});

test("cut list CSV neutralizes spreadsheet formulas and reports blocked rows", () => {
  const items = buildManufacturingCutList({ ...model, customParts: [{ ...model.customParts[0], name: "=HYPERLINK(1)" }] });
  const csv = manufacturingCutListCsv(items);
  assert.ok(csv.includes("'=HYPERLINK"));
  assert.ok(csv.includes("estimated"));
});

test("zero-quantity optional parts are excluded from manufacturing estimates and totals", () => {
  const optional: EngineeringProjectModel = { ...model, customParts: [{ ...model.customParts[0], quantity: 0 }] };
  const items = buildManufacturingCutList(optional);
  assert.equal(items.length, 1);
  assert.equal(items[0].status, "not-included");
  assert.equal(items[0].netVolumeMm3, null);
  const summary = buildManufacturingSummary(items);
  assert.equal(summary.cutItemTypes, 0);
  assert.equal(summary.estimatedUnitCount, 0);
  assert.equal(summary.unresolvedItemTypes, 0);
  assert.equal(summary.grossVolumeM3, 0);
  const steps = buildManufacturingAssemblySteps(items);
  assert.equal(steps[0].status, "not-included");
  assert.deepEqual(steps[0].operations, ["No production required; quantity is zero"]);
});

test("preliminary manufacturing workflows use operations appropriate to each supported shape", () => {
  const steps = buildManufacturingAssemblySteps(buildManufacturingCutList(model));
  assert.ok(steps[0].operations.some(operation => operation.includes("rectangular blank")));
  assert.ok(steps[1].operations.some(operation => operation.includes("round stock")));
  assert.ok(steps[2].operations.some(operation => operation.includes("bore")));
  assert.ok(steps.every(step => step.status === "preliminary"));
});

test("assembly traveler blocks components without manufacturing geometry", () => {
  const standard: EngineeringProjectModel = { ...model, kind: "bicycle", customParts: [] };
  const steps = buildManufacturingAssemblySteps(buildManufacturingCutList(standard));
  assert.ok(steps.every(step => step.status === "blocked"));
});


test("custom engineering panels up to 10000 mm remain valid and estimable", () => {
  const panelModel: EngineeringProjectModel = {
    ...model,
    customParts: [{ ...model.customParts[0], name: "Long side panel", quantity: 2, dimensions: { width: 2400, height: 18, depth: 600 } }]
  };
  assert.equal(engineeringProjectModelSchema.safeParse(panelModel).success, true);
  const [panel] = buildManufacturingCutList(panelModel);
  assert.equal(panel.status, "estimated");
  assert.equal(panel.blankWidthMm, 2400);
  assert.equal(panel.blankHeightMm, 600);
  assert.equal(panel.thicknessMm, 18);
  assert.equal(panel.netVolumeMm3, 2400 * 18 * 600 * 2);
});


test("elliptical cylinders use both diameter axes for blank area, volume, and material loss", () => {
  const elliptical: EngineeringProjectModel = {
    ...model,
    customParts: [{
      ...model.customParts[1],
      quantity: 2,
      dimensions: { width: 20, height: 40, depth: 10 }
    }]
  };
  const [item] = buildManufacturingCutList(elliptical);
  const crossSectionArea = Math.PI * 10 * 5;
  assert.equal(item.blankWidthMm, 20);
  assert.equal(item.blankHeightMm, 10);
  assert.equal(item.thicknessMm, 40);
  assert.ok(Math.abs((item.netCutAreaMm2 ?? 0) - crossSectionArea * 2) < 1e-9);
  assert.ok(Math.abs((item.stockBlankAreaMm2 ?? 0) - crossSectionArea * 2) < 1e-9);
  assert.ok(Math.abs((item.netVolumeMm3 ?? 0) - crossSectionArea * 40 * 2) < 1e-9);
  assert.ok(Math.abs((item.estimatedKerfLossMm3 ?? 0) - crossSectionArea * 2 * 2) < 1e-9);
});

test("elliptical cylinder manufacturing workflow inspects both profile axes", () => {
  const ellipticalModel: EngineeringProjectModel = {
    ...model,
    customParts: [{
      code: "ELLIPSE-01",
      name: "Elliptical shaft",
      quantity: 1,
      shape: "cylinder",
      dimensions: { width: 20, height: 40, depth: 10 },
      specification: "Elliptical stock"
    }]
  };
  const [step] = buildManufacturingAssemblySteps(buildManufacturingCutList(ellipticalModel));
  assert.ok(step.operations.some(operation => operation.includes("elliptical stock")));
  assert.ok(step.operations.some(operation => operation.includes("both profile axes")));
});


test("manufacturing CSV preserves negative numeric cells while neutralizing formula-like text", () => {
  const baseItem = buildManufacturingCutList(model)[0];
  const csv = manufacturingCutListCsv([{
    ...baseItem,
    blankWidthMm: -125,
    name: "-untrusted text"
  }]);
  assert.ok(csv.includes(',"-125",'));
  assert.ok(csv.includes("'-untrusted text"));
});


test("manufacturing PDF continuation pages define all cut-list column headings and positions", () => {
  assert.deepEqual(manufacturingCutListContinuationColumns, [
    ["CODE", 36],
    ["QTY", 145],
    ["BLANK (MM)", 195],
    ["LENGTH / THK", 300],
    ["MASS KG", 350],
    ["STATUS", 430]
  ]);
});

test("manufacturing PDF creates continuation pages for cut lists beyond the first page", async () => {
  const manyParts: EngineeringProjectModel = {
    ...model,
    customParts: Array.from({ length: 12 }, (_, index) => ({
      code: "PART-" + String(index + 1).padStart(2, "0"),
      name: "Panel " + (index + 1),
      quantity: 1,
      shape: "box" as const,
      dimensions: { width: 100 + index, height: 5, depth: 50 },
      specification: "Test panel"
    }))
  };
  const bytes = await buildManufacturingPdf(manyParts, "Continuation test");
  const document = await PDFDocument.load(bytes);
  // Cover page, at least one continuation cut-list page, profile page(s), and traveler page.
  assert.ok(document.getPageCount() >= 4);
});


test("manufacturing exports disclose kerf and waste volumes as separate quantities", () => {
  const options = { ...defaultManufacturingOptions, wastePercent: 12, kerfMm: 1.5 };
  const items = buildManufacturingCutList(model, options);
  const summary = buildManufacturingSummary(items, options);
  const cutCsv = manufacturingCutListCsv(items);
  const summaryCsv = manufacturingSummaryCsv(summary);
  assert.ok(cutCsv.includes("Waste allowance volume (mm3)"));
  assert.ok(cutCsv.includes("Kerf loss (mm3)"));
  assert.ok(summaryCsv.includes("Kerf loss (m3)"));
  assert.ok(summaryCsv.includes("Waste allowance volume (m3)"));
  assert.ok(Math.abs(summary.grossVolumeM3 - summary.netVolumeM3 - summary.wasteVolumeM3 - items.reduce((total, item) => total + (item.estimatedKerfLossMm3 ?? 0), 0) / 1e9) < 1e-12);
});

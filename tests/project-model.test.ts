import test from "node:test";
import assert from "node:assert/strict";
import { isProjectModelValidForCategory, projectCategorySchema } from "../lib/project-model";
import { engineeringProjectModelSchema } from "../lib/engineering";

const cabinet = { width: 2400, height: 2200, depth: 600, doors: 4, shelves: 3, thickness: 18, finish: "oak" };
const table = { kind: "table", widthMm: 1200, depthMm: 700, heightMm: 750, topThicknessMm: 30, legSectionMm: 60, legInsetMm: 50, finish: "oak" };
const chair = { kind: "chair", widthMm: 460, depthMm: 480, heightMm: 900, seatHeightMm: 450, seatThicknessMm: 25, legSectionMm: 40, backrestThicknessMm: 20, finish: "walnut" };
const bed = { kind: "bed", widthMm: 1600, lengthMm: 2000, headboardHeightMm: 1100, platformHeightMm: 350, railThicknessMm: 30, slatCount: 14, finish: "oak" };
const shelf = { kind: "shelf", widthMm: 900, heightMm: 1800, depthMm: 350, boardThicknessMm: 18, shelfCount: 4, finish: "walnut" };
const engineering = (kind: "electronics" | "wheelchair" | "mechanical") => ({
  schemaVersion: 1, domain: "engineering", kind, units: "mm",
  dimensions: { width: 120, height: 80, depth: 60 }, parameters: {}, customParts: [], notes: ""
});

test("project model validation accepts matching cabinet categories", () => {
  for (const category of ["wardrobe", "kitchen", "bedroom", "desk", "cabinet"]) {
    assert.equal(isProjectModelValidForCategory(category, cabinet), true, category);
  }
});

test("furniture project validation accepts table, chair, bed and shelf models", () => {
  for (const [category, model] of [["table", table], ["chair", chair], ["bed", bed], ["shelf", shelf]] as const) {
    assert.equal(projectCategorySchema.safeParse(category).success, true, category);
    assert.equal(isProjectModelValidForCategory(category, model), true, category);
    assert.equal(isProjectModelValidForCategory(category, { ...model, kind: "table" }), category === "table", category + " kind mismatch");
  }
});

test("furniture project validation accepts a strict costing payload with bounded amounts and supported currency", () => {
  const model = { ...bed, costing: { currency: "TRY", panelPricePerM2: "100", solidPricePerM3: "5000", hardwareAllowance: "", wastePercent: "10" } };
  assert.equal(isProjectModelValidForCategory("bed", model), true);
  assert.equal(isProjectModelValidForCategory("bed", { ...bed, costing: { ...model.costing, currency: "US" } }), false);
  assert.equal(isProjectModelValidForCategory("bed", { ...bed, costing: { ...model.costing, panelPricePerM2: "-1" } }), false);
  assert.equal(isProjectModelValidForCategory("bed", { ...bed, costing: { ...model.costing, panelPricePerM2: "1000000001" } }), false);
  assert.equal(isProjectModelValidForCategory("bed", { ...bed, costing: { ...model.costing, wastePercent: "51" } }), false);
  assert.equal(isProjectModelValidForCategory("bed", { ...bed, costing: { ...model.costing, unexpected: true } }), false);
});

test("table and chair models reject unknown product and costing keys", () => {
  assert.equal(isProjectModelValidForCategory("table", { ...table, unexpected: true }), false);
  assert.equal(isProjectModelValidForCategory("chair", { ...chair, extraDimension: 25 }), false);
  assert.equal(isProjectModelValidForCategory("table", { ...table, costing: { currency: "USD", panelPricePerM2: "", solidPricePerM3: "", hardwareAllowance: "", wastePercent: "10", rogue: 1 } }), false);
});

test("cabinet models reject unrelated top-level keys and validate nested furniture strictly", () => {
  assert.equal(isProjectModelValidForCategory("cabinet", { ...cabinet, unexpected: true }), false);
  assert.equal(isProjectModelValidForCategory("cabinet", { ...cabinet, furniture: { ...bed, unexpected: true } }), false);
  assert.equal(isProjectModelValidForCategory("cabinet", { ...cabinet, furniture: bed }), true);
});

test("furniture-category projects preserve a strictly validated cabinet section", () => {
  assert.equal(isProjectModelValidForCategory("chair", { ...cabinet, furniture: chair }), true);
  assert.equal(isProjectModelValidForCategory("bed", { ...cabinet, furniture: bed }), true);
  assert.equal(isProjectModelValidForCategory("shelf", { ...cabinet, furniture: shelf }), true);
  assert.equal(isProjectModelValidForCategory("chair", { ...cabinet, furniture: chair, unknown: true }), false);
  assert.equal(isProjectModelValidForCategory("chair", { ...cabinet, width: -1, furniture: chair }), false);
});

test("project model validation requires the engineering model kind to match its category", () => {
  for (const kind of ["electronics", "wheelchair", "mechanical"] as const) {
    assert.equal(isProjectModelValidForCategory(kind, engineering(kind)), true, kind);
    const other = kind === "electronics" ? "wheelchair" : "electronics";
    assert.equal(isProjectModelValidForCategory(kind, engineering(other)), false, kind + " rejects " + other);
  }
});

test("project model validation rejects malformed and cross-discipline models", () => {
  assert.equal(isProjectModelValidForCategory("electronics", cabinet), false);
  assert.equal(isProjectModelValidForCategory("wardrobe", engineering("mechanical")), false);
  assert.equal(isProjectModelValidForCategory("mechanical", { ...engineering("mechanical"), dimensions: { width: -1, height: 2, depth: 3 } }), false);
  assert.equal(isProjectModelValidForCategory("unknown", {}), false);
});

test("project model validation accepts caravan design and rejects unrelated parameters", () => {
  const caravan = {
    schemaVersion: 1, domain: "engineering", kind: "caravan", units: "mm",
    dimensions: { width: 2300, height: 2800, depth: 7000 },
    parameters: { sleepingCapacity: 4, doorCount: 1, windowCount: 4, axleCount: 2, bedCount: 2, solarPanelCount: 2, waterTankCapacity: 100 },
    customParts: [], notes: ""
  };
  assert.equal(isProjectModelValidForCategory("caravan", caravan), true);
  assert.equal(isProjectModelValidForCategory("caravan", { ...caravan, parameters: { ...caravan.parameters, motorPower: 500 } }), false);
  assert.equal(isProjectModelValidForCategory("bus-model", caravan), false);
});

test("engineering project versions persist valid CAD drawings", () => {
  const drawing = {
    shapes: [{ id: 7, type: "line", points: [{ x: 0, y: 0 }, { x: 25, y: 40 }], layer: "0" }],
    layers: ["0", "Dimensions"]
  };
  const parsed = engineeringProjectModelSchema.safeParse({ ...engineering("mechanical"), cadDrawing: drawing });
  assert.equal(parsed.success, true);
});

test("engineering project validation rejects duplicate CAD IDs and undeclared layers", () => {
  const drawing = {
    shapes: [
      { id: 7, type: "line", points: [{ x: 0, y: 0 }, { x: 25, y: 40 }], layer: "0" },
      { id: 7, type: "circle", points: [{ x: 10, y: 10 }, { x: 20, y: 20 }], layer: "Missing" }
    ],
    layers: ["0"]
  };
  const parsed = engineeringProjectModelSchema.safeParse({ ...engineering("mechanical"), cadDrawing: drawing });
  assert.equal(parsed.success, false);
});

test("engineering project validation rejects CAD control characters and excessive point counts", () => {
  const unsafeLayer = {
    shapes: [{ id: 1, type: "line", points: [{ x: 0, y: 0 }, { x: 1, y: 1 }], layer: "bad\nlayer" }],
    layers: ["bad\nlayer"]
  };
  assert.equal(engineeringProjectModelSchema.safeParse({ ...engineering("mechanical"), cadDrawing: unsafeLayer }).success, false);
  const manyPoints = Array.from({ length: 20001 }, (_, index) => ({ x: index, y: index }));
  const oversized = {
    shapes: [{ id: 2, type: "pen", points: manyPoints, layer: "0" }],
    layers: ["0"]
  };
  assert.equal(engineeringProjectModelSchema.safeParse({ ...engineering("mechanical"), cadDrawing: oversized }).success, false);
});

test("project category schema accepts every supported category and rejects unknown values", () => {
  for (const category of ["wardrobe", "kitchen", "bedroom", "desk", "cabinet", "table", "chair", "bed", "shelf", "electronics", "wheelchair", "mechanical", "hydraulic-seat", "bicycle", "scooter", "cup", "bus-model", "caravan", "electric-heater", "microwave", "custom-product"]) {
    assert.equal(projectCategorySchema.safeParse(category).success, true, category);
  }
  assert.equal(projectCategorySchema.safeParse("unknown").success, false);
  assert.equal(isProjectModelValidForCategory("unknown", cabinet), false);
});

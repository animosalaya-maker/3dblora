import test from "node:test";
import assert from "node:assert/strict";
import { isProjectModelValidForCategory, projectCategorySchema } from "../lib/project-model";
import { engineeringProjectModelSchema } from "../lib/engineering";

const cabinet = { width: 2400, height: 2200, depth: 600, doors: 4, shelves: 3, thickness: 18, finish: "oak" };
const engineering = (kind: "electronics" | "wheelchair" | "mechanical") => ({
  schemaVersion: 1, domain: "engineering", kind, units: "mm",
  dimensions: { width: 120, height: 80, depth: 60 }, parameters: {}, customParts: [], notes: ""
});

test("project model validation accepts matching furniture categories", () => {
  for (const category of ["wardrobe", "kitchen", "bedroom", "desk", "cabinet"]) {
    assert.equal(isProjectModelValidForCategory(category, cabinet), true, category);
  }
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
  for (const category of ["wardrobe", "kitchen", "bedroom", "desk", "cabinet", "electronics", "wheelchair", "mechanical", "hydraulic-seat", "bicycle", "scooter", "cup", "bus-model", "caravan", "electric-heater", "microwave", "custom-product"]) {
    assert.equal(projectCategorySchema.safeParse(category).success, true, category);
  }
  assert.equal(projectCategorySchema.safeParse("unknown").success, false);
  assert.equal(isProjectModelValidForCategory("unknown", cabinet), false);
});

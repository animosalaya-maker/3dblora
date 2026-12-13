import test from "node:test";
import assert from "node:assert/strict";
import { isProjectModelValidForCategory } from "../lib/project-model";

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

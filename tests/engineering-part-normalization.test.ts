import test from "node:test";
import assert from "node:assert/strict";
import { normalizeEngineeringCustomParts } from "../lib/engineering-part-normalization";

test("legacy custom parts without saved positions remain unpositioned for viewport auto-layout", () => {
  const [part] = normalizeEngineeringCustomParts([{
    code: "LEGACY-01",
    name: "Legacy panel",
    quantity: 2,
    shape: "box",
    dimensions: { width: 100, height: 18, depth: 50 },
    specification: "Older saved component"
  }]);
  assert.equal(part.position, undefined);
});

test("normalization preserves explicit assembly center coordinates", () => {
  const [part] = normalizeEngineeringCustomParts([{
    code: "PLACED-01",
    name: "Placed panel",
    quantity: 1,
    shape: "box",
    dimensions: { width: 100, height: 18, depth: 50 },
    position: { x: 125, y: 9, z: -40 },
    specification: "Placed component"
  }]);
  assert.deepEqual(part.position, { x: 125, y: 9, z: -40 });
});

test("normalization keeps invalid ring inner diameter below its outer diameter", () => {
  const [part] = normalizeEngineeringCustomParts([{
    code: "RING-01",
    name: "Ring",
    quantity: 1,
    shape: "ring",
    dimensions: { width: 40, height: 8, depth: 40 }
  }]);
  assert.equal(part.dimensions.width, 40);
  assert.equal(part.dimensions.depth, 24);
});

test("normalization preserves a validated material label on a custom part", () => {
  const [part] = normalizeEngineeringCustomParts([{
    code: "MAT-01", name: "Steel panel", quantity: 1, shape: "box",
    dimensions: { width: 100, height: 18, depth: 50 }, material: "Stainless steel"
  }]);
  assert.equal(part.material, "Stainless steel");
});

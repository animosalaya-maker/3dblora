import { test } from "node:test";
import assert from "node:assert/strict";
import { nextStudioPartCode, partsFromDraftShapes, roundStudio } from "../lib/studio-parts";
import { normalizeEngineeringCustomParts } from "../lib/engineering-part-normalization";
import { findPotentialPartIntersections, rotatedHalfExtents } from "../lib/engineering-geometry";
import { engineeringProjectModelSchema } from "../lib/engineering";

const partValid = (part: unknown) => engineeringProjectModelSchema.safeParse({
  schemaVersion: 1, domain: "engineering", kind: "custom-product", units: "mm",
  dimensions: { width: 600, height: 600, depth: 600 }, customParts: [part], notes: ""
}).success;

const near = (actual: number, expected: number, tolerance = 1e-9) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} should be close to ${expected}`);

test("Studio part codes are unique and sequential", () => {
  assert.equal(nextStudioPartCode([]), "PART-001");
  assert.equal(nextStudioPartCode([{ code: "PART-001" }, { code: "PART-003" }]), "PART-002");
  assert.equal(nextStudioPartCode([{ code: "DRAFT-001" }], "DRAFT"), "DRAFT-002");
  assert.equal(roundStudio(-0.04), 0);
  assert.equal(roundStudio(12.345), 12.3);
});

test("closed Draft shapes become parts that sit on the extruded Draft overlay", () => {
  const parts = partsFromDraftShapes([
    { id: 1, type: "rect", points: [{ x: 600, y: 300 }, { x: 800, y: 420 }], layer: "Panels" },
    { id: 2, type: "circle", points: [{ x: 400, y: 200 }, { x: 450, y: 200 }], layer: "0" },
    { id: 3, type: "line", points: [{ x: 0, y: 0 }, { x: 10, y: 0 }], layer: "0" },
    { id: 4, type: "rect", points: [{ x: 0, y: 0 }, { x: 0.2, y: 50 }], layer: "0" }
  ], 18, [{ code: "DRAFT-001" }]);
  assert.equal(parts.length, 2);
  assert.deepEqual(parts[0], {
    code: "DRAFT-002", name: "لوح من الرسم #1", quantity: 1, shape: "box",
    dimensions: { width: 200, height: 18, depth: 120 }, position: { x: 200, y: 9, z: 50 }, specification: "من Draft · طبقة Panels"
  });
  assert.equal(parts[1].shape, "cylinder");
  assert.deepEqual(parts[1].dimensions, { width: 100, height: 18, depth: 100 });
  assert.deepEqual(parts[1].position, { x: -100, y: 9, z: -110 });
  for (const part of parts) assert.equal(partValid(part), true);
});

test("Studio respects the 100-part limit when converting Draft shapes", () => {
  const existing = Array.from({ length: 99 }, (_, index) => ({ code: "P-" + index }));
  const rects = Array.from({ length: 5 }, (_, index) => ({ id: index, type: "rect", points: [{ x: 0, y: 0 }, { x: 10, y: 10 }], layer: "0" }));
  assert.equal(partsFromDraftShapes(rects, 10, existing).length, 1);
});

test("rotation and colour are kept by normalisation and validated by the schema", () => {
  const [part] = normalizeEngineeringCustomParts([{ code: "AA-1", name: "x", quantity: 1, shape: "box", dimensions: { width: 10, height: 10, depth: 10 },
    position: { x: 0, y: 5, z: 0 }, rotation: { x: 0, y: 450, z: "bad" }, color: "#ABCDEF", specification: "" }]);
  assert.deepEqual(part.rotation, { x: 0, y: 90, z: 0 });
  assert.equal(part.color, "#abcdef");
  const [plain] = normalizeEngineeringCustomParts([{ code: "AA-2", rotation: { x: 360, y: 0, z: 0 }, color: "red" }]);
  assert.equal("rotation" in plain, false);
  assert.equal("color" in plain, false);
  const base = { code: "AA-3", name: "x", quantity: 1, shape: "box", dimensions: { width: 10, height: 10, depth: 10 }, specification: "" };
  assert.equal(partValid({ ...base, rotation: { x: 0, y: 45, z: 0 }, color: "#112233" }), true);
  assert.equal(partValid({ ...base, rotation: { x: 0, y: 400, z: 0 } }), false);
  assert.equal(partValid({ ...base, color: "gold" }), false);
});

test("intersection checks use the rotated envelope", () => {
  const half = rotatedHalfExtents({ x: 100, y: 10, z: 10 }, { x: 0, y: 90, z: 0 });
  near(half.x, 10, 1e-9); near(half.z, 100, 1e-9); near(half.y, 10, 1e-9);
  const diagonal = rotatedHalfExtents({ x: 10, y: 10, z: 10 }, { x: 0, y: 45, z: 0 });
  near(diagonal.x, 10 * Math.SQRT2, 1e-9);
  const long = { code: "LONG", name: "rail", quantity: 1, shape: "box" as const, dimensions: { width: 1000, height: 20, depth: 20 }, position: { x: 0, y: 10, z: 0 } };
  const other = { code: "POST", name: "post", quantity: 1, shape: "box" as const, dimensions: { width: 20, height: 20, depth: 20 }, position: { x: 0, y: 10, z: 300 } };
  assert.equal(findPotentialPartIntersections([long, other]).length, 0);
  assert.equal(findPotentialPartIntersections([{ ...long, rotation: { x: 0, y: 90, z: 0 } }, other]).length, 1);
});

import { wallFromAxis } from "../lib/cad-architecture";

test("architectural walls become full-height rotated boxes", () => {
  let n = 100;
  const wall = wallFromAxis({ x: 0, y: 0 }, { x: 0, y: 3000 }, 200, () => ++n);
  const [part] = partsFromDraftShapes([wall], 18, []);
  assert.equal(part.dimensions.width, 3000);
  assert.equal(part.dimensions.depth, 200);
  assert.equal(part.dimensions.height, 2800);
  assert.equal(part.rotation?.y, -90);
});

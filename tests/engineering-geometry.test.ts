import test from "node:test";
import assert from "node:assert/strict";
import { findPotentialPartIntersections } from "../lib/engineering-geometry";
import { calculateMechanicalHolePattern } from "../lib/engineering";

const part = (code: string, x: number, width = 40) => ({
  code,
  name: code,
  quantity: 1,
  shape: "box" as const,
  dimensions: { width, height: 40, depth: 40 },
  position: { x, y: 20, z: 0 }
});

test("placement analysis reports conservative overlaps with measured penetration", () => {
  const overlaps = findPotentialPartIntersections([
    part("A", 0, 40),
    part("B", 25, 40)
  ]);
  assert.equal(overlaps.length, 1);
  assert.deepEqual(overlaps[0].overlapMm, { x: 15, y: 40, z: 40 });
});

test("placement analysis does not report separated or merely touching parts", () => {
  assert.deepEqual(findPotentialPartIntersections([part("A", 0), part("B", 40)]), []);
  assert.deepEqual(findPotentialPartIntersections([part("A", 0), part("B", 41)]), []);
});

test("placement analysis skips zero-quantity and invalid geometry", () => {
  const zero = { ...part("ZERO", 0), quantity: 0 };
  const invalid = { ...part("INVALID", 0), dimensions: { width: Number.NaN, height: 40, depth: 40 } };
  const outOfRange = { ...part("OUT", 0), position: { x: 10001, y: 20, z: 0 } };
  const invalidRing = { ...part("RING", 0), shape: "ring" as const, dimensions: { width: 20, height: 40, depth: 20 } };
  assert.deepEqual(findPotentialPartIntersections([part("A", 0), zero, invalid, outOfRange, invalidRing]), []);
});

test("cylinders and rings use conservative outer bounds", () => {
  const cylinder = { ...part("CYL", 0), shape: "cylinder" as const };
  const ring = { ...part("RING", 10), shape: "ring" as const, dimensions: { width: 40, height: 40, depth: 20 } };
  assert.equal(findPotentialPartIntersections([cylinder, ring]).length, 1);
});


test("mechanical hole pattern returns a safe invalid result when dimensions cannot fit", () => {
  assert.equal(calculateMechanicalHolePattern(24, 90).valid, true);
  assert.equal(calculateMechanicalHolePattern(500, 90).valid, false);
  assert.equal(calculateMechanicalHolePattern(Number.NaN, 90).valid, false);
  assert.equal(calculateMechanicalHolePattern(24, 0).valid, false);
});


test("placement analysis expands repeated components like the 3D preview and identifies colliding instance numbers", () => {
  const repeated = { ...part("A", 0), quantity: 2 };
  const neighbor = { ...part("B", 50), quantity: 1 };
  const overlaps = findPotentialPartIntersections([repeated, neighbor]);
  assert.equal(overlaps.length, 1);
  assert.equal(overlaps[0].firstCode, "A");
  assert.equal(overlaps[0].secondCode, "B");
  assert.equal(overlaps[0].firstInstance, 2);
  assert.equal(overlaps[0].secondInstance, 1);
  assert.deepEqual(overlaps[0].overlapMm, { x: 40, y: 40, z: 40 });
});

test("placement analysis checks at most the eight instances shown in the viewport", () => {
  const repeated = { ...part("A", 0), quantity: 100000 };
  assert.deepEqual(findPotentialPartIntersections([repeated]), []);
});


test("cylinder collision bounds use width and depth on the two horizontal axes", () => {
  const cylinder = { ...part("CYL", 0, 40), shape: "cylinder" as const, dimensions: { width: 40, height: 20, depth: 10 } };
  const farBox = { ...part("FAR", 0, 40), position: { x: 0, y: 20, z: 35 } };
  assert.deepEqual(findPotentialPartIntersections([cylinder, farBox]), []);

  const nearBox = { ...part("NEAR", 0, 40), position: { x: 0, y: 20, z: 8 } };
  const overlaps = findPotentialPartIntersections([cylinder, nearBox]);
  assert.equal(overlaps.length, 1);
  assert.deepEqual(overlaps[0].overlapMm, { x: 40, y: 20, z: 10 });
});

test("ring collision bounds use the outer diameter, not the inner diameter", () => {
  const ring = { ...part("RING", 0, 40), shape: "ring" as const, dimensions: { width: 40, height: 8, depth: 20 } };
  const neighbor = { ...part("BOX", 0, 10), dimensions: { width: 10, height: 8, depth: 10 }, position: { x: 0, y: 20, z: 7 } };
  const overlaps = findPotentialPartIntersections([ring, neighbor]);
  assert.equal(overlaps.length, 1);
  assert.deepEqual(overlaps[0].overlapMm, { x: 10, y: 8, z: 10 });
});

test("legacy custom parts without explicit positions are skipped instead of assigned guessed coordinates", () => {
  const legacy = { ...part("LEGACY", 0) };
  delete (legacy as { position?: { x: number; y: number; z: number } }).position;
  assert.deepEqual(findPotentialPartIntersections([legacy, part("PLACED", 0)]), []);
});


test("placement analysis includes custom components up to 10000 mm", () => {
  const large = { ...part("LARGE", 0, 2400), dimensions: { width: 2400, height: 40, depth: 40 } };
  const neighbor = { ...part("NEIGHBOR", 1150, 100), dimensions: { width: 100, height: 40, depth: 40 } };
  const overlaps = findPotentialPartIntersections([large, neighbor]);
  assert.equal(overlaps.length, 1);
  assert.deepEqual(overlaps[0].overlapMm, { x: 100, y: 40, z: 40 });
  const tooLarge = { ...large, dimensions: { width: 10001, height: 40, depth: 40 } };
  assert.deepEqual(findPotentialPartIntersections([tooLarge, neighbor]), []);
});


test("ring collision bounds use axial thickness vertically and outer diameter on both radial axes", () => {
  const ring = { ...part("RING", 0, 40), shape: "ring" as const, dimensions: { width: 40, height: 30, depth: 20 } };
  const overlapping = { ...part("BOX", 0, 10), dimensions: { width: 10, height: 4, depth: 10 }, position: { x: 0, y: 10, z: 0 } };
  const intersections = findPotentialPartIntersections([ring, overlapping]);
  assert.equal(intersections.length, 1);
  assert.deepEqual(intersections[0].overlapMm, { x: 10, y: 4, z: 10 });
});


test("repeated non-square cylinders use the same X/Z spacing as the 3D preview", () => {
  const repeated = {
    ...part("CYL-REPEAT", 0, 40),
    quantity: 5,
    shape: "cylinder" as const,
    dimensions: { width: 40, height: 20, depth: 10 }
  };
  const fifthInstanceNeighbor = {
    ...part("NEIGHBOR", 0, 10),
    dimensions: { width: 10, height: 20, depth: 10 },
    position: { x: 0, y: 20, z: 20 }
  };
  const overlaps = findPotentialPartIntersections([repeated, fifthInstanceNeighbor]);
  assert.equal(overlaps.length, 1);
  assert.equal(overlaps[0].firstInstance, 5);
  assert.equal(overlaps[0].secondInstance, 1);
});

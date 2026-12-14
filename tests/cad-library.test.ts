import test from "node:test";
import assert from "node:assert/strict";
import { createCadLibraryShapes } from "../lib/cad-library";

test("plate library item contains one outline and four mounting holes", () => {
  const shapes = createCadLibraryShapes("plate", 100, "0");
  assert.equal(shapes.length, 5);
  assert.equal(shapes.filter(shape => shape.type === "rect").length, 1);
  assert.equal(shapes.filter(shape => shape.type === "circle").length, 4);
  assert.deepEqual(shapes.map(shape => shape.id), [100, 101, 102, 103, 104]);
  assert.ok(shapes.every(shape => shape.layer === "0"));
});

test("flange library item contains outer, center and bolt-hole circles", () => {
  const shapes = createCadLibraryShapes("flange", 20, "Construction");
  assert.equal(shapes.length, 6);
  assert.ok(shapes.every(shape => shape.type === "circle"));
  assert.equal(shapes[0].points[1].x - shapes[0].points[0].x, 80);
  assert.equal(shapes[1].points[1].x - shapes[1].points[0].x, 25);
});

test("shaft library item contains a profile and reference centerlines", () => {
  const shapes = createCadLibraryShapes("shaft", 1, "Dimensions");
  assert.equal(shapes.length, 4);
  assert.equal(shapes.filter(shape => shape.type === "line").length, 3);
});

test("CAD library rejects unsafe identifiers and layer names", () => {
  assert.throws(() => createCadLibraryShapes("plate", -1, "0"), RangeError);
  assert.throws(() => createCadLibraryShapes("plate", 1.5, "0"), RangeError);
  assert.throws(() => createCadLibraryShapes("plate", 1, "bad\nlayer"), TypeError);
  assert.throws(() => createCadLibraryShapes("plate", Number.MAX_SAFE_INTEGER, "0"), RangeError);
});


test("mechanical CAD library provides reusable bolt, washer, bearing, gear and support profiles", () => {
  const kinds = ["bolt", "washer", "bearing", "gear", "pulley", "bracket", "spring", "key"] as const;
  for (const [index, kind] of kinds.entries()) {
    const shapes = createCadLibraryShapes(kind, 200 + index * 20, "Mechanical");
    assert.ok(shapes.length >= 1, kind + " should create geometry");
    assert.equal(new Set(shapes.map(shape => shape.id)).size, shapes.length);
    assert.ok(shapes.every(shape => shape.layer === "Mechanical"));
    assert.ok(shapes.every(shape => shape.points.length >= 2 && shape.points.every(point => Number.isFinite(point.x) && Number.isFinite(point.y))));
  }
  assert.equal(createCadLibraryShapes("washer", 1, "0").filter(shape => shape.type === "circle").length, 2);
  assert.equal(createCadLibraryShapes("bearing", 1, "0").filter(shape => shape.type === "circle").length, 11);
  assert.equal(createCadLibraryShapes("gear", 1, "0")[0].type, "poly");
});

import test from "node:test";
import assert from "node:assert/strict";
import { parseCadDrawingImport } from "../lib/cad-drawing-import";

const validPayload = () => ({
  format: "BELORA-CAD",
  version: 1,
  layers: ["0", "Construction"],
  shapes: [{
    id: 1,
    type: "line",
    layer: "Construction",
    points: [{ x: 0, y: 0 }, { x: 100, y: 50 }]
  }]
});

test("CAD import accepts a valid drawing and normalizes its layer list", () => {
  const parsed = parseCadDrawingImport(validPayload());
  assert.ok(parsed);
  assert.equal(parsed.shapes.length, 1);
  assert.deepEqual(parsed.layers, ["0", "Construction"]);
});

test("CAD import rejects duplicate IDs, unsupported shapes, and unsafe coordinates", () => {
  const duplicate = validPayload();
  duplicate.shapes.push({ ...duplicate.shapes[0], id: 1 });
  assert.equal(parseCadDrawingImport(duplicate), null);

  const unsupported = validPayload();
  unsupported.shapes[0].type = "script";
  assert.equal(parseCadDrawingImport(unsupported), null);

  const unsafe = validPayload();
  unsafe.shapes[0].points[1].x = Number.POSITIVE_INFINITY;
  assert.equal(parseCadDrawingImport(unsafe), null);
});

test("CAD import enforces shape, point, and layer resource limits", () => {
  const tooManyLayers = validPayload();
  tooManyLayers.layers = Array.from({ length: 101 }, (_, index) => "L" + index);
  assert.equal(parseCadDrawingImport(tooManyLayers), null);

  const tooManyPoints = validPayload();
  tooManyPoints.shapes = Array.from({ length: 3 }, (_, shapeIndex) => ({ ...tooManyPoints.shapes[0], id: shapeIndex, points: Array.from({ length: 7000 }, (_, index) => ({ x: index, y: shapeIndex })) }));
  assert.equal(parseCadDrawingImport(tooManyPoints), null);

  const tooManyShapes = validPayload();
  tooManyShapes.shapes = Array.from({ length: 5001 }, (_, index) => ({
    id: index, type: "line", layer: "0", points: [{ x: 0, y: 0 }, { x: 1, y: 1 }]
  }));
  assert.equal(parseCadDrawingImport(tooManyShapes), null);
});

test("CAD import rejects malformed layer names and unsupported payloads", () => {
  assert.equal(parseCadDrawingImport({ format: "OTHER", version: 1, shapes: [] }), null);
  const badLayer = validPayload();
  badLayer.shapes[0].layer = "bad\nlayer";
  assert.equal(parseCadDrawingImport(badLayer), null);
});

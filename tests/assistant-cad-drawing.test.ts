import test from "node:test";
import assert from "node:assert/strict";
import {
  applyAssistantCadDrawingCommands,
  assistantCadDrawingCommandSchema
} from "../lib/assistant-cad-drawing";

test("assistant adds multiple CAD shapes and layers with stable unique IDs", () => {
  const result = applyAssistantCadDrawingCommands(undefined, [
    { type: "add_layer", name: "AI layout" },
    { type: "add_shape", shape: "rect", points: [{ x: 0, y: 0 }, { x: 600, y: 400 }], layer: "AI layout" },
    { type: "add_shape", shape: "circle", points: [{ x: 300, y: 200 }, { x: 350, y: 200 }] }
  ]);
  assert.deepEqual(result.layers, ["0", "Construction", "Dimensions", "AI layout"]);
  assert.deepEqual(result.shapes.map(shape => shape.id), [0, 1]);
  assert.equal(result.shapes[0].layer, "AI layout");
  assert.equal(result.shapes[1].layer, "0");
});

test("assistant removes only an existing exact shape ID and preserves the source drawing", () => {
  const source = { shapes: [{ id: 8, type: "line" as const, points: [{ x: 0, y: 0 }, { x: 20, y: 0 }], layer: "0" }], layers: ["0"] };
  const result = applyAssistantCadDrawingCommands(source, [{ type: "remove_shape", id: 8 }]);
  assert.equal(result.shapes.length, 0);
  assert.equal(source.shapes.length, 1);
  assert.throws(() => applyAssistantCadDrawingCommands(source, [{ type: "remove_shape", id: 99 }]));
});

test("assistant drawing commands reject invalid geometry, coordinates and oversized batches", () => {
  assert.equal(assistantCadDrawingCommandSchema.safeParse({ type: "add_shape", shape: "rect", points: [{ x: 0, y: 0 }] }).success, false);
  assert.equal(assistantCadDrawingCommandSchema.safeParse({ type: "add_shape", shape: "poly", points: [{ x: 0, y: 0 }, { x: 1, y: 1 }] }).success, false);
  assert.equal(assistantCadDrawingCommandSchema.safeParse({ type: "add_shape", shape: "circle", points: [{ x: 0, y: 0 }, { x: 20000, y: 0 }] }).success, false);
  assert.throws(() => applyAssistantCadDrawingCommands(undefined, Array.from({ length: 13 }, () => ({ type: "add_layer" as const, name: "L" }))));
});

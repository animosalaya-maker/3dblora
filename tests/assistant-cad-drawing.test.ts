import test from "node:test";
import assert from "node:assert/strict";
import {
  applyAssistantCadDrawingCommands,
  assistantCadDrawingCommandSchema,
  getEffectiveAssistantCadDrawingCommands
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


test("assistant reports only effective layer additions and treats repeated layer creation as a no-op", () => {
  const commands = [
    { type: "add_layer" as const, name: "0" },
    { type: "add_layer" as const, name: "AI" },
    { type: "add_layer" as const, name: "AI" },
    { type: "add_shape" as const, shape: "rect" as const, points: [{ x: 0, y: 0 }, { x: 10, y: 10 }], layer: "New layer" },
    { type: "add_layer" as const, name: "New layer" }
  ];
  const effective = getEffectiveAssistantCadDrawingCommands(undefined, commands);
  assert.deepEqual(effective.map(command => command.type === "add_layer" ? command.name : command.type), [
    "AI", "add_shape"
  ]);
});

test("assistant layer change reporting respects existing project layers", () => {
  const effective = getEffectiveAssistantCadDrawingCommands(
    { shapes: [], layers: ["0", "Dimensions"] },
    [{ type: "add_layer", name: "Dimensions" }, { type: "add_layer", name: "Notes" }]
  );
  assert.deepEqual(effective, [{ type: "add_layer", name: "Notes" }]);
});

test("assistant transforms only the exact Draft shape and preserves its identity and layer", () => {
  const source = { shapes: [{ id: 8, type: "rect" as const, points: [{ x: 0, y: 0 }, { x: 100, y: 50 }], layer: "Panels" }], layers: ["0", "Panels"] };
  const result = applyAssistantCadDrawingCommands(source, [{ type: "transform_shape", id: 8, scale: { x: 2 }, translate: { x: 10, y: 0 } }]);
  assert.deepEqual(result.shapes[0].points, [{ x: -40, y: 0 }, { x: 160, y: 50 }]);
  assert.equal(result.shapes[0].id, 8);
  assert.equal(result.shapes[0].layer, "Panels");
  assert.deepEqual(source.shapes[0].points, [{ x: 0, y: 0 }, { x: 100, y: 50 }]);
});

test("assistant rejects unknown Draft shape IDs, out-of-range transforms and scene edits", () => {
  const source = { shapes: [{ id: 8, type: "line" as const, points: [{ x: 0, y: 0 }, { x: 100, y: 0 }], layer: "0" }], layers: ["0"] };
  assert.throws(() => applyAssistantCadDrawingCommands(source, [{ type: "transform_shape", id: 99, translate: { x: 1, y: 0 } }]));
  assert.throws(() => applyAssistantCadDrawingCommands(source, [{ type: "transform_shape", id: 8, translate: { x: 10000, y: 0 } }]));
  assert.equal(assistantCadDrawingCommandSchema.safeParse({ type: "transform_shape", id: 8, translate: { x: 1, y: 0 }, scene: "main" }).success, false);
  assert.equal(assistantCadDrawingCommandSchema.safeParse({ type: "transform_scene", id: 8, camera: "front" }).success, false);
});

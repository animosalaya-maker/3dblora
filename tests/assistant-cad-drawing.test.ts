import test from "node:test";
import assert from "node:assert/strict";
import {
  applyAssistantCadDrawingCommands,
  assistantCadDrawingCommandSchema,
  getEffectiveAssistantCadDrawingCommands,
  MAX_ASSISTANT_DRAWING_COMMANDS,
  applyAssistantScript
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
  assert.throws(() => applyAssistantCadDrawingCommands(undefined, Array.from({ length: MAX_ASSISTANT_DRAWING_COMMANDS + 1 }, () => ({ type: "add_layer" as const, name: "L" }))));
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

test("assistant can lay out a kitchen and route services inside the walls", () => {
  const commands = [
    { type: "add_room", from: { x: 0, y: 0 }, to: { x: 4000, y: 3000 }, name: "مطبخ" },
    { type: "place_mep", kind: "panel", at: { x: 150, y: 1500 } },
    { type: "place_mep", kind: "socket", at: { x: 1000, y: 150 } },
    { type: "place_mep", kind: "washer", at: { x: 3000, y: 2650 } },
    { type: "place_mep", kind: "inlet", at: { x: 3850, y: 2850 } },
    { type: "place_mep", kind: "drainOut", at: { x: 3850, y: 150 } },
    { type: "route_mep", system: "all" }
  ].map(command => assistantCadDrawingCommandSchema.parse(command));
  const kept = { shapes: [] as { id: number; type: "line"; points: { x: number; y: number }[]; layer: string; text?: string }[], layers: ["0"], layerStyles: { "0": { color: "#ffffff" } } };
  const result = applyAssistantCadDrawingCommands(kept, commands);
  assert.deepEqual(result.layerStyles, kept.layerStyles);
  assert.equal(new Set(result.shapes.map(shape => shape.id)).size, result.shapes.length);
  const runs = result.shapes.filter(shape => shape.text?.startsWith("mep-run|"));
  assert.ok(runs.some(run => run.layer === "E-POWER"));
  assert.ok(runs.some(run => run.layer === "P-COLD"));
  assert.ok(runs.some(run => run.layer === "P-DRAIN"));
  for (const layer of ["A-WALL", "M-FIXT", "M-APPL", "E-POWER", "P-COLD", "P-DRAIN"]) assert.ok(result.layers.includes(layer), layer);
  // Routing again replaces the runs instead of doubling them.
  const again = applyAssistantCadDrawingCommands(result, [assistantCadDrawingCommandSchema.parse({ type: "route_mep", system: "all" })]);
  assert.equal(again.shapes.filter(shape => shape.text?.startsWith("mep-run|")).length, runs.length);
  const cleared = applyAssistantCadDrawingCommands(again, [assistantCadDrawingCommandSchema.parse({ type: "clear_mep_runs" })]);
  assert.equal(cleared.shapes.filter(shape => shape.text?.startsWith("mep-run|")).length, 0);
});

test("assistant AutoCAD script is run and added to the drawing", () => {
  const current = { shapes: [{ id: 7, type: "line" as const, points: [{ x: 0, y: 0 }, { x: 10, y: 0 }], layer: "0" }], layers: ["0"] };
  const out = applyAssistantScript(current, "-LAYER M Walls\n\nRECTANG 0,0 4000,3000\nCIRCLE 2000,1500 300\nFOO 1\n");
  assert.equal(out.added, 2);
  assert.deepEqual(out.drawing.shapes.slice(1).map(s => [s.id, s.type, s.layer]), [[8, "rect", "Walls"], [9, "circle", "Walls"]]);
  assert.deepEqual(out.drawing.layers, ["0", "Walls"]);
  assert.equal(out.errors.length, 1);
  assert.equal(current.shapes.length, 1);
  assert.throws(() => applyAssistantScript(current, "x".repeat(20_000)));
});

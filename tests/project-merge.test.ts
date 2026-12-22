import { test } from "node:test";
import assert from "node:assert/strict";
import { mergeEngineeringModels } from "../lib/project-merge";

const part = (code: string, width = 100) => ({ code, name: code, quantity: 1, shape: "box", dimensions: { width, height: 10, depth: 10 }, specification: "" });
const shape = (id: number, x = 0) => ({ id, type: "line", layer: "0", points: [{ x, y: 0 }, { x: x + 10, y: 0 }] });
const model = (over: Record<string, unknown> = {}) => ({
  schemaVersion: 1, domain: "engineering", kind: "custom-product", units: "mm",
  dimensions: { width: 800, height: 600, depth: 500 }, parameters: {}, customParts: [part("PART-001"), part("PART-002")],
  cadDrawing: { shapes: [shape(1), shape(2)], layers: ["0"] }, notes: "", ...over
});

test("edits to different parts, shapes and fields are all kept", () => {
  const base = model();
  const mine = model({ customParts: [part("PART-001", 600), part("PART-002")], dimensions: { width: 900, height: 600, depth: 500 } });
  const theirs = model({ customParts: [part("PART-001"), part("PART-002", 250)], cadDrawing: { shapes: [shape(1), shape(2, 50)], layers: ["0"] }, notes: "theirs" });
  const { model: merged, conflicts } = mergeEngineeringModels(base, mine, theirs);
  assert.deepEqual(conflicts, []);
  assert.equal(merged.customParts[0].dimensions.width, 600);
  assert.equal(merged.customParts[1].dimensions.width, 250);
  assert.equal(merged.dimensions.width, 900);
  assert.equal(merged.notes, "theirs");
  assert.equal(merged.cadDrawing.shapes[1].points[0].x, 50);
});

test("the same element changed on both sides keeps the saved version and reports a conflict", () => {
  const base = model();
  const mine = model({ customParts: [part("PART-001", 600), part("PART-002")] });
  const theirs = model({ customParts: [part("PART-001", 700), part("PART-002")] });
  const { model: merged, conflicts } = mergeEngineeringModels(base, mine, theirs);
  assert.equal(merged.customParts[0].dimensions.width, 700);
  assert.deepEqual(conflicts, [{ kind: "part", key: "PART-001" }]);
});

test("additions on both sides survive with fresh codes and shape ids; deletions are respected", () => {
  const base = model();
  const mine = model({ customParts: [part("PART-001"), part("PART-003", 30)], cadDrawing: { shapes: [shape(1), shape(2), shape(3, 7)], layers: ["0", "Mine"] } });
  const theirs = model({ customParts: [part("PART-001"), part("PART-002"), part("PART-003", 40)], cadDrawing: { shapes: [shape(1), shape(3, 9)], layers: ["0"] } });
  const { model: merged, conflicts } = mergeEngineeringModels(base, mine, theirs);
  assert.deepEqual(conflicts, []);
  // I deleted PART-002 (unchanged by them) -> gone; both added PART-003 -> mine becomes PART-004
  assert.deepEqual(merged.customParts.map(p => p.code + ":" + p.dimensions.width), ["PART-001:100", "PART-003:40", "PART-004:30"]);
  // They deleted shape 2 (unchanged by me) -> gone; both added id 3 -> mine renumbered to 4
  assert.deepEqual(merged.cadDrawing.shapes.map(s => s.id + ":" + s.points[0].x), ["1:0", "3:9", "4:7"]);
  assert.deepEqual(merged.cadDrawing.layers, ["0", "Mine"]);
});

test("deleting an element the other side changed keeps it and reports it", () => {
  const base = model();
  const mine = model({ customParts: [part("PART-001")] });
  const theirs = model({ customParts: [part("PART-001"), part("PART-002", 999)] });
  const { model: merged, conflicts } = mergeEngineeringModels(base, mine, theirs);
  assert.equal(merged.customParts.length, 2);
  assert.deepEqual(conflicts, [{ kind: "part", key: "PART-002" }]);
});

test("drawing constraints merge by id and follow renumbered shapes", () => {
  const line = (id: number, x = 1) => ({ id, type: "line", points: [{ x: 0, y: 0 }, { x, y: 0 }], layer: "0" });
  const drawing = (shapes: object[], constraints: object[]) => ({ schemaVersion: 1, domain: "engineering", kind: "custom-product", units: "mm", dimensions: { width: 1, height: 1, depth: 1 }, customParts: [], notes: "", cadDrawing: { shapes, layers: ["0"], constraints } });
  const base = drawing([line(1)], []);
  const mine = drawing([line(1), line(2, 50)], [{ id: "m1", type: "horizontal", line: 2 }]);
  const theirs = drawing([line(1), line(2)], [{ id: "t1", type: "vertical", line: 1 }]);
  const merged = mergeEngineeringModels(base as never, mine as never, theirs as never).model as unknown as { cadDrawing: { shapes: { id: number }[]; constraints: { id: string; line: number }[] } };
  const myLine = merged.cadDrawing.shapes.find(shape => shape.id !== 1 && shape.id !== 2)!;
  assert.ok(merged.cadDrawing.constraints.some(constraint => constraint.id === "t1" && constraint.line === 1));
  assert.ok(merged.cadDrawing.constraints.some(constraint => constraint.id === "m1" && constraint.line === myLine.id));
});

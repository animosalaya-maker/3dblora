import test from "node:test";
import assert from "node:assert/strict";
import { diffVersions } from "../lib/version-diff";

const part = (code: string, width: number, extra: object = {}) => ({ code, name: code, quantity: 1, shape: "box", dimensions: { width, height: 10, depth: 10 }, ...extra });

test("diffVersions reports dimensions, parts, drawing and notes", () => {
  const before = { dimensions: { width: 600, height: 900, depth: 400 }, parameters: { seatWidth: 450 }, customParts: [part("A", 100), part("B", 50)], cadDrawing: { shapes: [{ id: 1, type: "line", layer: "0" }, { id: 2, type: "rect", layer: "0" }], layers: ["0"] }, notes: "" };
  const after = { dimensions: { width: 650, height: 900, depth: 400 }, parameters: { seatWidth: 450, wheelDiameter: 600 }, customParts: [part("A", 120, { color: "#ff0000" }), part("C", 30)], cadDrawing: { shapes: [{ id: 1, type: "line", layer: "Dims" }, { id: 3, type: "circle", layer: "0" }], layers: ["0", "Dims"] }, notes: "x" };
  const lines = diffVersions(before, after).map(line => line.kind + ":" + line.text);
  assert.ok(lines.includes("changed:العرض العام 600 ← 650 mm"));
  assert.ok(lines.includes("added:wheelDiameter = 600"));
  assert.ok(lines.some(line => line.startsWith("changed:A: العرض 100 ← 120 mm، اللون افتراضي ← #ff0000")));
  assert.ok(lines.some(line => line.startsWith("added:C «C»")));
  assert.ok(lines.includes("removed:B «B»"));
  assert.ok(lines.includes("added:1 عنصر رسم جديد"));
  assert.ok(lines.includes("removed:1 عنصر رسم محذوف"));
  assert.ok(lines.includes("changed:1 عنصر رسم معدّل"));
  assert.ok(lines.includes("added:طبقة Dims"));
  assert.ok(lines.includes("changed:الملاحظات تغيّرت"));
});

test("identical versions have no differences", () => {
  const model = { dimensions: { width: 1, height: 2, depth: 3 }, customParts: [part("A", 5)] };
  assert.deepEqual(diffVersions(model, structuredClone(model)), []);
});

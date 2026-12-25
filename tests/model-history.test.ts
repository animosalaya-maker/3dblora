import { test } from "node:test";
import assert from "node:assert/strict";
import { applyPatch, describePatch, diffModels, patchConflicts } from "../lib/model-history";

const base = { dimensions: { width: 100, height: 50, depth: 20 }, notes: "", solids: [
  { id: "a", name: "قاعدة", features: [{ op: "box", w: 100, d: 40, h: 10 }, { op: "hole", x: 10, y: 0, r: 4 }] },
  { id: "b", name: "عمود", features: [{ op: "cylinder", r: 5, h: 60 }] }
] };
const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v));

test("undo and redo a hole change restore both versions exactly", () => {
  const next = copy(base); next.solids[0].features[1] = { op: "hole", x: 10, y: 0, r: 6 };
  const patch = diffModels(base, next);
  assert.equal(patch.length, 1);
  assert.deepEqual(applyPatch(next, patch, "undo"), base);
  assert.deepEqual(applyPatch(base, patch, "redo"), next);
  assert.equal(describePatch(patch, base, next), "تعديل «قاعدة»");
});

test("adding, removing and reordering parts", () => {
  const next = copy(base); next.solids.splice(0, 1); next.solids.push({ id: "c", name: "غطاء", features: [] });
  const patch = diffModels(base, next);
  assert.deepEqual(applyPatch(next, patch, "undo"), base);
  assert.deepEqual(applyPatch(base, patch, "redo"), next);
  const swapped = copy(base); swapped.solids.reverse();
  const p2 = diffModels(base, swapped);
  assert.deepEqual(applyPatch(swapped, p2, "undo"), base);
});

test("undoing my step keeps another member's later change", () => {
  const mine = copy(base); mine.solids[0].name = "قاعدة معدلة";
  const patch = diffModels(base, mine);
  const theirs = copy(mine); theirs.solids[1].features[0] = { op: "cylinder", r: 8, h: 60 };
  const undone = applyPatch(theirs, patch, "undo");
  assert.equal(undone.solids[0].name, "قاعدة");
  assert.equal((undone.solids[1].features[0] as { r: number }).r, 8);
  assert.equal(patchConflicts(theirs, patch), false);
  const changedAgain = copy(theirs); changedAgain.solids[0].name = "اسم تالت";
  assert.equal(patchConflicts(changedAgain, patch), true);
});

test("dimension and drawing changes get plain labels", () => {
  const next = copy(base); next.dimensions.width = 200; next.notes = "x";
  assert.equal(describePatch(diffModels(base, next), base, next), "تغيير الأبعاد + تعديل الملاحظات");
});

test("big drawings: one change is found and undone quickly, without touching the input", () => {
  const shapes = Array.from({ length: 100_000 }, (_, i) => ({ id: i + 1, type: "line", layer: "0", points: [{ x: i, y: 0 }, { x: i, y: 10 }] }));
  const before = { dimensions: { width: 1 }, cadDrawing: { shapes, layers: ["0"] } };
  // the previous step already indexed the current list, as happens while drawing
  diffModels({ ...before, cadDrawing: { ...before.cadDrawing, shapes: shapes.slice(1) } }, before);
  const changed = shapes.slice(); changed[500] = { ...changed[500], layer: "1" };
  const after = { ...before, cadDrawing: { ...before.cadDrawing, shapes: changed } };
  let t = performance.now();
  const patch = diffModels(before, after);
  const diffMs = performance.now() - t;
  assert.equal(patch.length, 1);
  t = performance.now();
  const undone = applyPatch(after, patch, "undo");
  const undoMs = performance.now() - t;
  assert.equal(undone.cadDrawing.shapes[500].layer, "0");
  assert.equal(after.cadDrawing.shapes[500].layer, "1");
  assert.ok(undone.cadDrawing.shapes[0] === after.cadDrawing.shapes[0]);
  assert.ok(undone.dimensions === after.dimensions);
  assert.ok(diffMs < 50 && undoMs < 100, diffMs.toFixed(1) + " / " + undoMs.toFixed(1));
});

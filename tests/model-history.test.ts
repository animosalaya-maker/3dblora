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

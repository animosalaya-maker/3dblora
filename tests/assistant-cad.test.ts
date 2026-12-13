import test from "node:test";
import assert from "node:assert/strict";
import { defaultCabinet } from "../lib/furniture";
import {
  applyCadCommands,
  cadCommandSchema,
  describeModelChanges,
  MAX_COMMANDS_PER_REQUEST
} from "../lib/cad-commands";

test("assistant CAD batch applies multiple requested changes in order", () => {
  const result = applyCadCommands(defaultCabinet, [
    { type: "set_dimensions", width: 3000, depth: 650 },
    { type: "set_doors", count: 6 },
    { type: "set_finish", finish: "walnut" }
  ]);
  assert.equal(result.width, 3000);
  assert.equal(result.depth, 650);
  assert.equal(result.doors, 6);
  assert.equal(result.finish, "walnut");
  assert.equal(defaultCabinet.width, 2400);
  assert.equal(defaultCabinet.doors, 4);
});

test("assistant CAD batch reports only the properties that actually changed", () => {
  const before = { ...defaultCabinet };
  const after = applyCadCommands(before, [
    { type: "set_dimensions", width: 2800 },
    { type: "set_shelves", count: 5 }
  ]);
  const changes = describeModelChanges(before, after);
  assert.equal(changes.length, 2);
  assert.ok(changes.some(change => change.includes("العرض")));
  assert.ok(changes.some(change => change.includes("عدد الرفوف")));
  assert.ok(!changes.some(change => change.includes("الارتفاع")));
});

test("assistant CAD batch rejects empty, oversized, or invalid batches atomically", () => {
  assert.throws(() => applyCadCommands(defaultCabinet, []));
  assert.throws(() => applyCadCommands(defaultCabinet, Array.from({ length: MAX_COMMANDS_PER_REQUEST + 1 }, () => ({ type: "set_doors" as const, count: 2 }))));
  assert.throws(() => applyCadCommands(defaultCabinet, [
    { type: "set_dimensions", width: 3200 },
    { type: "set_doors", count: 0 } as never
  ]));
  assert.equal(cadCommandSchema.safeParse({ type: "set_dimensions" }).success, true);
  assert.equal(cadCommandSchema.safeParse({ type: "set_finish", finish: "mahogany" }).success, false);
});

test("assistant CAD reset restores the validated default cabinet configuration", () => {
  const changed = applyCadCommands(defaultCabinet, [
    { type: "set_dimensions", width: 3200, height: 2500 },
    { type: "set_doors", count: 8 },
    { type: "set_finish", finish: "black" }
  ]);
  const reset = applyCadCommands(changed, [{ type: "reset" }]);
  assert.deepEqual(reset, defaultCabinet);
});

test("CAD change summaries use the selected or detected assistant language", () => {
  const updated = applyCadCommands(defaultCabinet, [
    { type: "set_dimensions", width: 2800 },
    { type: "set_finish", finish: "walnut" }
  ]);
  assert.ok(describeModelChanges(defaultCabinet, updated, "ar").some(change => change.includes("العرض")));
  assert.ok(describeModelChanges(defaultCabinet, updated, "en").some(change => change.includes("Width")));
  assert.ok(describeModelChanges(defaultCabinet, updated, "tr").some(change => change.includes("Genişlik")));
  assert.ok(describeModelChanges(defaultCabinet, updated, "auto", "غيّر العرض إلى 2800").some(change => change.includes("العرض")));
});

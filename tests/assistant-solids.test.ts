import { test } from "node:test";
import assert from "node:assert/strict";
import { applyAssistantSolidCommands, assistantSolidCommandSchema, SolidCommandError } from "../lib/assistant-solids";

const parse = (commands: unknown[]) => commands.map(command => assistantSolidCommandSchema.parse(command));

test("well pump is sized on the server from depth and flow", () => {
  const { solids, notes, labels } = applyAssistantSolidCommands([], parse([{ type: "size_well_pump", flowM3h: 3, liftM: 60 }]), "t");
  assert.ok(solids.length >= 4);
  const body = solids.find(solid => /مرحلة/.test(solid.name))!;
  const stages = Number(/\((\d+) مرحلة\)/.exec(body.name)![1]);
  assert.ok(stages >= 14 && stages <= 17, String(stages)); // ~85 m head / 5.5 m per stage
  assert.match(notes[0], /موتور 2\.2 kW/);
  assert.match(labels[0], /طرمبة بير/);
});

test("templates, standard parts, edits and removal", () => {
  let { solids } = applyAssistantSolidCommands([], parse([
    { type: "add_template", template: "barberChair", params: { seatWidth: 600 } },
    { type: "add_standard_part", part: { type: "bolt", size: "M10", length: 40 }, at: { x: 0, y: 0, z: 10 } }
  ]), "a");
  const chairSeat = solids.find(solid => solid.name === "المقعد")!;
  assert.equal((chairSeat.features[0] as { w: number }).w, 600);
  const bolt = solids.find(solid => solid.name.startsWith("برغي M10"))!;
  ({ solids } = applyAssistantSolidCommands(solids, parse([
    { type: "update_feature", solid: chairSeat.id, index: 0, set: { w: 560 } },
    { type: "set_solid", solid: bolt.id, quantity: 8, material: "ستانلس" },
    { type: "remove_solid", solid: solids.find(solid => solid.name === "مسند القدمين")!.id }
  ]), "b"));
  assert.equal((solids.find(solid => solid.id === chairSeat.id)!.features[0] as { w: number }).w, 560);
  assert.equal(solids.find(solid => solid.id === bolt.id)!.quantity, 8);
  assert.equal(solids.some(solid => solid.name === "مسند القدمين"), false);
});

test("invalid edits are refused with a reason", () => {
  const { solids } = applyAssistantSolidCommands([], parse([{ type: "add_standard_part", part: { type: "washer", size: "M8" } }]), "c");
  assert.throws(() => applyAssistantSolidCommands(solids, parse([{ type: "update_feature", solid: solids[0].id, index: 0, set: { ri: 50 } }])), SolidCommandError);
  assert.throws(() => applyAssistantSolidCommands(solids, parse([{ type: "remove_solid", solid: "nope" }])), /غير موجودة/);
  assert.equal(assistantSolidCommandSchema.safeParse({ type: "add_template", template: "rocket" }).success, false);
});

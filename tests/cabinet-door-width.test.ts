import test from "node:test";
import assert from "node:assert/strict";
import { buildCabinetCutListDetailed, buildCabinetMaterialsList } from "../lib/cutlist";

const base = {
  width: 1000,
  height: 2100,
  depth: 550,
  doors: 3,
  shelves: 2,
  thickness: 18,
  finish: "walnut" as const
};

test("cabinet door widths distribute every available millimeter", () => {
  const result = buildCabinetCutListDetailed(base);
  const doors = result.parts.filter(part => part.part === "Overlay door");

  assert.deepEqual(doors.map(part => [part.widthMm, part.quantity]), [[330, 1], [329, 2]]);
  assert.equal(doors.reduce((sum, part) => sum + part.widthMm * part.quantity, 0), 988);
});

test("door edge-banding estimate uses the exact distributed door widths", () => {
  const items = buildCabinetMaterialsList(base);
  const edgeBanding = items.find(item => item.code === "MAT-EDGE");

  // Doors: 2 × (2088 + 988) = 6152 mm.
  // Carcass front edges: 2 × 2100 + 2 × 964 mm.
  // Shelves: 2 × 526 mm. Total = 11180 mm => 12 m.
  assert.equal(edgeBanding?.quantity, 12);
});

test("evenly divisible door widths remain a single cut-list group", () => {
  const result = buildCabinetCutListDetailed({ ...base, width: 1001, doors: 2 });
  const doors = result.parts.filter(part => part.part === "Overlay door");

  assert.equal(doors.length, 1);
  assert.equal(doors[0].widthMm, 495);
  assert.equal(doors[0].quantity, 2);
});

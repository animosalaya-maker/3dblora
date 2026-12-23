import { test, before } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { buildSolidShape, solidSchema } from "../lib/solid-model";
import { STANDARDS, preferredHint, restandard, standardById, standardSolid } from "../lib/standard-catalog";

/* eslint-disable @typescript-eslint/no-explicit-any */
let R: any;
before(async () => {
  const require = createRequire(import.meta.url);
  const oc = await ((await import("replicad-opencascadejs")).default as any)({ wasmBinary: readFileSync(require.resolve("replicad-opencascadejs/wasm")) });
  R = await import("replicad"); R.setOC(oc);
});
const bounds = (s: any) => { const [[a, b, c], [d, e, f]] = buildSolidShape(R, s).boundingBox.bounds; return [d - a, e - b, f - c, c, f].map(v => Math.round(v * 100) / 100); };

test("every standard part builds at every size", () => {
  for (const def of STANDARDS) {
    const sizeField = def.fields.find(f => f.kind === "size");
    for (const option of sizeField?.kind === "size" ? sizeField.options : [undefined]) {
      const solid = standardSolid("p", def.id, option ? { [sizeField!.key]: option } : {});
      assert.ok(solidSchema.safeParse(solid).success, def.id + " " + option);
      assert.doesNotThrow(() => buildSolidShape(R, solid), def.id + " " + option);
    }
  }
});

test("parts follow the dimension tables exactly", () => {
  // ISO 4762 M8×30: head Ø13 × 8 above the seat, 30 mm under it
  const [w, , , zmin, zmax] = bounds(standardSolid("a", "iso4762", { size: "M8", l: 30 }));
  assert.deepEqual([w, zmin, zmax], [13, -30, 8]);
  // ISO 7089 M10 washer: Ø20 × 2
  const washer = bounds(standardSolid("b", "iso7089", { size: "M10" }));
  assert.deepEqual([washer[0], washer[2]], [20, 2]);
  // 6204 bearing: 47 × 14
  const bearing = bounds(standardSolid("c", "iso15", { code: "6204" }));
  assert.deepEqual([bearing[0], bearing[2]], [47, 14]);
  // IPE 200: 100 wide, 200 high
  const ipe = bounds(standardSolid("d", "ipe", { size: "IPE200", l: 1000 }));
  assert.deepEqual(ipe.slice(0, 3), [100, 200, 1000]);
  // ISO 4032 M12 nut: 18 across flats, 10.8 high
  const nut = bounds(standardSolid("e", "iso4032", { size: "M12" }));
  assert.equal(nut[2], 10.8);
  assert.ok(Math.abs(Math.min(nut[0], nut[1]) - 18) < 0.01);
});

test("changing a number redraws the part and keeps the user's own steps", () => {
  const bolt = standardSolid("x", "iso4017", { size: "M10", l: 100 });
  const moved = { ...bolt, features: [...bolt.features, { op: "move", by: { x: 50, y: 0, z: 0 } }] } as typeof bolt;
  const longer = restandard(moved, { l: 120 });
  assert.equal(longer.name, "برغي سداسي M10×1.5×120 ISO 4017");
  assert.equal(longer.features.at(-1)!.op, "move");
  const [, , h] = bounds(longer);
  assert.equal(h, 120 + 6.4);
  assert.equal(preferredHint(standardById("iso4017")!, { size: "M10", l: 105 }), "الطول L (mm): 105 مو قياس تجاري، أقرب قياس متوفر 100.");
});

test("the assistant can insert a standard part by its spec", async () => {
  const { applyAssistantSolidCommands, assistantSolidCommandSchema } = await import("../lib/assistant-solids");
  const command = assistantSolidCommandSchema.parse({ type: "add_standard", standard: "iso4762", params: { size: "M6", l: 25 }, quantity: 8 });
  const { solids } = applyAssistantSolidCommands([], [command], "t");
  assert.equal(solids[0].name, "برغي ألن M6×1×25 ISO 4762");
  assert.equal(solids[0].quantity, 8);
  assert.equal(solids[0].standard?.params.l, 25);
});

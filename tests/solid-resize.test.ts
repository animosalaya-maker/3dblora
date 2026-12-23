import { test, before } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { buildSolidShape, type Solid } from "../lib/solid-model";
import { resizeSolid } from "../lib/solid-resize";

/* eslint-disable @typescript-eslint/no-explicit-any */
let R: any;
before(async () => {
  const require = createRequire(import.meta.url);
  const oc = await ((await import("replicad-opencascadejs")).default as any)({ wasmBinary: readFileSync(require.resolve("replicad-opencascadejs/wasm")) });
  R = await import("replicad"); R.setOC(oc);
});
const size = (s: Solid) => { const [[a, b, c], [d, e, f]] = buildSolidShape(R, s).boundingBox.bounds; return [d - a, e - b, f - c].map(v => Math.round(v * 10) / 10); };

test("a bracket gets longer while its holes keep their diameter", () => {
  const bracket: Solid = { id: "b", name: "ركيزة", features: [
    { op: "box", w: 100, d: 40, h: 10, mode: "new", at: { x: 0, y: 0, z: 0 } },
    { op: "box", w: 10, d: 40, h: 50, mode: "add", at: { x: -45, y: 0, z: 10 } },
    { op: "hole", x: 30, y: 0, r: 4 },
    { op: "cylinder", r: 6, h: 60, mode: "add", rotate: { x: 0, y: 90, z: 0 }, at: { x: -50, y: 0, z: 40 } }
  ] } as Solid;
  const before = size(bracket);
  const { solid } = resizeSolid(bracket, before as any, [before[0] * 2, before[1], before[2]] as any);
  assert.deepEqual(size(solid), [before[0] * 2, before[1], before[2]]);
  assert.equal((solid.features[2] as any).r, 4, "hole keeps its size");
  assert.equal((solid.features[3] as any).r, 6, "rod keeps its diameter");
  assert.equal((solid.features[3] as any).h, 120, "rod along x gets longer");
});

test("whole-part rotation and uniform scaling", () => {
  const post: Solid = { id: "p", name: "عمود", features: [{ op: "box", w: 20, d: 20, h: 200, mode: "new" }, { op: "rotate", axis: "y", angle: 90 }] } as Solid;
  const s0 = size(post); // lies along x after the turn
  const { solid } = resizeSolid(post, s0 as any, [s0[0] * 1.5, s0[1], s0[2]] as any);
  assert.deepEqual(size(solid), [s0[0] * 1.5, s0[1], s0[2]]);
  const u = resizeSolid(post, s0 as any, [s0[0] * 2, s0[1], s0[2]] as any, true).solid;
  assert.deepEqual(size(u), s0.map(v => v * 2));
});

test("a generated machine keeps its numbers and rebuilds with new ones", async () => {
  const { buildDeviceTemplate, rebuildTemplate } = await import("../lib/device-templates");
  const press = buildDeviceTemplate("machine-hydraulic-press", { tons: 200, bed: 1000, stroke: 400 }, "P1");
  assert.equal(press[0].template?.params.bed, 1000);
  const other: Solid = { id: "x", name: "قطعة تانية", features: [{ op: "box", w: 1, d: 1, h: 1, mode: "new" }] } as Solid;
  const next = rebuildTemplate([other, ...press], press[0].id, { bed: 1500 });
  assert.equal(next.find(s => s.template)!.template!.params.bed, 1500);
  assert.ok(next.some(s => s.id === "x"), "other parts stay");
  assert.equal(next.filter(s => s.id.startsWith("P1-")).length, press.length);
});

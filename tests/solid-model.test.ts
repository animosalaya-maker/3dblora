import { test, before } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { buildSolidShape, evaluateSolid, exportSolids, solidSchema, solidsSchema, type Solid } from "../lib/solid-model";

/* eslint-disable @typescript-eslint/no-explicit-any */
let R: any;
before(async () => {
  const require = createRequire(import.meta.url);
  const opencascade = (await import("replicad-opencascadejs")).default as any;
  const wasm = readFileSync(require.resolve("replicad-opencascadejs/wasm"));
  const oc = await opencascade({ wasmBinary: wasm });
  R = await import("replicad");
  R.setOC(oc);
});

const solid = (features: unknown[], extra: Partial<Solid> = {}) => solidSchema.parse({ id: "s1", name: "Part", features, ...extra });

test("box with holes, fillets and a bolt circle has the right volume", () => {
  const plate = solid([
    { op: "box", w: 100, d: 60, h: 10 },
    { op: "hole", x: 0, y: 0, r: 10 },
    { op: "holeCircle", count: 4, pitchR: 22, r: 3 }
  ]);
  const result = evaluateSolid(R, plate);
  assert.equal(result.error, undefined);
  const expected = 100 * 60 * 10 - Math.PI * 10 * 10 * 10 - 4 * Math.PI * 9 * 10;
  assert.ok(Math.abs(result.volume! - expected) / expected < 0.001, String(result.volume));
  assert.deepEqual(result.bbox!.map(v => Math.round(v)), [-50, -30, 0, 50, 30, 10]);
  assert.ok(result.mesh!.triangles.length > 100);
});

test("revolve, tube, cut and shell", () => {
  const shaft = solid([{ op: "revolve", points: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 50 }, { x: 6, y: 50 }, { x: 6, y: 80 }, { x: 0, y: 80 }] }]);
  const v = evaluateSolid(R, shaft).volume!;
  assert.ok(Math.abs(v - (Math.PI * 100 * 50 + Math.PI * 36 * 30)) < 5, String(v));
  const pipe = evaluateSolid(R, solid([{ op: "tube", ro: 20, ri: 15, h: 100 }])).volume!;
  assert.ok(Math.abs(pipe - Math.PI * (400 - 225) * 100) < 5);
  const cup = evaluateSolid(R, solid([{ op: "box", w: 50, d: 50, h: 50 }, { op: "shell", t: 2 }]));
  assert.equal(cup.error, undefined);
  assert.ok(cup.volume! < 50 * 50 * 50 * 0.3);
  const cut = evaluateSolid(R, solid([{ op: "box", w: 40, d: 40, h: 40 }, { op: "cylinder", r: 5, h: 60, mode: "cut", at: { x: 0, y: 0, z: -10 } }])).volume!;
  assert.ok(Math.abs(cut - (64000 - Math.PI * 25 * 40)) < 5);
});

test("a feature that cannot be built names itself", () => {
  const bad = evaluateSolid(R, solid([{ op: "box", w: 10, d: 10, h: 10 }, { op: "fillet", r: 50 }]));
  assert.ok(bad.error);
  assert.equal(bad.featureIndex, 1);
  assert.throws(() => buildSolidShape(R, solid([{ op: "fillet", r: 1 }])), /ابدأ بجسم/);
});

test("STEP and STL export", async () => {
  const parts = [solid([{ op: "cylinder", r: 10, h: 20 }]), solid([{ op: "box", w: 10, d: 10, h: 10, at: { x: 30, y: 0, z: 0 } }], { id: "s2", name: "Block" })];
  const step = new TextDecoder().decode(await exportSolids(R, parts, "step"));
  assert.match(step, /^ISO-10303-21;/);
  const stl = await exportSolids(R, parts, "stl");
  const triangles = new DataView(stl.buffer, stl.byteOffset).getUint32(80, true);
  assert.equal(stl.length, 84 + triangles * 50);
});

test("schema limits", () => {
  assert.equal(solidsSchema.safeParse([{ id: "a", name: "x", features: [{ op: "tube", ro: 5, ri: 6, h: 1 }] }]).success, false);
  assert.equal(solidsSchema.safeParse([{ id: "a", name: "x", features: [{ op: "box", w: 1, d: 1, h: 1, mode: "explode" }] }]).success, false);
  assert.equal(solidsSchema.safeParse(Array.from({ length: 51 }, (_, i) => ({ id: "a" + i, name: "x", features: [{ op: "sphere", r: 1 }] }))).success, false);
});

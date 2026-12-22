import { test, before } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { buildSolidShape, solidSchema, type Solid } from "../lib/solid-model";
import { assemblyOrder, moldFor, planPart, productionPlan, productionSheetText, zipFiles, partFileName } from "../lib/production-package";

/* eslint-disable @typescript-eslint/no-explicit-any */
let R: any;
before(async () => {
  const require = createRequire(import.meta.url);
  const opencascade = (await import("replicad-opencascadejs")).default as any;
  const oc = await opencascade({ wasmBinary: readFileSync(require.resolve("replicad-opencascadejs/wasm")) });
  R = await import("replicad");
  R.setOC(oc);
});

const solid = (id: string, features: unknown[], extra: Partial<Solid> = {}) => solidSchema.parse({ id, name: id, features, ...extra });

test("process choice follows material and shape", () => {
  const shaft = solid("shaft", [{ op: "cylinder", r: 10, h: 100 }, { op: "chamfer", d: 1 }], { material: "فولاذ" });
  assert.equal(planPart(shaft, [20, 20, 100], 31416).process, "turn");
  const plate = solid("plate", [{ op: "box", w: 100, d: 60, h: 10 }, { op: "hole", x: 20, y: 0, r: 4 }], { material: "ألمنيوم" });
  const p = planPart(plate, [100, 60, 10], 60000);
  assert.equal(p.process, "mill");
  assert.ok(p.ops.some(op => op.includes("Ø8")));
  assert.ok(Math.abs(p.mass! - 0.162) < 0.001);
  const housing = solid("housing", [{ op: "box", w: 200, d: 150, h: 120 }, { op: "box", w: 60, d: 60, h: 40, at: { x: 0, y: 0, z: 120 } }, { op: "cylinder", r: 30, h: 50, at: { x: 70, y: 0, z: 0 } }, { op: "box", w: 20, d: 20, h: 20, at: { x: -80, y: 0, z: 0 } }, { op: "shell", t: 6 }], { material: "ألمنيوم" });
  const h = planPart(housing, [200, 150, 160], 1e6);
  assert.equal(h.process, "cast");
  assert.ok(h.needsMold);
  assert.equal(planPart(solid("c", [{ op: "box", w: 50, d: 50, h: 20 }], { material: "بلاستيك ABS" }), [50, 50, 20], 1).process, "injection");
  assert.equal(planPart(solid("s", [{ op: "spring", d: 2, D: 20, pitch: 5, turns: 8 }]), [22, 22, 40], 1).process, "spring");
});

test("assembly order puts base parts first", () => {
  const solids = [solid("pin", [{ op: "cylinder", r: 2, h: 10 }], { parent: "arm" }), solid("base", [{ op: "box", w: 10, d: 10, h: 10 }]), solid("arm", [{ op: "box", w: 5, d: 5, h: 40 }], { parent: "base", joint: { type: "revolute", axis: "z" } })];
  const steps = assemblyOrder(solids, solids.map(s => planPart(s, [1, 1, 1], 1)));
  assert.deepEqual(steps.map(s => s.part), ["base", "arm", "pin"]);
  assert.match(steps[1].text, /تدور/);
});

test("drawings, sheet and package are produced for every part", () => {
  const solids = [solid("Bracket", [{ op: "box", w: 80, d: 40, h: 10 }, { op: "holeCircle", count: 4, pitchR: 15, r: 3 }], { material: "فولاذ" })];
  const { parts, assembly } = productionPlan(R, solids);
  assert.equal(parts.length, 1);
  assert.match(parts[0].drawingSvg!, /^<svg/);
  assert.match(parts[0].drawingSvg!, /منظر أمامي/);
  const text = productionSheetText(parts, assembly);
  assert.match(text, /ملف الإنتاج/);
  const zip = zipFiles([{ name: partFileName("قطعة/1", 0) + ".txt", data: text }]);
  assert.equal(new DataView(zip.buffer).getUint32(0, true), 0x04034b50);
  assert.equal(partFileName("قطعة/1", 0), "01 قطعة1");
});

test("a mould splits around the part with a cavity in both halves", () => {
  const part = buildSolidShape(R, solid("cup", [{ op: "cylinder", r: 30, h: 40 }, { op: "shell", t: 3 }], { material: "ألمنيوم" }));
  const mold = moldFor(R, part);
  const vLower = R.measureVolume(mold.lower), vUpper = R.measureVolume(mold.upper);
  assert.ok(vLower > 0 && vUpper > 0);
  const [[a, b, c], [d, e, f]] = part.boundingBox.bounds;
  const blockFull = (d - a + 2 * mold.wall) * (e - b + 2 * mold.wall) * (f - c + 2 * mold.wall);
  // the two halves together are smaller than the solid block by about the part volume (pins and sprue aside)
  assert.ok(vLower + vUpper < blockFull - R.measureVolume(part) * 0.8);
  assert.ok(mold.notes.length >= 2);
});

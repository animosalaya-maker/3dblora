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

test("mould type follows the material and shape of each part", async () => {
  const { moldKind } = await import("../lib/production-package");
  const part = (material: string, name = "قطعة") => ({ name, material, features: [{ op: "box", w: 100, d: 80, h: 40, mode: "new" }] as Solid["features"] });
  assert.equal(moldKind(part("بولي بروبيلين"), [100, 80, 40]).kind, "injection");
  assert.equal(moldKind(part("بولي بروبيلين"), [100, 80, 40]).shrink, 0.018);
  assert.equal(moldKind(part("مطاط"), [100, 80, 40]).kind, "compression");
  assert.equal(moldKind(part("ألمنيوم"), [100, 80, 40]).kind, "diecast");
  assert.equal(moldKind(part("حديد صب"), [100, 80, 40]).kind, "casting");
  assert.equal(moldKind(part("فولاذ"), [300, 200, 2]).kind, "stamping");
  assert.equal(moldKind(part("خشب"), [300, 200, 20]).kind, "none");
  assert.equal(moldKind(part("فولاذ", "موتور (جاهز)"), [57, 57, 76]).kind, "none");
});

test("one mould holds several parts, and sheet parts get a punch and die", async () => {
  const { combineForMold, moldKind } = await import("../lib/production-package");
  const a = R.makeBox([0, 0, 0], [60, 40, 20]), b = R.makeCylinder(15, 30);
  const both = combineForMold(R, [a, b]);
  const [[x0], [x1]] = both.boundingBox.bounds;
  assert.ok(Math.abs(x1 - x0 - (60 + 20 + 30)) < 0.01, "laid side by side 20 mm apart");
  const choice = moldKind({ name: "x", material: "بلاستيك ABS", features: [] }, [110, 40, 30]);
  const mold = moldFor(R, both, choice, 2);
  assert.ok(mold.notes[0].includes("2 قطع"));
  assert.ok(R.measureVolume(mold.lower) > 0 && R.measureVolume(mold.upper) > 0);
  const sheet = R.makeBox([0, 0, 0], [200, 120, 2]);
  const die = moldFor(R, sheet, moldKind({ name: "s", material: "فولاذ", features: [] }, [200, 120, 2]));
  assert.equal(die.pullAxis, "z");
  assert.ok(die.notes[0].includes("كبس صاج"));
  assert.ok(R.measureVolume(die.upper) > 200 * 120 * 2);
});

test("machined metal parts are not given a casting mould", async () => {
  const { moldKind } = await import("../lib/production-package");
  assert.equal(moldKind({ name: "عمود", material: "فولاذ", features: [] }, [40, 40, 300], "turn").kind, "none");
  assert.equal(moldKind({ name: "غطاء", material: "ألمنيوم", features: [] }, [100, 80, 40], "cast").kind, "diecast");
});

test("assembly steps carry torques and fits, and injection moulds get ejectors, cooling and an undercut check", async () => {
  const { fittingNote, TORQUE } = await import("../lib/production-package");
  const { standardSolid } = await import("../lib/standard-catalog");
  assert.ok(fittingNote(standardSolid("b", "iso4762", { size: "M8", grade: "12.9" })).includes(String(TORQUE["12.9"].M8)));
  assert.ok(fittingNote(standardSolid("r", "iso15", { code: "6204" })).includes("H7"));
  const { moldKind } = await import("../lib/production-package");
  const cup = R.makeCylinder(30, 40).cut(R.makeCylinder(27, 40, [0, 0, 3]));
  const plain = moldFor(R, cup, moldKind({ name: "x", material: "بلاستيك ABS", features: [] }, [60, 60, 40]));
  assert.ok(plain.notes.some(n => n.includes("دبابيس قذف")));
  assert.ok(!plain.notes.some(n => n.includes("undercut")));
  // a spool: narrow in the middle, wide at both ends — cannot come out of a two-part mould along its axis
  const spool = R.makeCylinder(30, 5).fuse(R.makeCylinder(10, 30, [0, 0, 5])).fuse(R.makeCylinder(30, 5, [0, 0, 35])).fuse(R.makeBox([-60, -2, 0], [60, 2, 40]));
  const m = moldFor(R, spool, moldKind({ name: "s", material: "بلاستيك ABS", features: [] }, [120, 60, 40]));
  assert.ok(m.notes[0].includes("undercut"), m.notes[0]);
});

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
  assert.equal(solidsSchema.safeParse(Array.from({ length: 121 }, (_, i) => ({ id: "a" + i, name: "x", features: [{ op: "sphere", r: 1 }] }))).success, false);
});

test("assembly: parents without cycles, parts list, interference check", async () => {
  const { findInterferences, solidsBom, solidsBomCsv, jointValue } = await import("../lib/solid-model");
  const base = { id: "base", name: "Base", material: "فولاذ", features: [{ op: "box", w: 100, d: 100, h: 10 }] };
  const shaft = { id: "shaft", name: "Shaft", material: "فولاذ", parent: "base", quantity: 2, joint: { type: "revolute", axis: "z" }, features: [{ op: "cylinder", r: 5, h: 50, at: { x: 0, y: 0, z: 5 } }] };
  const solids = solidsSchema.parse([base, shaft]);
  assert.equal(solidsSchema.safeParse([{ ...base, parent: "shaft" }, shaft]).success, false); // cycle
  assert.equal(solidsSchema.safeParse([base, { ...shaft, parent: "nope" }]).success, false);
  const clashes = findInterferences(R, solids);
  assert.equal(clashes.length, 1);
  assert.ok(Math.abs(clashes[0].volume - Math.PI * 25 * 5) < 1, String(clashes[0].volume));
  const fixed = solidsSchema.parse([base, { ...shaft, features: [{ op: "cylinder", r: 5, h: 50, at: { x: 0, y: 0, z: 10 } }] }]);
  assert.deepEqual(findInterferences(R, fixed), []); // touching only
  const results = Object.fromEntries(fixed.map(s => [s.id, evaluateSolid(R, s)]));
  const bom = solidsBom(fixed, results);
  assert.equal(bom[1].quantity, 2);
  assert.ok(Math.abs(bom[1].mass! - Math.PI * 25 * 50 * 1e-9 * 7850 * 2) < 1e-6);
  assert.match(solidsBomCsv(bom), /Shaft,فولاذ,2,10.0 × 10.0 × 50.0/);
  assert.equal(jointValue({ type: "revolute", axis: "z", speed: 60 }, 0.5), 180);
  assert.equal(jointValue({ type: "slider", axis: "x", min: 0, max: 100, speed: 60 }, 0.5), 100);
});

test("standard parts build with their table dimensions", async () => {
  const { standardPartSolid, gearOutline, BEARINGS } = await import("../lib/standard-parts");
  const check = (part: Parameters<typeof standardPartSolid>[0]) => {
    const solid = solidSchema.parse(standardPartSolid(part, "x"));
    const result = evaluateSolid(R, solid);
    assert.equal(result.error, undefined, solid.name + ": " + result.error);
    return { solid, result, size: [0, 1, 2].map(i => Math.round((result.bbox![i + 3] - result.bbox![i]) * 10) / 10) };
  };
  const bolt = check({ type: "bolt", size: "M8", length: 30 });
  assert.deepEqual(bolt.size.slice(2), [35.3]); // 30 + head k 5.3
  assert.equal(bolt.size[1], 13); // across flats
  const nut = check({ type: "nut", size: "M10" });
  assert.equal(nut.size[2], 8.4);
  const washer = check({ type: "washer", size: "M12" });
  assert.ok(Math.abs(washer.result.volume! - Math.PI * (144 - 42.25) * 2.5) < 1);
  const bearing = check({ type: "bearing", code: "6204" });
  assert.deepEqual(bearing.size, [BEARINGS["6204"].D, BEARINGS["6204"].D, BEARINGS["6204"].B]);
  const gear = check({ type: "gear", module: 2, teeth: 20, width: 15, bore: 10 });
  assert.ok(Math.abs(gear.size[0] - 44) < 0.6, String(gear.size)); // outside Ø = m(z+2)
  assert.equal(gearOutline(2, 20).length > 20 * 8, true);
  const shaft = check({ type: "shaft", steps: [{ d: 20, l: 30 }, { d: 25, l: 60 }], keyway: { b: 6, t: 3, l: 40 } });
  assert.deepEqual(shaft.size, [25, 25, 90]);
  const spring = check({ type: "spring", wire: 2, coil: 20, pitch: 6, turns: 5 });
  assert.ok(Math.abs(spring.result.volume! - Math.PI * Math.hypot(Math.PI * 20, 6) * 5) < 5);
  const motor = check({ type: "motor", frame: "80" });
  assert.ok(motor.size[2] > 150 && motor.size[2] < 200, String(motor.size));
});

test("every device template builds without errors and validates", async () => {
  const { DEVICE_TEMPLATES, buildDeviceTemplate } = await import("../lib/device-templates");
  for (const template of DEVICE_TEMPLATES) {
    const solids = solidsSchema.parse(buildDeviceTemplate(template.id, {}, "t"));
    for (const solid of solids) {
      const result = evaluateSolid(R, solid);
      assert.equal(result.error, undefined, template.id + " / " + solid.name + ": " + result.error + " @" + result.featureIndex);
      assert.ok(result.volume! > 0, template.id + " / " + solid.name);
    }
  }
});

test("imported STEP and STL files become solids", async () => {
  const { importModelShape } = await import("../lib/solid-model");
  const { detectCadFormat } = await import("../lib/cad-model-files");
  const block = solid([{ op: "box", w: 40, d: 20, h: 10 }, { op: "hole", x: 0, y: 0, r: 4 }]);
  const step = await exportSolids(R, [block], "step");
  const stl = await exportSolids(R, [block], "stl");
  assert.equal(detectCadFormat(step), "step");
  assert.equal(detectCadFormat(stl), "stl");
  assert.equal(detectCadFormat(new TextEncoder().encode("hello world")), null);
  const id = "11111111-1111-4111-8111-111111111111";
  const imported = new Map([[id, await importModelShape(R, step, "step")]]);
  const part = solidSchema.parse({ id: "i", name: "Imported", features: [{ op: "import", model: id, format: "step", mode: "new", scale: 2 }, { op: "hole", x: 15, y: 0, r: 2 }] });
  const result = evaluateSolid(R, part, "draft", { imported });
  assert.equal(result.error, undefined, result.error);
  const expected = 8 * (40 * 20 * 10 - Math.PI * 16 * 10) - Math.PI * 4 * 20;
  assert.ok(Math.abs(result.volume! - expected) / expected < 0.002, String(result.volume));
  const missing = evaluateSolid(R, part, "draft", {});
  assert.match(missing.error ?? "", /الملف المستورد غير متاح/);
});

test("library parts are built from the loaded library file", async () => {
  const { importModelShape } = await import("../lib/solid-model");
  const step = await exportSolids(R, [solid([{ op: "cylinder", r: 10, h: 10 }])], "step");
  const imported = new Map([["lib:0123456789abcdef", await importModelShape(R, step, "step")]]);
  const part = solidSchema.parse({ id: "l", name: "Lib", features: [{ op: "library", part: "0123456789abcdef", mode: "new" }, { op: "hole", x: 0, y: 0, r: 2 }] });
  const result = evaluateSolid(R, part, "draft", { imported });
  assert.ok(Math.abs(result.volume! - (Math.PI * 100 * 10 - Math.PI * 4 * 10)) < 2, String(result.volume));
  assert.equal(solidSchema.safeParse({ ...part, features: [{ op: "library", part: "../../etc/passwd" }] }).success, false);
});

test("pin headers are generated parametrically", async () => {
  const { standardPartSolid } = await import("../lib/standard-parts");
  for (const female of [false, true]) {
    const s = solidSchema.parse(standardPartSolid({ type: "pinHeader", rows: 2, pins: 5, pitch: 2.54, female }, "h"));
    const r = evaluateSolid(R, s);
    assert.equal(r.error, undefined, r.error);
    assert.ok(Math.abs((r.bbox![3] - r.bbox![0]) - 12.7) < 0.01);
  }
});

test("hide, show, isolate and groups", async () => {
  const { setVisibility, solidGroups } = await import("../lib/solid-groups");
  const { applyAssistantSolidCommands, assistantSolidCommandSchema } = await import("../lib/assistant-solids");
  const { standardSolid } = await import("../lib/standard-catalog");
  const solids = [standardSolid("a", "iso4762", {}), { id: "b", name: "جسم", material: "ألمنيوم", features: [{ op: "box", w: 10, d: 10, h: 10, mode: "new" }] }] as never[];
  assert.deepEqual(setVisibility(solids, { isolate: ["b"] }).map((s: { hidden?: boolean }) => Boolean(s.hidden)), [true, false]);
  assert.ok(solidGroups(solids).some(g => g.key === "standard" && g.ids[0] === "a"));
  const { solids: out } = applyAssistantSolidCommands(solids, [assistantSolidCommandSchema.parse({ type: "group_visibility", group: "standard", visible: false })], "t");
  assert.equal(out.find(s => s.id === "a")!.hidden, true);
  const { solids: back } = applyAssistantSolidCommands(out, [assistantSolidCommandSchema.parse({ type: "show_all" })], "t");
  assert.ok(back.every(s => !s.hidden));
});

test("sweep, loft, slice and 3D pattern", () => {
  // a 10 mm round bar swept 100 mm straight up: a cylinder
  const bar = evaluateSolid(R, solid([{ op: "sweep", profile: { kind: "circle", r: 5 }, path: [{ x: 0, y: 0 }, { x: 0, y: 100 }], plane: "XZ" }]));
  assert.equal(bar.error, undefined);
  assert.ok(Math.abs(bar.volume! - Math.PI * 25 * 100) / (Math.PI * 25 * 100) < 0.01, String(bar.volume));
  const bent = evaluateSolid(R, solid([{ op: "sweep", profile: { kind: "circle", r: 5 }, path: [{ x: 0, y: 0 }, { x: 0, y: 100 }, { x: 80, y: 160 }], plane: "XZ" }]));
  assert.equal(bent.error, undefined);
  assert.ok(bent.volume! > Math.PI * 25 * 190);
  // a loft between two equal squares is a box
  const loft = evaluateSolid(R, solid([{ op: "loft", sections: [{ profile: { kind: "rect", w: 40, h: 40 }, z: 0 }, { profile: { kind: "rect", w: 40, h: 40 }, z: 50 }], ruled: true }]));
  assert.equal(loft.error, undefined);
  assert.ok(Math.abs(loft.volume! - 40 * 40 * 50) < 1, String(loft.volume));
  const frustum = evaluateSolid(R, solid([{ op: "loft", sections: [{ profile: { kind: "rect", w: 80, h: 80 }, z: 0 }, { profile: { kind: "circle", r: 25 }, z: 100 }] }]));
  assert.equal(frustum.error, undefined);
  // slicing a 100 high box at z = 30, keeping the lower side
  const sliced = evaluateSolid(R, solid([{ op: "box", w: 10, d: 10, h: 100 }, { op: "slice", plane: "XY", offset: 30, keep: "negative" }]));
  assert.ok(Math.abs(sliced.volume! - 10 * 10 * 30) < 1, String(sliced.volume));
  assert.equal(Math.round(sliced.bbox![5]), 30);
  // three boxes in a row, and six around Z
  const row = evaluateSolid(R, solid([{ op: "box", w: 10, d: 10, h: 10 }, { op: "pattern", kind: "linear", count: 3, by: { x: 20, y: 0, z: 0 } }]));
  assert.ok(Math.abs(row.volume! - 3000) < 1 && Math.round(row.bbox![3]) === 45, String(row.bbox));
  const ring = evaluateSolid(R, solid([{ op: "box", w: 10, d: 10, h: 10, at: { x: 50, y: 0, z: 0 } }, { op: "pattern", kind: "polar", count: 6 }]));
  assert.ok(Math.abs(ring.volume! - 6000) < 2, String(ring.volume));
});

test("machines composed from a description: every part of the brake-pad press and the sealer builds", async () => {
  const { buildDeviceTemplate } = await import("../lib/device-templates");
  const machines: Record<string, number>[] = [
    { shape: 2, partL: 130, partW: 50, partT: 12, cavities: 4, backing: 1, backingT: 5, pressure: 25 },
    { kind: 1, shape: 0, partL: 120, partW: 90, partT: 2, cavities: 2, pressure: 0.3, stroke: 120 }
  ];
  for (const params of machines) {
    const made = buildDeviceTemplate("machine-composed", params, "mc");
    if (params === machines[0]) made.push(...buildDeviceTemplate("gamingChair", {}, "gc"));
    for (const part of made) {
      if (part.features.some(f => f.op === "library")) continue; // library parts load from the parts store
      const result = evaluateSolid(R, part);
      assert.equal(result.error, undefined, part.name + ": " + result.error);
      assert.ok((result.volume ?? 0) > 0, part.name);
    }
  }
});

test("brake-pad press production package: a plan and drawing per made part, bought parts listed, engineer review note", async () => {
  const { buildDeviceTemplate } = await import("../lib/device-templates");
  const { productionPlan, productionSheetText } = await import("../lib/production-package");
  const made = buildDeviceTemplate("machine-composed", { shape: 2, partL: 130, partW: 50, partT: 12, cavities: 2, backing: 1, backingT: 5, pressure: 25 }, "pk").filter(s => !s.features.some(f => f.op === "library"));
  const { parts, assembly } = productionPlan(R, made);
  assert.equal(parts.length, made.length);
  const mold = parts.find(p => p.name.startsWith("القالب الأوسط"))!;
  assert.ok(mold.drawingSvg && mold.drawingSvg.includes("<svg"), mold.drawingError);
  assert.ok(parts.some(p => p.process === "bought"));
  assert.ok(assembly.length > 0);
  assert.ok(productionSheetText(parts, assembly).includes("راجعه مع مهندس"));
});

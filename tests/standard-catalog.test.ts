import { test, before } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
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
  assert.equal(longer.name, "برغي سداسي ISO 4017 - M10×1.5×120 - 8.8");
  assert.equal(longer.features.at(-1)!.op, "move");
  const [, , h] = bounds(longer);
  assert.equal(h, 120 + 6.4);
  assert.equal(preferredHint(standardById("iso4017")!, { size: "M10", l: 105 }), "الطول L (mm): 105 مو قياس تجاري، أقرب قياس متوفر 100.");
});

test("the assistant can insert a standard part by its spec", async () => {
  const { applyAssistantSolidCommands, assistantSolidCommandSchema } = await import("../lib/assistant-solids");
  const command = assistantSolidCommandSchema.parse({ type: "add_standard", standard: "iso4762", params: { size: "M6", l: 25 }, quantity: 8 });
  const { solids } = applyAssistantSolidCommands([], [command], "t");
  assert.equal(solids[0].name, "برغي ألن ISO 4762 - M6×1×25 - 12.9");
  assert.equal(solids[0].quantity, 8);
  assert.equal(solids[0].standard?.params.l, 25);
});

test("matches the real parts in the FreeCAD library (dimensions and volume)", { skip: !existsSync("/tmp/parts2/f") && "reference library not present" }, async () => {
  const { gunzipSync } = await import("node:zlib");
  const lib = async (id: string) => R.importSTEP(new Blob([gunzipSync(readFileSync(`/tmp/parts2/f/${id}.step.gz`))]));
  const index = JSON.parse(readFileSync("/tmp/parts2/index.json", "utf8")).items as { id: string; name: string }[];
  const cases: [string, string, Record<string, string | number>][] = [
    ["Screw M8x30 ISO4762", "iso4762", { size: "M8", l: 30 }], ["Screw M5x20 ISO4762", "iso4762", { size: "M5", l: 20 }],
    ["ISO4032 Hex Nut M8", "iso4032", { size: "M8" }], ["DIN 125 class 4 M8 Flat Washer", "iso7089", { size: "M8" }],
    ["IPE-Profile 200 DIN1025-5", "ipe", { size: "IPE200", l: 100 }], ["HE-A-Profile 200 DIN1025-3", "hea", { size: "HEA200", l: 100 }],
    ["Angle Bar L50x50x5 EN10056", "angle", { size: "50×5", l: 100 }], ["608ZZ Ball Bearing", "iso15", { code: "608" }]
  ];
  for (const [prefix, std, params] of cases) {
    const ref = index.find(i => i.name.startsWith(prefix));
    if (!ref) continue;
    const theirs = await lib(ref.id);
    const ext = (sh: any) => { const [[a, b, c], [d, e, f]] = sh.boundingBox.bounds; return [d - a, e - b, f - c].sort((x, y) => x - y); };
    const e1 = ext(theirs);
    // sections come in the library's own length: build ours at each of their extents and keep the best match
    const candidates = "l" in params && (std === "ipe" || std === "hea" || std === "angle") ? e1.map(l => ({ ...params, l: Math.round(l * 1000) / 1000 })) : [params];
    const built = candidates.map(c => buildSolidShape(R, standardSolid("t", std, c)));
    const score = (sh: any) => ext(sh).reduce((sum, v, i) => sum + Math.abs(v - e1[i]), 0);
    const ours = built.sort((x, y) => score(x) - score(y))[0], e2 = ext(ours);
    for (let i = 0; i < 3; i++) assert.ok(Math.abs(e1[i] - e2[i]) <= Math.max(0.3, e1[i] * 0.02), `${prefix}: ${e1.map(v => v.toFixed(2))} vs ${e2.map(v => v.toFixed(2))}`);
    // nuts: the library bores the hole at the nominal diameter, ours at the thread minor diameter (as cut in the shop)
    // washers: that library file's hole is smaller than the 8.4 mm of ISO 7089 / DIN 125, so only the outside is compared
    // bearings: that library file is nearly solid inside; ours has the real rings, balls and cage, so only the outside is compared
    if (std === "iso7089" || std === "iso15") continue;
    const tol = std === "iso4032" ? 0.25 : std === "iso15" ? 0.2 : 0.06;
    const v1 = R.measureVolume(theirs), v2 = R.measureVolume(ours);
    assert.ok(Math.abs(v1 - v2) / v1 < tol, `${prefix} volume ${v1.toFixed(1)} vs ${v2.toFixed(1)}`);
  }
});

test("real threads build for screws and nuts", () => {
  const bolt = buildSolidShape(R, standardSolid("r", "iso4762", { size: "M6", l: 16, detail: "سن حقيقي" }));
  const plain = buildSolidShape(R, standardSolid("p", "iso4762", { size: "M6", l: 16 }));
  assert.ok(R.measureVolume(bolt) < R.measureVolume(plain), "a real thread removes material between the crests");
  const nut = buildSolidShape(R, standardSolid("n", "iso4032", { size: "M6", detail: "سن حقيقي" }));
  assert.ok(R.measureVolume(nut) > 0);
});

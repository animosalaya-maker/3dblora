import { test, before } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { buildSolidShape, solidsSchema } from "../lib/solid-model";
import { FACADE_PRESETS, SYSTEMS, computeFacade, cuttingPlan, defaultFacade, elevationSvg, facadeSchema, facadeSolids, normalizeFacade } from "../lib/joinery";

/* eslint-disable @typescript-eslint/no-explicit-any */
let R: any;
before(async () => {
  const require = createRequire(import.meta.url);
  const oc = await ((await import("replicad-opencascadejs")).default as any)({ wasmBinary: readFileSync(require.resolve("replicad-opencascadejs/wasm")) });
  R = await import("replicad"); R.setOC(oc);
});

test("a two-sash PVC window: cut list, sash and glass sizes follow the system deductions", () => {
  const f = defaultFacade("win2", 1400, 1500, "pvc70");
  const res = computeFacade(f);
  const frame = res.pieces.filter(p => p.role === "frame");
  assert.deepEqual(frame.map(p => [p.length, p.qty]).sort(), [[1400, 2], [1500, 2]].sort());
  // clear opening of each half: 700 - 63 - 41 = 596 wide, 1500 - 2×63 = 1374 high; sash = clear + 2×8
  const sash = res.openings[0].sash!;
  assert.deepEqual([sash.w, sash.h], [612, 1390]);
  // glass = sash - 2×54
  assert.deepEqual([res.glass[0].w, res.glass[0].h], [504, 1282]);
  // mullion: 1500 - 2×63 + 2×4
  assert.equal(res.pieces.find(p => p.role === "mullion")!.length, 1382);
  assert.ok(res.steel && res.steel.length > 0, "PVC gets steel reinforcement");
  assert.ok(res.hardware.some(h => h.item.includes("Tilt")));
});

test("a shopfront with a double door has thresholds instead of a bottom frame and full-height mullions", () => {
  const res = computeFacade(defaultFacade("shop", 3000, 2800, "alu45"));
  assert.equal(res.pieces.filter(p => p.role === "threshold").length, 1);
  assert.ok(res.pieces.filter(p => p.role === "frame" && p.where.includes("تحت")).every(p => p.length < 3000));
  assert.ok(res.pieces.some(p => p.role === "mullion" && p.length === 2800 - 45));
  assert.ok(res.hardware.some(h => h.item.includes("فرامل")));
  assert.ok(res.weights.total > res.weights.profiles);
});

test("cutting plan packs pieces on stock bars with kerf", () => {
  const plan = cuttingPlan([{ role: "frame", profile: "حلق", length: 2000, angles: "", qty: 5, where: "" }], 6000);
  assert.equal(plan.bars.length, 3); // two per 6 m bar (5980 usable), so 5 pieces need 3 bars
  assert.ok(plan.bars.every(b => b.cuts.length <= 2));
});

test("every preset, on every system, gives a valid model, drawing and buildable solids", () => {
  for (const s of SYSTEMS) for (const p of FACADE_PRESETS) {
    const f = defaultFacade(p.id, 2400, 2600, s.id);
    assert.ok(facadeSchema.safeParse(f).success);
    const solids = facadeSolids(f, "J1");
    assert.ok(solidsSchema.safeParse(solids).success, s.id + " " + p.id + " " + JSON.stringify(solidsSchema.safeParse(solids).error?.issues[0]));
    assert.ok(elevationSvg(f).startsWith("<svg"));
    if (s.id === "alu45") for (const solid of solids) assert.doesNotThrow(() => buildSolidShape(R, solid), p.id + " " + solid.name);
  }
});

test("widths and heights always add up to the overall size", () => {
  const f = normalizeFacade({ ...defaultFacade("win3", 2000, 1200, "alu60"), width: 2100 });
  assert.equal(f.columns.reduce((s, c) => s + c.w, 0), 2100);
});

test("the assistant can draw a shopfront", async () => {
  const { applyAssistantSolidCommands, assistantSolidCommandSchema } = await import("../lib/assistant-solids");
  const command = assistantSolidCommandSchema.parse({ type: "add_facade", system: "alu45", preset: "shop", width: 3200, height: 2700 });
  const { solids } = applyAssistantSolidCommands([], [command], "t");
  const frame = solids.find(s => s.joinery)!;
  assert.equal(frame.joinery!.width, 3200);
  assert.ok(solids.length > 5);
});

test("installation: wall opening, fixings every 700/800 mm from 150 mm, hinges and handle heights", async () => {
  const { installation, installationSvg } = await import("../lib/joinery");
  const ins = installation(defaultFacade("win2", 1400, 1500, "pvc70"));
  assert.deepEqual([ins.opening.w, ins.opening.h], [1430, 1530]);
  const top = ins.anchors.find(a => a.side === "top")!.at;
  assert.equal(top[0], 150); assert.equal(top[top.length - 1], 1250);
  for (let i = 1; i < top.length; i++) assert.ok(top[i] - top[i - 1] <= 700);
  assert.ok(top.includes(550) && top.includes(850), "150 mm either side of the mullion at 700");
  assert.equal(ins.hinges.length, 2);
  const door = installation(defaultFacade("door", 1000, 2200, "alu60"));
  assert.equal(door.handles[0].height, 1050);
  assert.equal(door.hinges[0].fromBottom.length, 4);
  assert.ok(!door.anchors.some(a => a.side === "bottom"), "no floor fixings under a single door");
  assert.ok(installationSvg(defaultFacade("shop", 3000, 2800, "alu45")).includes("فتحة الحيط"));
});

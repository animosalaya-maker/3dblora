import { test, before } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { buildSolidShape, jointAxis, jointValue, solidsSchema } from "../lib/solid-model";
import { buildDeviceTemplate } from "../lib/device-templates";
import { ENGINE_PRESETS, displacement } from "../lib/engine-generator";

/* eslint-disable @typescript-eslint/no-explicit-any */
let R: any;
before(async () => {
  const require = createRequire(import.meta.url);
  const oc = await ((await import("replicad-opencascadejs")).default as any)({ wasmBinary: readFileSync(require.resolve("replicad-opencascadejs/wasm")) });
  R = await import("replicad"); R.setOC(oc);
});

test("every engine preset is a valid assembly", () => {
  for (const preset of [0, ...ENGINE_PRESETS.map(p => p.value)]) {
    const solids = buildDeviceTemplate("engine", { preset }, "E");
    const parsed = solidsSchema.safeParse(solids);
    assert.ok(parsed.success, "preset " + preset + ": " + JSON.stringify(!parsed.success && parsed.error.issues[0]));
    const pistons = solids.filter(s => s.name.startsWith("بيستون"));
    const spec = ENGINE_PRESETS.find(p => p.value === preset)?.spec;
    if (spec) assert.equal(pistons.length, spec.cylinders);
  }
  assert.ok(Math.abs(displacement({ bore: 79, stroke: 81.5, cylinders: 4 }) - 1.598) < 0.01);
});

test("pistons follow their crank throw and every part builds", () => {
  const solids = buildDeviceTemplate("engine", { preset: 4 }, "E");
  for (const solid of solids) assert.doesNotThrow(() => buildSolidShape(R, solid), solid.name);
  const pistons = solids.filter(s => s.name.startsWith("بيستون"));
  // inline four: cylinders 1 and 4 at top dead centre together, 2 and 3 at bottom
  const at0 = pistons.map(p => jointValue(p.joint!, 0));
  assert.ok(Math.abs(at0[0]) < 0.01 && Math.abs(at0[3]) < 0.01);
  assert.ok(Math.abs(at0[1] - at0[2]) < 0.01 && at0[1] < -70);
  const crank = solids.find(s => s.name.startsWith("الكرنك"))!;
  assert.equal(crank.joint!.speed, pistons[0].joint!.speed);
});

test("V-engine pistons slide along their tilted bank", () => {
  const solids = buildDeviceTemplate("engine", { preset: 7 }, "E");
  const pistons = solids.filter(s => s.name.startsWith("بيستون"));
  const [ax, ay, az] = jointAxis(pistons[0].joint!), [bx, by, bz] = jointAxis(pistons[4].joint!);
  assert.equal(ax, 0); assert.equal(bx, 0);
  assert.ok(Math.abs(Math.acos(ay * by + az * bz) * 180 / Math.PI - 90) < 0.5);
});

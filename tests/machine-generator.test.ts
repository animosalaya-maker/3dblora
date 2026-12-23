import { test, before } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { buildSolidShape, solidsSchema } from "../lib/solid-model";
import { buildDeviceTemplate } from "../lib/device-templates";
import { MACHINE_TEMPLATES } from "../lib/machine-generator";
import { planPart } from "../lib/production-package";

/* eslint-disable @typescript-eslint/no-explicit-any */
let R: any;
before(async () => {
  const require = createRequire(import.meta.url);
  const oc = await ((await import("replicad-opencascadejs")).default as any)({ wasmBinary: readFileSync(require.resolve("replicad-opencascadejs/wasm")) });
  R = await import("replicad"); R.setOC(oc);
});

test("every machine and module is a valid assembly at its defaults and limits", () => {
  for (const t of MACHINE_TEMPLATES) {
    const lows = Object.fromEntries(t.fields.map(f => [f.key, f.options ? f.options[0].value : f.min]));
    const highs = Object.fromEntries(t.fields.map(f => [f.key, f.options ? f.options[f.options.length - 1].value : f.max]));
    for (const params of [{}, lows, highs]) {
      const solids = buildDeviceTemplate(t.id, params, "m");
      const parsed = solidsSchema.safeParse(solids);
      assert.ok(parsed.success, t.id + " " + JSON.stringify(params) + ": " + JSON.stringify(!parsed.success && parsed.error.issues[0]));
    }
  }
});

test("every machine part builds into a solid", () => {
  for (const t of MACHINE_TEMPLATES) {
    const solids = buildDeviceTemplate(t.id, {}, "m");
    // library motors: stand-in boxes shaped like the real files (the real STEP files are built into the Docker image)
    const imported = new Map<string, any>([["lib:24e90ff67b07f7d7", R.makeBox([-21, -21, 0], [21, 21, 71])], ["lib:8bbcd9af70d36d03", R.makeBox([1143.6, -120.6, 29.2], [1200.8, -45.4, 86.4])]]);
    for (const solid of solids) {
      assert.doesNotThrow(() => { const shape = buildSolidShape(R, solid, { imported }); assert.ok(shape); }, t.id + ": " + solid.name);
    }
  }
});

test("machines move and list bought parts for purchase", () => {
  const printer = buildDeviceTemplate("machine-3d-printer", {}, "m");
  const axes = printer.filter(s => s.joint?.type === "slider").map(s => s.joint!.axis).sort();
  assert.deepEqual(axes, ["x", "y", "z"]);
  const motor = printer.find(s => s.name.startsWith("موتور ستيبر"))!;
  assert.equal(planPart(motor, [57, 57, 76], 1000).process, "bought");
  assert.ok(printer.some(s => s.name.startsWith("موتور ستيبر NEMA 23") && s.features.some(f => f.op === "library")), "NEMA 17/23 motors come from the parts library");
  const injection = buildDeviceTemplate("machine-injection", { product: 0 }, "m");
  assert.ok(injection.some(s => s.name.includes("كرسي")));
  assert.ok(injection.find(s => s.name === "اللوح المتحرك")?.joint?.type === "slider");
});

test("library motors end with their face on the requested point and the shaft along the requested axis", () => {
  const imported = new Map<string, any>([["lib:8bbcd9af70d36d03", R.makeBox([1143.6, -120.6, 29.2], [1200.8, -45.4, 86.4])]]);
  const printer = buildDeviceTemplate("machine-3d-printer", { x: 1000, y: 1000, z: 1000 }, "m");
  const motor = printer.find(s => s.id.endsWith("zmotor0"))!; // NEMA 23 under the base plate, shaft pointing up into the lead screw
  const [[, , z0], [, , z1]] = buildSolidShape(R, motor, { imported }).boundingBox.bounds;
  const face = (motor.features.at(-1) as { by: { z: number } }).by.z;
  assert.ok(Math.abs(z1 - face - 20.6) < 0.5 && Math.abs(face - z0 - 54.6) < 0.5, `shaft above, body below the face: ${z0} ${face} ${z1}`);
});

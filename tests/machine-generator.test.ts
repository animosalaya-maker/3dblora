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
    for (const solid of buildDeviceTemplate(t.id, {}, "m")) {
      assert.doesNotThrow(() => { const shape = buildSolidShape(R, solid); assert.ok(shape); }, t.id + ": " + solid.name);
    }
  }
});

test("machines move and list bought parts for purchase", () => {
  const printer = buildDeviceTemplate("machine-3d-printer", {}, "m");
  const axes = printer.filter(s => s.joint?.type === "slider").map(s => s.joint!.axis).sort();
  assert.deepEqual(axes, ["x", "y", "z"]);
  const motor = printer.find(s => s.name.startsWith("موتور ستيبر"))!;
  assert.equal(planPart(motor, [57, 57, 76], 1000).process, "bought");
  const injection = buildDeviceTemplate("machine-injection", { product: 0 }, "m");
  assert.ok(injection.some(s => s.name.includes("كرسي")));
  assert.ok(injection.find(s => s.name === "اللوح المتحرك")?.joint?.type === "slider");
});

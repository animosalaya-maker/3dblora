import { test } from "node:test";
import assert from "node:assert/strict";
import { solidsSchema } from "../lib/solid-model";
import { PART_CATALOG } from "../lib/part-catalog";
import { ALL_TEMPLATES, buildDeviceTemplate } from "../lib/device-templates";

test("every catalogue part builds a valid assembly with defaults and extremes", () => {
  for (const entry of PART_CATALOG) {
    for (const pick of ["min", "def", "max"] as const) {
      const params = Object.fromEntries(entry.fields.map(f => [f.key, f.options ? f.options[pick === "min" ? 0 : pick === "max" ? f.options.length - 1 : 0].value : pick === "min" ? f.min : pick === "max" ? f.max : entry.defaults[f.key]]));
      const solids = buildDeviceTemplate(entry.id, pick === "def" ? {} : params, "C");
      const parsed = solidsSchema.safeParse(solids);
      assert.ok(parsed.success, entry.id + " " + pick + ": " + JSON.stringify(!parsed.success && parsed.error.issues[0]));
    }
  }
  assert.ok(ALL_TEMPLATES.some(t => t.id === "engine") && ALL_TEMPLATES.some(t => t.id === "brake-disc"));
  assert.equal(new Set(ALL_TEMPLATES.map(t => t.id)).size, ALL_TEMPLATES.length);
});

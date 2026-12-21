import test from "node:test";
import assert from "node:assert/strict";
import { isSectionModelValid } from "../lib/project-model";

test("section models are validated", () => {
  const engineering = { schemaVersion: 1, domain: "engineering", kind: "mechanical", units: "mm", productName: "X", dimensions: { width: 100, height: 100, depth: 100 }, parameters: {}, customParts: [], notes: "" };
  assert.equal(isSectionModelValid({}, "mechanical", false), true);
  assert.equal(isSectionModelValid({}, "mechanical", true), false);
  assert.equal(isSectionModelValid({ anything: "goes", huge: [1, 2, 3] }, "mechanical", false), false);
  assert.equal(isSectionModelValid(engineering, "mechanical", true), true);
  assert.equal(isSectionModelValid(engineering, "wheelchair", true), false);
  assert.equal(isSectionModelValid(engineering, "wheelchair", false), true);
});

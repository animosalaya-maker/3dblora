import test from "node:test";
import assert from "node:assert/strict";
import {
  buildEngineeringAssemblySummary,
  engineeringAssemblyPartsCsv,
  engineeringPartsCsv,
  type EngineeringPart
} from "../lib/engineering-parts";
import type { EngineeringProjectModel } from "../lib/engineering";

const electronicsModel: EngineeringProjectModel = {
  schemaVersion: 1,
  domain: "engineering",
  kind: "electronics",
  units: "mm",
  dimensions: { width: 80, height: 2, depth: 50 },
  parameters: { boardThickness: 1.6, pcbLayers: 4, connectorCount: 2 },
  customParts: [{
    code: "CUSTOM-01",
    name: "Bracket",
    quantity: 2,
    shape: "box",
    dimensions: { width: 10, height: 5, depth: 4 },
    specification: "Prototype only"
  }],
  notes: ""
};

test("assembly summary keeps the electronics discipline and counts known units", () => {
  const summary = buildEngineeringAssemblySummary(electronicsModel);
  assert.equal(summary.discipline, "electronics");
  assert.equal(summary.code, "ASM-PCB-001");
  assert.equal(summary.customPartUnits, 2);
  assert.equal(summary.customPartVolumeMm3, 400);
  assert.equal(summary.status, "concept-only");
});

test("assembly parts export links every row to its assembly and discipline", () => {
  const csv = engineeringAssemblyPartsCsv(electronicsModel);
  assert.ok(csv.includes('"ASM-PCB-001"'));
  assert.ok(csv.includes('"electronics"'));
  assert.ok(csv.includes('"CUSTOM-01"'));
  assert.ok(csv.includes('"concept-only"'));
});

test("parts CSV neutralizes spreadsheet formulas in user-controlled text fields", () => {
  const part: EngineeringPart = {
    code: "CUSTOM-02",
    name: "=HYPERLINK(\"https://example.invalid\")",
    quantity: 1,
    specification: "+SUM(1,1)",
    status: "concept-only"
  };
  const csv = engineeringPartsCsv([part]);
  assert.ok(csv.includes("'=HYPERLINK"));
  assert.ok(csv.includes("'+SUM"));
  assert.equal(csv.includes('"=HYPERLINK'), false);
});

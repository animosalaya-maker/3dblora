import test from "node:test";
import assert from "node:assert/strict";
import {
  emptyElectronicsDesign,
  electronicsDesignSchema,
  electronicsBomCsv,
  electronicsNetlistCsv,
  validateElectronicsDesign
} from "../lib/electronics";

const base = {
  schemaVersion: 1 as const,
  components: [
    { id: "r1", ref: "R1", type: "resistor" as const, value: "10k", x: 25, y: 20, rotation: 0 },
    { id: "led1", ref: "D1", type: "led" as const, value: "Red", x: 65, y: 20, rotation: 0 }
  ],
  wires: [{ id: "w1", from: { componentId: "r1", pin: 2 }, to: { componentId: "led1", pin: 1 } }]
};

test("accepts a valid electronics design and pin-to-pin connection", () => {
  assert.equal(electronicsDesignSchema.safeParse(base).success, true);
  assert.deepEqual(validateElectronicsDesign(base, { width: 100, depth: 80 }), []);
});

test("rejects duplicate references and out-of-board component placement", () => {
  const invalid = { ...base, components: [...base.components, { id: "r2", ref: "R1", type: "resistor" as const, value: "1k", x: 99, y: 20, rotation: 0 }] };
  const issues = validateElectronicsDesign(invalid, { width: 100, depth: 80 });
  assert.ok(issues.some(issue => issue.code === "duplicate-ref" && issue.severity === "error"));
  assert.ok(issues.some(issue => issue.code === "outside-board" && issue.severity === "error"));
});

test("detects invalid pin endpoints and duplicate wires", () => {
  const invalid = { ...base, wires: [...base.wires, { id: "w2", from: { componentId: "r1", pin: 9 }, to: { componentId: "led1", pin: 1 } }, { id: "w3", from: { componentId: "led1", pin: 1 }, to: { componentId: "r1", pin: 2 } }] };
  const issues = validateElectronicsDesign(invalid, { width: 100, depth: 80 });
  assert.ok(issues.some(issue => issue.code === "invalid-pin"));
  assert.ok(issues.some(issue => issue.code === "duplicate-wire"));
});

test("exports BOM and netlist CSV with quoted values", () => {
  assert.match(electronicsBomCsv(base), /"R1","resistor","10k","1"/);
  assert.match(electronicsNetlistCsv(base), /"N1","R1","2"/);
  assert.match(electronicsNetlistCsv(base), /"N1","D1","1"/);
  assert.equal(electronicsNetlistCsv(base).split("\r\n").length, 4);
  assert.equal(electronicsBomCsv(emptyElectronicsDesign).split("\r\n")[0], '"Reference","Type","Value","Quantity"');
});

test("warns about unconnected components without treating them as errors", () => {
  const issues = validateElectronicsDesign({ ...base, wires: [] }, { width: 100, depth: 80 });
  assert.equal(issues.filter(issue => issue.code === "unconnected").length, 2);
  assert.equal(issues.some(issue => issue.severity === "error"), false);
});

test("exports branched pin connections as one electrical net", () => {
  const branched = {
    ...base,
    components: [...base.components, { id: "c1", ref: "C1", type: "capacitor" as const, value: "10uF", x: 45, y: 40, rotation: 0 }],
    wires: [
      ...base.wires,
      { id: "w2", from: { componentId: "r1", pin: 2 }, to: { componentId: "c1", pin: 1 } }
    ]
  };
  const csv = electronicsNetlistCsv(branched);
  assert.match(csv, /"N1","R1","2"/);
  assert.match(csv, /"N1","D1","1"/);
  assert.match(csv, /"N1","C1","1"/);
  assert.equal(validateElectronicsDesign(branched, { width: 100, depth: 80 }).some(issue => issue.code === "branched-pin"), false);
});

test("rejects duplicate wire IDs and protects CSV exports from spreadsheet formulas", () => {
  const duplicateIds = { ...base, wires: [...base.wires, { ...base.wires[0], id: "w1", from: { componentId: "r1", pin: 1 }, to: { componentId: "led1", pin: 2 } }] };
  assert.ok(validateElectronicsDesign(duplicateIds, { width: 100, depth: 80 }).some(issue => issue.code === "duplicate-wire-id"));
  const formulaValue = { ...base, components: [{ ...base.components[0], value: "=HYPERLINK(\"https://example.invalid\")" }] };
  assert.match(electronicsBomCsv(formulaValue), /"'=HYPERLINK/);
});

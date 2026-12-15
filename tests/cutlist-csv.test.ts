import test from "node:test";
import assert from "node:assert/strict";
import { cutListCsv, materialsListCsv } from "../lib/cutlist";

test("cabinet cut-list CSV neutralizes formula prefixes in user-controlled text fields", () => {
  const csv = cutListCsv([{
    part: "=HYPERLINK(""https://attacker.test"",""open"")",
    quantity: 1,
    lengthMm: 100,
    widthMm: 50,
    thicknessMm: 18,
    material: " +SUM(1,1)",
    edgeBanding: "@command"
  }]);

  assert.ok(csv.startsWith("\uFEFF"));
  assert.ok(csv.includes("\"'=HYPERLINK(\"\"https://attacker.test\"\",\"\"open\"\")\""));
  assert.ok(csv.includes("\"' +SUM(1,1)\""));
  assert.ok(csv.includes("\"'@command\""));
  assert.ok(csv.includes("\r\n"));
});

test("cabinet materials CSV neutralizes formulas in code, item and specification fields", () => {
  const csv = materialsListCsv([{
    code: "-cmd|' /C calc'!A0",
    item: "=1+1",
    quantity: 2,
    unit: "piece",
    specification: "\t@SUM(A1:A2)",
    basis: "estimated"
  }]);

  assert.ok(csv.includes("\"'-cmd|' /C calc'!A0\""));
  assert.ok(csv.includes("\"'=1+1\""));
  assert.ok(csv.includes("\"'\t@SUM(A1:A2)\""));
});

test("cabinet CSV exports retain normal labels and escape embedded quotes", () => {
  const csv = cutListCsv([{
    part: "Side \"A\"",
    quantity: 2,
    lengthMm: 100,
    widthMm: 50,
    thicknessMm: 18,
    material: "walnut",
    edgeBanding: "Front"
  }]);

  assert.ok(csv.includes("\"Side \"\"A\"\"\""));
  assert.ok(csv.includes("\"walnut\""));
});

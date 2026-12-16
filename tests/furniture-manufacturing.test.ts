import test from "node:test";
import assert from "node:assert/strict";
import type { CutPart } from "../lib/cutlist";
import { buildCabinetSheetLayout } from "../lib/cabinet-sheet-layout";
import { buildCabinetCutListDetailed } from "../lib/cutlist";
import { isProjectModelValidForCategory } from "../lib/project-model";
import { buildFurnitureManufacturingPlan, prepareFurnitureManufacturingParts } from "../lib/furniture-manufacturing";

const part = (overrides: Partial<CutPart> = {}): CutPart => ({
  part: "Panel", quantity: 1, lengthMm: 1000, widthMm: 500, thicknessMm: 18,
  material: "oak-panel", edgeBanding: "All visible edges",
  grain: "length", edgeBandingEdges: { length: 2, width: 1 }, ...overrides
});

test("edge banding is subtracted from finished dimensions for every taped edge", () => {
  const [result] = prepareFurnitureManufacturingParts([part()], 0.4);
  assert.equal(result.finalLengthMm, 1000);
  assert.equal(result.finalWidthMm, 500);
  assert.equal(result.lengthMm, 999.6);
  assert.equal(result.widthMm, 499.2);
});

test("grain-locked parts cannot rotate while grain none parts may rotate", () => {
  const options = { sheetWidthMm: 100, sheetHeightMm: 200, marginMm: 0, gapMm: 0, allowRotation: true };
  const locked = buildCabinetSheetLayout([part({ lengthMm: 150, widthMm: 50, grain: "length", edgeBandingEdges: { length: 0, width: 0 } })], options);
  assert.equal(locked.sheets.length, 0);
  assert.equal(locked.unplaced.length, 1);
  const free = buildCabinetSheetLayout([part({ lengthMm: 150, widthMm: 50, grain: "none", edgeBandingEdges: { length: 0, width: 0 } })], options);
  assert.equal(free.sheets.length, 1);
  assert.equal(free.sheets[0].parts[0].rotated, true);
});

test("a part larger than the usable sheet is warned and excluded from drawings", () => {
  const plan = buildFurnitureManufacturingPlan(
    [part({ lengthMm: 1200, widthMm: 500, edgeBandingEdges: { length: 0, width: 0 } })],
    { kerfMm: 3, edgeBandingThicknessMm: 0.4, sheetWidthMm: 1000, sheetHeightMm: 800 }
  );
  assert.equal(plan.layout.unplaced.length, 1);
  assert.equal(plan.layout.sheets.length, 0);
  assert.equal(plan.layout.unplaced[0].part, "Panel");
});

test("sheet count is calculated from actual nesting and changes with stock width", () => {
  const parts = Array.from({ length: 5 }, (_, index) => part({
    part: "Panel " + index, lengthMm: 600, widthMm: 400,
    edgeBanding: "None", edgeBandingEdges: { length: 0, width: 0 }, grain: "length"
  }));
  const narrow = buildFurnitureManufacturingPlan(parts, {
    kerfMm: 3, edgeBandingThicknessMm: 0.4, sheetWidthMm: 1000, sheetHeightMm: 1000
  });
  const wide = buildFurnitureManufacturingPlan(parts, {
    kerfMm: 3, edgeBandingThicknessMm: 0.4, sheetWidthMm: 1600, sheetHeightMm: 1000
  });
  assert.ok(narrow.layout.sheets.length > wide.layout.sheets.length);
  assert.equal(narrow.layout.sheets.reduce((sum, sheet) => sum + sheet.parts.length, 0), 5);
  assert.equal(wide.layout.sheets.reduce((sum, sheet) => sum + sheet.parts.length, 0), 5);
});

test("cabinet cut-list parts expose grain and explicit edge-banding sides", () => {
  const cabinet = buildCabinetCutListDetailed({
    width: 1800, height: 2200, depth: 600, doors: 2, shelves: 3, thickness: 18, finish: "oak"
  });
  assert.ok(cabinet.parts.every(item => ["length", "width", "none"].includes(item.grain ?? "")));
  assert.ok(cabinet.parts.every(item => item.edgeBandingEdges !== undefined));
  assert.equal(cabinet.parts.find(item => item.part === "Back panel")?.grain, "none");
});

test("legacy furniture projects remain valid without manufacturing fields; new fields stay strict", () => {
  const legacyTable = {
    kind: "table", widthMm: 1200, depthMm: 700, heightMm: 750,
    topThicknessMm: 30, legSectionMm: 60, legInsetMm: 50, finish: "oak"
  };
  assert.equal(isProjectModelValidForCategory("table", legacyTable), true);
  assert.equal(isProjectModelValidForCategory("table", {
    ...legacyTable, manufacturing: { kerfMm: 3, edgeBandingThicknessMm: 0.4, sheetWidthMm: 2800, sheetHeightMm: 2070 }
  }), true);
  assert.equal(isProjectModelValidForCategory("table", {
    ...legacyTable, manufacturing: { kerfMm: 3, unexpected: true }
  }), false);
});

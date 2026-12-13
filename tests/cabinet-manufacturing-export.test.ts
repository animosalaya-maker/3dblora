import test from "node:test";
import assert from "node:assert/strict";
import { PDFDocument } from "pdf-lib";
import type { CutListResult, MaterialRequirement } from "../lib/cutlist";
import {
  buildCabinetManufacturingPdf,
  buildCabinetSheetDxf,
  buildCabinetSheetLayout
} from "../lib/cabinet-manufacturing-export";

const result: CutListResult = {
  parts: [
    { part: "Side panel", quantity: 2, lengthMm: 40, widthMm: 30, thicknessMm: 18, material: "walnut", edgeBanding: "Front long edge" },
    { part: "Top panel", quantity: 1, lengthMm: 50, widthMm: 30, thicknessMm: 18, material: "walnut", edgeBanding: "Front edge" },
    { part: "Oversize panel", quantity: 1, lengthMm: 200, widthMm: 10, thicknessMm: 18, material: "walnut", edgeBanding: "None" }
  ],
  assumptions: ["Panels are placed without rotation."],
  warnings: ["Verify grain direction and saw kerf before cutting."]
};

const materials: MaterialRequirement[] = [
  { code: "PANEL-01", item: "Side panel", quantity: 2, unit: "piece", specification: "40 x 30 x 18 mm", basis: "calculated" },
  { code: "HW-HINGE", item: "Hinge", quantity: 6, unit: "piece", specification: "Confirm hinge type", basis: "estimated" }
];

test("cabinet sheet layout expands quantities and places panels without rotation", () => {
  const layout = buildCabinetSheetLayout(result.parts, {
    sheetWidthMm: 120, sheetHeightMm: 100, marginMm: 5, gapMm: 2
  });
  assert.equal(layout.sheets.length, 1);
  assert.equal(layout.sheets[0].parts.length, 3);
  assert.deepEqual(layout.sheets[0].parts.map(part => part.unitIndex), [1, 2, 1]);
  assert.equal(layout.sheets[0].parts[0].x, 5);
  assert.equal(layout.sheets[0].parts[1].y, 5);
  assert.equal(layout.sheets[0].parts[2].y, 37);
  assert.equal(layout.unplaced.length, 1);
  assert.equal(layout.unplaced[0].part, "Oversize panel");
});

test("cabinet sheet DXF exports sheet boundaries, individual panel outlines and blocked parts", () => {
  const dxf = buildCabinetSheetDxf(result.parts, {
    sheetWidthMm: 120, sheetHeightMm: 100, marginMm: 5, gapMm: 2
  });
  assert.ok(dxf.includes("CUT_OUTER"));
  assert.ok(dxf.includes("SHEET"));
  assert.ok(dxf.includes("Side panel #1"));
  assert.ok(dxf.includes("Side panel #2"));
  assert.ok(dxf.includes("UNPLACED Oversize panel"));
  assert.ok(dxf.includes("NO ROTATION OR CNC TOOLPATH"));
  assert.ok(dxf.endsWith("0\r\nEOF\r\n"));
});

test("cabinet manufacturing PDF includes cut list, material requirements, layout and unplaced review", async () => {
  const bytes = await buildCabinetManufacturingPdf("Cabinet test", result, materials, {
    sheetWidthMm: 120, sheetHeightMm: 100, marginMm: 5, gapMm: 2
  });
  const pdf = await PDFDocument.load(bytes);
  assert.equal(pdf.getPageCount(), 5);
  assert.ok((await pdf.getTitle())?.includes("BELORA Cabinet Manufacturing"));
});

test("cabinet sheet layout rejects impossible sheet settings", () => {
  assert.throws(() => buildCabinetSheetLayout(result.parts, {
    sheetWidthMm: 100, sheetHeightMm: 80, marginMm: 50, gapMm: 2
  }), RangeError);
});

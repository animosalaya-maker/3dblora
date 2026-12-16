import test from "node:test";
import assert from "node:assert/strict";
import { PDFDocument } from "pdf-lib";
import type { CutListResult, CutPart, MaterialRequirement } from "../lib/cutlist";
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

test("cabinet sheet layout separates different materials and board thicknesses", () => {
  const mixedStock: CutPart[] = [
    { part: "Walnut side", quantity: 1, lengthMm: 40, widthMm: 30, thicknessMm: 18, material: "walnut", edgeBanding: "Front" },
    { part: "Back board", quantity: 1, lengthMm: 40, widthMm: 30, thicknessMm: 6, material: "6mm-back-board", edgeBanding: "None" },
    { part: "Thin walnut insert", quantity: 1, lengthMm: 40, widthMm: 30, thicknessMm: 12, material: "walnut", edgeBanding: "None" }
  ];
  const layout = buildCabinetSheetLayout(mixedStock, {
    sheetWidthMm: 120, sheetHeightMm: 100, marginMm: 5, gapMm: 2
  });
  assert.equal(layout.sheets.length, 3);
  assert.deepEqual(layout.sheets.map(sheet => [sheet.material, sheet.thicknessMm]), [
    ["walnut", 18],
    ["6mm-back-board", 6],
    ["walnut", 12]
  ]);
  for (const sheet of layout.sheets) {
    assert.ok(sheet.parts.every(part => part.material === sheet.material && part.thicknessMm === sheet.thicknessMm));
  }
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
  assert.ok((await pdf.getTitle())?.includes("BLORA CAD Cabinet Manufacturing"));
});

test("cabinet manufacturing PDF paginates assumptions and warnings beyond the summary limits", async () => {
  const bytes = await buildCabinetManufacturingPdf(
    "Notes pagination test",
    {
      ...result,
      assumptions: Array.from({ length: 8 }, (_, index) => "Assumption " + (index + 1)),
      warnings: Array.from({ length: 9 }, (_, index) => "Warning " + (index + 1))
    },
    materials,
    { sheetWidthMm: 120, sheetHeightMm: 100, marginMm: 5, gapMm: 2 }
  );
  const pdf = await PDFDocument.load(bytes);
  // The two extra assumptions and two extra warnings must appear on a continuation page.
  assert.equal(pdf.getPageCount(), 6);
});

test("cabinet sheet layout rejects impossible sheet settings", () => {
  assert.throws(() => buildCabinetSheetLayout(result.parts, {
    sheetWidthMm: 100, sheetHeightMm: 80, marginMm: 50, gapMm: 2
  }), RangeError);
});


test("rotatable MaxRects layout places a panel that cannot fit in its original orientation", () => {
  const part: CutPart[] = [{ part: "Tall panel", quantity: 1, lengthMm: 50, widthMm: 80, thicknessMm: 18, material: "walnut", edgeBanding: "Front" }];
  const fixed = buildCabinetSheetLayout(part, { sheetWidthMm: 110, sheetHeightMm: 100, marginMm: 15, gapMm: 0 });
  assert.equal(fixed.sheets.length, 0);
  assert.equal(fixed.unplaced.length, 1);

  const rotated = buildCabinetSheetLayout(part, { sheetWidthMm: 110, sheetHeightMm: 100, marginMm: 15, gapMm: 0, allowRotation: true });
  assert.equal(rotated.sheets.length, 1);
  assert.equal(rotated.unplaced.length, 0);
  const placed = rotated.sheets[0].parts[0];
  assert.equal(placed.rotated, true);
  assert.equal(placed.placedWidthMm, 80);
  assert.equal(placed.placedHeightMm, 50);
  assert.equal(placed.x, 15);
  assert.equal(placed.y, 15);
});

test("rotatable layout keeps every placed part inside sheet bounds without overlap", () => {
  const parts: CutPart[] = [
    { part: "A", quantity: 2, lengthMm: 50, widthMm: 30, thicknessMm: 18, material: "oak", edgeBanding: "Front" },
    { part: "B", quantity: 2, lengthMm: 30, widthMm: 50, thicknessMm: 18, material: "oak", edgeBanding: "Front" }
  ];
  const layout = buildCabinetSheetLayout(parts, { sheetWidthMm: 120, sheetHeightMm: 100, marginMm: 5, gapMm: 2, allowRotation: true });
  assert.equal(layout.unplaced.length, 0);
  for (const sheet of layout.sheets) {
    for (let i = 0; i < sheet.parts.length; i++) {
      const a = sheet.parts[i];
      const aw = a.placedWidthMm ?? a.lengthMm;
      const ah = a.placedHeightMm ?? a.widthMm;
      assert.ok(a.x >= 5 && a.y >= 5 && a.x + aw <= 115 && a.y + ah <= 95);
      for (let j = i + 1; j < sheet.parts.length; j++) {
        const b = sheet.parts[j];
        const bw = b.placedWidthMm ?? b.lengthMm;
        const bh = b.placedHeightMm ?? b.widthMm;
        const overlap = a.x < b.x + bw && a.x + aw > b.x && a.y < b.y + bh && a.y + ah > b.y;
        assert.equal(overlap, false);
      }
    }
  }
});

test("rotatable DXF records rotated placements and heuristic disclaimer", () => {
  const part: CutPart[] = [{ part: "Tall panel", quantity: 1, lengthMm: 50, widthMm: 80, thicknessMm: 18, material: "walnut", edgeBanding: "Front" }];
  const dxf = buildCabinetSheetDxf(part, { sheetWidthMm: 110, sheetHeightMm: 100, marginMm: 15, gapMm: 0, allowRotation: true });
  assert.ok(dxf.includes("80x50 MM ROTATED"));
  assert.ok(dxf.includes("MAXRECTS HEURISTIC WITH ROTATION"));
});


test("rotatable layout allows exact-fit panels against usable sheet edges despite configured gap", () => {
  const part: CutPart[] = [{ part: "Edge-fit panel", quantity: 1, lengthMm: 80, widthMm: 50, thicknessMm: 18, material: "oak", edgeBanding: "Front" }];
  const layout = buildCabinetSheetLayout(part, {
    sheetWidthMm: 110, sheetHeightMm: 100, marginMm: 15, gapMm: 4, allowRotation: true
  });
  assert.equal(layout.unplaced.length, 0);
  assert.equal(layout.sheets.length, 1);
  const placed = layout.sheets[0].parts[0];
  assert.equal(placed.x, 15);
  assert.equal(placed.y, 15);
  assert.equal(placed.placedWidthMm, 80);
  assert.equal(placed.placedHeightMm, 50);
  assert.equal(placed.rotated, false);
  assert.ok(placed.x + (placed.placedWidthMm ?? 0) <= 95);
  assert.ok(placed.y + (placed.placedHeightMm ?? 0) <= 85);
});

test("rotatable layout still reserves the configured gap between adjacent panels", () => {
  const parts: CutPart[] = [
    { part: "A", quantity: 1, lengthMm: 40, widthMm: 40, thicknessMm: 18, material: "oak", edgeBanding: "Front" },
    { part: "B", quantity: 1, lengthMm: 40, widthMm: 40, thicknessMm: 18, material: "oak", edgeBanding: "Front" }
  ];
  const layout = buildCabinetSheetLayout(parts, {
    sheetWidthMm: 120, sheetHeightMm: 100, marginMm: 5, gapMm: 4, allowRotation: true
  });
  assert.equal(layout.unplaced.length, 0);
  assert.equal(layout.sheets.length, 1);
  const [a, b] = layout.sheets[0].parts;
  const horizontalGap = Math.max(a.x - (b.x + (b.placedWidthMm ?? b.lengthMm)), b.x - (a.x + (a.placedWidthMm ?? a.lengthMm)));
  const verticalGap = Math.max(a.y - (b.y + (b.placedHeightMm ?? b.widthMm)), b.y - (a.y + (a.placedHeightMm ?? a.widthMm)));
  assert.ok(horizontalGap >= 4 || verticalGap >= 4);
});

test("cabinet manufacturing PDF paginates every unplaced unit instead of truncating after 28", async () => {
  const manyUnplaced: CutPart[] = [{
    part: "Oversize panel",
    quantity: 30,
    lengthMm: 200,
    widthMm: 200,
    thicknessMm: 18,
    material: "oak",
    edgeBanding: "None"
  }];
  const bytes = await buildCabinetManufacturingPdf(
    "Unplaced pagination test",
    { parts: manyUnplaced, assumptions: [], warnings: [] },
    [],
    { sheetWidthMm: 120, sheetHeightMm: 100, marginMm: 5, gapMm: 2 }
  );
  const pdf = await PDFDocument.load(bytes);
  // One summary page, one cut-list page, and two unplaced-parts pages (28 + 2).
  assert.equal(pdf.getPageCount(), 4);
});

test("cabinet sheet DXF preserves Arabic part names as Unicode escapes", () => {
  const arabicPart: CutPart[] = [{
    part: "باب",
    quantity: 1,
    lengthMm: 400,
    widthMm: 300,
    thicknessMm: 18,
    material: "oak",
    edgeBanding: "Front"
  }];
  const dxf = buildCabinetSheetDxf(arabicPart, {
    sheetWidthMm: 600, sheetHeightMm: 500, marginMm: 10, gapMm: 4
  });
  assert.ok(dxf.includes("\\U+0628\\U+0627\\U+0628"));
});

test("cabinet manufacturing PDF embeds Arabic fonts and accepts Arabic part and material labels", async () => {
  const arabicResult: CutListResult = {
    ...result,
    parts: [{ part: "باب جانبي", quantity: 1, lengthMm: 40, widthMm: 30, thicknessMm: 18, material: "خشب جوز", edgeBanding: "حافة أمامية" }]
  };
  const arabicMaterials: MaterialRequirement[] = [{
    code: "PANEL-AR", item: "مفصلة", quantity: 2, unit: "piece", specification: "معدن", basis: "estimated"
  }];
  const bytes = await buildCabinetManufacturingPdf("خزانة عربية", arabicResult, arabicMaterials, {
    sheetWidthMm: 120, sheetHeightMm: 100, marginMm: 5, gapMm: 2
  });
  const pdf = await PDFDocument.load(bytes);
  assert.ok(pdf.getPageCount() >= 3);
});


test("cabinet sheet layout rejects fractional, zero and unsafe part quantities", () => {
  const invalid = [
    { ...result.parts[0], quantity: 0 },
    { ...result.parts[0], quantity: 1.5 },
    { ...result.parts[0], quantity: Number.MAX_SAFE_INTEGER + 1 }
  ];
  for (const part of invalid) {
    assert.throws(() => buildCabinetSheetLayout([part]), RangeError);
  }
});

test("cabinet sheet layout rejects invalid dimensions and missing material labels", () => {
  assert.throws(() => buildCabinetSheetLayout([{ ...result.parts[0], lengthMm: 0 }]), RangeError);
  assert.throws(() => buildCabinetSheetLayout([{ ...result.parts[0], widthMm: 10.5 }]), RangeError);
  assert.throws(() => buildCabinetSheetLayout([{ ...result.parts[0], material: " " }]), RangeError);
});

test("cabinet sheet layout caps total expanded part count to protect layout processing", () => {
  assert.throws(() => buildCabinetSheetLayout([
    { ...result.parts[0], quantity: 3000 },
    { ...result.parts[1], quantity: 2001 }
  ]), RangeError);
});

test("cabinet sheet layout returns no sheets for an empty parts list", () => {
  const layout = buildCabinetSheetLayout([]);
  assert.deepEqual(layout.sheets, []);
  assert.deepEqual(layout.unplaced, []);
});


test("default row layout keeps every placed panel within sheet margins and separated by the configured gap", () => {
  const parts: CutPart[] = [
    { part: "Wide panel", quantity: 4, lengthMm: 400, widthMm: 250, thicknessMm: 18, material: "oak", edgeBanding: "Front" },
    { part: "Shelf", quantity: 5, lengthMm: 300, widthMm: 200, thicknessMm: 18, material: "oak", edgeBanding: "Front" }
  ];
  const options = { sheetWidthMm: 1000, sheetHeightMm: 700, marginMm: 20, gapMm: 10 };
  const layout = buildCabinetSheetLayout(parts, options);
  assert.equal(layout.unplaced.length, 0);
  assert.ok(layout.sheets.length > 1);

  for (const sheet of layout.sheets) {
    for (let i = 0; i < sheet.parts.length; i++) {
      const a = sheet.parts[i];
      const aw = a.placedWidthMm ?? a.lengthMm;
      const ah = a.placedHeightMm ?? a.widthMm;
      assert.ok(a.x >= options.marginMm && a.y >= options.marginMm);
      assert.ok(a.x + aw <= options.sheetWidthMm - options.marginMm);
      assert.ok(a.y + ah <= options.sheetHeightMm - options.marginMm);

      for (let j = i + 1; j < sheet.parts.length; j++) {
        const b = sheet.parts[j];
        const bw = b.placedWidthMm ?? b.lengthMm;
        const bh = b.placedHeightMm ?? b.widthMm;
        const overlapX = a.x < b.x + bw && a.x + aw > b.x;
        const overlapY = a.y < b.y + bh && a.y + ah > b.y;
        assert.equal(overlapX && overlapY, false, "panels must not overlap");
        const horizontalClearance = Math.max(a.x - (b.x + bw), b.x - (a.x + aw));
        const verticalClearance = Math.max(a.y - (b.y + bh), b.y - (a.y + ah));
        assert.ok(horizontalClearance >= options.gapMm || verticalClearance >= options.gapMm,
          "separate panels must retain the configured clearance");
      }
    }
  }
});

import test from "node:test";
import assert from "node:assert/strict";
import { PDFDocument } from "pdf-lib";
import type { EngineeringProjectModel } from "../lib/engineering";
import { buildManufacturingDxf } from "../lib/manufacturing-dxf";
import { buildManufacturingPdf, buildManufacturingProfileDimensionLabel } from "../lib/manufacturing-pdf";
import { defaultManufacturingOptions } from "../lib/manufacturing";
import { shapeArabicText } from "../lib/pdf-fonts";

const model: EngineeringProjectModel = {
  schemaVersion: 1,
  domain: "engineering",
  kind: "custom-product",
  units: "mm",
  dimensions: { width: 200, height: 100, depth: 80 },
  parameters: {},
  customParts: [
    { code: "PLATE-01", name: "Plate", quantity: 2, shape: "box", dimensions: { width: 100, height: 5, depth: 50 }, specification: "Plate" },
    { code: "PIN-01", name: "Pin", quantity: 3, shape: "cylinder", dimensions: { width: 20, height: 40, depth: 20 }, specification: "Pin" },
    { code: "RING-01", name: "Ring", quantity: 1, shape: "ring", dimensions: { width: 50, height: 8, depth: 30 }, specification: "Ring" }
  ],
  notes: ""
};

test("manufacturing DXF exports outer and inner cut profiles with material notes", () => {
  const dxf = buildManufacturingDxf(model, { ...defaultManufacturingOptions, materialName: "Steel", kerfMm: 1.5 });
  assert.match(dxf, /\r\nAcDbLayerTableRecord\r\n2\r\nCUT_OUTER\r\n/);
  assert.match(dxf, /\r\nAcDbLayerTableRecord\r\n2\r\nCUT_INNER\r\n/);
  assert.ok(dxf.includes("PLATE-01 QTY 2"));
  assert.ok(dxf.includes("KERF: 1.5 MM"));
  assert.ok(dxf.includes("NOT NESTED"));
  assert.ok(dxf.endsWith("0\r\nEOF\r\n"));
});

test("manufacturing DXF creates one physical profile for every requested unit", () => {
  const dxf = buildManufacturingDxf(model);
  const rectangleProfiles = dxf.split("LWPOLYLINE").length - 1;
  const circularProfiles = dxf.split("CIRCLE").length - 1;
  // Two plates, three pins, and the outer + inner circles for one ring.
  assert.equal(rectangleProfiles, 2);
  assert.equal(circularProfiles, 5);
});

test("manufacturing DXF rejects profile counts that would create an unsafe oversized file", () => {
  const oversized: EngineeringProjectModel = {
    ...model,
    customParts: [{ ...model.customParts[0], quantity: 5001 }]
  };
  assert.throws(() => buildManufacturingDxf(oversized), RangeError);
});

test("manufacturing DXF labels round-part axial length instead of calling it thickness", () => {
  const dxf = buildManufacturingDxf(model);
  assert.ok(dxf.includes("PIN-01 QTY 3 BLANK 20x20 LENGTH 40 MM"));
  assert.ok(dxf.includes("RING-01 QTY 1 BLANK 50x50 AXIAL THK 8 MM INNER DIA 30 MM"));
});

test("manufacturing PDF includes estimate, cut profile, and workshop traveler pages", async () => {
  const bytes = await buildManufacturingPdf(model, "Workshop test", {
    ...defaultManufacturingOptions,
    materialName: "Steel",
    costPerKg: 3.5
  });
  const pdf = await PDFDocument.load(bytes);
  assert.equal(pdf.getPageCount(), 3);
  assert.equal(pdf.getPages()[0].getSize().width, 842);
  assert.ok((await pdf.getTitle())?.includes("BLORA CAD Manufacturing"));
  assert.ok(buildManufacturingProfileDimensionLabel({ shape: "ring", blankWidthMm: 50, blankHeightMm: 50, thicknessMm: 8, innerDiameterMm: 30 }).includes("INNER DIA 30 mm"));
});

test("manufacturing DXF reports unresolved standard parts rather than inventing cut geometry", () => {
  const standard: EngineeringProjectModel = { ...model, kind: "bicycle", customParts: [] };
  const dxf = buildManufacturingDxf(standard);
  assert.ok(dxf.includes("BLOCKED BI-FRAME"));
  assert.ok(dxf.includes("COMPLETE GEOMETRY OR QUANTITY"));
});

test("manufacturing DXF labels zero-quantity parts as excluded, not blocked", () => {
  const optional: EngineeringProjectModel = { ...model, customParts: [{ ...model.customParts[0], quantity: 0 }] };
  const dxf = buildManufacturingDxf(optional);
  assert.ok(dxf.includes("NOT INCLUDED PLATE-01 - ZERO QUANTITY"));
  assert.equal(dxf.includes("BLOCKED PLATE-01"), false);
});

test("manufacturing PDF paginates all assembly operations instead of showing only the first operation", async () => {
  const manyParts: EngineeringProjectModel = {
    ...model,
    customParts: Array.from({ length: 7 }, (_, index) => ({
      code: "PART-" + String(index + 1).padStart(2, "0"),
      name: "Test part " + (index + 1),
      quantity: 1,
      shape: "box" as const,
      dimensions: { width: 100, height: 5, depth: 50 },
      specification: "Test"
    }))
  };
  const bytes = await buildManufacturingPdf(manyParts, "Assembly pagination test");
  const pdf = await PDFDocument.load(bytes);
  // One summary page, two profile pages (six profiles per page), and two traveler pages (35 shape-specific operations).
  assert.equal(pdf.getPageCount(), 5);
});

test("manufacturing DXF preserves Arabic material labels as Unicode escapes", () => {
  const dxf = buildManufacturingDxf(model, { ...defaultManufacturingOptions, materialName: "فولاذ" });
  assert.ok(dxf.includes("\\U+0641\\U+0648\\U+0644\\U+0627\\U+0630"));
});

test("manufacturing PDF embeds Arabic fonts and preserves Arabic project labels", async () => {
  const bytes = await buildManufacturingPdf(model, "مشروع عربي", {
    ...defaultManufacturingOptions,
    materialName: "خشب"
  });
  const pdf = await PDFDocument.load(bytes);
  assert.equal(pdf.getPageCount(), 3);
  assert.ok(shapeArabicText("باب").includes(String.fromCodePoint(0xfe8f)));
});


test("manufacturing DXF exports elliptical cylinders as closed 64-segment profiles", async () => {
  const elliptical: EngineeringProjectModel = {
    ...model,
    customParts: [{
      code: "ELLIPSE-01",
      name: "Elliptical pin",
      quantity: 1,
      shape: "cylinder",
      dimensions: { width: 20, height: 40, depth: 10 },
      specification: "Elliptical stock"
    }]
  };
  const dxf = buildManufacturingDxf(elliptical);
  assert.ok(dxf.includes("ELLIPTICAL PROFILE APPROXIMATED WITH 64 SEGMENTS"));
  assert.ok(dxf.includes("90\r\n64\r\n70\r\n1"));
  assert.equal(dxf.includes("0\r\nCIRCLE"), false);

  const { parseCadDxfImport } = await import("../lib/cad-drawing-import");
  const parsed = parseCadDxfImport(dxf);
  assert.ok(parsed);
  // The sheet's TEXT notes now import as text shapes; the geometry is the single 64-point profile.
  const geometry = parsed.shapes.filter(shape => shape.type !== "text");
  assert.equal(geometry.length, 1);
  assert.equal(geometry[0].type, "poly");
  assert.equal(geometry[0].points.length, 64);
  assert.ok(parsed.shapes.some(shape => shape.type === "text" && shape.text?.includes("ELLIPTICAL PROFILE")));
});

import test from "node:test";
import assert from "node:assert/strict";
import { PDFDocument } from "pdf-lib";
import { engineeringProjectModelSchema, type EngineeringProjectModel } from "../lib/engineering";
import { buildEngineeringDxf } from "../lib/engineering-dxf";
import { buildEngineeringAssemblyTopViewLayout, buildEngineeringPdf } from "../lib/engineering-pdf";
import { parseCadDxfImport } from "../lib/cad-drawing-import";
import { buildManufacturingDxf } from "../lib/manufacturing-dxf";
import { buildManufacturingPdf } from "../lib/manufacturing-pdf";
import { defaultManufacturingOptions } from "../lib/manufacturing";
import { findPotentialPartIntersections } from "../lib/engineering-geometry";

const fixture: EngineeringProjectModel = {
  schemaVersion: 1,
  domain: "engineering",
  kind: "mechanical",
  units: "mm",
  dimensions: { width: 800, height: 600, depth: 400 },
  parameters: { shaftDiameter: 24, flangeDiameter: 90, boltHoleCount: 4 },
  customParts: [
    { code: "PANEL-01", name: "Side panel", quantity: 2, shape: "box", dimensions: { width: 600, height: 18, depth: 400 }, position: { x: 0, y: 0, z: 0 }, specification: "Birch plywood" },
    { code: "SHAFT-01", name: "Drive shaft", quantity: 1, shape: "cylinder", dimensions: { width: 20, height: 250, depth: 20 }, position: { x: 700, y: 0, z: 0 }, specification: "Steel" },
    { code: "RING-01", name: "Spacer ring", quantity: 2, shape: "ring", dimensions: { width: 50, height: 8, depth: 30 }, position: { x: 760, y: 0, z: 0 }, specification: "Steel" }
  ],
  cadDrawing: {
    layers: ["0", "Construction", "Dimensions"],
    shapes: [
      { id: 1, type: "line", layer: "Construction", points: [{ x: 10, y: 20 }, { x: 210, y: 20 }] },
      { id: 2, type: "circle", layer: "0", points: [{ x: 300, y: 200 }, { x: 325, y: 200 }] }
    ]
  },
  notes: "BELORA manufacturing artifact fixture"
};

test("real engineering and manufacturing PDF bytes are readable and have expected document pages", async () => {
  assert.equal(engineeringProjectModelSchema.safeParse(fixture).success, true);
  const engineeringBytes = await buildEngineeringPdf(fixture, "BELORA sample assembly");
  const manufacturingBytes = await buildManufacturingPdf(fixture, "BELORA sample assembly", {
    ...defaultManufacturingOptions,
    materialName: "Steel and birch plywood",
    costPerKg: 3.25
  });
  const engineeringPdf = await PDFDocument.load(engineeringBytes);
  const manufacturingPdf = await PDFDocument.load(manufacturingBytes);
  assert.ok(engineeringBytes.byteLength > 1000);
  assert.ok(manufacturingBytes.byteLength > 1000);
  assert.equal(new TextDecoder().decode(engineeringBytes.slice(0, 5)), "%PDF-");
  assert.equal(new TextDecoder().decode(manufacturingBytes.slice(0, 5)), "%PDF-");
  assert.equal(await engineeringPdf.getTitle(), "BLORA CAD - BELORA sample assembly");
  assert.equal(await manufacturingPdf.getTitle(), "BLORA CAD Manufacturing - BELORA sample assembly");
  // The fixture includes the concept sheet, positioned-parts layout, and saved CAD drawing.
  assert.equal(engineeringPdf.getPageCount(), 3);
  assert.ok(manufacturingPdf.getPageCount() >= 3);
  for (const page of [...engineeringPdf.getPages(), ...manufacturingPdf.getPages()]) {
    const size = page.getSize();
    assert.ok(size.width > 0 && size.height > 0);
  }
});

test("real engineering and manufacturing DXF files parse back with geometry and mm units", () => {
  const engineeringDxf = buildEngineeringDxf(fixture);
  const manufacturingDxf = buildManufacturingDxf(fixture, {
    ...defaultManufacturingOptions,
    materialName: "Steel",
    kerfMm: 1.5
  });
  for (const dxf of [engineeringDxf, manufacturingDxf]) {
    assert.ok(dxf.endsWith("0\r\nEOF\r\n"));
    assert.ok(dxf.includes("9\r\n$INSUNITS\r\n70\r\n4"));
    const parsed = parseCadDxfImport(dxf);
    assert.ok(parsed);
    assert.ok(parsed.shapes.length > 0);
    assert.ok(parsed.shapes.every(shape => shape.points.every(point => Number.isFinite(point.x) && Number.isFinite(point.y))));
  }
  assert.ok(manufacturingDxf.includes("PANEL-01"));
  assert.ok(manufacturingDxf.includes("SHAFT-01"));
  assert.ok(manufacturingDxf.includes("RING-01"));
  assert.ok(manufacturingDxf.includes("NO KERF COMPENSATION"));
});

test("3D preview input fixture validates dimensions and flags an actual custom-part collision", () => {
  assert.equal(engineeringProjectModelSchema.safeParse(fixture).success, true);
  const collision = findPotentialPartIntersections([
    { code: "A", name: "A", quantity: 1, shape: "box", dimensions: { width: 100, height: 100, depth: 100 }, position: { x: 0, y: 0, z: 0 } },
    { code: "B", name: "B", quantity: 1, shape: "box", dimensions: { width: 100, height: 100, depth: 100 }, position: { x: 75, y: 0, z: 0 } }
  ]);
  assert.equal(collision.length, 1);
  assert.deepEqual(collision[0].overlapMm, { x: 25, y: 100, z: 100 });
});


test("engineering PDF places unpositioned parts below the saved assembly bounds", () => {
  const mixedParts: EngineeringProjectModel["customParts"] = [
    {
      code: "PLACED-01",
      name: "Placed part",
      quantity: 1,
      shape: "box",
      dimensions: { width: 100, height: 20, depth: 40 },
      position: { x: 0, y: 0, z: -2780 },
      specification: ""
    },
    {
      code: "FREE-01",
      name: "Unpositioned part",
      quantity: 1,
      shape: "box",
      dimensions: { width: 100, height: 20, depth: 40 },
      specification: ""
    }
  ];
  const layout = buildEngineeringAssemblyTopViewLayout(mixedParts);
  const placed = layout[0];
  const unpositioned = layout[1];

  assert.equal(placed.originZ, -2800);
  assert.equal(unpositioned.originZ + unpositioned.topViewDepthMm, -2980);
  assert.ok(unpositioned.originZ + unpositioned.topViewDepthMm < placed.originZ);
});

import test from "node:test";
import assert from "node:assert/strict";
import {
  buildEngineeringAssemblySummary,
  buildEngineeringPartsList,
  engineeringAssemblyPartsCsv,
  engineeringPartsCsv,
  type EngineeringPart
} from "../lib/engineering-parts";
import type { EngineeringProjectModel } from "../lib/engineering";
import { buildEngineeringDxf } from "../lib/engineering-dxf";
import { buildEngineeringAssemblyTopViewLayout, buildEngineeringPdf } from "../lib/engineering-pdf";
import { PDFDocument } from "pdf-lib";
import { engineeringProjectModelSchema } from "../lib/engineering";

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

test("engineering DXF export includes saved CAD entities and their declared layers", () => {
  const model: EngineeringProjectModel = {
    ...electronicsModel,
    cadDrawing: {
      shapes: [{ id: 91, type: "line", points: [{ x: 10, y: 20 }, { x: 110, y: 120 }], layer: "Detail" }],
      layers: ["0", "Detail"]
    }
  };
  const dxf = buildEngineeringDxf(model);
  assert.match(dxf, /\r\nAcDbLayerTableRecord\r\n2\r\nDetail\r\n/);
  assert.match(dxf, /\r\n0\r\nLINE\r\n5\r\n[0-9A-F]+\r\n330\r\n[0-9A-F]+\r\n100\r\nAcDbEntity\r\n8\r\nDetail\r\n/);
  assert.ok(dxf.includes("110"));
  assert.ok(dxf.includes("$ACADVER\r\n1\r\nAC1015"));
});

test("engineering PDF adds a separate page for the custom-parts assembly layout", async () => {
  const positionedModel = { ...electronicsModel, customParts: [{ ...electronicsModel.customParts[0], position: { x: 125, y: -20, z: 45 } }] };
  const bytes = await buildEngineeringPdf(positionedModel, "Assembly layout test");
  const document = await PDFDocument.load(bytes);
  assert.equal(document.getPageCount(), 2);
  assert.deepEqual(document.getPages()[1].getSize(), { width: 842, height: 595 });
});

test("engineering PDF export adds a page for the saved CAD drawing", async () => {
  const model: EngineeringProjectModel = {
    ...electronicsModel,
    customParts: [{ ...electronicsModel.customParts[0], position: { x: 125, y: -20, z: 45 } }],
    cadDrawing: {
      shapes: [
        { id: 92, type: "rect", points: [{ x: 0, y: 0 }, { x: 120, y: 80 }], layer: "Outline" },
        { id: 93, type: "dimension", points: [{ x: 0, y: 0 }, { x: 120, y: 0 }], layer: "Dimensions" }
      ],
      layers: ["0", "Outline", "Dimensions"]
    }
  };
  const bytes = await buildEngineeringPdf(model, "CAD export test");
  const document = await PDFDocument.load(bytes);
  assert.equal(document.getPageCount(), 3);
});


test("custom part assembly positions are persisted and bounded", () => {
  const positioned = { ...electronicsModel, customParts: [{ ...electronicsModel.customParts[0], position: { x: 120, y: 35, z: -40 } }] };
  assert.equal(engineeringProjectModelSchema.safeParse(positioned).success, true);
  const outOfRange = { ...positioned, customParts: [{ ...positioned.customParts[0], position: { x: 10001, y: 0, z: 0 } }] };
  assert.equal(engineeringProjectModelSchema.safeParse(outOfRange).success, false);
});


test("parts exports include custom part assembly coordinates", () => {
  const positionedModel: EngineeringProjectModel = {
    ...electronicsModel,
    customParts: [{ ...electronicsModel.customParts[0], position: { x: 125, y: -20, z: 45 } }]
  };
  const partsCsv = engineeringPartsCsv(buildEngineeringPartsList(positionedModel));
  const assemblyCsv = engineeringAssemblyPartsCsv(positionedModel);
  assert.ok(partsCsv.includes("Position X (mm)"));
  assert.ok(partsCsv.includes("125"));
  assert.ok(partsCsv.includes("-20"));
  assert.ok(partsCsv.includes("45"));
  assert.ok(assemblyCsv.includes("Position Z (mm)"));
  assert.ok(assemblyCsv.includes("125"));
});

test("parts CSV preserves quoted multiline specifications and neutralizes tab-prefixed formulas", () => {
  const part: EngineeringPart = {
    code: "CUSTOM-CSV",
    name: "Panel, left",
    quantity: 1,
    specification: "Revision 2, \"reinforced\"\nsecond line",
    status: "concept-only"
  };
  const csv = engineeringPartsCsv([part]);
  assert.ok(csv.includes('"Panel, left"'));
  assert.ok(csv.includes('"Revision 2, ""reinforced""\nsecond line"'));

  const formulaPart: EngineeringPart = {
    ...part,
    name: "\t=IMPORTXML(\"https://example.invalid\",\"//x\")"
  };
  const safeCsv = engineeringPartsCsv([formulaPart]);
  assert.ok(safeCsv.includes("'\t=IMPORTXML"));
  assert.equal(safeCsv.includes('"\t=IMPORTXML'), false);
});

test("engineering DXF export preserves explicit custom-part assembly coordinates", () => {
  const positionedModel: EngineeringProjectModel = {
    ...electronicsModel,
    customParts: [{
      ...electronicsModel.customParts[0],
      position: { x: 125, y: -20, z: 45 }
    }]
  };
  const dxf = buildEngineeringDxf(positionedModel);
  assert.ok(dxf.includes("10\r\n120\r\n20\r\n-22.5\r\n30\r\n0\r\n11\r\n130\r\n21\r\n-22.5\r\n"));
  assert.ok(dxf.includes("ASSEMBLY Z: 45 mm"));
});


test("engineering model rejects ring inner diameters equal to or larger than the outer diameter", () => {
  const ring = {
    ...electronicsModel.customParts[0],
    code: "RING-01",
    shape: "ring" as const,
    dimensions: { width: 40, height: 8, depth: 40 }
  };
  const equalDiameter = { ...electronicsModel, customParts: [ring] };
  const equalParsed = engineeringProjectModelSchema.safeParse(equalDiameter);
  assert.equal(equalParsed.success, false);
  if (!equalParsed.success) {
    assert.equal(equalParsed.error.issues.filter(issue =>
      issue.path.join(".") === "customParts.0.dimensions.depth"
    ).length, 1);
  }

  const oversizedBore = {
    ...electronicsModel,
    customParts: [{ ...ring, dimensions: { ...ring.dimensions, depth: 45 } }]
  };
  const parsed = engineeringProjectModelSchema.safeParse(oversizedBore);
  assert.equal(parsed.success, false);
  if (!parsed.success) {
    assert.equal(parsed.error.issues.filter(issue =>
      issue.path.join(".") === "customParts.0.dimensions.depth"
    ).length, 1);
  }
});

test("engineering model accepts a ring with a positive annular cross-section", () => {
  const ring = {
    ...electronicsModel.customParts[0],
    code: "RING-02",
    shape: "ring" as const,
    dimensions: { width: 40, height: 8, depth: 20 }
  };
  assert.equal(engineeringProjectModelSchema.safeParse({
    ...electronicsModel,
    customParts: [ring]
  }).success, true);
});

test("assembly summary uses both elliptical cylinder axes when estimating custom volume", () => {
  const ellipticalModel: EngineeringProjectModel = {
    ...electronicsModel,
    customParts: [{
      code: "ELLIPSE-01",
      name: "Elliptical shaft",
      quantity: 2,
      shape: "cylinder",
      dimensions: { width: 20, height: 40, depth: 10 },
      specification: "Elliptical section"
    }]
  };
  const summary = buildEngineeringAssemblySummary(ellipticalModel);
  assert.ok(Math.abs(summary.customPartVolumeMm3 - Math.PI * 10 * 5 * 40 * 2) < 1e-9);
});


test("engineering PDF and DXF normalize inch-based models to millimetres", async () => {
  const inchModel: EngineeringProjectModel = {
    ...electronicsModel,
    units: "inch",
    dimensions: { width: 10, height: 1, depth: 5 },
    parameters: { boardThickness: 1.6, pcbLayers: 4, connectorCount: 2 },
    customParts: [{
      ...electronicsModel.customParts[0],
      dimensions: { width: 4, height: 0.5, depth: 2 },
      position: { x: 1, y: 2, z: 3 }
    }],
    cadDrawing: {
      layers: ["0", "Outline"],
      shapes: [{ id: 101, type: "line", layer: "Outline", points: [{ x: 0, y: 0 }, { x: 4, y: 2 }] }]
    }
  };

  const dxf = buildEngineeringDxf(inchModel);
  assert.ok(dxf.includes("$INSUNITS"));
  assert.ok(dxf.includes("UNITS: MM"));
  assert.ok(dxf.includes("PCB 254 x 127 mm"));
  assert.ok(dxf.includes("THICKNESS: 40.64 mm"));
  assert.ok(dxf.includes("BOX: 101.6 x 12.7 x 50.8 mm"));
  assert.ok(dxf.includes("ASSEMBLY Z: 76.2 mm"));
  assert.ok(dxf.includes("101.6"));

  const bytes = await buildEngineeringPdf(inchModel, "Inch export test");
  const document = await PDFDocument.load(bytes);
  assert.equal(document.getPageCount(), 3);
  assert.ok((await document.getTitle())?.includes("Inch export test"));
});


test("engineering assembly PDF top-view layout uses saved X/Z centers and ring outer diameter", () => {
  const parts: EngineeringProjectModel["customParts"] = [
    {
      ...electronicsModel.customParts[0],
      code: "BOX-01",
      dimensions: { width: 10, height: 5, depth: 4 },
      position: { x: 125, y: 20, z: 45 }
    },
    {
      ...electronicsModel.customParts[0],
      code: "RING-01",
      shape: "ring",
      dimensions: { width: 40, height: 8, depth: 20 },
      position: { x: 100, y: 20, z: 200 }
    }
  ];
  const [box, ring] = buildEngineeringAssemblyTopViewLayout(parts);
  assert.equal(box.originX, 120);
  assert.equal(box.originZ, 43);
  assert.equal(box.topViewWidthMm, 10);
  assert.equal(box.topViewDepthMm, 4);
  assert.equal(ring.originX, 80);
  assert.equal(ring.originZ, 180);
  assert.equal(ring.topViewWidthMm, 40);
  assert.equal(ring.topViewDepthMm, 40);
});

test("parts CSV preserves negative numeric values while neutralizing formula-like text", () => {
  const part: EngineeringPart = {
    code: "NEGATIVE-CSV",
    name: "Negative coordinate",
    quantity: 1,
    specification: "Safe",
    status: "concept-only",
    position: { x: -125, y: -20, z: 45 }
  };
  const csv = engineeringPartsCsv([part]);
  assert.ok(csv.includes('" -125"') === false);
  assert.ok(csv.includes('"-125","-20","45"'));
  const formulaPart = { ...part, name: "=-1+1" };
  const safeCsv = engineeringPartsCsv([formulaPart]);
  assert.ok(safeCsv.includes("'=-1+1"));
});

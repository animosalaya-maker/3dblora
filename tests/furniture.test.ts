import test from "node:test";
import assert from "node:assert/strict";
import { defaultCabinet } from "../lib/furniture";
import { buildCabinetCutList, buildCabinetCutListDetailed, buildCabinetMaterialsList, cutListCsv, materialsListCsv } from "../lib/cutlist";
import { buildCabinetDxf } from "../lib/dxf";
import { applyCadCommand, cadCommandSchema } from "../lib/cad-commands";
import { calculateMechanicalHolePattern, engineeringProjectModelSchema } from "../lib/engineering";
import { buildEngineeringPartsList, buildEngineeringAssemblySummary, engineeringPartsCsv, engineeringAssemblyCsv, engineeringAssemblyPartsCsv } from "../lib/engineering-parts";
import { buildEngineeringDxf } from "../lib/engineering-dxf";
import { buildEngineeringPdf } from "../lib/engineering-pdf";

test("default cabinet dimensions stay within engineering limits", () => {
  assert.equal(defaultCabinet.width, 2400);
  assert.equal(cadCommandSchema.safeParse({ type: "set_dimensions", width: 2400 }).success, true);
});

test("cut list creates expected core panels and shelf quantity", () => {
  const parts = buildCabinetCutList(defaultCabinet);
  assert.equal(parts.find((part) => part.part === "Side panel")?.quantity, 2);
  assert.equal(parts.filter((part) => part.part === "Overlay door").reduce((sum, part) => sum + part.quantity, 0), 4);
  assert.equal(parts.find((part) => part.part === "Shelf")?.quantity, 3);
});

test("cut list rejects unsafe or out-of-range dimensions", () => {
  assert.throws(() => buildCabinetCutList({ ...defaultCabinet, width: 100 }));
  assert.throws(() => buildCabinetCutList({ ...defaultCabinet, doors: 0 }));
});

test("CSV export includes UTF-8 BOM and quoted headings", () => {
  const csv = cutListCsv(buildCabinetCutList(defaultCabinet));
  assert.ok(csv.startsWith("\uFEFF"));
  assert.ok(csv.includes('"Length (mm)"'));
});

test("DXF export declares millimeter units and all required layers", () => {
  const dxf = buildCabinetDxf(defaultCabinet);
  assert.ok(dxf.includes("$INSUNITS"));
  assert.ok(dxf.includes("OUTLINE"));
  assert.ok(dxf.includes("ANNOTATION"));
  assert.ok(dxf.includes(String(defaultCabinet.width) + " mm"));
  assert.ok(dxf.includes(String(defaultCabinet.height) + " mm"));
  assert.ok(dxf.includes(String(defaultCabinet.depth) + " mm"));
  assert.ok(dxf.includes("INDIVIDUAL PART DETAILS"));
  assert.ok(dxf.includes("SIDE PANEL x2"));
  assert.ok(dxf.includes("THK: " + defaultCabinet.thickness + " mm"));
  assert.ok(dxf.endsWith("0\r\nEOF\r\n"));
});

test("CAD commands return validated immutable model updates", () => {
  const updated = applyCadCommand(defaultCabinet, { type: "set_dimensions", width: 2600 });
  assert.equal(updated.width, 2600);
  assert.equal(defaultCabinet.width, 2400);
  assert.throws(() => applyCadCommand(defaultCabinet, { type: "set_dimensions" }));
});

test("cut list applies explicit carcass and overlay-door assumptions", () => {
  const result = buildCabinetCutListDetailed(defaultCabinet);
  const back = result.parts.find((part) => part.part === "Back panel");
  const door = result.parts.find((part) => part.part === "Overlay door");
  const shelf = result.parts.find((part) => part.part === "Shelf");
  assert.equal(back?.thicknessMm, 6);
  assert.equal(back?.lengthMm, defaultCabinet.height - 2 * defaultCabinet.thickness);
  assert.equal(back?.widthMm, defaultCabinet.width - 2 * defaultCabinet.thickness);
  const doors = result.parts.filter((part) => part.part === "Overlay door");
  assert.equal(door?.lengthMm, defaultCabinet.height - 6);
  assert.deepEqual(doors.map((part) => [part.widthMm, part.quantity]), [[597, 1], [596, 3]]);
  assert.equal(doors.reduce((sum, part) => sum + part.widthMm * part.quantity, 0), defaultCabinet.width - 3 * (defaultCabinet.doors + 1));
  assert.equal(shelf?.widthMm, defaultCabinet.depth - 6);
  assert.ok(result.assumptions.length >= 3);
  assert.ok(result.warnings.some((warning) => warning.includes("hinge")));
});

test("engineering project schemas validate wheelchair, electronics and mechanical dimensions", () => {
  for (const kind of ["wheelchair", "electronics", "mechanical"] as const) {
    const parsed = engineeringProjectModelSchema.safeParse({
      schemaVersion: 1, domain: "engineering", kind, units: "mm",
      dimensions: { width: 650, height: 950, depth: 1050 }, notes: ""
    });
    assert.equal(parsed.success, true);
  }
  assert.equal(engineeringProjectModelSchema.safeParse({
    schemaVersion: 1, domain: "engineering", kind: "wheelchair", units: "mm",
    dimensions: { width: -1, height: 950, depth: 1050 }, notes: ""
  }).success, false);
});


test("engineering discipline parameters are validated independently", () => {
  const base = { schemaVersion: 1 as const, domain: "engineering" as const, units: "mm" as const, dimensions: { width: 650, height: 950, depth: 1050 }, notes: "" };
  assert.equal(engineeringProjectModelSchema.safeParse({ ...base, kind: "wheelchair", parameters: { wheelDiameter: 600, seatWidth: 450, casterDiameter: 125 } }).success, true);
  assert.equal(engineeringProjectModelSchema.safeParse({ ...base, kind: "electronics", parameters: { boardThickness: 1.6, pcbLayers: 4, connectorCount: 6 } }).success, true);
  assert.equal(engineeringProjectModelSchema.safeParse({ ...base, kind: "mechanical", parameters: { shaftDiameter: 24, flangeDiameter: 90 } }).success, true);
  assert.equal(engineeringProjectModelSchema.safeParse({ ...base, kind: "electronics", parameters: { pcbLayers: 64 } }).success, false);
  assert.equal(engineeringProjectModelSchema.safeParse({ ...base, kind: "electronics", parameters: { wheelDiameter: 600 } }).success, false);
  assert.equal(engineeringProjectModelSchema.safeParse({ ...base, kind: "wheelchair", parameters: { boardThickness: 2 } }).success, false);
  assert.equal(engineeringProjectModelSchema.safeParse({ ...base, kind: "mechanical", parameters: { seatWidth: 450 } }).success, false);
});


test("engineering parts lists stay separate by discipline and export valid CSV", () => {
  const base = { schemaVersion: 1 as const, domain: "engineering" as const, units: "mm" as const, dimensions: { width: 650, height: 950, depth: 1050 }, notes: "" };
  const wheelchair = engineeringProjectModelSchema.parse({ ...base, kind: "wheelchair", parameters: { wheelDiameter: 600, seatWidth: 450, casterDiameter: 125 } });
  const electronics = engineeringProjectModelSchema.parse({ ...base, kind: "electronics", parameters: { boardThickness: 1.6, pcbLayers: 4, connectorCount: 6 } });
  const mechanical = engineeringProjectModelSchema.parse({ ...base, kind: "mechanical", parameters: { shaftDiameter: 24, flangeDiameter: 90, boltHoleCount: 4 } });
  const wheelchairParts = buildEngineeringPartsList(wheelchair);
  const electronicsParts = buildEngineeringPartsList(electronics);
  const mechanicalParts = buildEngineeringPartsList(mechanical);
  assert.ok(wheelchairParts.some(part => part.code === "WC-BRAKE"));
  assert.ok(!wheelchairParts.some(part => part.code.startsWith("PCB-")));
  assert.ok(electronicsParts.every(part => part.code.startsWith("PCB-")));
  assert.ok(mechanicalParts.every(part => part.code.startsWith("MECH-")));
  assert.equal(wheelchairParts.find(part => part.code === "WC-REAR-WHEEL")?.quantity, 2);
  assert.ok(wheelchairParts.find(part => part.code === "WC-CASTER")?.specification.includes("125 mm"));
  assert.equal(electronicsParts.find(part => part.code === "PCB-CONN")?.quantity, 6);
  assert.equal(mechanicalParts.find(part => part.code === "MECH-FASTENER")?.quantity, "غير محدد");
  assert.ok(mechanicalParts.find(part => part.code === "MECH-FLANGE")?.specification.includes("ثقوب التثبيت: 4"));
  assert.equal(mechanicalParts.find(part => part.code === "MECH-HOLE")?.quantity, 4);
  const unspecifiedPcb = engineeringProjectModelSchema.parse({ ...base, kind: "electronics", parameters: { boardThickness: 1.6, pcbLayers: 4 } });
  assert.equal(buildEngineeringPartsList(unspecifiedPcb).find(part => part.code === "PCB-CONN")?.quantity, "غير محدد");
  const csv = engineeringPartsCsv(electronicsParts);
  assert.ok(csv.startsWith("\uFEFF"));
  assert.ok(csv.includes('"PCB-BASE"'));
  assert.ok(csv.includes('"concept-only"'));
});


test("mechanical hole pattern estimates are shared and consistent", () => {
  const pattern = calculateMechanicalHolePattern(20, 80);
  assert.equal(Number(pattern.pitchCircleDiameter.toFixed(1)), 57.6);
  assert.equal(pattern.holeDiameter, 4);
});

test("engineering DXF export contains millimeter units, layers and discipline geometry", () => {
  const base = { schemaVersion: 1 as const, domain: "engineering" as const, units: "mm" as const, dimensions: { width: 120, height: 80, depth: 60 }, notes: "" };
  const pcb = engineeringProjectModelSchema.parse({ ...base, kind: "electronics", parameters: { boardThickness: 1.6, pcbLayers: 4, connectorCount: 6 } });
  const shaft = engineeringProjectModelSchema.parse({ ...base, kind: "mechanical", parameters: { shaftDiameter: 20, flangeDiameter: 80, boltHoleCount: 6 } });
  const wheelchair = engineeringProjectModelSchema.parse({ ...base, kind: "wheelchair", parameters: { wheelDiameter: 600, seatWidth: 450, casterDiameter: 125 } });
  const pcbDxf = buildEngineeringDxf(pcb);
  assert.ok(pcbDxf.includes("$INSUNITS"));
  assert.ok(pcbDxf.includes("COMPONENTS"));
  assert.ok(pcbDxf.includes("PCB 120 x 60 mm"));
  assert.ok(pcbDxf.endsWith("0\r\nEOF\r\n"));
  assert.ok(buildEngineeringDxf(shaft).includes("SHAFT DIA: 20 mm"));
  assert.ok(buildEngineeringDxf(shaft).includes("LENGTH: 80 mm"));
  assert.ok(buildEngineeringDxf(pcb).includes("PCB SIDE PROFILE"));
  assert.ok(buildEngineeringDxf(wheelchair).includes("REAR WHEEL DIA: 600 mm"));
  assert.ok(buildEngineeringDxf(wheelchair).includes("CASTER DIA: 125 mm"));
  assert.ok(buildEngineeringDxf(pcb).includes("CONNECTORS: 6"));
  assert.ok(buildEngineeringDxf(shaft).includes("BOLT HOLES: 6"));
  assert.ok(buildEngineeringDxf(shaft).includes("HOLE PCD: 57.6 mm"));
  assert.ok(buildEngineeringDxf(shaft).includes("HOLE DIA: 4.0 mm"));
  assert.ok(buildEngineeringDxf(shaft).includes("PCD DIMENSION: 57.6 mm"));
  assert.ok(buildEngineeringDxf(shaft).includes("HOLE DIA: 4.0 mm"));
  assert.equal((buildEngineeringDxf(shaft).match(/CIRCLE/g) ?? []).length, 9);
  assert.ok(buildEngineeringDxf(pcb).includes("CONNECTORS: 6"));
  assert.ok(buildEngineeringDxf(wheelchair).includes("FRONT CASTER"));
  assert.equal(engineeringProjectModelSchema.safeParse({ ...base, kind: "wheelchair", parameters: { connectorCount: 3 } }).success, false);
});


test("project materials takeoff lists panels and estimated hardware quantities", () => {
  const items = buildCabinetMaterialsList(defaultCabinet);
  assert.equal(items.find((item) => item.code === "PANEL-01")?.quantity, 2);
  assert.equal(items.find((item) => item.code === "HW-HINGE")?.quantity, 16);
  assert.equal(items.find((item) => item.code === "HW-HANDLE")?.quantity, 4);
  assert.equal(items.find((item) => item.code === "HW-SHELF-PIN")?.quantity, 12);
  assert.equal(items.find((item) => item.code === "HW-SCREW-HINGE")?.quantity, 64);
  assert.equal(items.find((item) => item.code === "HW-SCREW-SHELF")?.quantity, 12);
  assert.equal(items.find((item) => item.code === "HW-HINGE")?.basis, "estimated");
  assert.ok(items.find((item) => item.code === "HW-HINGE")?.specification.includes("وزن/عرض الباب"));
  assert.ok(items.find((item) => item.code === "HW-SHELF-PIN")?.specification.includes("الحمولة"));
  assert.ok(items.find((item) => item.code === "HW-SCREW-HINGE")?.specification.includes("طول"));
  assert.ok(buildCabinetCutListDetailed(defaultCabinet).warnings.some(warning => warning.includes("door mass/width")));
  const csv = materialsListCsv(items);
  assert.ok(csv.startsWith("\uFEFF"));
  assert.ok(csv.includes('"HW-SCREW-HINGE"'));
  assert.ok(csv.includes('"Quantity"'));
});


test("engineering PDF export creates a valid PDF document for each discipline", async () => {
  const base = { schemaVersion: 1 as const, domain: "engineering" as const, units: "mm" as const, dimensions: { width: 120, height: 80, depth: 60 }, notes: "" };
  const models = [
    engineeringProjectModelSchema.parse({ ...base, kind: "wheelchair", parameters: { wheelDiameter: 600, seatWidth: 450, casterDiameter: 125 } }),
    engineeringProjectModelSchema.parse({ ...base, kind: "electronics", parameters: { boardThickness: 1.6, pcbLayers: 4, connectorCount: 6 } }),
    engineeringProjectModelSchema.parse({ ...base, kind: "mechanical", parameters: { shaftDiameter: 20, flangeDiameter: 80, boltHoleCount: 6 } })
  ];
  for (const model of models) {
    const bytes = await buildEngineeringPdf(model, "BELORA test project");
    assert.equal(Buffer.from(bytes).subarray(0, 5).toString("ascii"), "%PDF-");
    assert.ok(bytes.byteLength > 1000);
  }
});


test("engineering PDF paginates long parts lists without dropping components", async () => {
  const { PDFDocument } = await import("pdf-lib");
  const base = { schemaVersion: 1 as const, domain: "engineering" as const, kind: "mechanical" as const, units: "mm" as const, dimensions: { width: 120, height: 80, depth: 60 }, notes: "", parameters: { shaftDiameter: 20, flangeDiameter: 80 } };
  const customParts = Array.from({ length: 40 }, (_, index) => ({
    code: "USER-" + String(index + 1).padStart(3, "0"),
    name: "Custom component " + (index + 1),
    quantity: index + 1,
    shape: "box" as const,
    dimensions: { width: 20, height: 10, depth: 8 },
    specification: "Concept component"
  }));
  const model = engineeringProjectModelSchema.parse({ ...base, customParts });
  const bytes = await buildEngineeringPdf(model, "Long parts list");
  const document = await PDFDocument.load(bytes);
  assert.equal(document.getPageCount(), 3);
});

test("engineering assembly summaries preserve discipline and flag unknown component quantities", () => {
  const base = { schemaVersion: 1 as const, domain: "engineering" as const, units: "mm" as const, dimensions: { width: 650, height: 950, depth: 1050 }, notes: "" };
  const wheelchair = engineeringProjectModelSchema.parse({ ...base, kind: "wheelchair", parameters: { wheelDiameter: 600 } });
  const electronics = engineeringProjectModelSchema.parse({ ...base, kind: "electronics", parameters: { boardThickness: 1.6, pcbLayers: 4 } });
  const mechanical = engineeringProjectModelSchema.parse({ ...base, kind: "mechanical", parameters: { shaftDiameter: 24, flangeDiameter: 90, boltHoleCount: 4 } });
  const wcAssembly = buildEngineeringAssemblySummary(wheelchair);
  const pcbAssembly = buildEngineeringAssemblySummary(electronics);
  const mechAssembly = buildEngineeringAssemblySummary(mechanical);
  assert.equal(wcAssembly.discipline, "wheelchair");
  assert.equal(pcbAssembly.code, "ASM-PCB-001");
  assert.equal(mechAssembly.discipline, "mechanical");
  assert.equal(wcAssembly.componentTypes, buildEngineeringPartsList(wheelchair).length);
  assert.equal(pcbAssembly.unspecifiedComponentTypes, 1);
  assert.equal(mechAssembly.unspecifiedComponentTypes, 1);
  assert.equal(pcbAssembly.status, "concept-only");
  const assemblyCsv = engineeringAssemblyCsv(pcbAssembly);
  assert.ok(assemblyCsv.startsWith("\uFEFF"));
  assert.ok(assemblyCsv.includes('"ASM-PCB-001"'));
  assert.ok(assemblyCsv.includes('"electronics"'));
  assert.ok(assemblyCsv.includes('"1"'));
});

test("engineering CSV exports neutralize spreadsheet formulas in text cells", () => {
  const model = engineeringProjectModelSchema.parse({
    schemaVersion: 1, domain: "engineering", kind: "electronics", units: "mm",
    dimensions: { width: 100, height: 10, depth: 80 }, notes: ""
  });
  const parts = buildEngineeringPartsList(model);
  parts[0] = { ...parts[0], name: "=HYPERLINK(\"https://example.invalid\",\"open\")" };
  const partsCsv = engineeringPartsCsv(parts);
  assert.ok(partsCsv.includes('"\'=HYPERLINK(""https://example.invalid"",""open"")"'));
  parts[1] = { ...parts[1], name: "\t=1+1" };
  parts[2] = { ...parts[2], name: " +SUM(A1:A2)" };
  parts[3] = { ...parts[3], name: "-1+2" };
  const guardedPartsCsv = engineeringPartsCsv(parts);
  assert.ok(guardedPartsCsv.includes("\"'\t=1+1\""));
  assert.ok(guardedPartsCsv.includes("\"' +SUM(A1:A2)\""));
  assert.ok(guardedPartsCsv.includes("\"'-1+2\""));
  const assemblyCsv = engineeringAssemblyCsv({
    code: "ASM-TEST", name: "@SUM(A1:A2)", discipline: "electronics",
    componentTypes: 1, knownUnitCount: 1, unspecifiedComponentTypes: 0,
    customPartUnits: 0,
    customPartVolumeMm3: 0,
    status: "concept-only"
  });
  assert.ok(assemblyCsv.includes('"\'@SUM(A1:A2)"'));
});

test("engineering assembly CSV escapes commas and embedded quotes", () => {
  const csv = engineeringAssemblyCsv({
    code: "ASM-TEST-001",
    name: 'Module, "A"',
    discipline: "electronics",
    componentTypes: 2,
    knownUnitCount: 3,
    unspecifiedComponentTypes: 0,
    customPartUnits: 0,
    customPartVolumeMm3: 0,
    status: "concept-only"
  });
  assert.ok(csv.includes('"Module, ""A"""'));
  assert.ok(csv.includes("\r\n"));
  assert.ok(csv.endsWith('"concept-only"'));
});


test("engineering CSV formula protection covers codes and specifications in both exports", () => {
  const base = { schemaVersion: 1 as const, domain: "engineering" as const, units: "mm" as const, dimensions: { width: 100, height: 10, depth: 80 }, notes: "" };
  const model = engineeringProjectModelSchema.parse({ ...base, kind: "mechanical", parameters: { shaftDiameter: 20, flangeDiameter: 80 } });
  const parts = buildEngineeringPartsList(model);
  parts[0] = { ...parts[0], code: "=1+1", specification: "\u00a0@SUM(A1:A2)" };
  const partsCsv = engineeringPartsCsv(parts);
  assert.ok(partsCsv.includes('"\'=1+1"'));
  assert.ok(partsCsv.includes('"\'\u00a0@SUM(A1:A2)"'));

  const assemblyCsv = engineeringAssemblyCsv({
    code: "+CMD", name: "\t=HYPERLINK(\"https://example.invalid\")", discipline: "mechanical",
    componentTypes: 1, knownUnitCount: 1, unspecifiedComponentTypes: 0,
    customPartUnits: 0,
    customPartVolumeMm3: 0,
    status: "concept-only"
  });
  assert.ok(assemblyCsv.includes('"\'+CMD"'));
  assert.ok(assemblyCsv.includes('"\'\t=HYPERLINK(""https://example.invalid"")"'));
});


test("mechanical viewport bolt-hole positions follow the configured count", async () => {
  const { getBoltHoleAngles } = await import("../lib/engineering");
  assert.equal(getBoltHoleAngles(4).length, 4);
  assert.equal(getBoltHoleAngles(6).length, 6);
  assert.equal(getBoltHoleAngles(0).length, 0);
  assert.equal(getBoltHoleAngles(100).length, 64);
  assert.equal(getBoltHoleAngles(Number.NaN).length, 0);
  assert.ok(Math.abs(getBoltHoleAngles(4)[1] - Math.PI / 2) < 1e-12);
});


test("custom engineering parts are validated, persisted in the model, and included in every discipline BOM", () => {
  const base = { schemaVersion: 1 as const, domain: "engineering" as const, units: "mm" as const, dimensions: { width: 120, height: 80, depth: 60 }, notes: "", customParts: [{ code: "USER-001", name: "Bearing bracket", quantity: 3, shape: "box" as const, dimensions: { width: 20, height: 10, depth: 8 }, specification: "Aluminium · 4 mm" }] };
  for (const kind of ["mechanical", "wheelchair", "electronics"] as const) {
    const parameters = kind === "mechanical" ? { shaftDiameter: 20, flangeDiameter: 80, boltHoleCount: 4 }
      : kind === "wheelchair" ? { wheelDiameter: 600, seatWidth: 450, casterDiameter: 100 }
      : { boardThickness: 1.6, pcbLayers: 4, connectorCount: 6 };
    const model = engineeringProjectModelSchema.parse({ ...base, kind, parameters });
    const parts = buildEngineeringPartsList(model);
    assert.equal(parts.find(part => part.code === "USER-001")?.quantity, 3);
    assert.equal(parts.find(part => part.code === "USER-001")?.specification, "Aluminium · 4 mm");
    const assembly = buildEngineeringAssemblySummary(model);
    assert.equal(assembly.componentTypes, parts.length);
    assert.ok(assembly.knownUnitCount >= 3);
    assert.equal(assembly.customPartUnits, 3);
    assert.equal(assembly.customPartVolumeMm3, 20 * 10 * 8 * 3);
    const csv = engineeringPartsCsv(parts);
    assert.ok(csv.includes('"USER-001"'));
    assert.ok(csv.includes('"Bearing bracket"'));
    assert.ok(csv.includes('"box","20","10","8"'));
    assert.ok(engineeringAssemblyCsv(assembly).includes(String(parts.length)));
  }
  assert.equal(engineeringProjectModelSchema.safeParse({ ...base, kind: "mechanical", parameters: {}, customParts: [{ code: "bad code!", name: "Invalid", quantity: 1, specification: "" }] }).success, false);
  assert.equal(engineeringProjectModelSchema.safeParse({ ...base, kind: "mechanical", parameters: {}, customParts: [{ code: "USER-001", name: "", quantity: 1, specification: "" }] }).success, false);
});

test("mechanical flange validation prevents mounting holes from colliding with the shaft or leaving the flange", () => {
  const base = { schemaVersion: 1 as const, domain: "engineering" as const, units: "mm" as const, dimensions: { width: 120, height: 80, depth: 60 }, notes: "" };
  const valid = engineeringProjectModelSchema.safeParse({ ...base, kind: "mechanical", parameters: { shaftDiameter: 24, flangeDiameter: 90, boltHoleCount: 6 } });
  assert.equal(valid.success, true);
  const invalid = engineeringProjectModelSchema.safeParse({ ...base, kind: "mechanical", parameters: { shaftDiameter: 80, flangeDiameter: 90, boltHoleCount: 6 } });
  assert.equal(invalid.success, false);
  assert.ok(!invalid.success && invalid.error.issues.some(issue => issue.path.join(".") === "parameters.flangeDiameter"));
  const pattern = calculateMechanicalHolePattern(24, 90);
  assert.ok(pattern.pitchCircleRadius + pattern.holeDiameter / 2 < 90 / 2);
  assert.ok(pattern.pitchCircleRadius - pattern.holeDiameter / 2 > 24 / 2);
});

test("custom parametric parts validate shape dimensions and renderable geometry inputs", () => {
  const base = { schemaVersion: 1 as const, domain: "engineering" as const, kind: "mechanical" as const, units: "mm" as const, dimensions: { width: 120, height: 80, depth: 60 }, notes: "", parameters: { shaftDiameter: 24, flangeDiameter: 90 } };
  const valid = engineeringProjectModelSchema.safeParse({ ...base, customParts: [{ code: "USER-001", name: "Spacer", quantity: 2, shape: "cylinder", dimensions: { width: 30, height: 12, depth: 30 }, specification: "Steel" }] });
  assert.equal(valid.success, true);
  const invalidRing = engineeringProjectModelSchema.safeParse({ ...base, customParts: [{ code: "USER-002", name: "Ring", quantity: 1, shape: "ring", dimensions: { width: 20, height: 5, depth: 20 }, specification: "" }] });
  assert.equal(invalidRing.success, false);
  const validLargeSize = engineeringProjectModelSchema.safeParse({ ...base, customParts: [{ code: "USER-003", name: "Long panel", quantity: 1, shape: "box", dimensions: { width: 2500, height: 20, depth: 20 }, specification: "" }] });
  assert.equal(validLargeSize.success, true);
  const invalidSize = engineeringProjectModelSchema.safeParse({ ...base, customParts: [{ code: "USER-004", name: "Oversize", quantity: 1, shape: "box", dimensions: { width: 10001, height: 20, depth: 20 }, specification: "" }] });
  assert.equal(invalidSize.success, false);
});

test("engineering DXF includes parametric custom part drawings and dimensions", () => {
  const model = engineeringProjectModelSchema.parse({
    schemaVersion: 1, domain: "engineering", kind: "mechanical", units: "mm",
    dimensions: { width: 120, height: 80, depth: 60 },
    parameters: { shaftDiameter: 20, flangeDiameter: 80, boltHoleCount: 4 },
    customParts: [
      { code: "USER-001", name: "Spacer", quantity: 2, shape: "cylinder", dimensions: { width: 30, height: 12, depth: 30 }, specification: "Steel" },
      { code: "USER-002", name: "Washer", quantity: 4, shape: "ring", dimensions: { width: 40, height: 5, depth: 20 }, specification: "Steel 5mm" },
      { code: "USER-003", name: "Block", quantity: 1, shape: "box", dimensions: { width: 25, height: 15, depth: 10 }, specification: "Aluminium" }
    ]
  });
  const dxf = buildEngineeringDxf(model);
  assert.ok(dxf.includes("USER-001 Spacer x2"));
  assert.ok(dxf.includes("CYLINDER DIA: 30 mm | LENGTH: 12 mm"));
  assert.ok(dxf.includes("USER-002 Washer x4"));
  assert.ok(dxf.includes("RING OUTER DIA: 40 mm | INNER DIA: 20 mm"));
  assert.ok(dxf.includes("USER-003 Block x1"));
  assert.ok(dxf.includes("BOX: 25 x 15 x 10 mm"));
  assert.ok(dxf.includes("SPEC: Steel"));
});

test("engineering assembly component export includes each component and its assembly identity", () => {
  const model = engineeringProjectModelSchema.parse({
    schemaVersion: 1, domain: "engineering", kind: "mechanical", units: "mm",
    dimensions: { width: 120, height: 80, depth: 60 }, notes: "",
    parameters: { shaftDiameter: 20, flangeDiameter: 80, boltHoleCount: 4 },
    customParts: [{ code: "USER-009", name: 'Bearing, "A"', quantity: 2, shape: "ring", dimensions: { width: 40, height: 5, depth: 20 }, specification: "Steel" }]
  });
  const csv = engineeringAssemblyPartsCsv(model);
  assert.ok(csv.startsWith("\uFEFF"));
  assert.ok(csv.includes('"ASM-MECH-001"'));
  assert.ok(csv.includes('"USER-009"'));
  assert.ok(csv.includes('"Bearing, ""A"""'));
  assert.ok(csv.includes('"ring","40","5","20"'));
  assert.ok(csv.includes('"MECH-SHAFT"'));
  assert.equal(csv.split("\r\n").length, buildEngineeringPartsList(model).length + 1);
});

test("assembly component CSV neutralizes spreadsheet formulas in custom part fields", () => {
  const model = engineeringProjectModelSchema.parse({
    schemaVersion: 1, domain: "engineering", kind: "mechanical", units: "mm",
    dimensions: { width: 120, height: 80, depth: 60 }, notes: "",
    parameters: { shaftDiameter: 20, flangeDiameter: 80, boltHoleCount: 4 },
    customParts: [{ code: "USER-010", name: "=1+1", quantity: 1, shape: "box", dimensions: { width: 10, height: 10, depth: 10 }, specification: " +SUM(A1:A2)" }]
  });
  const csv = engineeringAssemblyPartsCsv(model);
  assert.ok(csv.includes('"\'=1+1"'));
  assert.ok(csv.includes('"\'+SUM(A1:A2)"'));
});


test("engineering assembly rejects duplicate custom component codes", () => {
  const base = {
    schemaVersion: 1 as const, domain: "engineering" as const, kind: "mechanical" as const, units: "mm" as const,
    dimensions: { width: 120, height: 80, depth: 60 }, notes: "",
    parameters: { shaftDiameter: 20, flangeDiameter: 80, boltHoleCount: 4 },
    customParts: [
      { code: "USER-001", name: "First spacer", quantity: 1, shape: "box" as const, dimensions: { width: 10, height: 10, depth: 10 }, specification: "" },
      { code: "USER-001", name: "Second spacer", quantity: 2, shape: "cylinder" as const, dimensions: { width: 12, height: 10, depth: 12 }, specification: "" }
    ]
  };
  const result = engineeringProjectModelSchema.safeParse(base);
  assert.equal(result.success, false);
  assert.ok(!result.success && result.error.issues.some(issue => issue.path.join(".") === "customParts.1.code"));
});

test("assistant can apply several validated commands in order", async () => {
  const { applyCadCommands, describeModelChanges } = await import("../lib/cad-commands");
  const updated = applyCadCommands(defaultCabinet, [
    { type: "set_dimensions", width: 3000 },
    { type: "set_doors", count: 6 },
    { type: "set_finish", finish: "walnut" }
  ]);
  assert.equal(updated.width, 3000);
  assert.equal(updated.doors, 6);
  assert.equal(updated.finish, "walnut");
  assert.equal(updated.height, defaultCabinet.height);
  assert.equal(updated.shelves, defaultCabinet.shelves);
  const changes = describeModelChanges(defaultCabinet, updated);
  assert.equal(changes.length, 3);
  assert.ok(changes.some((line) => line.includes("3000")));
  assert.ok(changes.some((line) => line.includes("جوز")));
  assert.deepEqual(describeModelChanges(defaultCabinet, defaultCabinet), []);
});

test("assistant multi-command apply rejects empty, oversized, and out-of-bounds batches", async () => {
  const { applyCadCommands } = await import("../lib/cad-commands");
  assert.throws(() => applyCadCommands(defaultCabinet, []));
  assert.throws(() => applyCadCommands(defaultCabinet, Array.from({ length: 7 }, () => ({ type: "reset" as const }))));
  assert.throws(() => applyCadCommands(defaultCabinet, [{ type: "set_dimensions", width: 9000 }]));
});

test("assistant maps Gemini failures to safe messages without leaking key details", async () => {
  const { mapGeminiFailure } = await import("../lib/assistant-errors");
  const secret = "AIzaTEST-SECRET-should-not-leak";
  const make = (httpStatus: number, status: string, reason?: string) => new Response(JSON.stringify({
    error: { code: httpStatus, status, message: "API key not valid: " + secret, details: reason ? [{ reason }] : [] }
  }), { status: httpStatus });
  const badKey = await mapGeminiFailure(make(400, "INVALID_ARGUMENT", "API_KEY_INVALID"));
  assert.equal(badKey.kind, "config");
  const denied = await mapGeminiFailure(make(403, "PERMISSION_DENIED"));
  assert.equal(denied.kind, "config");
  const quota = await mapGeminiFailure(make(429, "RESOURCE_EXHAUSTED"));
  assert.equal(quota.kind, "quota");
  const model = await mapGeminiFailure(make(404, "NOT_FOUND"));
  assert.equal(model.kind, "config");
  const busy = await mapGeminiFailure(make(503, "UNAVAILABLE"));
  assert.equal(busy.kind, "busy");
  const other = await mapGeminiFailure(new Response("not json", { status: 500 }));
  assert.equal(other.kind, "upstream");
  for (const result of [badKey, denied, quota, model, busy, other]) {
    assert.ok(!result.error.includes(secret));
    assert.ok(!result.error.includes("AIza"));
  }
});


test("custom engineering part codes cannot collide with standard parts in the same discipline", () => {
  const base = { schemaVersion: 1 as const, domain: "engineering" as const, units: "mm" as const, dimensions: { width: 120, height: 80, depth: 60 }, notes: "" };
  const cases = [
    { kind: "wheelchair" as const, parameters: { wheelDiameter: 600 }, code: "WC-REAR-WHEEL" },
    { kind: "electronics" as const, parameters: { boardThickness: 1.6, pcbLayers: 4 }, code: "PCB-BASE" },
    { kind: "mechanical" as const, parameters: { shaftDiameter: 20, flangeDiameter: 80 }, code: "MECH-SHAFT" }
  ];
  for (const item of cases) {
    const duplicate = engineeringProjectModelSchema.safeParse({
      ...base, kind: item.kind, parameters: item.parameters,
      customParts: [{ code: item.code, name: "Duplicate component", quantity: 1, shape: "box", dimensions: { width: 10, height: 10, depth: 10 }, specification: "" }]
    });
    assert.equal(duplicate.success, false, item.kind + " must reject a reserved component code");
    assert.ok(!duplicate.success && duplicate.error.issues.some(issue => issue.path.join(".") === "customParts.0.code"));
    const distinct = engineeringProjectModelSchema.safeParse({
      ...base, kind: item.kind, parameters: item.parameters,
      customParts: [{ code: "USER-900", name: "Custom component", quantity: 1, shape: "box", dimensions: { width: 10, height: 10, depth: 10 }, specification: "" }]
    });
    assert.equal(distinct.success, true, item.kind + " must allow a distinct custom code");
  }
});


test("custom component editor exposes the full 10000 mm limit on every editable axis", async () => {
  const { readFile } = await import("node:fs/promises");
  const source = await readFile(new URL("../app/engineering/workspace/page.tsx", import.meta.url), "utf8");
  for (const label of ["عرض المكوّن", "ارتفاع المكوّن", "عمق المكوّن"]) {
    const input = source.match(new RegExp('aria-label="' + label + '" type="number" min="1" max="(\\d+)"'));
    assert.ok(input, `Missing editable dimension input: ${label}`);
    assert.equal(input[1], "10000", `${label} must allow dimensions up to 10000 mm`);
  }
});


test("cabinet back, shelves, and carcass panels use consistent thickness and clear dimensions", () => {
  const result = buildCabinetCutListDetailed(defaultCabinet);
  const find = (name: string) => result.parts.find(part => part.part === name);
  const side = find("Side panel");
  const top = find("Top panel");
  const bottom = find("Bottom panel");
  const back = find("Back panel");
  const shelf = find("Shelf");
  const doorParts = result.parts.filter(part => part.part === "Overlay door");

  assert.deepEqual([side?.lengthMm, side?.widthMm, side?.thicknessMm], [defaultCabinet.height, defaultCabinet.depth, defaultCabinet.thickness]);
  assert.deepEqual([top?.lengthMm, top?.widthMm, top?.thicknessMm], [defaultCabinet.width - 2 * defaultCabinet.thickness, defaultCabinet.depth, defaultCabinet.thickness]);
  assert.deepEqual([bottom?.lengthMm, bottom?.widthMm, bottom?.thicknessMm], [defaultCabinet.width - 2 * defaultCabinet.thickness, defaultCabinet.depth, defaultCabinet.thickness]);
  assert.deepEqual([back?.lengthMm, back?.widthMm, back?.thicknessMm], [defaultCabinet.height - 2 * defaultCabinet.thickness, defaultCabinet.width - 2 * defaultCabinet.thickness, 6]);
  assert.deepEqual([shelf?.lengthMm, shelf?.widthMm, shelf?.thicknessMm], [defaultCabinet.width - 2 * defaultCabinet.thickness, defaultCabinet.depth - 6, defaultCabinet.thickness]);
  assert.ok(doorParts.every(part => part.thicknessMm === defaultCabinet.thickness));
});

test("changing carcass board thickness changes clear spans but keeps the specified 6 mm back board", () => {
  const thicker = { ...defaultCabinet, thickness: 25 };
  const result = buildCabinetCutListDetailed(thicker);
  const back = result.parts.find(part => part.part === "Back panel");
  const shelf = result.parts.find(part => part.part === "Shelf");
  const top = result.parts.find(part => part.part === "Top panel");

  assert.equal(top?.lengthMm, thicker.width - 50);
  assert.equal(back?.lengthMm, thicker.height - 50);
  assert.equal(back?.widthMm, thicker.width - 50);
  assert.equal(back?.thicknessMm, 6);
  assert.equal(shelf?.lengthMm, thicker.width - 50);
  assert.equal(shelf?.widthMm, thicker.depth - 6);
  assert.equal(shelf?.thicknessMm, 25);
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { cadTextCorners, cadTextFrame, cadTextPoints, plainDxfMText, plainDxfText, sanitizeCadText } from "../lib/cad-text";
import { parseCadDrawingImport, parseCadDxfImport } from "../lib/cad-drawing-import";
import { buildCadDrawingDxf, buildCadDrawingSvg } from "../lib/cad-drawing-export";
import { findCadShapeAtPoint, findCadSnapPoint, getCadShapeMetrics, rotateCadSelection, updateCadShapeProperty, type CadEditableShape } from "../lib/cad-drawing-geometry";
import { CadModifyError, mirrorCadSelection, offsetCadShape, trimCadShape } from "../lib/cad-drawing-modify";
import { parseCadCommand } from "../lib/cad-command-line";
import { engineeringProjectModelSchema } from "../lib/engineering";

const near = (actual: number, expected: number, tolerance = 1e-6) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} should be close to ${expected}`);

const textShape = (text: string, anchor = { x: 100, y: 200 }, height = 20, rotation = 0, id = 1): CadEditableShape =>
  ({ id, type: "text", points: cadTextPoints(anchor, height, rotation), layer: "Notes", text });

test("text frame round-trips height and rotation", () => {
  for (const rotation of [0, 30, 90, -45, 180]) {
    const frame = cadTextFrame(cadTextPoints({ x: 5, y: 7 }, 12, rotation));
    near(frame.height, 12);
    near(((frame.rotation - rotation) % 360 + 540) % 360 - 180, 0);
  }
  // Unrotated text grows upwards on screen (negative Y).
  assert.deepEqual(cadTextPoints({ x: 0, y: 0 }, 10, 0)[1], { x: 0, y: -10 });
});

test("text sanitising removes control characters and caps length", () => {
  assert.equal(sanitizeCadText("  مرحبا\u0007 world \r\nline 2 "), "مرحبا world \nline 2");
  assert.equal(sanitizeCadText("   "), null);
  assert.equal(sanitizeCadText(42), null);
  assert.equal(sanitizeCadText("x".repeat(900))?.length, 500);
});

test("DXF text codes are decoded", () => {
  assert.equal(plainDxfText("%%c25 %%d90 %%p0.1 100%%%"), "Ø25 °90 ±0.1 100%");
  assert.equal(plainDxfText("\\U+0645\\U+0637\\U+0628\\U+062E"), "مطبخ");
  assert.equal(plainDxfMText("{\\fArial|b1;Kitchen}\\PWall \\C1;A\\~B"), "Kitchen\nWall A B");
});

test("DXF import reads TEXT, MTEXT and INSERT attributes as text shapes", () => {
  const nl = String.fromCharCode(10);
  const dxf = [
    "0","SECTION","2","BLOCKS",
    "0","BLOCK","2","Tag","10","0","20","0","0","TEXT","8","Notes","10","0","20","0","40","5","1","IN BLOCK","0","ENDBLK",
    "0","ENDSEC",
    "0","SECTION","2","ENTITIES",
    "0","TEXT","8","Notes","10","10","20","20","40","2.5","50","90","1","%%c40 hole",
    "0","MTEXT","8","Notes","10","0","20","100","40","10","71","1","3","First ","1","part\\PSecond",
    "0","INSERT","2","Tag","10","500","20","0","41","2","42","2","66","1",
    "0","ATTRIB","8","Notes","10","500","20","-30","40","4","1","Visible","70","0",
    "0","ATTRIB","8","Notes","10","500","20","-40","40","4","1","Hidden","70","1",
    "0","SEQEND",
    "0","ENDSEC","0","EOF",""
  ].join(nl);
  const parsed = parseCadDxfImport(dxf);
  assert.ok(parsed);
  const texts = parsed.shapes.filter(shape => shape.type === "text");
  assert.deepEqual(texts.map(shape => shape.text), ["Ø40 hole", "First part\nSecond", "IN BLOCK", "Visible"]);
  const rotated = cadTextFrame(texts[0].points);
  near(rotated.height, 2.5); near(rotated.rotation, 90);
  assert.deepEqual(texts[0].points[0], { x: 10, y: -20 });
  // MTEXT attached top-left at y=100: first baseline is one height below the insertion point.
  near(texts[1].points[0].y, -90);
  // Block text scaled ×2 by the INSERT.
  near(cadTextFrame(texts[2].points).height, 10);
  near(texts[2].points[0].x, 500);
  assert.equal(parsed.warnings?.some(warning => warning.includes("TEXT")), false);
});

test("text survives JSON import validation and is rejected when empty or malformed", () => {
  const base = { format: "BELORA-CAD", version: 1, layers: ["Notes"] };
  const ok = parseCadDrawingImport({ ...base, shapes: [{ id: 1, type: "text", layer: "Notes", text: "باب", points: [{ x: 0, y: 0 }, { x: 0, y: -20 }] }] });
  assert.equal(ok?.shapes[0].text, "باب");
  assert.equal(parseCadDrawingImport({ ...base, shapes: [{ id: 1, type: "text", layer: "Notes", text: "  ", points: [{ x: 0, y: 0 }, { x: 0, y: -20 }] }] }), null);
  assert.equal(parseCadDrawingImport({ ...base, shapes: [{ id: 1, type: "text", layer: "Notes", text: "a", points: [{ x: 0, y: 0 }, { x: 0, y: -2 }, { x: 1, y: 1 }] }] }), null);
});

test("DXF and SVG export round-trip text, including Arabic and multiple lines", () => {
  const shapes = [textShape("مطبخ 600"), textShape("Line 1\nLine 2", { x: 0, y: 0 }, 10, 30, 2)];
  const dxf = buildCadDrawingDxf(shapes);
  assert.ok(dxf.includes("\\U+0645\\U+0637\\U+0628\\U+062E 600"), "Arabic is escaped for DXF R2000");
  assert.ok(dxf.includes("MTEXT") && dxf.includes("Line 1\\PLine 2"));
  const parsed = parseCadDxfImport(dxf);
  assert.ok(parsed);
  assert.deepEqual(parsed.shapes.map(shape => shape.text), ["مطبخ 600", "Line 1\nLine 2"]);
  near(parsed.shapes[0].points[0].x, 100); near(parsed.shapes[0].points[0].y, 200);
  near(cadTextFrame(parsed.shapes[1].points).rotation, 30);
  near(parsed.shapes[1].points[0].x, 0); near(parsed.shapes[1].points[0].y, 0);

  const svg = buildCadDrawingSvg([textShape("A < B & C")]);
  assert.ok(svg.includes("A &lt; B &amp; C"));
  assert.ok(svg.includes('font-size="20"'));
});

test("text editing: hit test, snap, height edit, move, rotate, mirror stays readable", () => {
  const shape = textShape("ABCDE"); // width ≈ 5 × 0.6 × 20 = 60
  assert.equal(findCadShapeAtPoint([shape], { x: 130, y: 190 })?.id, 1);
  assert.equal(findCadShapeAtPoint([shape], { x: 300, y: 190 }, [], 2), null);
  assert.equal(findCadSnapPoint([shape], { x: 101, y: 201 }, 5)?.kind, "endpoint");
  near(getCadShapeMetrics(shape).height ?? 0, 20);

  const taller = updateCadShapeProperty(shape, "height", 50);
  near(cadTextFrame(taller.points).height, 50);
  assert.deepEqual(taller.points[0], shape.points[0]);
  const moved = updateCadShapeProperty(shape, "x", 0);
  assert.deepEqual(moved.points[0], { x: 0, y: 200 });

  const rotated = rotateCadSelection([shape], [1], 90)[0];
  near(cadTextFrame(rotated.points).height, 20);
  assert.equal(rotated.type, "text");

  const mirrored = mirrorCadSelection([shape], [1], "vertical", { keepOriginal: false, nextId: 9 }).shapes[0];
  const frame = cadTextFrame(mirrored.points);
  near(frame.rotation, 0); near(frame.height, 20);
  const corners = cadTextCorners(mirrored.points, "ABCDE");
  const original = cadTextCorners(shape.points, "ABCDE");
  near(Math.min(...corners.map(p => p.x)), Math.min(...original.map(p => p.x)), 1e-6);

  assert.throws(() => offsetCadShape(shape, 5, { x: 0, y: 0 }, 2), CadModifyError);
  assert.throws(() => trimCadShape(shape, [], { x: 110, y: 195 }, 2), CadModifyError);
});

test("command line accepts TEXT/DT/T and the project schema requires text only on text shapes", () => {
  for (const command of ["T", "text", "DT", "mt"]) assert.deepEqual(parseCadCommand(command, null), { kind: "tool", tool: "text" });
  const model = (shapes: unknown[]) => ({
    schemaVersion: 1, domain: "engineering", kind: "wheelchair", units: "mm", productName: "Text",
    dimensions: { width: 650, height: 950, depth: 1050 }, customParts: [], notes: "",
    cadDrawing: { layers: ["0"], shapes }
  });
  const point = [{ x: 0, y: 0 }, { x: 0, y: -10 }];
  assert.equal(engineeringProjectModelSchema.safeParse(model([{ id: 1, type: "text", layer: "0", text: "نص", points: point }])).success, true);
  assert.equal(engineeringProjectModelSchema.safeParse(model([{ id: 1, type: "text", layer: "0", points: point }])).success, false);
  assert.equal(engineeringProjectModelSchema.safeParse(model([{ id: 1, type: "line", layer: "0", text: "x", points: point }])).success, false);
  assert.equal(engineeringProjectModelSchema.safeParse(model([{ id: 1, type: "text", layer: "0", text: "a\u0007", points: point }])).success, false);
});

import test from "node:test";
import assert from "node:assert/strict";
import { parseCadDrawingImport } from "../lib/cad-drawing-import";

const validPayload = () => ({
  format: "BELORA-CAD",
  version: 1,
  layers: ["0", "Construction"],
  shapes: [{
    id: 1,
    type: "line",
    layer: "Construction",
    points: [{ x: 0, y: 0 }, { x: 100, y: 50 }]
  }]
});

test("CAD import accepts a valid drawing and normalizes its layer list", () => {
  const parsed = parseCadDrawingImport(validPayload());
  assert.ok(parsed);
  assert.equal(parsed.shapes.length, 1);
  assert.deepEqual(parsed.layers, ["0", "Construction"]);
});

test("CAD import rejects duplicate IDs, unsupported shapes, and unsafe coordinates", () => {
  const duplicate = validPayload();
  duplicate.shapes.push({ ...duplicate.shapes[0], id: 1 });
  assert.equal(parseCadDrawingImport(duplicate), null);

  const unsupported = validPayload();
  unsupported.shapes[0].type = "script";
  assert.equal(parseCadDrawingImport(unsupported), null);

  const unsafe = validPayload();
  unsafe.shapes[0].points[1].x = Number.POSITIVE_INFINITY;
  assert.equal(parseCadDrawingImport(unsafe), null);
});

test("CAD import enforces shape, point, and layer resource limits", () => {
  const tooManyLayers = validPayload();
  tooManyLayers.layers = Array.from({ length: 101 }, (_, index) => "L" + index);
  assert.equal(parseCadDrawingImport(tooManyLayers), null);

  const tooManyPoints = validPayload();
  tooManyPoints.shapes = Array.from({ length: 3 }, (_, shapeIndex) => ({ ...tooManyPoints.shapes[0], id: shapeIndex, points: Array.from({ length: 7000 }, (_, index) => ({ x: index, y: shapeIndex })) }));
  assert.equal(parseCadDrawingImport(tooManyPoints), null);

  const tooManyShapes = validPayload();
  tooManyShapes.shapes = Array.from({ length: 5001 }, (_, index) => ({
    id: index, type: "line", layer: "0", points: [{ x: 0, y: 0 }, { x: 1, y: 1 }]
  }));
  assert.equal(parseCadDrawingImport(tooManyShapes), null);
});

test("CAD import rejects malformed layer names and unsupported payloads", () => {
  assert.equal(parseCadDrawingImport({ format: "OTHER", version: 1, shapes: [] }), null);
  const badLayer = validPayload();
  badLayer.shapes[0].layer = "bad\nlayer";
  assert.equal(parseCadDrawingImport(badLayer), null);
});


test("DXF import round-trips BELORA line, circle, rectangle and polygon geometry", async () => {
  const { parseCadDxfImport } = await import("../lib/cad-drawing-import");
  const { buildCadDrawingDxf } = await import("../lib/cad-drawing-export");
  const shapes = [
    {id:1,type:"line" as const,layer:"0",points:[{x:10,y:20},{x:110,y:70}]},
    {id:2,type:"circle" as const,layer:"Parts",points:[{x:200,y:200},{x:225,y:200}]},
    {id:3,type:"rect" as const,layer:"0",points:[{x:300,y:250},{x:400,y:350}]},
    {id:4,type:"poly" as const,layer:"Parts",points:[{x:500,y:300},{x:550,y:300},{x:525,y:350}]}
  ];
  const parsed = parseCadDxfImport(buildCadDrawingDxf(shapes));
  assert.ok(parsed);
  assert.equal(parsed.shapes.length, 4);
  assert.equal(parsed.shapes[0].type, "line");
  assert.deepEqual(parsed.shapes[0].points, shapes[0].points);
  assert.equal(parsed.shapes[1].type, "circle");
  assert.equal(parsed.shapes[2].type, "poly");
  assert.equal(parsed.shapes[3].type, "poly");
  assert.deepEqual(parsed.layers, ["0", "Parts"]);
});

test("DXF import supports external ARC entities and rejects malformed or empty files", async () => {
  const { parseCadDxfImport } = await import("../lib/cad-drawing-import");
  const nl = String.fromCharCode(10);
  const arc = ["0","SECTION","2","ENTITIES","0","ARC","8","Construction","10","10","20","20","40","5","50","0","51","90","0","ENDSEC","0","EOF",""].join(nl);
  const parsed = parseCadDxfImport(arc);
  assert.ok(parsed);
  assert.equal(parsed.shapes[0].type, "arc");
  assert.equal(parsed.shapes[0].points.length, 33);
  assert.equal(parsed.shapes[0].points[0].x, 15);
  assert.equal(parsed.shapes[0].points[0].y, -20);
  assert.equal(parseCadDxfImport("not a DXF file"), null);
  assert.equal(parseCadDxfImport(["0","SECTION","2","ENTITIES","0","ENDSEC","0","EOF"].join(nl)), null);
});


test("DXF import reports unsupported entities instead of silently dropping them", async () => {
  const { parseCadDxfImport } = await import("../lib/cad-drawing-import");
  const nl = String.fromCharCode(10);
  const dxf = [
    "0","SECTION","2","ENTITIES",
    "0","LINE","10","0","20","0","11","10","21","10",
    "0","SPLINE","70","8","0","ENDSEC","0","EOF",""
  ].join(nl);
  const parsed = parseCadDxfImport(dxf);
  assert.ok(parsed);
  assert.equal(parsed.shapes.length, 1);
  assert.ok(parsed.warnings?.some(warning => warning.includes("SPLINE")));
});

test("DXF import expands LWPOLYLINE bulge segments into accurate curve points", async () => {
  const { parseCadDxfImport } = await import("../lib/cad-drawing-import");
  const nl = String.fromCharCode(10);
  const dxf = [
    "0","SECTION","2","ENTITIES",
    "0","LWPOLYLINE","8","Curves","90","2","70","0",
    "10","0","20","0","42","1",
    "10","10","20","0",
    "0","ENDSEC","0","EOF",""
  ].join(nl);
  const parsed = parseCadDxfImport(dxf);
  assert.ok(parsed);
  assert.equal(parsed.shapes.length, 1);
  const points = parsed.shapes[0].points;
  assert.ok(points.length > 10, "a semicircular bulge should be sampled into curve points");
  assert.deepEqual(points[0], { x: 0, y: 0 });
  assert.deepEqual(points[points.length - 1], { x: 10, y: 0 });
  const lowest = Math.min(...points.map(point => point.y));
  assert.ok(Math.abs(lowest + 5) < 0.1, "positive DXF bulge should create the expected semicircle after Y-axis conversion");
  assert.equal(parsed.warnings?.some(warning => warning.includes("bulge")), false);
});

test("DXF import closes bulged LWPOLYLINE segments without duplicating the first vertex", async () => {
  const { parseCadDxfImport } = await import("../lib/cad-drawing-import");
  const nl = String.fromCharCode(10);
  const dxf = [
    "0","SECTION","2","ENTITIES",
    "0","LWPOLYLINE","8","Closed","90","3","70","1",
    "10","0","20","0","42","0.5",
    "10","10","20","0",
    "10","10","20","10",
    "0","ENDSEC","0","EOF",""
  ].join(nl);
  const parsed = parseCadDxfImport(dxf);
  assert.ok(parsed);
  assert.equal(parsed.shapes[0].type, "poly");
  assert.deepEqual(parsed.shapes[0].points[0], { x: 0, y: 0 });
  assert.notDeepEqual(parsed.shapes[0].points[parsed.shapes[0].points.length - 1], { x: 0, y: 0 });
});

test("DXF import returns warnings when a file contains no supported geometry", async () => {
  const { parseCadDxfImport } = await import("../lib/cad-drawing-import");
  const nl = String.fromCharCode(10);
  const dxf = ["0","SECTION","2","ENTITIES","0","TEXT","1","hello","0","ENDSEC","0","EOF",""].join(nl);
  const parsed = parseCadDxfImport(dxf);
  assert.ok(parsed);
  assert.equal(parsed.shapes.length, 0);
  assert.ok(parsed.warnings?.some(warning => warning.includes("TEXT")));
});


test("DXF import accepts CR-only line endings and rejects truncated entity sections", async () => {
  const { parseCadDxfImport } = await import("../lib/cad-drawing-import");
  const cr = String.fromCharCode(13);
  const valid = ["0","SECTION","2","ENTITIES","0","LINE","10","0","20","0","11","5","21","5","0","ENDSEC","0","EOF",""].join(cr);
  const parsed = parseCadDxfImport(valid);
  assert.ok(parsed);
  assert.equal(parsed.shapes.length, 1);

  const missingEof = ["0","SECTION","2","ENTITIES","0","LINE","10","0","20","0","11","5","21","5","0","ENDSEC",""].join(cr);
  assert.equal(parseCadDxfImport(missingEof), null);

  const missingEndsec = ["0","SECTION","2","ENTITIES","0","LINE","10","0","20","0","11","5","21","5","0","EOF",""].join(cr);
  assert.equal(parseCadDxfImport(missingEndsec), null);
});


test("DXF import normalizes declared inch and meter units into millimeters", async () => {
  const { parseCadDxfImport } = await import("../lib/cad-drawing-import");
  const nl = String.fromCharCode(10);
  const makeDxf = (unitCode: number, coordinates: [string, string, string, string]) => [
    "0","SECTION","2","HEADER","9","$INSUNITS","70",String(unitCode),"0","ENDSEC",
    "0","SECTION","2","ENTITIES","0","LINE","10",coordinates[0],"20",coordinates[1],
    "11",coordinates[2],"21",coordinates[3],"0","ENDSEC","0","EOF",""
  ].join(nl);

  const inches = parseCadDxfImport(makeDxf(1, ["1","2","3","4"]));
  assert.ok(inches);
  assert.equal(inches.shapes[0].points.length, 2);
  assert.ok(Math.abs(inches.shapes[0].points[0].x - 25.4) < 1e-9);
  assert.ok(Math.abs(inches.shapes[0].points[0].y + 50.8) < 1e-9);
  assert.ok(Math.abs(inches.shapes[0].points[1].x - 76.2) < 1e-9);
  assert.ok(Math.abs(inches.shapes[0].points[1].y + 101.6) < 1e-9);

  const meters = parseCadDxfImport(makeDxf(6, ["0","0","1","2"]));
  assert.ok(meters);
  assert.deepEqual(meters.shapes[0].points, [
    { x: 0, y: 0 },
    { x: 1000, y: -2000 }
  ]);
});

test("DXF import warns when the file declares unitless coordinates", async () => {
  const { parseCadDxfImport } = await import("../lib/cad-drawing-import");
  const nl = String.fromCharCode(10);
  const dxf = [
    "0","SECTION","2","HEADER","9","$INSUNITS","70","0","0","ENDSEC",
    "0","SECTION","2","ENTITIES","0","LINE","10","0","20","0","11","10","21","5",
    "0","ENDSEC","0","EOF",""
  ].join(nl);
  const parsed = parseCadDxfImport(dxf);
  assert.ok(parsed);
  assert.deepEqual(parsed.shapes[0].points, [{ x: 0, y: 0 }, { x: 10, y: -5 }]);
  assert.ok(parsed.warnings?.some(warning => warning.includes("وحدات غير معرّفة")));
});


test("DXF import does not read INSUNITS from a later header variable and warns when units are missing", async () => {
  const { parseCadDxfImport } = await import("../lib/cad-drawing-import");
  const nl = String.fromCharCode(10);
  const dxf = [
    "0","SECTION","2","HEADER",
    "9","$INSUNITS",
    "9","$LUNITS","70","1",
    "0","ENDSEC",
    "0","SECTION","2","ENTITIES",
    "0","LINE","10","1","20","2","11","3","21","4",
    "0","ENDSEC","0","EOF",""
  ].join(nl);
  const parsed = parseCadDxfImport(dxf);
  assert.ok(parsed);
  assert.deepEqual(parsed.shapes[0].points, [{ x: 1, y: -2 }, { x: 3, y: -4 }]);
  assert.ok(parsed.warnings?.some(warning => warning.includes("لا يحدد قيمة INSUNITS صالحة")));
});

test("DXF import rejects incomplete LWPOLYLINE vertices and non-finite bulges", async () => {
  const { parseCadDxfImport } = await import("../lib/cad-drawing-import");
  const nl = String.fromCharCode(10);
  const dxf = [
    "0","SECTION","2","ENTITIES",
    "0","LWPOLYLINE","90","2","70","0",
    "10","0","20","0","42","NaN",
    "10","10","20","0",
    "0","ENDSEC","0","EOF",""
  ].join(nl);
  const parsed = parseCadDxfImport(dxf);
  assert.ok(parsed);
  assert.equal(parsed.shapes.length, 0);
  assert.ok(parsed.warnings?.some(warning => warning.includes("بيانات غير صالحة أو غير مكتملة")));
});


test("DXF import rejects excessive group-pair counts before building entity records", async () => {
  const { parseCadDxfImport } = await import("../lib/cad-drawing-import");
  const oversized = Array.from({ length: 100_001 }, () => "999\n0").join("\n") + "\n";
  assert.equal(parseCadDxfImport(oversized), null);
});


test("DXF import stops curve tessellation at the persisted point budget", async () => {
  const { parseCadDxfImport } = await import("../lib/cad-drawing-import");
  const nl = String.fromCharCode(10);
  const pairs = ["0", "SECTION", "2", "ENTITIES", "0", "LWPOLYLINE", "90", "32", "70", "0"];
  for (let index = 0; index < 32; index++) {
    pairs.push("10", String(index * 10), "20", "0");
    if (index < 31) pairs.push("42", "10000000");
  }
  pairs.push("0", "ENDSEC", "0", "EOF", "");
  const parsed = parseCadDxfImport(pairs.join(nl));
  assert.ok(parsed);
  assert.equal(parsed.shapes.length, 0);
  assert.ok(parsed.warnings?.some(warning => warning.includes("يتجاوز حد النقاط المسموح")));
});


test("DXF import supports classic 2D POLYLINE with vertices and closed flags", async () => {
  const { parseCadDxfImport } = await import("../lib/cad-drawing-import");
  const nl = String.fromCharCode(10);
  const dxf = [
    "0","SECTION","2","ENTITIES",
    "0","POLYLINE","8","Classic","66","1","70","1",
    "0","VERTEX","10","0","20","0","30","0",
    "0","VERTEX","10","20","20","0","30","0",
    "0","VERTEX","10","20","20","10","30","0",
    "0","SEQEND",
    "0","ENDSEC","0","EOF",""
  ].join(nl);
  const parsed = parseCadDxfImport(dxf);
  assert.ok(parsed);
  assert.equal(parsed.shapes.length, 1);
  assert.equal(parsed.shapes[0].type, "poly");
  assert.deepEqual(parsed.shapes[0].points, [
    {x:0,y:0},{x:20,y:0},{x:20,y:-10}
  ]);
  assert.ok(parsed.layers.includes("Classic"));
});

test("DXF import supports bulged classic POLYLINE and rejects non-planar 3D variants", async () => {
  const { parseCadDxfImport } = await import("../lib/cad-drawing-import");
  const nl = String.fromCharCode(10);
  const bulged = [
    "0","SECTION","2","ENTITIES",
    "0","POLYLINE","70","0",
    "0","VERTEX","10","0","20","0","42","1",
    "0","VERTEX","10","10","20","0",
    "0","SEQEND","0","ENDSEC","0","EOF",""
  ].join(nl);
  const parsed = parseCadDxfImport(bulged);
  assert.ok(parsed);
  assert.ok(parsed.shapes[0].points.length > 10);
  assert.deepEqual(parsed.shapes[0].points[0], {x:0,y:0});
  assert.deepEqual(parsed.shapes[0].points[parsed.shapes[0].points.length-1], {x:10,y:0});

  const nonPlanar = [
    "0","SECTION","2","ENTITIES",
    "0","POLYLINE","70","8",
    "0","VERTEX","10","0","20","0","30","0",
    "0","VERTEX","10","10","20","0","30","5",
    "0","SEQEND","0","ENDSEC","0","EOF",""
  ].join(nl);
  const rejected = parseCadDxfImport(nonPlanar);
  assert.ok(rejected);
  assert.equal(rejected.shapes.length,0);
  assert.ok(rejected.warnings?.some(warning=>warning.includes("POLYLINE")));
});

test("DXF import supports full and partial ELLIPSE entities in millimeters", async () => {
  const { parseCadDxfImport } = await import("../lib/cad-drawing-import");
  const nl = String.fromCharCode(10);
  const make = (start:string,end:string) => [
    "0","SECTION","2","HEADER","9","$INSUNITS","70","4","0","ENDSEC",
    "0","SECTION","2","ENTITIES",
    "0","ELLIPSE","8","Ellipses","10","100","20","50","11","40","21","0",
    "40","0.5","41",start,"42",end,
    "0","ENDSEC","0","EOF",""
  ].join(nl);
  const full = parseCadDxfImport(make("0",String(2*Math.PI)));
  assert.ok(full);
  assert.equal(full.shapes[0].type,"poly");
  assert.equal(full.shapes[0].points.length,72);
  assert.ok(Math.abs(full.shapes[0].points[0].x-140)<1e-8);
  assert.ok(Math.abs(full.shapes[0].points[0].y+50)<1e-8);

  const partial = parseCadDxfImport(make("0",String(Math.PI)));
  assert.ok(partial);
  assert.equal(partial.shapes[0].type,"arc");
  assert.equal(partial.shapes[0].points.length,37);
  assert.ok(Math.abs(partial.shapes[0].points.at(-1)!.x-60)<1e-8);
});

test("DXF import applies declared units and point limits to ELLIPSE geometry", async () => {
  const { parseCadDxfImport } = await import("../lib/cad-drawing-import");
  const nl = String.fromCharCode(10);
  const dxf = [
    "0","SECTION","2","HEADER","9","$INSUNITS","70","1","0","ENDSEC",
    "0","SECTION","2","ENTITIES",
    "0","ELLIPSE","10","1","20","2","11","2","21","0","40","0.5","41","0","42",String(2*Math.PI),
    "0","ENDSEC","0","EOF",""
  ].join(nl);
  const parsed=parseCadDxfImport(dxf);
  assert.ok(parsed);
  assert.ok(Math.abs(parsed.shapes[0].points[0].x-76.2)<1e-8);
  assert.ok(Math.abs(parsed.shapes[0].points[0].y+50.8)<1e-8);
});


test("DXF import rejects incomplete classic POLYLINE sequences and degenerate ellipses", async () => {
  const { parseCadDxfImport } = await import("../lib/cad-drawing-import");
  const nl=String.fromCharCode(10);
  const missingSeqEnd=[
    "0","SECTION","2","ENTITIES",
    "0","POLYLINE","70","0",
    "0","VERTEX","10","0","20","0",
    "0","VERTEX","10","10","20","0",
    "0","ENDSEC","0","EOF",""
  ].join(nl);
  const poly=parseCadDxfImport(missingSeqEnd);
  assert.ok(poly);
  assert.equal(poly.shapes.length,0);
  assert.ok(poly.warnings?.some(warning=>warning.includes("POLYLINE")));

  const degenerate=[
    "0","SECTION","2","ENTITIES",
    "0","ELLIPSE","10","0","20","0","11","0","21","0","40","0.5","41","0","42",String(2*Math.PI),
    "0","ENDSEC","0","EOF",""
  ].join(nl);
  const ellipse=parseCadDxfImport(degenerate);
  assert.ok(ellipse);
  assert.equal(ellipse.shapes.length,0);
  assert.ok(ellipse.warnings?.some(warning=>warning.includes("ELLIPSE")));
});


test("DXF import rejects ELLIPSE entities whose major axis leaves the XY plane", async () => {
  const { parseCadDxfImport } = await import("../lib/cad-drawing-import");
  const nl = String.fromCharCode(10);
  const dxf = [
    "0","SECTION","2","ENTITIES",
    "0","ELLIPSE","10","0","20","0","30","0",
    "11","10","21","0","31","2","40","0.5","41","0","42",String(2*Math.PI),
    "0","ENDSEC","0","EOF",""
  ].join(nl);
  const parsed = parseCadDxfImport(dxf);
  assert.ok(parsed);
  assert.equal(parsed.shapes.length, 0);
  assert.ok(parsed.warnings?.some(warning => warning.includes("ELLIPSE")));
});

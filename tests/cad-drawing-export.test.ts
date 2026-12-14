import test from "node:test";
import assert from "node:assert/strict";
import { buildCadDrawingDxf, buildCadDrawingSvg, type CadExportShape } from "../lib/cad-drawing-export";

const polygon: CadExportShape = {
  id: 1, type: "poly", layer: "0",
  points: [{ x: 10, y: 10 }, { x: 90, y: 10 }, { x: 50, y: 70 }]
};

test("CAD DXF export marks polygons as closed and keeps millimeter units", () => {
  const dxf = buildCadDrawingDxf([polygon]);
  assert.ok(dxf.includes("$INSUNITS"));
  assert.ok(dxf.includes("70\r\n1\r\n"));
  assert.ok(dxf.endsWith("0\r\nEOF\r\n"));
});

test("CAD SVG export closes polygon outlines but leaves freehand paths open", () => {
  const svg = buildCadDrawingSvg([
    polygon,
    { ...polygon, id: 2, type: "pen" }
  ]);
  assert.ok(svg.includes("<polygon points="));
  assert.ok(svg.includes("<polyline points="));
});

test("CAD dimension exports include a readable millimeter annotation", () => {
  const dimension: CadExportShape = {
    id: 3, type: "dimension", layer: "Dimensions",
    points: [{ x: 0, y: 0 }, { x: 30, y: 40 }]
  };
  assert.ok(buildCadDrawingDxf([dimension]).includes("50.0 mm"));
  assert.ok(buildCadDrawingSvg([dimension]).includes("50.0 mm"));
});

test("CAD exporters skip malformed geometry instead of writing NaN coordinates", () => {
  const malformed: CadExportShape = {
    id: 4, type: "line", layer: "0",
    points: [{ x: Number.NaN, y: 0 }, { x: 10, y: 10 }]
  };
  assert.equal(buildCadDrawingDxf([malformed]).includes("NaN"), false);
  assert.equal(buildCadDrawingSvg([malformed]).includes("NaN"), false);
});

test("CAD DXF export neutralizes control characters in layer names", () => {
  const unsafeLayer: CadExportShape = {
    id: 5, type: "line", layer: "parts\r\n0\nSECTION",
    points: [{ x: 0, y: 0 }, { x: 20, y: 10 }]
  };
  const dxf = buildCadDrawingDxf([unsafeLayer]);
  assert.equal(dxf.includes("parts\r\n0\nSECTION"), false);
  assert.ok(dxf.includes("8\r\nparts 0 SECTION\r\n"));
  assert.ok(dxf.includes("0\r\nLAYER\r\n2\r\nparts 0 SECTION\r\n"));
});

test("CAD DXF export replaces reserved layer-name characters", () => {
  const shape: CadExportShape = {
    id: 6, type: "line", layer: "parts/unsafe*name",
    points: [{ x: 0, y: 0 }, { x: 10, y: 10 }]
  };
  const dxf = buildCadDrawingDxf([shape]);
  assert.ok(dxf.includes("0\r\nLAYER\r\n2\r\nparts_unsafe_name\r\n"));
  assert.ok(dxf.includes("8\r\nparts_unsafe_name\r\n"));
});


test("CAD SVG export fits geometry outside the default 1000 by 620 canvas", () => {
  const drawing: CadExportShape[] = [
    { id: 7, type: "line", layer: "0", points: [{ x: -250, y: 900 }, { x: 1750, y: 1400 }] }
  ];
  const svg = buildCadDrawingSvg(drawing);
  assert.ok(svg.includes('viewBox="-350 800 2200 700"'));
  assert.ok(svg.includes('x1="-250"'));
});

test("CAD SVG export uses a non-zero viewBox for a single-point-size drawing", () => {
  const drawing: CadExportShape[] = [
    { id: 8, type: "circle", layer: "0", points: [{ x: 5000, y: -3000 }, { x: 5000, y: -3000 }] }
  ];
  const svg = buildCadDrawingSvg(drawing);
  assert.ok(svg.includes('viewBox="4990 -3010 21 21"'));
});

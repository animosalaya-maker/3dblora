import test from "node:test";
import assert from "node:assert/strict";
import { libraryCadFileName, libraryPartDrawing } from "../lib/library-cad";
import { buildCadDrawingDxf } from "../lib/cad-drawing-export";

test("box item draws top and front rectangles with dimensions", () => {
  const shapes = libraryPartDrawing({ code: "PLATE", name: "Plate", quantity: 1, shape: "box", dimensions: { width: 200, height: 10, depth: 100 }, specification: "S" });
  const rects = shapes.filter(shape => shape.type === "rect");
  assert.equal(rects.length, 2);
  assert.deepEqual(rects[0].points, [{ x: 0, y: 0 }, { x: 200, y: 100 }]);
  assert.equal(rects[1].points[1].x - rects[1].points[0].x, 200);
  assert.equal(rects[1].points[1].y - rects[1].points[0].y, 10);
  assert.equal(shapes.filter(shape => shape.type === "dimension").length, 3);
  const dxf = buildCadDrawingDxf(shapes);
  assert.match(dxf, /ENTITIES/);
  assert.match(dxf, /EOF/);
});

test("washer (ring) draws two concentric circles and hidden inner edges", () => {
  const shapes = libraryPartDrawing({ code: "ISO7089-M8", name: "Washer", quantity: 1, shape: "ring", dimensions: { width: 16, height: 1.6, depth: 8.4 }, specification: "" });
  const circles = shapes.filter(shape => shape.type === "circle");
  assert.equal(circles.length, 2);
  assert.equal(circles[0].points[1].x - circles[0].points[0].x, 8);
  assert.ok(Math.abs(circles[1].points[1].x - circles[1].points[0].x - 4.2) < 1e-9);
  assert.equal(shapes.filter(shape => shape.layer === "Hidden").length, 2);
  assert.ok(shapes.some(shape => shape.text?.includes("Ø16 / Ø8.4")));
});

test("file names are safe", () => {
  assert.equal(libraryCadFileName("ISO 7089/M8", "dxf"), "ISO-7089-M8.dxf");
  assert.equal(libraryCadFileName("///", "svg"), "library-item.svg");
});

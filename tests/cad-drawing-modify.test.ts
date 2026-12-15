import { test } from "node:test";
import assert from "node:assert/strict";
import { mirrorCadSelection, offsetCadShape, trimCadShape, CadModifyError } from "../lib/cad-drawing-modify";
import type { CadEditableShape } from "../lib/cad-drawing-geometry";

const close = (actual: number, expected: number, message?: string) => assert.ok(Math.abs(actual - expected) < 1e-6, (message ?? "") + ` expected ${expected}, got ${actual}`);
const line = (id: number, x1: number, y1: number, x2: number, y2: number): CadEditableShape => ({ id, type: "line", layer: "0", points: [{ x: x1, y: y1 }, { x: x2, y: y2 }] });

test("mirror about a vertical axis through the selection keeps size and flips x", () => {
  const shapes = [line(1, 0, 0, 100, 50), line(2, 500, 500, 600, 600)];
  const { shapes: out, resultIds } = mirrorCadSelection(shapes, [1], "vertical", { keepOriginal: false, nextId: 10 });
  assert.deepEqual(resultIds, [1]);
  assert.deepEqual(out[0].points, [{ x: 100, y: 0 }, { x: 0, y: 50 }]);
  assert.equal(out[1], shapes[1], "unselected shapes untouched");
});

test("mirror with keepOriginal adds copies with new ids", () => {
  const shapes = [line(1, 0, 0, 100, 0), line(2, 0, 0, 0, 40)];
  const { shapes: out, resultIds } = mirrorCadSelection(shapes, [1, 2], "horizontal", { keepOriginal: true, nextId: 50 });
  assert.equal(out.length, 4);
  assert.deepEqual(resultIds, [50, 51]);
  assert.deepEqual(out[3].points, [{ x: 0, y: 40 }, { x: 0, y: 0 }]);
});

test("mirror of a circle keeps its radius", () => {
  const circle: CadEditableShape = { id: 1, type: "circle", layer: "0", points: [{ x: 50, y: 50 }, { x: 80, y: 50 }] };
  const { shapes: out } = mirrorCadSelection([circle], [1], "vertical", { keepOriginal: false, nextId: 2 });
  const [c, e] = out[0].points;
  close(Math.hypot(e.x - c.x, e.y - c.y), 30, "radius");
  close(c.x, 50, "centre stays on the axis");
});

test("offset a line to the side that was clicked", () => {
  const out = offsetCadShape(line(1, 0, 0, 100, 0), 20, { x: 50, y: 30 }, 2);
  assert.equal(out.id, 2);
  assert.deepEqual(out.points, [{ x: 0, y: 20 }, { x: 100, y: 20 }]);
  const other = offsetCadShape(line(1, 0, 0, 100, 0), 20, { x: 50, y: -5 }, 3);
  assert.deepEqual(other.points, [{ x: 0, y: -20 }, { x: 100, y: -20 }]);
});

test("offset a rectangle outwards and inwards", () => {
  const rect: CadEditableShape = { id: 1, type: "rect", layer: "0", points: [{ x: 0, y: 0 }, { x: 100, y: 60 }] };
  assert.deepEqual(offsetCadShape(rect, 10, { x: 150, y: 30 }, 2).points, [{ x: -10, y: -10 }, { x: 110, y: 70 }]);
  assert.deepEqual(offsetCadShape(rect, 10, { x: 50, y: 30 }, 3).points, [{ x: 10, y: 10 }, { x: 90, y: 50 }]);
  assert.throws(() => offsetCadShape(rect, 30, { x: 50, y: 30 }, 4), CadModifyError);
});

test("offset a circle changes only the radius", () => {
  const circle: CadEditableShape = { id: 1, type: "circle", layer: "0", points: [{ x: 0, y: 0 }, { x: 50, y: 0 }] };
  assert.deepEqual(offsetCadShape(circle, 5, { x: 100, y: 0 }, 2).points, [{ x: 0, y: 0 }, { x: 55, y: 0 }]);
  assert.deepEqual(offsetCadShape(circle, 5, { x: 10, y: 0 }, 3).points, [{ x: 0, y: 0 }, { x: 45, y: 0 }]);
  assert.throws(() => offsetCadShape(circle, 50, { x: 10, y: 0 }, 4), CadModifyError);
});

test("offset a square polygon outwards in either winding", () => {
  const square = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }];
  for (const points of [square, [...square].reverse()]) {
    const out = offsetCadShape({ id: 1, type: "poly", layer: "0", points }, 10, { x: 200, y: 50 }, 2);
    const xs = out.points.map(p => p.x), ys = out.points.map(p => p.y);
    close(Math.min(...xs), -10); close(Math.max(...xs), 110); close(Math.min(...ys), -10); close(Math.max(...ys), 110);
    const inner = offsetCadShape({ id: 1, type: "poly", layer: "0", points }, 10, { x: 50, y: 50 }, 3);
    close(Math.min(...inner.points.map(p => p.x)), 10); close(Math.max(...inner.points.map(p => p.y)), 90);
  }
  assert.throws(() => offsetCadShape({ id: 1, type: "poly", layer: "0", points: square }, 60, { x: 50, y: 50 }, 4), CadModifyError);
});

test("offset an open polyline keeps the number of points and the distance", () => {
  const pen: CadEditableShape = { id: 1, type: "pen", layer: "0", points: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }] };
  const out = offsetCadShape(pen, 10, { x: 50, y: 20 }, 2);
  assert.equal(out.points.length, 3);
  assert.deepEqual(out.points[0], { x: 0, y: 10 });
  close(out.points[1].x, 90); close(out.points[1].y, 10);
  assert.deepEqual(out.points[2], { x: 90, y: 100 });
});

test("dimensions and zero distances cannot be offset", () => {
  assert.throws(() => offsetCadShape({ ...line(1, 0, 0, 10, 0), type: "dimension" }, 5, { x: 5, y: 5 }, 2), CadModifyError);
  assert.throws(() => offsetCadShape(line(1, 0, 0, 10, 0), 0, { x: 5, y: 5 }, 2), CadModifyError);
  assert.throws(() => offsetCadShape(line(1, 0, 0, 10, 0), 5, { x: 5, y: 0 }, 2), CadModifyError);
});

test("trim removes the piece between the two nearest cutting edges", () => {
  const target = line(1, 0, 0, 300, 0);
  const cutters = [line(2, 100, -50, 100, 50), line(3, 200, -50, 200, 50)];
  const out = trimCadShape(target, cutters, { x: 150, y: 2 }, 9);
  assert.equal(out.length, 2);
  assert.deepEqual(out[0], { ...target, points: [{ x: 0, y: 0 }, { x: 100, y: 0 }] });
  assert.deepEqual(out[1], { ...target, id: 9, points: [{ x: 200, y: 0 }, { x: 300, y: 0 }] });
});

test("trim the end of a line beyond the last cutting edge keeps one piece", () => {
  const out = trimCadShape(line(1, 0, 0, 300, 0), [line(2, 100, -50, 100, 50)], { x: 250, y: 0 }, 9);
  assert.deepEqual(out, [{ ...line(1, 0, 0, 300, 0), points: [{ x: 0, y: 0 }, { x: 100, y: 0 }] }]);
});

test("rectangles and circles act as cutting edges", () => {
  const rect: CadEditableShape = { id: 2, type: "rect", layer: "0", points: [{ x: 100, y: -50 }, { x: 200, y: 50 }] };
  const inside = trimCadShape(line(1, 0, 0, 300, 0), [rect], { x: 150, y: 0 }, 9);
  assert.deepEqual(inside.map(s => s.points), [[{ x: 0, y: 0 }, { x: 100, y: 0 }], [{ x: 200, y: 0 }, { x: 300, y: 0 }]]);
  const circle: CadEditableShape = { id: 3, type: "circle", layer: "0", points: [{ x: 150, y: 0 }, { x: 200, y: 0 }] };
  const out = trimCadShape(line(1, 0, 0, 300, 0), [circle], { x: 20, y: 0 }, 9);
  assert.deepEqual(out.map(s => s.points), [[{ x: 100, y: 0 }, { x: 300, y: 0 }]]);
});

test("trim keeps the interior vertices of a polyline", () => {
  const pen: CadEditableShape = { id: 1, type: "pen", layer: "0", points: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }] };
  const out = trimCadShape(pen, [line(2, 50, -10, 50, 10)], { x: 10, y: 0 }, 9);
  assert.deepEqual(out[0].points, [{ x: 50, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }]);
});

test("trim refuses closed shapes and lines with no cutting edge", () => {
  assert.throws(() => trimCadShape({ id: 1, type: "rect", layer: "0", points: [{ x: 0, y: 0 }, { x: 10, y: 10 }] }, [], { x: 0, y: 0 }, 2), CadModifyError);
  assert.throws(() => trimCadShape(line(1, 0, 0, 100, 0), [line(2, 500, 0, 600, 0)], { x: 50, y: 0 }, 2), CadModifyError);
});

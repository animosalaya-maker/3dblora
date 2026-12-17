import { test } from "node:test";
import assert from "node:assert/strict";
import { angleAt, angularDimension, arraySelection, cleanDrawing, closedShapeAt, cornerShape, diameterDimension, ellipseFromBox, explodeShape, extendLine, hatchLines, leaderShapes, polygonArea, scaleSelection, tableShapes } from "../lib/cad-drawing-tools";
import { CadModifyError } from "../lib/cad-drawing-modify";
import type { CadEditableShape } from "../lib/cad-drawing-geometry";

const near = (a: number, b: number, t = 1e-6) => assert.ok(Math.abs(a - b) <= t, a + " ≈ " + b);
let seq = 100; const nextId = () => ++seq;
const line = (id: number, x1: number, y1: number, x2: number, y2: number): CadEditableShape => ({ id, type: "line", points: [{ x: x1, y: y1 }, { x: x2, y: y2 }], layer: "0" });
const rect = (id: number, x1: number, y1: number, x2: number, y2: number): CadEditableShape => ({ id, type: "rect", points: [{ x: x1, y: y1 }, { x: x2, y: y2 }], layer: "0" });

test("ellipse fits its box and keeps its area", () => {
  const points = ellipseFromBox({ x: 0, y: 0 }, { x: 200, y: 100 }, 720);
  near(Math.max(...points.map(p => p.x)), 200); near(Math.min(...points.map(p => p.y)), 0);
  near(polygonArea(points), Math.PI * 100 * 50, 5);
  assert.throws(() => ellipseFromBox({ x: 0, y: 0 }, { x: 0, y: 10 }), CadModifyError);
});

test("hatch lines stay inside the outline", () => {
  const outline = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }];
  const lines = hatchLines(outline, 10, 0);
  assert.equal(lines.length, 10);
  for (const [a, b] of lines) { near(Math.min(a.x, b.x), 0); near(Math.max(a.x, b.x), 100); }
  assert.ok(hatchLines(outline, 10, 45).length > 10);
});

test("extend reaches the next line or circle", () => {
  const shapes = [line(1, 0, 0, 50, 0), line(2, 120, -50, 120, 50), { id: 3, type: "circle", points: [{ x: -100, y: 0 }, { x: -80, y: 0 }], layer: "0" } as CadEditableShape];
  assert.deepEqual(extendLine(shapes[0], { x: 49, y: 0 }, shapes), [{ x: 0, y: 0 }, { x: 120, y: 0 }]);
  assert.deepEqual(extendLine(shapes[0], { x: 1, y: 0 }, shapes), [{ x: -80, y: 0 }, { x: 50, y: 0 }]);
  assert.throws(() => extendLine(line(4, 0, 300, 10, 300), { x: 10, y: 300 }, shapes), CadModifyError);
});

test("scale and array", () => {
  const scaled = scaleSelection([rect(1, 0, 0, 100, 50)], [1], 2)[0];
  assert.deepEqual(scaled.points, [{ x: -50, y: -25 }, { x: 150, y: 75 }]);
  const copies = arraySelection([rect(1, 0, 0, 10, 10)], [1], 2, 3, 20, 30, nextId);
  assert.equal(copies.length, 5);
  assert.deepEqual(copies[copies.length - 1].points[0], { x: 40, y: 30 });
});

test("chamfer and fillet a rectangle", () => {
  const chamfered = cornerShape(rect(1, 0, 0, 100, 50), 10, "chamfer");
  assert.equal(chamfered.length, 8);
  near(polygonArea(chamfered), 100 * 50 - 4 * 50);
  const filleted = cornerShape(rect(1, 0, 0, 100, 50), 10, "fillet");
  near(polygonArea(filleted), 100 * 50 - 4 * (100 - 25 * Math.PI), 3); // 8-segment arcs
  assert.throws(() => cornerShape(rect(1, 0, 0, 100, 50), 30, "chamfer"), CadModifyError);
  assert.throws(() => cornerShape(line(1, 0, 0, 1, 1), 1, "fillet"), CadModifyError);
});

test("explode, angle, angular and diameter dimensions, leader, table, clean", () => {
  assert.equal(explodeShape(rect(1, 0, 0, 10, 10), nextId).length, 4);
  near(angleAt({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 0, y: 10 }), 90);
  const angular = angularDimension({ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 0, y: -100 }, "Dims", nextId);
  assert.equal(angular[1].text, "90.0°");
  const dia = diameterDimension({ id: 9, type: "circle", points: [{ x: 50, y: 50 }, { x: 80, y: 50 }], layer: "0" }, "Dims", nextId);
  assert.deepEqual(dia[0].points, [{ x: 20, y: 50 }, { x: 80, y: 50 }]);
  assert.equal(dia[1].text, "Ø60.0");
  const leader = leaderShapes({ x: 0, y: 0 }, { x: 40, y: -30 }, "مفصلة", "0", nextId);
  assert.equal(leader.length, 3); assert.equal(leader[2].text, "مفصلة");
  assert.equal(tableShapes({ x: 0, y: 0 }, 3, 4, 40, 10, "0", nextId).length, 4 + 5);
  assert.equal(cleanDrawing([line(1, 0, 0, 0, 0), line(2, 0, 0, 1, 0)]).removed, 1);
  assert.equal(closedShapeAt([rect(1, 0, 0, 100, 100), rect(2, 10, 10, 20, 20)], { x: 15, y: 15 })?.id, 2);
});

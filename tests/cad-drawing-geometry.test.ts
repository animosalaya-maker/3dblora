import test from "node:test";
import assert from "node:assert/strict";
import { constrainCadAngle, constrainCadPoint, getCadShapeMetrics, snapCadPoint } from "../lib/cad-drawing-geometry";

test("CAD snap uses the configured grid interval", () => {
  assert.deepEqual(snapCadPoint({ x: 13.2, y: -16.1 }, 5), { x: 15, y: -15 });
  assert.deepEqual(snapCadPoint({ x: 13.2, y: -16.1 }, 0), { x: 13, y: -16 });
});

test("angle snapping preserves length and rounds to the configured increment", () => {
  const point = constrainCadAngle({ x: 0, y: 0 }, { x: 10, y: 2 }, 45);
  assert.ok(Math.abs(Math.hypot(point.x, point.y) - Math.hypot(10, 2)) < 1e-10);
  assert.ok(Math.abs(point.y) < 1e-10);
  const vertical = constrainCadAngle({ x: 2, y: 3 }, { x: 4, y: 12 }, 90);
  assert.ok(Math.abs(vertical.x - 2) < 1e-10);
});

test("orthogonal drafting locks to the dominant axis", () => {
  assert.deepEqual(constrainCadPoint({ x: 10, y: 20 }, { x: 70, y: 42 }), { x: 70, y: 20 });
  assert.deepEqual(constrainCadPoint({ x: 10, y: 20 }, { x: 28, y: 90 }), { x: 10, y: 90 });
});

test("shape metrics calculate line, rectangle, and circle dimensions", () => {
  assert.deepEqual(getCadShapeMetrics({ type: "line", points: [{ x: 0, y: 0 }, { x: 3, y: 4 }] }), { length: 5 });
  assert.deepEqual(getCadShapeMetrics({ type: "rect", points: [{ x: 10, y: 20 }, { x: 40, y: 60 }] }), { width: 30, height: 40, perimeter: 140, area: 1200 });
  const circle = getCadShapeMetrics({ type: "circle", points: [{ x: 0, y: 0 }, { x: 0, y: 10 }] });
  assert.equal(circle.radius, 10);
  assert.equal(circle.diameter, 20);
  assert.equal(circle.area, Math.PI * 100);
});

test("polygon metrics include the closing edge and absolute area", () => {
  assert.deepEqual(getCadShapeMetrics({ type: "poly", points: [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 3 }, { x: 0, y: 3 }] }), { perimeter: 14, area: 12 });
});

test("invalid geometry has no displayed measurements", () => {
  assert.deepEqual(getCadShapeMetrics({ type: "line", points: [{ x: 0, y: 0 }, { x: Number.NaN, y: 1 }] }), {});
});

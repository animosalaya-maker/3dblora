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


test("CAD hit testing selects the top-most shape across visible layers", async () => {
  const { findCadShapeAtPoint } = await import("../lib/cad-drawing-geometry");
  const shapes = [
    { id: 1, type: "line" as const, points: [{ x: 0, y: 0 }, { x: 20, y: 20 }], layer: "0" },
    { id: 2, type: "line" as const, points: [{ x: 0, y: 0 }, { x: 20, y: 20 }], layer: "Dimensions" }
  ];
  assert.equal(findCadShapeAtPoint(shapes, { x: 10, y: 10 })?.id, 2);
  assert.equal(findCadShapeAtPoint(shapes, { x: 10, y: 10 }, ["Dimensions"])?.id, 1);
  assert.equal(findCadShapeAtPoint(shapes, { x: 10, y: 10 }, ["0", "Dimensions"]), null);
});

test("CAD rotation preserves rotated rectangle geometry as a polygon", async () => {
  const { rotateCadSelection, getCadShapeMetrics } = await import("../lib/cad-drawing-geometry");
  const shapes = [
    { id: 1, type: "rect" as const, points: [{ x: 0, y: 0 }, { x: 10, y: 20 }], layer: "0" },
    { id: 2, type: "line" as const, points: [{ x: 30, y: 0 }, { x: 40, y: 0 }], layer: "0" }
  ];
  const rotated = rotateCadSelection(shapes, [1], 90);
  assert.equal(rotated[0].type, "poly");
  assert.equal(rotated[1], shapes[1]);
  const metrics = getCadShapeMetrics(rotated[0]);
  assert.ok(Math.abs((metrics.area ?? 0) - 200) < 1e-8);
  assert.ok(Math.abs((metrics.perimeter ?? 0) - 60) < 1e-8);
  assert.ok(Math.abs(rotated[0].points[0].x - 15) < 1e-10);
  assert.ok(Math.abs(rotated[0].points[0].y - 5) < 1e-10);
});


test("CAD property edits move shapes and resize supported geometry", async () => {
  const { updateCadShapeProperty, getCadShapeMetrics } = await import("../lib/cad-drawing-geometry");
  const rect = { id: 1, type: "rect" as const, points: [{ x: 10, y: 20 }, { x: 40, y: 60 }], layer: "0" };
  const moved = updateCadShapeProperty(rect, "x", -5);
  assert.deepEqual(moved.points, [{ x: -5, y: 20 }, { x: 25, y: 60 }]);
  const resized = updateCadShapeProperty(moved, "width", 80);
  assert.equal(getCadShapeMetrics(resized).width, 80);
  const tall = updateCadShapeProperty(resized, "height", 25);
  assert.equal(getCadShapeMetrics(tall).height, 25);

  const circle = { id: 2, type: "circle" as const, points: [{ x: 0, y: 0 }, { x: 0, y: 10 }], layer: "0" };
  assert.equal(getCadShapeMetrics(updateCadShapeProperty(circle, "diameter", 50)).diameter, 50);
  const line = { id: 3, type: "line" as const, points: [{ x: 0, y: 0 }, { x: 3, y: 4 }], layer: "0" };
  assert.equal(getCadShapeMetrics(updateCadShapeProperty(line, "length", 20)).length, 20);
});

test("CAD property edits reject invalid dimensions and incompatible shape properties", async () => {
  const { updateCadShapeProperty } = await import("../lib/cad-drawing-geometry");
  const rect = { id: 1, type: "rect" as const, points: [{ x: 0, y: 0 }, { x: 10, y: 20 }], layer: "0" };
  assert.throws(() => updateCadShapeProperty(rect, "width", 0));
  assert.throws(() => updateCadShapeProperty(rect, "diameter", 10));
  assert.throws(() => updateCadShapeProperty(rect, "x", Number.NaN));
});


test("CAD object snapping finds nearest endpoints, midpoints and circle centers", async () => {
  const { findCadSnapPoint } = await import("../lib/cad-drawing-geometry");
  const shapes = [
    { id: 1, type: "line" as const, points: [{ x: 0, y: 0 }, { x: 100, y: 0 }], layer: "0" },
    { id: 2, type: "circle" as const, points: [{ x: 50, y: 50 }, { x: 60, y: 50 }], layer: "0" }
  ];
  assert.deepEqual(findCadSnapPoint(shapes, { x: 2, y: 1 }, 5), { point: { x: 0, y: 0 }, kind: "endpoint", shapeId: 1, distance: Math.sqrt(5) });
  assert.equal(findCadSnapPoint(shapes, { x: 50, y: 2 }, 5)?.kind, "midpoint");
  assert.equal(findCadSnapPoint(shapes, { x: 51, y: 50 }, 5)?.kind, "center");
  assert.equal(findCadSnapPoint(shapes, { x: 0, y: 0 }, 5, ["0"]), null);
  assert.equal(findCadSnapPoint(shapes, { x: 0, y: 0 }, -1), null);
});


test("CAD object snapping includes every rectangle corner and edge midpoint", async () => {
  const { findCadSnapPoint } = await import("../lib/cad-drawing-geometry");
  const rect = { id: 8, type: "rect" as const, points: [{x:0,y:0},{x:100,y:60}], layer: "0" };
  assert.deepEqual(findCadSnapPoint([rect], {x:100,y:2}, 3)?.point, {x:100,y:0});
  assert.deepEqual(findCadSnapPoint([rect], {x:50,y:1}, 3)?.point, {x:50,y:0});
});

test("CAD property edits reject coordinates outside the persisted ±10000000 mm limit", async () => {
  const { updateCadShapeProperty } = await import("../lib/cad-drawing-geometry");
  const line = { id: 20, type: "line" as const, points: [{ x: 9999999, y: 0 }, { x: 10000000, y: 0 }], layer: "0" };
  assert.throws(() => updateCadShapeProperty(line, "x", 10000001), /coordinate range/);
  assert.throws(() => updateCadShapeProperty(line, "length", 2), /coordinate range/);
  const circle = { id: 21, type: "circle" as const, points: [{ x: 9999999, y: 0 }, { x: 10000000, y: 0 }], layer: "0" };
  assert.throws(() => updateCadShapeProperty(circle, "diameter", 4), /coordinate range/);
  const rect = { id: 22, type: "rect" as const, points: [{ x: 9999999, y: 0 }, { x: 10000000, y: 10 }], layer: "0" };
  assert.throws(() => updateCadShapeProperty(rect, "width", 2), /coordinate range/);
});


test("CAD group rotation rejects transformed geometry outside persisted coordinate bounds", async () => {
  const { rotateCadSelection } = await import("../lib/cad-drawing-geometry");
  const nearLimit = [{
    id: 23,
    type: "rect" as const,
    points: [{ x: 9_999_999, y: 0 }, { x: 10_000_000, y: 1 }],
    layer: "0"
  }];
  assert.throws(() => rotateCadSelection(nearLimit, [23], 45), /coordinate range/);
});

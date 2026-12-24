import { test } from "node:test";
import assert from "node:assert/strict";
import { alignSelection, arcLengthLabel, breakShape, chainedDimension, constructionLine, divideShape, donutShapes, joinShapes, lengthenShape, linearDimension, matchProperties, measureShape, moveSelection, pathArray, polarArray, polylineShape, radiusDimension, revisionCloud, splineThrough, stretchInBox } from "../lib/cad-autocad-tools";
import type { CadEditableShape } from "../lib/cad-drawing-geometry";

let n = 100; const id = () => ++n;
const line = (i: number, a: [number, number], b: [number, number], layer = "0"): CadEditableShape => ({ id: i, type: "line", points: [{ x: a[0], y: a[1] }, { x: b[0], y: b[1] }], layer });
const near = (a: number, b: number, e = 1e-3) => assert.ok(Math.abs(a - b) < e, `${a} ≈ ${b}`);

test("polyline: open, and closed when it returns to the start; spline passes through its points", () => {
  assert.equal(polylineShape([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }], "0", 1).type, "pen");
  const closed = polylineShape([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0.2, y: 0.1 }], "0", 2);
  assert.equal(closed.type, "poly"); assert.equal(closed.points.length, 3);
  const pts = [{ x: 0, y: 0 }, { x: 50, y: 40 }, { x: 100, y: 0 }], sp = splineThrough(pts, 10);
  assert.equal(sp.length, 21); assert.deepEqual(sp[10], { x: 50, y: 40 }); assert.deepEqual(sp[20], { x: 100, y: 0 });
});

test("construction lines, donut and revision cloud", () => {
  const x = constructionLine({ x: 0, y: 0 }, { x: 1, y: 0 }, false, 1000); assert.deepEqual(x, [{ x: -1000, y: 0 }, { x: 1000, y: 0 }]);
  assert.deepEqual(constructionLine({ x: 0, y: 0 }, { x: 0, y: 2 }, true, 10)[1], { x: 0, y: 10 });
  const d = donutShapes({ x: 0, y: 0 }, { x: 10, y: 0 }, 0.5, "0", id); assert.equal(d.length, 2); assert.equal(d[1].points[1].x, 5);
  const cloud = revisionCloud({ x: 0, y: 0 }, { x: 60, y: 30 }); assert.ok(cloud.length > 40); assert.deepEqual(cloud[0], cloud[cloud.length - 1]);
});

test("move, copy, stretch, align", () => {
  const shapes = [line(1, [0, 0], [10, 0]), line(2, [0, 10], [10, 10])];
  const moved = moveSelection(shapes, [1], { x: 0, y: 0 }, { x: 5, y: 5 }, false, id);
  assert.deepEqual(moved.shapes[0].points[0], { x: 5, y: 5 }); assert.equal(moved.shapes.length, 2);
  const copied = moveSelection(shapes, [1], { x: 0, y: 0 }, { x: 0, y: 20 }, true, id); assert.equal(copied.shapes.length, 3);
  const st = stretchInBox(shapes, { x: 8, y: -1 }, { x: 12, y: 11 }, { x: 0, y: 0 }, { x: 5, y: 0 });
  assert.equal(st.changed, 2); assert.equal(st.shapes[0].points[1].x, 15); assert.equal(st.shapes[0].points[0].x, 0);
  const al = alignSelection(shapes, [1], { x: 0, y: 0 }, { x: 100, y: 100 }, { x: 10, y: 0 }, { x: 100, y: 110 }, false);
  near(al[0].points[1].x, 100); near(al[0].points[1].y, 110);
});

test("break, join, lengthen", () => {
  const pieces = breakShape(line(1, [0, 0], [100, 0]), { x: 30, y: 1 }, { x: 60, y: -1 }, id);
  assert.equal(pieces.length, 2); assert.equal(pieces[0].points[1].x, 30); assert.equal(pieces[1].points[0].x, 60);
  const j = joinShapes([line(1, [0, 0], [10, 0]), line(2, [10, 0], [10, 10]), line(3, [0, 0], [0, 10]), line(4, [50, 50], [60, 60])], [1, 2, 3], id);
  const joined = j.shapes.find(s => s.id === j.id)!; assert.equal(joined.type, "pen"); assert.equal(joined.points.length, 4); assert.equal(j.shapes.length, 2);
  assert.equal(lengthenShape(line(1, [0, 0], [10, 0]), { x: 9, y: 0 }, 5).points[1].x, 15);
  assert.equal(lengthenShape(line(1, [0, 0], [10, 0]), { x: 1, y: 0 }, -4).points[0].x, 4);
});

test("polar and path arrays, match properties, divide, measure", () => {
  const p = polarArray([line(1, [10, 0], [20, 0])], [1], { x: 0, y: 0 }, 4, 360, id);
  assert.equal(p.length, 4); near(p[2].points[0].x, -10); near(p[2].points[0].y, 0);
  const pa = pathArray([line(1, [0, 0], [1, 0])], [1], line(9, [0, 0], [100, 0]), 5, id);
  assert.equal(pa.length, 5); near(pa[4].points[0].x, 100);
  assert.equal(matchProperties(line(1, [0, 0], [1, 0], "Walls"), line(2, [0, 0], [1, 0])).layer, "Walls");
  assert.equal(divideShape(line(1, [0, 0], [100, 0]), 4, "0", id).length, 3);
  const m = measureShape(line(1, [0, 0], [100, 0]), 30, "0", id); assert.equal(m.length, 3); near(m[2].points[0].x, 90);
});

test("dimensions: radius, linear, continue, baseline, arc length", () => {
  const r = radiusDimension({ id: 1, type: "circle", points: [{ x: 0, y: 0 }, { x: 25, y: 0 }], layer: "0" }, { x: 0, y: 100 }, "D", id);
  assert.equal(r[1].text, "R25.0"); near(r[0].points[1].y, 25);
  const lin = linearDimension({ x: 0, y: 0 }, { x: 40, y: 30 }, { x: 20, y: -50 }, "D", id);
  assert.deepEqual(lin[2].points, [{ x: 0, y: -50 }, { x: 40, y: -50 }]);
  const dim: CadEditableShape = { id: 5, type: "dimension", points: [{ x: 0, y: -50 }, { x: 40, y: -50 }], layer: "D" };
  const cont = chainedDimension(dim, { x: 70, y: 0 }, false, "D", id); assert.deepEqual(cont[1].points, [{ x: 40, y: -50 }, { x: 70, y: -50 }]);
  const base = chainedDimension(dim, { x: 70, y: 0 }, true, "D", id, 20); assert.equal(base[1].points[0].x, 0); assert.equal(base[1].points[1].x, 70);
  assert.equal(arcLengthLabel({ id: 1, type: "pen", points: [{ x: 0, y: 0 }, { x: 3, y: 4 }, { x: 6, y: 8 }], layer: "0" }, "D", id).text, "⌒ 10.0");
});

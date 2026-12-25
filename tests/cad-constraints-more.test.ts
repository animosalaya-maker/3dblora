import assert from "node:assert/strict";
import test from "node:test";
import { pruneConstraints, solveConstraints, type CadConstraint } from "../lib/cad-constraints";

const L = (id: number, a: [number, number], b: [number, number]) => ({ id, type: "line", points: [{ x: a[0], y: a[1] }, { x: b[0], y: b[1] }] });
const C = (id: number, c: [number, number], r: number) => ({ id, type: "circle", points: [{ x: c[0], y: c[1] }, { x: c[0] + r, y: c[1] }] });
const near = (a: number, b: number, eps = 0.05) => Math.abs(a - b) < eps;

test("collinear moves the second line onto the first", () => {
  const { shapes, unsatisfied } = solveConstraints([L(1, [0, 0], [100, 0]), L(2, [150, 30], [250, 40])], [{ id: "a", type: "collinear", lines: [1, 2] }], [{ id: 1, i: 0 }, { id: 1, i: 1 }]);
  assert.deepEqual(unsatisfied, []);
  assert.ok(shapes[1].points.every(p => near(p.y, 0)));
});

test("concentric and equal radius", () => {
  const { shapes, unsatisfied } = solveConstraints([C(1, [0, 0], 10), C(2, [40, 5], 30)], [{ id: "a", type: "concentric", circles: [1, 2] }, { id: "b", type: "equalRadius", circles: [1, 2] }], [{ id: 1, i: 0 }, { id: 1, i: 1 }]);
  assert.deepEqual(unsatisfied, []);
  assert.ok(near(shapes[1].points[0].x, 0) && near(shapes[1].points[0].y, 0));
  assert.ok(near(Math.hypot(shapes[1].points[1].x - shapes[1].points[0].x, shapes[1].points[1].y - shapes[1].points[0].y), 10));
});

test("tangent line to circle", () => {
  const { shapes, unsatisfied } = solveConstraints([L(1, [-50, 30], [50, 30]), C(2, [0, 0], 20)], [{ id: "t", type: "tangent", line: 1, circle: 2 }]);
  assert.deepEqual(unsatisfied, []);
  assert.ok(near(Math.abs(shapes[0].points[0].y), 20));
});

test("angle between two lines and point distance", () => {
  const { shapes, unsatisfied } = solveConstraints([L(1, [0, 0], [100, 0]), L(2, [0, 0], [100, 10])], [{ id: "g", type: "angle", lines: [1, 2], value: 30 }, { id: "d", type: "distance", points: [{ id: 1, i: 0 }, { id: 2, i: 1 }], value: 50 }], [{ id: 1, i: 0 }, { id: 1, i: 1 }, { id: 2, i: 0 }]);
  assert.deepEqual(unsatisfied, []);
  const b = shapes[1].points;
  assert.ok(near(Math.atan2(b[1].y - b[0].y, b[1].x - b[0].x) * 180 / Math.PI, 30, 0.2));
  assert.ok(near(Math.hypot(b[1].x, b[1].y), 50, 0.1));
});

test("symmetric points about a line; constraints on deleted shapes are dropped", () => {
  const constraints: CadConstraint[] = [{ id: "s", type: "symmetric", points: [{ id: 2, i: 0 }, { id: 3, i: 0 }], line: 1 }];
  const { shapes, unsatisfied } = solveConstraints([L(1, [0, -100], [0, 100]), L(2, [30, 5], [40, 40]), L(3, [-10, 0], [-50, 50])], constraints, [{ id: 2, i: 0 }]);
  assert.deepEqual(unsatisfied, []);
  assert.ok(near(shapes[2].points[0].x, -30) && near(shapes[2].points[0].y, 5));
  assert.equal(pruneConstraints(constraints, [L(2, [0, 0], [1, 1]), L(3, [0, 0], [1, 1])]).length, 0);
});

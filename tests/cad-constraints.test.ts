import test from "node:test";
import assert from "node:assert/strict";
import { pruneConstraints, solveConstraints, type CadConstraint } from "../lib/cad-constraints";

const line = (id: number, x1: number, y1: number, x2: number, y2: number) => ({ id, type: "line", points: [{ x: x1, y: y1 }, { x: x2, y: y2 }] });
const near = (a: number, b: number, eps = 0.05) => assert.ok(Math.abs(a - b) <= eps, a + " ≈ " + b);

test("horizontal, vertical and length", () => {
  const constraints: CadConstraint[] = [{ id: "h", type: "horizontal", line: 1 }, { id: "l", type: "length", line: 1, value: 500 }, { id: "v", type: "vertical", line: 2 }];
  const { shapes, unsatisfied } = solveConstraints([line(1, 0, 0, 300, 40), line(2, 0, 0, 30, 200)], constraints);
  assert.deepEqual(unsatisfied, []);
  near(shapes[0].points[0].y, shapes[0].points[1].y);
  near(Math.hypot(shapes[0].points[1].x - shapes[0].points[0].x, shapes[0].points[1].y - shapes[0].points[0].y), 500);
  near(shapes[1].points[0].x, shapes[1].points[1].x);
});

test("a closed rectangle from four lines: coincident corners, perpendicular and fixed", () => {
  const lines = [line(1, 0, 0, 400, 10), line(2, 400, 10, 390, 300), line(3, 390, 300, 0, 290), line(4, 0, 290, 0, 0)];
  const constraints: CadConstraint[] = [
    { id: "f", type: "fixed", point: { id: 1, i: 0 }, x: 0, y: 0 },
    { id: "h", type: "horizontal", line: 1 },
    { id: "c1", type: "coincident", points: [{ id: 1, i: 1 }, { id: 2, i: 0 }] },
    { id: "c2", type: "coincident", points: [{ id: 2, i: 1 }, { id: 3, i: 0 }] },
    { id: "c3", type: "coincident", points: [{ id: 3, i: 1 }, { id: 4, i: 0 }] },
    { id: "c4", type: "coincident", points: [{ id: 4, i: 1 }, { id: 1, i: 0 }] },
    { id: "p1", type: "perpendicular", lines: [1, 2] },
    { id: "p2", type: "parallel", lines: [1, 3] },
    { id: "w", type: "length", line: 1, value: 600 },
    { id: "e", type: "length", line: 2, value: 300 }
  ];
  const { shapes, unsatisfied } = solveConstraints(lines, constraints);
  assert.deepEqual(unsatisfied, []);
  near(shapes[0].points[0].x, 0); near(shapes[0].points[0].y, 0);
  near(shapes[0].points[1].x, 600, 0.5); near(shapes[1].points[1].y, 300, 0.5);
});

test("pinned points stay put; conflicts are reported", () => {
  const { shapes } = solveConstraints([line(1, 0, 0, 100, 0)], [{ id: "l", type: "length", line: 1, value: 200 }], [{ id: 1, i: 0 }]);
  assert.deepEqual(shapes[0].points[0], { x: 0, y: 0 });
  near(shapes[0].points[1].x, 200);
  const conflict = solveConstraints([line(1, 0, 0, 100, 0)], [{ id: "a", type: "length", line: 1, value: 200 }, { id: "b", type: "length", line: 1, value: 300 }]);
  assert.ok(conflict.unsatisfied.length > 0);
});

test("radius, rectangle width and equal lengths", () => {
  const shapes = [{ id: 5, type: "circle", points: [{ x: 0, y: 0 }, { x: 50, y: 0 }] }, { id: 6, type: "rect", points: [{ x: 0, y: 0 }, { x: 100, y: 80 }] }, line(7, 0, 0, 100, 0), line(8, 0, 50, 300, 50)];
  const result = solveConstraints(shapes, [{ id: "r", type: "radius", circle: 5, value: 120 }, { id: "w", type: "width", rect: 6, value: 600 }, { id: "e", type: "equal", lines: [7, 8] }]).shapes;
  near(Math.hypot(result[0].points[1].x, result[0].points[1].y), 120);
  near(result[1].points[1].x - result[1].points[0].x, 600);
  near(Math.hypot(result[2].points[1].x - result[2].points[0].x, 0), Math.hypot(result[3].points[1].x - result[3].points[0].x, 0));
});

test("constraints on deleted shapes are dropped", () => {
  assert.equal(pruneConstraints([{ id: "h", type: "horizontal", line: 9 }], [line(1, 0, 0, 1, 1)]).length, 0);
  assert.equal(pruneConstraints([{ id: "h", type: "horizontal", line: 1 }], [line(1, 0, 0, 1, 1)]).length, 1);
});

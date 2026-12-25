import assert from "node:assert/strict";
import test from "node:test";
import { runCadScript } from "../lib/cad-script";

const SCR = `; a small AutoCAD script
-LAYER M Walls

LINE 0,0 100,0 @0,50 c
RECTANG 200,0 @300,100
CIRCLE 50,200 25
CIRCLE 150,200 D 40
_.ARC 0,300 50,350 100,300
POLYGON 6 300,300 I 50
TEXT 10,10 5 0 Ground floor plan
ZOOM E
DIMLINEAR 0,0 100,0 50,-20
PLINE 0,500 100,500 100,600 C
FOO 1,2
`;

test("AutoCAD scripts draw in AutoCAD coordinates (Y up), with layers and errors per command", () => {
  const r = runCadScript(SCR);
  const types = r.shapes.map(s => s.type);
  assert.deepEqual(types, ["line", "line", "line", "rect", "circle", "circle", "arc", "poly", "text", "dimension", "poly"]);
  assert.deepEqual(r.shapes[1].points, [{ x: 100, y: 0 }, { x: 100, y: -50 }]);
  assert.deepEqual(r.shapes[2].points[1], { x: 0, y: 0 });
  assert.deepEqual(r.shapes[3].points, [{ x: 200, y: 0 }, { x: 500, y: -100 }]);
  assert.equal(r.shapes[5].points[1].x - r.shapes[5].points[0].x, 20);
  assert.equal(r.shapes[8].text, "Ground floor plan");
  assert.equal(r.shapes[7].points.length, 6);
  assert.ok(r.shapes.every(s => s.layer === "Walls"));
  assert.ok(r.layers.includes("Walls"));
  assert.equal(r.errors.length, 1);
  assert.match(r.errors[0], /FOO/);
});

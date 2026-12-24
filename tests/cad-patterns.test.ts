import assert from "node:assert/strict";
import test from "node:test";
import { BUILTIN_HATCHES, parseLin, parsePat, patternHatchLines } from "../lib/cad-patterns";
import { effectiveStyle, linetypeDef } from "../lib/cad-styles";
import { buildCadDrawingDxf } from "../lib/cad-drawing-export";

const ACAD_LIN = `;; acad.lin sample (inches)
*BORDER,Border __ __ . __ __ . __ __ . __ __ . __ __ .
A,.5,-.25,.5,-.25,0,-.25
*FENCELINE1,Fenceline circle ----0-----0----0-----0----
A,.25,-.1,[CIRC1,ltypeshp.shx,x=-.1,s=.1],-.1,1
*GAS_LINE,Gas line ----GAS----GAS----GAS----GAS----
A,.5,-.2,["GAS",STANDARD,S=.1,U=0.0,X=-0.1,Y=-.05],-.25
`;
const ISO_LIN = `*ACAD_ISO02W100,ISO dash __ __ __
A,12,-3
`;
const ACAD_PAT = `*ANSI31, ANSI Iron, Brick, Stone masonry
45, 0,0, 0,.125
*AR-B816, 8x16 Block elevation stretcher bond
0, 0,0, 0,8
90, 0,0, 8,8, 8,-8
`;

test(".lin: names, inch conversion, complex types keep dashes", () => {
  const types = parseLin(ACAD_LIN);
  assert.deepEqual(types.map(t => t.name), ["BORDER", "FENCELINE1", "GAS_LINE"]);
  assert.deepEqual(types[0].pattern, [12.7, -6.35, 12.7, -6.35, 0, -6.35]);
  assert.deepEqual(types[2].pattern, [12.7, -5.08, -6.35]);
  assert.deepEqual(parseLin(ISO_LIN)[0].pattern, [12, -3]);
  assert.throws(() => parseLin("hello"));
});

test(".pat: families and units", () => {
  const pats = parsePat(ACAD_PAT, "inch");
  assert.equal(pats.length, 2);
  assert.deepEqual(pats[0].families[0], { angle: 45, x: 0, y: 0, dx: 0, dy: 3.175, dashes: [] });
  assert.deepEqual(parsePat("*X\n0,0,0,0,3\n")[0].families[0].dy, 3);
  assert.throws(() => parsePat("nothing here"));
});

test("pattern hatch stays inside the outline and follows the spacing", () => {
  const square = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }];
  const net = BUILTIN_HATCHES.find(p => p.name === "NET")!;
  const lines = patternHatchLines(square, net, 10);
  // 31.75 mm spacing → 4 lines each way (0 excluded/included depending on edge)
  assert.ok(lines.length >= 6 && lines.length <= 8, String(lines.length));
  for (const [a, b] of lines) for (const p of [a, b]) assert.ok(p.x >= -1e-6 && p.x <= 100 + 1e-6 && p.y >= -1e-6 && p.y <= 100 + 1e-6);
  const brick = patternHatchLines(square, BUILTIN_HATCHES.find(p => p.name === "BRICK")!, 2);
  assert.ok(brick.length > 10);
  assert.throws(() => patternHatchLines(square, BUILTIN_HATCHES[0], 0.001));
});

test("loaded line types draw, plot and export", () => {
  const custom = parseLin(ACAD_LIN);
  assert.equal(linetypeDef("lt:BORDER", custom).name, "BORDER");
  assert.ok(effectiveStyle({ id: 1, type: "line", points: [], layer: "0", linetype: "lt:BORDER" }, undefined, "#fff", custom).dash);
  const dxf = buildCadDrawingDxf([{ id: 1, type: "line", points: [{ x: 0, y: 0 }, { x: 10, y: 0 }], layer: "0", linetype: "lt:GAS_LINE" }], { linetypes: custom }).split("\r\n");
  assert.ok(dxf.includes("GAS_LINE"));
  assert.equal(linetypeDef("lt:MISSING", custom).name, "CONTINUOUS");
});

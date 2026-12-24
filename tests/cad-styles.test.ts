import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_DIM_STYLE, blockAttributes, createBlock, effectiveStyle, explodeGroup, formatDimension, insertBlock, withGroups } from "../lib/cad-styles";
import { buildCadDrawingDxf, buildCadDrawingSvg } from "../lib/cad-drawing-export";

const base = { id: 0, type: "line" as const, points: [], layer: "0" };

test("object style overrides layer style, layer overrides default", () => {
  const layer = { color: "#ff0000", linetype: "dashed" as const, lineweight: 0.5 };
  assert.equal(effectiveStyle(base, layer).color, "#ff0000");
  assert.equal(effectiveStyle(base, layer).linetype, "dashed");
  const own = effectiveStyle({ ...base, color: "#00ff00", linetype: "center" }, layer);
  assert.equal(own.color, "#00ff00");
  assert.equal(own.linetype, "center");
  assert.ok(own.dash);
  assert.equal(effectiveStyle(base).linetype, "continuous");
});

test("dimension precision and suffix", () => {
  assert.equal(formatDimension(12.345), "12.3 mm");
  assert.equal(formatDimension(12.345, { ...DEFAULT_DIM_STYLE, precision: 2, suffix: "" }), "12.35");
  assert.equal(formatDimension(12.6, { ...DEFAULT_DIM_STYLE, precision: 0 }), "13 mm");
});

test("blocks: define, insert scaled/rotated with attributes, explode", () => {
  const shapes = [
    { id: 1, type: "line" as const, points: [{ x: 10, y: 10 }, { x: 20, y: 10 }], layer: "0" },
    { id: 2, type: "text" as const, points: [{ x: 10, y: 12 }, { x: 14, y: 12 }], layer: "0", text: "M{{size}}" },
  ];
  const { block, shapes: after } = createBlock(shapes, [1, 2], "bolt", { x: 10, y: 10 }, 3);
  assert.deepEqual(block.shapes[0].points[0], { x: 0, y: 0 });
  assert.ok(after.every(s => s.group === 3));
  assert.deepEqual(blockAttributes(block), ["size"]);
  assert.throws(() => createBlock(shapes, [], "bolt", { x: 0, y: 0 }, 4));
  let id = 50;
  const inserted = insertBlock(block, { x: 100, y: 100 }, () => id++, 7, { scale: 2, rotation: 90, values: { size: "8" } });
  assert.equal(inserted.length, 2);
  assert.ok(inserted.every(s => s.group === 7));
  const end = inserted[0].points[1];
  assert.ok(Math.abs(end.x - 100) < 1e-6 && Math.abs(end.y - 120) < 1e-6);
  assert.equal(inserted[1].text, "M8");
  assert.equal(explodeGroup(inserted, 7)[0].group, undefined);
  assert.deepEqual(withGroups(inserted, [50]).sort(), [50, 51]);
});

test("DXF export writes line types, lineweight and true colour", () => {
  const dxf = buildCadDrawingDxf([{ id: 1, type: "line", points: [{ x: 0, y: 0 }, { x: 10, y: 0 }], layer: "A", linetype: "hidden", lineweight: 0.35, color: "#ff0000" }], { layerStyles: { A: { linetype: "center" } } });
  const lines = dxf.split("\r\n");
  assert.ok(lines.includes("LTYPE"));
  assert.ok(lines.includes("HIDDEN"));
  assert.ok(lines.includes("CENTER"));
  const line = lines.indexOf("LINE");
  const entity = lines.slice(line, line + 30);
  assert.ok(entity.includes("370") && entity.includes("35"));
  assert.ok(entity.includes("420") && entity.includes(String(0xff0000)));
});

test("SVG export dashes and dim precision", () => {
  const svg = buildCadDrawingSvg([
    { id: 1, type: "line", points: [{ x: 0, y: 0 }, { x: 10, y: 0 }], layer: "0", linetype: "dashed" },
    { id: 2, type: "dimension", points: [{ x: 0, y: 5 }, { x: 10.04, y: 5 }], layer: "0" },
  ], { dimStyle: { ...DEFAULT_DIM_STYLE, precision: 2 } });
  assert.match(svg, /stroke-dasharray/);
  assert.match(svg, /10\.04 mm/);
});

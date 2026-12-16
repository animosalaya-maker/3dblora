import test from "node:test";
import assert from "node:assert/strict";
import { buildFurnitureProductDxf } from "../lib/dxf";
import type { TableSpec, ChairSpec } from "../lib/furniture-products";

const table: TableSpec = {
  kind: "table", widthMm: 1200, depthMm: 700, heightMm: 750,
  topThicknessMm: 30, legSectionMm: 60, legInsetMm: 50, finish: "oak"
};
const chair: ChairSpec = {
  kind: "chair", widthMm: 460, depthMm: 480, heightMm: 900,
  seatHeightMm: 450, seatThicknessMm: 25, legSectionMm: 40,
  backrestThicknessMm: 20, finish: "walnut"
};

test("table DXF includes millimetre units, elevations and panel/leg details", () => {
  const dxf = buildFurnitureProductDxf(table);
  assert.match(dxf, /\$INSUNITS\r\n70\r\n4/);
  assert.match(dxf, /TABLE FRONT ELEVATION/);
  assert.match(dxf, /TABLE TOP x1/);
  assert.match(dxf, /TABLE LEG x4/);
  assert.match(dxf, /0\r\nEOF/);
});

test("chair DXF includes chair elevations and all concept cut-part groups", () => {
  const dxf = buildFurnitureProductDxf(chair);
  assert.match(dxf, /CHAIR FRONT ELEVATION/);
  assert.match(dxf, /CHAIR SEAT x1/);
  assert.match(dxf, /REAR CHAIR UPRIGHT x2/);
  assert.match(dxf, /BACKREST SLAT x3/);
});

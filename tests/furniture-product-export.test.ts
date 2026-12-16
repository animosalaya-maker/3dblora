import test from "node:test";
import assert from "node:assert/strict";
import { buildFurnitureProductDxf } from "../lib/dxf";
import type { TableSpec, ChairSpec, BedSpec, ShelfSpec } from "../lib/furniture-products";

const table: TableSpec = {
  kind: "table", widthMm: 1200, depthMm: 700, heightMm: 750,
  topThicknessMm: 30, legSectionMm: 60, legInsetMm: 50, finish: "oak"
};
const chair: ChairSpec = {
  kind: "chair", widthMm: 460, depthMm: 480, heightMm: 900,
  seatHeightMm: 450, seatThicknessMm: 25, legSectionMm: 40,
  backrestThicknessMm: 20, finish: "walnut"
};
const bed: BedSpec = {
  kind: "bed", widthMm: 1600, lengthMm: 2000, headboardHeightMm: 1100,
  platformHeightMm: 350, railThicknessMm: 30, slatCount: 14, finish: "oak"
};
const shelf: ShelfSpec = {
  kind: "shelf", widthMm: 900, heightMm: 1800, depthMm: 350,
  boardThicknessMm: 18, shelfCount: 4, finish: "walnut"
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

test("bed DXF includes bed elevations, slat count and cut parts", () => {
  const dxf = buildFurnitureProductDxf(bed);
  assert.match(dxf, /BED FRONT ELEVATION/);
  assert.match(dxf, /SLATS: 14/);
  assert.match(dxf, /BED SIDE RAIL x2/);
  assert.match(dxf, /BED SLAT x14/);
  assert.match(dxf, /\$INSUNITS\r\n70\r\n4/);
});

test("shelf DXF includes elevations and requested adjustable shelves", () => {
  const dxf = buildFurnitureProductDxf(shelf);
  assert.match(dxf, /SHELF FRONT ELEVATION/);
  assert.match(dxf, /ADJUSTABLE SHELF x4/);
  assert.match(dxf, /SHELF SIDE PANEL x2/);
  assert.match(dxf, /BACK PANEL x1/);
});

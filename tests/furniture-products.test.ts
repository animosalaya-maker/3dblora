import test from "node:test";
import assert from "node:assert/strict";
import { buildFurnitureProductCutList, validateFurnitureProduct, type BedSpec, type ShelfSpec, type ChairSpec, type TableSpec } from "../lib/furniture-products";

const table: TableSpec = {
  kind: "table", widthMm: 1200, depthMm: 700, heightMm: 750,
  topThicknessMm: 30, legSectionMm: 60, legInsetMm: 50, finish: "oak"
};

const chair: ChairSpec = {
  kind: "chair", widthMm: 460, depthMm: 480, heightMm: 900,
  seatHeightMm: 450, seatThicknessMm: 25, legSectionMm: 40,
  backrestThicknessMm: 20, finish: "walnut"
};

test("valid table model produces a dimension-driven cut list", () => {
  assert.deepEqual(validateFurnitureProduct(table), []);
  const result = buildFurnitureProductCutList(table);
  assert.equal(result.parts.find(part => part.part === "Table top")?.lengthMm, 1200);
  assert.equal(result.parts.find(part => part.part === "Table leg")?.quantity, 4);
  assert.equal(result.parts.find(part => part.part === "Long apron")?.quantity, 2);
  assert.ok(result.warnings.some(warning => warning.includes("structural design")));
});

test("valid chair model produces seat, legs, rails and backrest slats", () => {
  assert.deepEqual(validateFurnitureProduct(chair), []);
  const result = buildFurnitureProductCutList(chair);
  assert.equal(result.parts.find(part => part.part === "Chair seat")?.quantity, 1);
  assert.equal(result.parts.find(part => part.part === "Front chair leg")?.quantity, 2);
  assert.equal(result.parts.find(part => part.part === "Rear chair upright")?.quantity, 2);
  assert.equal(result.parts.find(part => part.part === "Backrest slat")?.quantity, 3);
});

test("table validation rejects non-finite, fractional and unsafe geometry", () => {
  assert.ok(validateFurnitureProduct({ ...table, widthMm: Number.NaN }).length > 0);
  assert.ok(validateFurnitureProduct({ ...table, heightMm: 750.5 }).length > 0);
  assert.ok(validateFurnitureProduct({ ...table, legInsetMm: 250 }).some(error => error.includes("المسافة الصافية")));
  assert.throws(() => buildFurnitureProductCutList({ ...table, widthMm: Number.POSITIVE_INFINITY }));
});

test("chair validation rejects impossible seat and backrest relationships", () => {
  assert.ok(validateFurnitureProduct({ ...chair, seatHeightMm: 600 }).length > 0);
  assert.ok(validateFurnitureProduct({ ...chair, heightMm: 650, seatHeightMm: 550 }).some(error => error.includes("مسند الظهر")));
  assert.ok(validateFurnitureProduct({ ...chair, widthMm: 350, legSectionMm: 80 }).some(error => error.includes("العرض الصافي")));
});

test("unsupported product kinds and finishes are rejected", () => {
  assert.ok(validateFurnitureProduct({ ...table, finish: "chrome" as TableSpec["finish"] }).some(error => error.includes("الخامة")));
  assert.ok(validateFurnitureProduct({ ...table, kind: "sofa" } as unknown as TableSpec).some(error => error.includes("نوع قطعة الأثاث")));
});


const bed: BedSpec = {
  kind: "bed", widthMm: 1600, lengthMm: 2000, headboardHeightMm: 1100,
  platformHeightMm: 350, railThicknessMm: 30, slatCount: 12, finish: "oak"
};
const shelf: ShelfSpec = {
  kind: "shelf", widthMm: 900, heightMm: 1800, depthMm: 300,
  boardThicknessMm: 18, shelfCount: 4, finish: "oak"
};

test("bed model validates and creates platform, rails, headboard and support slats", () => {
  assert.deepEqual(validateFurnitureProduct(bed), []);
  const result = buildFurnitureProductCutList(bed);
  assert.equal(result.parts.find(part => part.part === "Bed side rail")?.quantity, 2);
  assert.equal(result.parts.find(part => part.part === "Bed support slat")?.quantity, 12);
  assert.ok(result.warnings.some(warning => warning.includes("human-load")));
});

test("shelving model validates and creates carcass, shelves and back panel", () => {
  assert.deepEqual(validateFurnitureProduct(shelf), []);
  const result = buildFurnitureProductCutList(shelf);
  assert.equal(result.parts.find(part => part.part === "Shelf side panel")?.quantity, 2);
  assert.equal(result.parts.find(part => part.part === "Adjustable/fixed shelf")?.quantity, 4);
  assert.equal(result.parts.find(part => part.part === "Back panel")?.thicknessMm, 9);
});

test("bed and shelving reject invalid dimensions and counts", () => {
  assert.ok(validateFurnitureProduct({ ...bed, slatCount: 2 }).length > 0);
  assert.ok(validateFurnitureProduct({ ...bed, widthMm: 800.5 }).length > 0);
  assert.ok(validateFurnitureProduct({ ...shelf, shelfCount: 0 }).length > 0);
  assert.ok(validateFurnitureProduct({ ...shelf, heightMm: 3000 }).length > 0);
  assert.throws(() => buildFurnitureProductCutList({ ...shelf, boardThicknessMm: Number.NaN }));
});

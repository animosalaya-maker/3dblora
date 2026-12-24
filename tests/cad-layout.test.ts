import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_SHEET, buildCadSheetPdf, fitScale, planSheet, printColor, scaleLabel, sheetGeometry, sheetPrimitives, titleBlockCells } from "../lib/cad-layout";
import { PDFDocument } from "pdf-lib";
import type { CadExportShape } from "../lib/cad-drawing-export";

const rect: CadExportShape = { id: 1, type: "rect", points: [{ x: 0, y: 0 }, { x: 600, y: 400 }], layer: "0" };

test("sheet geometry follows ISO 5457 margins and paper orientation", () => {
  const a3 = sheetGeometry({ paper: "A3", orientation: "landscape" });
  assert.equal(a3.width, 420); assert.equal(a3.height, 297);
  assert.deepEqual(a3.frame, { x: 20, y: 10, w: 390, h: 277 });
  assert.equal(a3.titleBlock.w, 180);
  assert.equal(a3.titleBlock.x + a3.titleBlock.w, a3.frame.x + a3.frame.w);
  const a4p = sheetGeometry({ paper: "A4", orientation: "portrait" });
  assert.equal(a4p.width, 210); assert.equal(a4p.height, 297);
});

test("auto scale picks the largest standard scale that fits", () => {
  const vp = { x: 0, y: 0, w: 378, h: 229 };
  assert.equal(fitScale({ x: 0, y: 0, w: 600, h: 400 }, vp), 2);
  assert.equal(fitScale({ x: 0, y: 0, w: 100, h: 50 }, vp), 1);
  assert.equal(fitScale({ x: 0, y: 0, w: 30000, h: 10000 }, vp), 100);
  assert.equal(scaleLabel(50), "1:50");
});

test("model is drawn at true scale, centred in the viewport", () => {
  const plan = planSheet([rect], { ...DEFAULT_SHEET, scale: 5 });
  assert.equal(plan.scale, 5); assert.ok(plan.fits);
  const a = plan.toPaper({ x: 0, y: 0 }), b = plan.toPaper({ x: 600, y: 400 });
  assert.ok(Math.abs((b.x - a.x) - 120) < 1e-9 && Math.abs((b.y - a.y) - 80) < 1e-9);
  assert.ok(Math.abs((a.x + b.x) / 2 - (plan.viewport.x + plan.viewport.w / 2)) < 1e-9);
  assert.equal(planSheet([rect], { ...DEFAULT_SHEET, paper: "A4", scale: 1 }).fits, false);
});

test("line types, weights and print colours reach the sheet", () => {
  const shapes: CadExportShape[] = [{ ...rect, linetype: "hidden", lineweight: 0.5, color: "#d7e0e7" }, { id: 2, type: "line", points: [{ x: 0, y: 0 }, { x: 10, y: 0 }], layer: "0", color: "#cc0000" }];
  const sheet = { ...DEFAULT_SHEET, monochrome: false };
  const { strokes } = sheetPrimitives(shapes, {}, sheet, planSheet(shapes, sheet));
  assert.equal(strokes[0].width, 0.5); assert.ok(strokes[0].dash?.length); assert.equal(strokes[0].color, "#000000");
  assert.equal(strokes[1].color, "#cc0000"); assert.equal(strokes[1].width, 0.25);
  assert.equal(printColor("#cc0000", true), "#000000");
});

test("title block carries the sheet details and the scale", () => {
  const cells = titleBlockCells({ ...DEFAULT_SHEET, title: "لوح", drawingNo: "BL-1" }, 20, sheetGeometry(DEFAULT_SHEET).titleBlock);
  assert.ok(cells.some(c => c.value === "1:20")); assert.ok(cells.some(c => c.value === "لوح")); assert.ok(cells.some(c => c.value === "BL-1"));
});

test("PDF is one page of the chosen paper size", async () => {
  const bytes = await buildCadSheetPdf([rect, { id: 3, type: "dimension", points: [{ x: 0, y: 450 }, { x: 600, y: 450 }], layer: "0" }], {}, { ...DEFAULT_SHEET, paper: "A4", title: "Base plate" });
  assert.equal(Buffer.from(bytes.slice(0, 5)).toString("latin1"), "%PDF-");
  const doc = await PDFDocument.load(bytes);
  assert.equal(doc.getPageCount(), 1);
  const { width, height } = doc.getPage(0).getSize();
  assert.ok(Math.abs(width - 297 * 72 / 25.4) < 0.01 && Math.abs(height - 210 * 72 / 25.4) < 0.01);
  assert.equal(doc.getTitle(), "Base plate");
});

test("layouts: legacy single sheet becomes one sheet with one viewport", async () => {
  const { layoutSheets } = await import("../lib/cad-layout");
  const sheets = layoutSheets({ sheet: { ...DEFAULT_SHEET, paper: "A4", scale: 10, title: "X" } });
  assert.equal(sheets.length, 1); assert.equal(sheets[0].viewports.length, 1);
  assert.equal(sheets[0].viewports[0].scale, 10); assert.equal(sheets[0].title, "X");
});

test("viewports: own scale, centre, hidden layers, kept inside the frame", async () => {
  const { planViewport, clampViewport } = await import("../lib/cad-layout");
  const shapes: CadExportShape[] = [rect, { id: 2, type: "line", points: [{ x: 0, y: 0 }, { x: 10, y: 10 }], layer: "H" }];
  const vp = { id: 1, title: "", x: 100, y: 50, w: 100, h: 100, scale: 2, cx: 300, cy: 200, hiddenLayers: ["H"] };
  const plan = planViewport(shapes, vp);
  assert.equal(plan.visible.length, 1); assert.equal(plan.scale, 2);
  const c = plan.toPaper({ x: 300, y: 200 });
  assert.ok(Math.abs(c.x - 150) < 1e-9 && Math.abs(c.y - 100) < 1e-9);
  const p = plan.toPaper({ x: 400, y: 200 }); assert.ok(Math.abs(p.x - 200) < 1e-9);
  const clamped = clampViewport({ ...vp, x: 1000, y: -50, w: 5000 }, { paper: "A4", orientation: "landscape" });
  assert.equal(clamped.x, 20); assert.equal(clamped.y, 10); assert.equal(clamped.w, 267);
});

test("layout PDF has one page per sheet, each in its own paper size", async () => {
  const { buildCadLayoutPdf, layoutSheets } = await import("../lib/cad-layout");
  const a3 = layoutSheets({})[0];
  const a4 = { ...a3, id: 2, name: "L2", paper: "A4" as const, viewports: [{ ...a3.viewports[0], id: 1, w: 100, h: 80 }, { id: 2, title: "Detail A", x: 150, y: 20, w: 60, h: 60, scale: 1, cx: 0, cy: 0, hiddenLayers: [] }] };
  const doc = await PDFDocument.load(await buildCadLayoutPdf([rect], {}, [a3, a4]));
  assert.equal(doc.getPageCount(), 2);
  assert.ok(Math.abs(doc.getPage(0).getSize().width - 420 * 72 / 25.4) < 0.01);
  assert.ok(Math.abs(doc.getPage(1).getSize().width - 297 * 72 / 25.4) < 0.01);
});

test("saved layouts pass the project schema", async () => {
  const { engineeringProjectModelSchema } = await import("../lib/engineering");
  const { layoutSheets } = await import("../lib/cad-layout");
  const r = engineeringProjectModelSchema.safeParse({ schemaVersion: 1, domain: "engineering", kind: "custom-product", units: "mm", dimensions: { width: 1, height: 1, depth: 1 }, parameters: {}, customParts: [], cadDrawing: { shapes: [], layers: ["0"], sheets: layoutSheets({}, "2026-12-25") } });
  assert.ok(r.success);
});

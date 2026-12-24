import assert from "node:assert/strict";
import test from "node:test";
import { PDFDocument, PDFName, PDFDict } from "pdf-lib";
import { pdfVisualRuns } from "../lib/pdf-arabic";
import { drawPdfText, embedArabicPdfFonts } from "../lib/pdf-fonts";

test("mixed Arabic/Latin lines are laid out right to left, runs kept logical", () => {
  assert.deepEqual(pdfVisualRuns("Plain latin"), ["Plain latin"]);
  assert.deepEqual(pdfVisualRuns("لوح قاعدة 600×400"), ["600×400", " ", "قاعدة", " ", "لوح"]);
  assert.deepEqual(pdfVisualRuns("الجهة · Company"), ["Company", " · ", "الجهة"]);
});

test("Latin text drawn with the Arabic font falls back to Helvetica (Noto Sans Arabic has no Latin glyphs)", async () => {
  const pdf = await PDFDocument.create();
  const { regular } = await embedArabicPdfFonts(pdf);
  const page = pdf.addPage([300, 100]);
  drawPdfText(page, "CUT LIST", { x: 10, y: 50, size: 10, font: regular });
  drawPdfText(page, "باب · Door", { x: 10, y: 20, size: 10, font: regular });
  const doc = await PDFDocument.load(await pdf.save());
  const fonts = doc.getPage(0).node.Resources()?.lookup(PDFName.of("Font"), PDFDict);
  const names = fonts!.keys().map(k => String((fonts!.lookup(k, PDFDict).get(PDFName.of("BaseFont")))));
  assert.ok(names.some(n => n.includes("Helvetica")));
  assert.ok(names.some(n => n.includes("NotoSansArabic")));
});

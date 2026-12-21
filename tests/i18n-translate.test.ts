import test from "node:test";
import assert from "node:assert/strict";
import { localeDir, localeFromCookie, translateText } from "../lib/i18n/translate";

const dict = { "حفظ المشروع": "Save project", "نسخة #": "Version #", "تم الدمج مع النسخة # و#": "Merged with version # and #", "الطبقة": "Layer" };

test("translates exact text, keeping surrounding spaces", () => {
  assert.equal(translateText("حفظ المشروع", dict), "Save project");
  assert.equal(translateText("  حفظ   المشروع ", dict), " Save project ");
});

test("numbers are matched with # placeholders", () => {
  assert.equal(translateText("نسخة 12", dict), "Version 12");
  assert.equal(translateText("تم الدمج مع النسخة 3 و4", dict), "Merged with version 3 and 4");
});

test("edge punctuation is kept and made Latin", () => {
  assert.equal(translateText("الطبقة: ", dict), "Layer: ");
  assert.equal(translateText(" · الطبقة؟", dict), " · Layer?");
});

test("unknown or non-Arabic text is left alone", () => {
  assert.equal(translateText("Unknown", dict), null);
  assert.equal(translateText("نص غير معروف", dict), null);
});

test("locale helpers", () => {
  assert.equal(localeFromCookie("a=1; blora-lang=tr"), "tr");
  assert.equal(localeFromCookie("blora-lang=xx"), "ar");
  assert.equal(localeFromCookie(undefined), "ar");
  assert.equal(localeDir("en"), "ltr");
  assert.equal(localeDir("ar"), "rtl");
});

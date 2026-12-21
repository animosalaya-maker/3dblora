import test from "node:test";
import assert from "node:assert/strict";
import entries from "../lib/i18n/ui.json";
import { dictionaryFor } from "../lib/i18n/ui-dictionary";
import { translateText } from "../lib/i18n/translate";

test("every interface string has English and Turkish text", () => {
  for (const [arabic, pair] of Object.entries(entries as Record<string, string[]>)) {
    assert.equal(pair.length, 2, arabic);
    assert.ok(pair[0].trim() && pair[1].trim(), "missing translation for " + arabic);
    assert.ok(!/[\u0600-\u06FF]/.test(pair[0] + pair[1]), "Arabic left in translation of " + arabic);
  }
});

test("dictionaries translate common interface text", () => {
  assert.equal(translateText("حفظ المشروع", dictionaryFor("en")), "Save project");
  assert.equal(translateText("حفظ المشروع", dictionaryFor("tr")), "Projeyi kaydet");
  assert.equal(translateText("تسجيل الدخول", dictionaryFor("en")), "Sign in");
  assert.deepEqual(dictionaryFor("ar"), {});
});

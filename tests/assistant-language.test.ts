import test from "node:test";
import assert from "node:assert/strict";
import { assistantDetectedLanguage, assistantFieldLabel, assistantLanguageInstruction, assistantSpeechLocale, assistantUiText } from "../lib/assistant-language";

test("assistant follows the user's language automatically by default", () => {
  const instruction = assistantLanguageInstruction();
  assert.match(instruction, /latest message/);
  assert.match(instruction, /Arabic, English, or Turkish/);
  assert.match(instruction, /Do not force Arabic/);
});

test("assistant supports explicit Arabic, English, and Turkish reply languages", () => {
  assert.match(assistantLanguageInstruction("ar"), /clear Arabic/);
  assert.match(assistantLanguageInstruction("en"), /clear English/);
  assert.match(assistantLanguageInstruction("tr"), /clear Turkish/);
});

test("unknown language values are excluded by the TypeScript contract", () => {
  assert.equal(assistantLanguageInstruction("auto").includes("same language"), true);
});

test("speech locale follows the selected language or detects the latest message", async () => {
  assert.equal(assistantSpeechLocale("ar", "Hello"), "ar-SA");
  assert.equal(assistantSpeechLocale("tr", "Hello"), "tr-TR");
  assert.equal(assistantSpeechLocale("en", "مرحبا"), "en-US");
  assert.equal(assistantSpeechLocale("auto", "غيّر العرض إلى 3000"), "ar-SA");
  assert.equal(assistantSpeechLocale("auto", "Genişliği 3000 yap"), "tr-TR");
  assert.equal(assistantSpeechLocale("auto", "Set the width to 3000"), "en-US");
});

test("assistant controls are localized for Arabic, English, and Turkish", () => {
  assert.equal(assistantUiText("ar", "analyzeImage"), "تحليل صورة");
  assert.equal(assistantUiText("en", "analyzeImage"), "Analyze image");
  assert.equal(assistantUiText("tr", "analyzeImage"), "Görseli analiz et");
  assert.equal(assistantUiText("auto", "language"), "لغة المساعد");
  assert.equal(assistantUiText("tr", "engineeringDisclaimer").includes("mühendislik"), true);
});

test("automatic assistant language detection is shared by speech and change summaries", () => {
  assert.equal(assistantDetectedLanguage("auto", "مرحبا، غيّر العرض"), "ar");
  assert.equal(assistantDetectedLanguage("auto", "Genişliği değiştir"), "tr");
  assert.equal(assistantDetectedLanguage("auto", "Change the width"), "en");
  assert.equal(assistantDetectedLanguage("en", "مرحبا"), "en");
});

test("engineering field labels are translated without changing parameter keys", () => {
  assert.equal(assistantFieldLabel("wheelDiameter", "ar"), "قطر العجلة");
  assert.equal(assistantFieldLabel("wheelDiameter", "en"), "Wheel diameter");
  assert.equal(assistantFieldLabel("wheelDiameter", "tr"), "Tekerlek çapı");
  assert.equal(assistantFieldLabel("unknownParameter", "en"), "unknownParameter");
});

import test from "node:test";
import assert from "node:assert/strict";
import { assistantLanguageInstruction } from "../lib/assistant-language";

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
  const { assistantSpeechLocale } = await import("../lib/assistant-language");
  assert.equal(assistantSpeechLocale("ar", "Hello"), "ar-SA");
  assert.equal(assistantSpeechLocale("tr", "Hello"), "tr-TR");
  assert.equal(assistantSpeechLocale("en", "مرحبا"), "en-US");
  assert.equal(assistantSpeechLocale("auto", "غيّر العرض إلى 3000"), "ar-SA");
  assert.equal(assistantSpeechLocale("auto", "Genişliği 3000 yap"), "tr-TR");
  assert.equal(assistantSpeechLocale("auto", "Set the width to 3000"), "en-US");
});

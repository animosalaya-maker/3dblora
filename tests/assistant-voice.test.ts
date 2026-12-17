import test from "node:test";
import assert from "node:assert/strict";
import { speakableText, speechLang } from "../lib/assistant-voice";

test("speechLang picks explicit and guessed languages", () => {
  assert.equal(speechLang("ar"), "ar-SA");
  assert.equal(speechLang("en"), "en-US");
  assert.equal(speechLang("tr"), "tr-TR");
  assert.equal(speechLang("auto", "مرحبا"), "ar-SA");
  assert.equal(speechLang("auto", "Merhaba, nasılsın"), "tr-TR");
  assert.equal(speechLang("auto", "Hello there"), "en-US");
  assert.equal(speechLang("auto"), "ar-SA");
});

test("speakableText removes markdown, code and links", () => {
  assert.equal(speakableText("**مهم**: راجع [الرابط](https://x.y) ثم `L` ```code```"), "مهم : راجع الرابط ثم L");
  assert.equal(speakableText("a".repeat(3000)).length, 1500);
});

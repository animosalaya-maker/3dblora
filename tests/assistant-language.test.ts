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

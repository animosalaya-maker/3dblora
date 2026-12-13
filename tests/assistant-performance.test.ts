import test from "node:test";
import assert from "node:assert/strict";
import { assistantGenerationConfig } from "../lib/assistant-generation";

test("assistant uses low thinking and a bounded JSON response for faster CAD edits", () => {
  assert.equal(assistantGenerationConfig.responseMimeType, "application/json");
  assert.equal(assistantGenerationConfig.thinkingConfig.thinkingLevel, "LOW");
  assert.equal(assistantGenerationConfig.maxOutputTokens, 512);
});

import test from "node:test";
import assert from "node:assert/strict";
import { assistantGenerationConfig, assistantRequestTimeoutMs, extractGeminiText, geminiFinishReason } from "../lib/assistant-generation";

test("assistant uses low thinking and a bounded JSON response for faster CAD edits", () => {
  assert.equal(assistantGenerationConfig.responseMimeType, "application/json");
  assert.equal(assistantRequestTimeoutMs, 58_000);
  assert.ok(assistantRequestTimeoutMs < 65_000, "server timeout must leave room before the editor client timeout");
  assert.equal(assistantGenerationConfig.thinkingConfig.thinkingLevel, "LOW");
  assert.ok(assistantGenerationConfig.maxOutputTokens >= 512 && assistantGenerationConfig.maxOutputTokens <= 2048);
});

test("assistant extracts Gemini JSON text and ignores thought parts and code fences", () => {
  const payload = { candidates: [{ finishReason: "STOP", content: { parts: [
    { text: "internal reasoning", thought: true },
    { text: "```json\n{\"reply\":\"تم\",\"commands\":[]}\n```" }
  ] } }] };
  assert.equal(extractGeminiText(payload), "{\"reply\":\"تم\",\"commands\":[]}");
  assert.equal(geminiFinishReason(payload), "STOP");
  assert.equal(extractGeminiText({ candidates: [] }), null);
  assert.equal(extractGeminiText(null), null);
  assert.equal(geminiFinishReason({ candidates: [{ finishReason: "MAX_TOKENS" }] }), "MAX_TOKENS");
});

import test from "node:test";
import assert from "node:assert/strict";
import { createGeminiAssistantProvider, getGeminiModel } from "../lib/assistant-provider";

test("Gemini provider keeps the API key in the server request header", async () => {
  let capturedUrl = "";
  let capturedInit: RequestInit | undefined;
  const provider = createGeminiAssistantProvider(async (input, init) => {
    capturedUrl = String(input);
    capturedInit = init;
    return new Response("{}", { status: 200 });
  });
  const response = await provider.generateContent("gemini-3.7-flash", "server-secret", {
    body: JSON.stringify({ contents: [] }),
    signal: AbortSignal.timeout(1000)
  });
  assert.equal(response.status, 200);
  assert.equal(capturedUrl, "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.7-flash:generateContent");
  const headers = new Headers(capturedInit?.headers);
  assert.equal(headers.get("x-goog-api-key"), "server-secret");
  assert.equal(headers.get("content-type"), "application/json");
  assert.equal(capturedInit?.method, "POST");
});

test("Gemini provider rejects model path injection and missing credentials before fetch", async () => {
  let calls = 0;
  const provider = createGeminiAssistantProvider(async () => {
    calls += 1;
    return new Response("{}", { status: 200 });
  });
  await assert.rejects(() => provider.generateContent("../other", "key", {}), /INVALID_ASSISTANT_MODEL/);
  await assert.rejects(() => provider.generateContent("gemini-3.7-flash", " ", {}), /ASSISTANT_API_KEY_MISSING/);
  assert.equal(calls, 0);
});

test("configured Gemini model falls back safely when the environment value is invalid", () => {
  const previous = process.env.GEMINI_MODEL;
  process.env.GEMINI_MODEL = "../unsafe";
  assert.equal(getGeminiModel(), "gemini-3.7-flash");
  if (previous === undefined) delete process.env.GEMINI_MODEL;
  else process.env.GEMINI_MODEL = previous;
});

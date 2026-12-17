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
  assert.throws(() => provider.generateContent("../other", "key", {}), /INVALID_ASSISTANT_MODEL/);
  assert.throws(() => provider.generateContent("gemini-3.7-flash", " ", {}), /ASSISTANT_API_KEY_MISSING/);
  assert.equal(calls, 0);
});

test("configured Gemini model falls back safely when the environment value is invalid", () => {
  const previous = process.env.GEMINI_MODEL;
  const previousFast = process.env.GEMINI_MODEL_FAST;
  process.env.GEMINI_MODEL = "../unsafe";
  delete process.env.GEMINI_MODEL_FAST;
  assert.equal(getGeminiModel(), "gemini-3.7-flash");
  if (previous === undefined) delete process.env.GEMINI_MODEL;
  else process.env.GEMINI_MODEL = previous;
  if (previousFast === undefined) delete process.env.GEMINI_MODEL_FAST;
  else process.env.GEMINI_MODEL_FAST = previousFast;
});

test("fast and complex Gemini models are independently configurable with a shared fallback", () => {
  const previous = { base: process.env.GEMINI_MODEL, fast: process.env.GEMINI_MODEL_FAST, complex: process.env.GEMINI_MODEL_COMPLEX };
  process.env.GEMINI_MODEL = "gemini-base";
  process.env.GEMINI_MODEL_FAST = "gemini-fast";
  process.env.GEMINI_MODEL_COMPLEX = "gemini-complex";
  assert.equal(getGeminiModel("fast"), "gemini-fast");
  assert.equal(getGeminiModel("complex"), "gemini-complex");
  delete process.env.GEMINI_MODEL_COMPLEX;
  assert.equal(getGeminiModel("complex"), "gemini-base");
  if (previous.base === undefined) delete process.env.GEMINI_MODEL; else process.env.GEMINI_MODEL = previous.base;
  if (previous.fast === undefined) delete process.env.GEMINI_MODEL_FAST; else process.env.GEMINI_MODEL_FAST = previous.fast;
  if (previous.complex === undefined) delete process.env.GEMINI_MODEL_COMPLEX; else process.env.GEMINI_MODEL_COMPLEX = previous.complex;
});

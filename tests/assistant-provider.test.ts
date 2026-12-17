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

test("assistant accepts real PDFs and summarises DXF drawings without sending geometry", async () => {
  const { hasMatchingImageSignature } = await import("../lib/assistant-image");
  const { summarizeDxfForAssistant } = await import("../lib/assistant-files");
  assert.equal(hasMatchingImageSignature(new TextEncoder().encode("%PDF-1.7\n"), "application/pdf"), true);
  assert.equal(hasMatchingImageSignature(new TextEncoder().encode("<html>"), "application/pdf"), false);
  const nl = String.fromCharCode(10);
  const dxf = ["0","SECTION","2","ENTITIES","0","LINE","8","Walls","10","0","20","0","11","1200","21","0",
    "0","CIRCLE","8","Holes","10","600","20","300","40","50","0","TEXT","8","Notes","10","0","20","400","40","20","1","Kitchen","0","ENDSEC","0","EOF",""].join(nl);
  const summary = summarizeDxfForAssistant(dxf);
  assert.match(summary, /line × 1/);
  assert.match(summary, /circle × 1/);
  assert.match(summary, /Walls/);
  assert.match(summary, /Kitchen/);
  assert.match(summarizeDxfForAssistant("not a dxf"), /تعذرت قراءة/);
});

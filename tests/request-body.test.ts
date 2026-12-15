import test from "node:test";
import assert from "node:assert/strict";
import { readRequestTextLimited } from "../lib/request-body";

test("bounded request reader accepts a body within the byte limit", async () => {
  const request = { headers: new Headers(), body: new Blob(['{"format":"pdf"}']).stream() };
  assert.equal(await readRequestTextLimited(request, 100), '{"format":"pdf"}');
});

test("bounded request reader rejects an oversized declared content length before reading", async () => {
  const request = { headers: new Headers({ "content-length": "10001" }), body: new Blob(["{}"]).stream() };
  assert.equal(await readRequestTextLimited(request, 10000), null);
});

test("bounded request reader enforces the byte limit for streamed bodies without content length", async () => {
  const request = {
    headers: new Headers(),
    body: new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('{"value":"'));
        controller.enqueue(new TextEncoder().encode("x".repeat(20)));
        controller.enqueue(new TextEncoder().encode('"}'));
        controller.close();
      }
    })
  };
  assert.equal(await readRequestTextLimited(request, 12), null);
});

test("bounded request reader preserves UTF-8 characters split across stream chunks", async () => {
  const bytes = new TextEncoder().encode('{"label":"باب"}');
  const request = {
    headers: new Headers(),
    body: new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(bytes.slice(0, 10));
        controller.enqueue(bytes.slice(10, 12));
        controller.enqueue(bytes.slice(12));
        controller.close();
      }
    })
  };
  assert.equal(await readRequestTextLimited(request, bytes.byteLength), '{"label":"باب"}');
});

test("bounded request reader rejects invalid limits", async () => {
  const request = { headers: new Headers(), body: new Blob(["{}"]).stream() };
  await assert.rejects(() => readRequestTextLimited(request, -1), RangeError);
});

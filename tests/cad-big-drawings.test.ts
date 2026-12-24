import assert from "node:assert/strict";
import test from "node:test";
import { gzipSync } from "node:zlib";
import { CadSpatialIndex, shapeBox } from "../lib/cad-spatial";
import { maxOf, minOf } from "../lib/array-bounds";
import { readModelRequestText } from "../lib/request-body";
import { engineeringProjectModelSchema } from "../lib/engineering";
import { diffModels, applyPatch } from "../lib/model-history";

const grid = (n: number) => Array.from({ length: n }, (_, i) => ({ id: i + 1, type: "line", points: [{ x: (i % 300) * 10, y: Math.floor(i / 300) * 10 }, { x: (i % 300) * 10 + 5, y: Math.floor(i / 300) * 10 + 5 }], layer: "0" }));

test("spatial index finds exactly the overlapping objects, in drawing order", () => {
  const shapes = [...grid(3000), { id: 99999, type: "line", points: [{ x: -1e6, y: 15 }, { x: 1e6, y: 15 }], layer: "0" }];
  const index = new CadSpatialIndex(shapes);
  const q = { minX: 98, minY: 8, maxX: 112, maxY: 22 };
  const brute = shapes.filter(s => { const b = shapeBox(s)!; return b.maxX >= q.minX && b.minX <= q.maxX && b.maxY >= q.minY && b.minY <= q.maxY; });
  assert.deepEqual(index.query(q).map(s => s.id), brute.map(s => s.id));
  assert.ok(index.near({ x: 0, y: 0 }, 1).some(s => s.id === 1));
  assert.equal(shapeBox({ id: 1, type: "circle", points: [{ x: 0, y: 0 }, { x: 3, y: 4 }] })!.maxX, 5);
});

test("min/max of 300 000 values without overflowing the stack", () => {
  const v = Array.from({ length: 300_000 }, (_, i) => i - 7);
  assert.equal(minOf(v), -7); assert.equal(maxOf(v), 299_992);
  assert.equal(minOf([]), Infinity);
});

test("100 000 objects pass the schema; gzip model bodies are read and limited", async () => {
  const model = { schemaVersion: 1, domain: "engineering", kind: "custom-product", units: "mm", dimensions: { width: 1, height: 1, depth: 1 }, parameters: {}, customParts: [], cadDrawing: { shapes: grid(100_000), layers: ["0"] } };
  assert.ok(engineeringProjectModelSchema.safeParse(model).success);
  const text = JSON.stringify({ model });
  const gz = gzipSync(text);
  assert.ok(gz.length * 5 < text.length);
  const req = (body: Uint8Array | string, headers: Record<string, string> = {}) => new Request("http://x/", { method: "POST", body: body as unknown as BodyInit, headers });
  assert.equal(await readModelRequestText(req(gz, { "content-encoding": "gzip" })), text);
  assert.equal(await readModelRequestText(req("{}")), "{}");
  assert.equal(await readModelRequestText(req(gz, { "content-encoding": "gzip" }), { compressed: 1000, text: 1e9 }), null);
  assert.equal(await readModelRequestText(req(gz, { "content-encoding": "gzip" }), { compressed: 1e9, text: 1000 }), null);
  await assert.rejects(() => readModelRequestText(req("not gzip", { "content-encoding": "gzip" })));
  await assert.rejects(() => readModelRequestText(req("x", { "content-encoding": "br" })));
});

test("history diff and undo stay fast on big drawings", () => {
  const a = { cadDrawing: { shapes: grid(100_000) } }, b = structuredClone(a);
  b.cadDrawing.shapes.forEach(s => { s.points[0].x += 1; });
  const t = Date.now(); const patch = diffModels(a, b); const back = applyPatch(b, patch, "undo");
  assert.ok(Date.now() - t < 5000, "took " + (Date.now() - t) + " ms");
  assert.deepEqual(back, a);
});

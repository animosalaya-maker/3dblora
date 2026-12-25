import test from "node:test";
import assert from "node:assert/strict";
import { clearOfflineDraft, isNetworkFailure, loadOfflineDraft, loadOfflineDraftAsync, offlineDraftWritten, saveOfflineDraft, type LargeDraftStore } from "../lib/offline-drafts";

function memory() {
  const map = new Map<string, string>();
  return { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => { map.set(k, v); }, removeItem: (k: string) => { map.delete(k); }, map };
}

test("offline drafts round-trip per project and clear", () => {
  const store = memory();
  assert.equal(saveOfflineDraft("p1", { width: 600 }, 3, store, new Date("2026-12-17T10:00:00Z")), true);
  assert.deepEqual(loadOfflineDraft("p1", store), { model: { width: 600 }, baseVersion: 3, savedAt: "2026-12-17T10:00:00.000Z" });
  assert.equal(loadOfflineDraft("p2", store), null);
  clearOfflineDraft("p1", store);
  assert.equal(loadOfflineDraft("p1", store), null);
});

test("corrupt or oversized drafts are ignored", () => {
  const store = memory();
  store.setItem("blora-offline:p", "{not json");
  assert.equal(loadOfflineDraft("p", store), null);
  store.setItem("blora-offline:p", JSON.stringify({ model: {}, savedAt: "x", baseVersion: 1.5 }));
  assert.equal(loadOfflineDraft("p", store), null);
  assert.equal(saveOfflineDraft("p", { big: "x".repeat(2_100_000) }, undefined, store, new Date(), null), false);
});

test("network failures are recognised", () => {
  assert.equal(isNetworkFailure(new TypeError("Failed to fetch"), true), true);
  assert.equal(isNetworkFailure(new Error("409"), true), false);
  assert.equal(isNetworkFailure(new Error("x"), false), true);
});

function bigStore(): LargeDraftStore & { map: Map<string, unknown> } {
  const map = new Map<string, unknown>();
  return { map, put: async (k, v) => { map.set(k, structuredClone(v)); }, get: async k => map.get(k), delete: async k => { map.delete(k); } };
}

test("big drawings are kept in the large store with a marker in localStorage", async () => {
  const store = memory(), large = bigStore();
  const shapes = Array.from({ length: 20_000 }, (_, i) => ({ id: i, type: "line", points: [{ x: i, y: 0 }, { x: i, y: 10 }], layer: "0" }));
  const model = { cadDrawing: { shapes, layers: ["0"] } };
  assert.equal(saveOfflineDraft("big", model, 4, store, new Date("2026-12-25T09:00:00Z"), large), true);
  await offlineDraftWritten();
  assert.ok(store.map.get("blora-offline:big")!.length < 100);
  assert.equal(loadOfflineDraft("big", store), null);
  const back = await loadOfflineDraftAsync<typeof model>("big", store, large);
  assert.equal(back?.model.cadDrawing.shapes.length, 20_000);
  assert.equal(back?.baseVersion, 4);
  // a text draft too big for localStorage also goes there
  assert.equal(saveOfflineDraft("txt", { notes: "x".repeat(2_100_000) }, undefined, store, new Date(), large), true);
  await offlineDraftWritten();
  assert.equal(((await loadOfflineDraftAsync<{ notes: string }>("txt", store, large))?.model.notes.length), 2_100_000);
  // a small draft replaces a big one, and clearing removes both
  assert.equal(saveOfflineDraft("big", { width: 1 }, undefined, store, new Date(), large), true);
  await new Promise(r => setTimeout(r, 0));
  assert.equal(large.map.has("blora-offline:big"), false);
  assert.deepEqual((await loadOfflineDraftAsync("big", store, large))?.model, { width: 1 });
  clearOfflineDraft("txt", store, large);
  await new Promise(r => setTimeout(r, 0));
  assert.equal(await loadOfflineDraftAsync("txt", store, large), null);
});

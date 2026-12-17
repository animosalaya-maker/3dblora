import test from "node:test";
import assert from "node:assert/strict";
import { clearOfflineDraft, isNetworkFailure, loadOfflineDraft, saveOfflineDraft } from "../lib/offline-drafts";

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
  assert.equal(saveOfflineDraft("p", { big: "x".repeat(2_100_000) }, undefined, store), false);
});

test("network failures are recognised", () => {
  assert.equal(isNetworkFailure(new TypeError("Failed to fetch"), true), true);
  assert.equal(isNetworkFailure(new Error("409"), true), false);
  assert.equal(isNetworkFailure(new Error("x"), false), true);
});

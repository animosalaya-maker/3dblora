import { test } from "node:test";
import assert from "node:assert/strict";
import { createLocalProject, isLocalProjectId, listLocalProjects, loadLocalProject, removeLocalProject } from "../lib/offline-projects";

class Mem { private m = new Map<string, string>(); get length() { return this.m.size; } key(i: number) { return [...this.m.keys()][i] ?? null; } getItem(k: string) { return this.m.get(k) ?? null; } setItem(k: string, v: string) { this.m.set(k, v); } removeItem(k: string) { this.m.delete(k); } }

test("a project started offline is kept, listed and removed after upload", () => {
  const store = new Mem();
  const id = createLocalProject({ name: "طاولة", category: "custom-product", model: { domain: "engineering" } }, store)!;
  assert.ok(isLocalProjectId(id));
  assert.equal(loadLocalProject(id, store)?.name, "طاولة");
  assert.deepEqual(listLocalProjects(store).map(p => p.id), [id]);
  removeLocalProject(id, store);
  assert.equal(loadLocalProject(id, store), null);
  assert.equal(isLocalProjectId("1b0f0c5e-aaaa-4bbb-8ccc-123456789012"), false);
});

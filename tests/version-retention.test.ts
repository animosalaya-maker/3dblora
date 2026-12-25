import test from "node:test";
import assert from "node:assert/strict";
import { KEEP_LATEST, pruneVersions, versionsToPrune, type VersionRow } from "../lib/version-retention";

const now = new Date("2026-12-25T12:00:00Z");
// 600 saves, one every 30 minutes going back ~12.5 days; every 25th is a manual save
const rows: VersionRow[] = Array.from({ length: 600 }, (_, i) => ({
  id: "v" + (i + 1), version: i + 1,
  note: (i + 1) % 25 === 0 ? "حفظ التصميم" : "حفظ تلقائي",
  createdAt: new Date(now.getTime() - (600 - i) * 30 * 60_000)
}));

test("retention keeps recent, first, daily, manual and latest versions; removes only old autosaves", () => {
  const gone = new Set(versionsToPrune(rows, now));
  assert.ok(gone.size > 0);
  const kept = rows.filter(r => !gone.has(r.id));
  const byVersion = (v: number) => rows[v - 1];
  assert.ok(!gone.has(byVersion(1).id), "first version");
  for (let v = 600; v > 600 - KEEP_LATEST; v--) assert.ok(!gone.has(byVersion(v).id), "latest " + v);
  for (const r of rows) {
    if (now.getTime() - r.createdAt.getTime() < 7 * 86_400_000) assert.ok(!gone.has(r.id), "recent " + r.version);
    if (r.note !== "حفظ تلقائي") assert.ok(!gone.has(r.id), "manual " + r.version);
  }
  for (const r of rows.filter(x => gone.has(x.id))) assert.equal(r.note, "حفظ تلقائي");
  const days = new Set(rows.map(r => r.createdAt.toISOString().slice(0, 10)));
  for (const day of days) {
    const last = rows.filter(r => r.createdAt.toISOString().slice(0, 10) === day).at(-1)!;
    assert.ok(!gone.has(last.id), "last of " + day);
  }
  assert.ok(kept.length < rows.length);
  assert.deepEqual(versionsToPrune(rows.slice(0, KEEP_LATEST), now), []);
});

test("pruning deletes only the chosen ids, scoped to the section, and never throws", async () => {
  const deleted: unknown[] = [];
  const db = {
    projectVersion: { findMany: async () => [], deleteMany: async () => ({ count: 0 }) },
    projectSectionVersion: { findMany: async () => rows, deleteMany: async (args: { where: { sectionId: string; id: { in: string[] } } }) => { deleted.push(args.where); return { count: args.where.id.in.length }; } }
  };
  const removed = await pruneVersions(db as never, { sectionId: "s1" }, now);
  assert.equal(removed, versionsToPrune(rows, now).length);
  assert.ok(deleted.every(w => (w as { sectionId: string }).sectionId === "s1"));
  const broken = { projectVersion: { findMany: async () => { throw new Error("db down"); } } };
  assert.equal(await pruneVersions(broken as never, { projectId: "p" }, now), 0);
});

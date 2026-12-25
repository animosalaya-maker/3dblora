// Saved versions keep a full copy of the design, so a busy project grows with every (auto)save.
// Owner-approved retention (2026-12-25) — what is always kept:
//   • the newest KEEP_LATEST versions,
//   • everything saved in the last KEEP_DAYS days,
//   • the first version,
//   • the last version of every day,
//   • manual saves (anything that is not an autosave), the newest KEEP_MANUAL of them.
// Only older autosaves that are none of the above are removed. Projects, sections and the latest model are
// never touched.

import type { PrismaClient } from "@prisma/client";

export const KEEP_LATEST = 30, KEEP_DAYS = 7, KEEP_MANUAL = 200;
export const AUTOSAVE_NOTES = new Set(["حفظ تلقائي"]);
/** Pruning runs on every PRUNE_EVERY-th save, to keep saving cheap. */
export const PRUNE_EVERY = 10;

export type VersionRow = { id: string; version: number; note: string | null; createdAt: Date };

export function versionsToPrune(rows: VersionRow[], now = new Date()): string[] {
  if (rows.length <= KEEP_LATEST) return [];
  const sorted = [...rows].sort((a, b) => b.version - a.version);
  const keep = new Set<string>(sorted.slice(0, KEEP_LATEST).map(r => r.id));
  keep.add(sorted[sorted.length - 1].id);
  const recent = now.getTime() - KEEP_DAYS * 86_400_000;
  const lastOfDay = new Set<string>();
  let manual = 0;
  for (const row of sorted) {
    if (row.createdAt.getTime() >= recent) keep.add(row.id);
    const day = row.createdAt.toISOString().slice(0, 10);
    if (!lastOfDay.has(day)) { lastOfDay.add(day); keep.add(row.id); }
    if (!AUTOSAVE_NOTES.has((row.note ?? "").trim()) && manual < KEEP_MANUAL) { manual++; keep.add(row.id); }
  }
  return sorted.filter(r => !keep.has(r.id)).map(r => r.id);
}

type VersionDb = Pick<PrismaClient, "projectVersion" | "projectSectionVersion">;

/** Removes old autosaves of one project or section (best effort; a failure never affects the save). */
export async function pruneVersions(db: VersionDb, target: { projectId: string } | { sectionId: string }, now = new Date()): Promise<number> {
  try {
    const select = { id: true, version: true, note: true, createdAt: true } as const;
    const rows: VersionRow[] = "projectId" in target
      ? await db.projectVersion.findMany({ where: { projectId: target.projectId }, select })
      : await db.projectSectionVersion.findMany({ where: { sectionId: target.sectionId }, select });
    const ids = versionsToPrune(rows, now);
    let removed = 0;
    for (let i = 0; i < ids.length; i += 500) {
      const chunk = ids.slice(i, i + 500);
      const done = "projectId" in target
        ? await db.projectVersion.deleteMany({ where: { projectId: target.projectId, id: { in: chunk } } })
        : await db.projectSectionVersion.deleteMany({ where: { sectionId: target.sectionId, id: { in: chunk } } });
      removed += done.count;
    }
    return removed;
  } catch {
    return 0;
  }
}

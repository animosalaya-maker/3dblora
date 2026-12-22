// Element-level permissions (spec §14): the project owner can lock parts; other members can't change,
// remove, lock or unlock them. Enforced on the server for every save path.

import { normalizeEngineeringCustomParts } from "./engineering-part-normalization";

type LockablePart = { code?: unknown; locked?: unknown };

// Parts are compared in their normalised form so a save that only re-normalises a part isn't a change.
function parts(model: unknown): Map<string, LockablePart> {
  const raw = model && typeof model === "object" ? (model as { customParts?: unknown }).customParts : undefined;
  const list: LockablePart[] = Array.isArray(raw) ? normalizeEngineeringCustomParts(raw) : [];
  const map = new Map<string, LockablePart>();
  for (const part of list) if (part && typeof part === "object" && typeof part.code === "string") map.set(part.code, part);
  return map;
}

/** Codes of locked parts that `next` would change, remove, lock or unlock; empty for the owner. */
export function lockViolations(current: unknown, next: unknown, isOwner: boolean): string[] {
  if (isOwner) return [];
  const before = parts(current), after = parts(next);
  const violations = new Set<string>();
  for (const [code, part] of before) {
    if (part.locked !== true) continue;
    const updated = after.get(code);
    if (!updated || JSON.stringify(updated) !== JSON.stringify(part)) violations.add(code);
  }
  for (const [code, part] of after) {
    const was = before.get(code);
    if (part.locked === true && was?.locked !== true) violations.add(code);
  }
  return [...violations].sort();
}

export const LOCK_ERROR = "بعض القطع مقفلة من صاحب المشروع ولا يمكن تعديلها أو حذفها أو فك قفلها: ";

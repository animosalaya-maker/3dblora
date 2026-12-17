// Keeps unsaved project work on this device while the connection is down, so nothing is lost.

export type OfflineDraft<T> = { model: T; baseVersion?: number; savedAt: string };
type Storage = Pick<globalThis.Storage, "getItem" | "setItem" | "removeItem">;

const key = (projectId: string) => "blora-offline:" + projectId;
const MAX_BYTES = 2_000_000;

function storage(): Storage | null {
  try { return typeof window === "undefined" ? null : window.localStorage; } catch { return null; }
}

export function saveOfflineDraft<T>(projectId: string, model: T, baseVersion?: number, store: Storage | null = storage(), now = new Date()): boolean {
  if (!store) return false;
  const draft: OfflineDraft<T> = { model, ...(baseVersion !== undefined ? { baseVersion } : {}), savedAt: now.toISOString() };
  const text = JSON.stringify(draft);
  if (text.length > MAX_BYTES) return false;
  try { store.setItem(key(projectId), text); return true; } catch { return false; }
}

export function loadOfflineDraft<T>(projectId: string, store: Storage | null = storage()): OfflineDraft<T> | null {
  if (!store) return null;
  try {
    const raw = store.getItem(key(projectId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as OfflineDraft<T>;
    if (!parsed || typeof parsed !== "object" || !parsed.model || typeof parsed.savedAt !== "string") return null;
    if (parsed.baseVersion !== undefined && !Number.isInteger(parsed.baseVersion)) return null;
    return parsed;
  } catch { return null; }
}

export function clearOfflineDraft(projectId: string, store: Storage | null = storage()): void {
  try { store?.removeItem(key(projectId)); } catch { /* storage unavailable */ }
}

/** A failed fetch (no response at all) or a browser that reports itself offline. */
export function isNetworkFailure(error: unknown, online = typeof navigator === "undefined" ? true : navigator.onLine): boolean {
  return !online || error instanceof TypeError;
}

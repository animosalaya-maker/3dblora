// Keeps unsaved project work on this device while the connection is down, so nothing is lost.
// Small drafts live in localStorage. Big drawings (localStorage holds only a few MB) go to IndexedDB, with a
// small marker left in localStorage so the draft is still found when the project opens again.

export type OfflineDraft<T> = { model: T; baseVersion?: number; savedAt: string };
type Storage = Pick<globalThis.Storage, "getItem" | "setItem" | "removeItem">;
/** Where big drafts are kept (IndexedDB in the browser; a stand-in in tests). */
export type LargeDraftStore = {
  put(key: string, value: unknown): Promise<void>;
  get(key: string): Promise<unknown>;
  delete(key: string): Promise<void>;
};

const key = (projectId: string) => "blora-offline:" + projectId;
const MAX_BYTES = 2_000_000;
/** Above this many drawing objects a draft is sent straight to the big store, without turning it into text first. */
const LARGE_SHAPES = 5_000;

function storage(): Storage | null {
  try { return typeof window === "undefined" ? null : window.localStorage; } catch { return null; }
}

let browserStore: LargeDraftStore | null | undefined;
function largeStore(): LargeDraftStore | null {
  if (browserStore !== undefined) return browserStore;
  try { browserStore = typeof indexedDB === "undefined" ? null : indexedDbStore(); } catch { browserStore = null; }
  return browserStore;
}

function indexedDbStore(): LargeDraftStore {
  let opened: Promise<IDBDatabase> | null = null;
  const open = () => opened ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("blora-offline", 1);
    request.onupgradeneeded = () => { if (!request.result.objectStoreNames.contains("drafts")) request.result.createObjectStore("drafts"); };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => { opened = null; reject(request.error); };
  });
  const run = <R>(mode: IDBTransactionMode, act: (store: IDBObjectStore) => IDBRequest<R>) => open().then(db => new Promise<R>((resolve, reject) => {
    const transaction = db.transaction("drafts", mode);
    const request = act(transaction.objectStore("drafts"));
    transaction.oncomplete = () => resolve(request.result);
    transaction.onerror = transaction.onabort = () => reject(transaction.error ?? request.error);
  }));
  return {
    put: async (k, value) => { await run("readwrite", store => store.put(value, k)); },
    get: k => run("readonly", store => store.get(k)),
    delete: async k => { await run("readwrite", store => store.delete(k)); }
  };
}

const shapeCount = (model: unknown) => {
  const shapes = (model as { cadDrawing?: { shapes?: unknown } } | null)?.cadDrawing?.shapes;
  return Array.isArray(shapes) ? shapes.length : 0;
};

function validDraft<T>(parsed: unknown): OfflineDraft<T> | null {
  const draft = parsed as OfflineDraft<T> | null;
  if (!draft || typeof draft !== "object" || !draft.model || typeof draft.savedAt !== "string") return null;
  if (draft.baseVersion !== undefined && !Number.isInteger(draft.baseVersion)) return null;
  return draft;
}

/**
 * Saves the draft. Returns true when it is (or is being) kept on this device. A big draft is written to
 * IndexedDB in the background; `written` resolves once that is done.
 */
export function saveOfflineDraft<T>(projectId: string, model: T, baseVersion?: number, store: Storage | null = storage(), now = new Date(), large: LargeDraftStore | null = largeStore()): boolean {
  if (!store) return false;
  const draft: OfflineDraft<T> = { model, ...(baseVersion !== undefined ? { baseVersion } : {}), savedAt: now.toISOString() };
  if (shapeCount(model) <= LARGE_SHAPES) {
    const text = JSON.stringify(draft);
    if (text.length <= MAX_BYTES) {
      try {
        store.setItem(key(projectId), text);
        void large?.delete(key(projectId)).catch(() => undefined);
        return true;
      } catch { /* storage full: try the big store */ }
    }
  }
  if (!large) return false;
  try { store.setItem(key(projectId), JSON.stringify({ large: true, savedAt: draft.savedAt })); } catch { return false; }
  lastWrite = large.put(key(projectId), draft).catch(() => { try { store.removeItem(key(projectId)); } catch { /* ignore */ } });
  return true;
}

let lastWrite: Promise<unknown> = Promise.resolve();
/** Resolves when the latest big-draft write has finished (for tests and for leaving the page). */
export const offlineDraftWritten = () => lastWrite.then(() => undefined);

/** Reads a small draft straight away; a big one needs loadOfflineDraftAsync. */
export function loadOfflineDraft<T>(projectId: string, store: Storage | null = storage()): OfflineDraft<T> | null {
  if (!store) return null;
  try {
    const raw = store.getItem(key(projectId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { large?: boolean };
    return parsed && parsed.large ? null : validDraft<T>(parsed);
  } catch { return null; }
}

export async function loadOfflineDraftAsync<T>(projectId: string, store: Storage | null = storage(), large: LargeDraftStore | null = largeStore()): Promise<OfflineDraft<T> | null> {
  if (!store) return null;
  let marker: { large?: boolean } | null = null;
  try { marker = JSON.parse(store.getItem(key(projectId)) ?? "null"); } catch { return null; }
  if (!marker) return null;
  if (!marker.large) return validDraft<T>(marker);
  if (!large) return null;
  try { return validDraft<T>(await large.get(key(projectId))); } catch { return null; }
}

export function clearOfflineDraft(projectId: string, store: Storage | null = storage(), large: LargeDraftStore | null = largeStore()): void {
  try { store?.removeItem(key(projectId)); } catch { /* storage unavailable */ }
  void large?.delete(key(projectId)).catch(() => undefined);
}

/** A failed fetch (no response at all) or a browser that reports itself offline. */
export function isNetworkFailure(error: unknown, online = typeof navigator === "undefined" ? true : navigator.onLine): boolean {
  return !online || error instanceof TypeError;
}

// Projects started while there is no internet: kept on this device until the connection is back,
// then created on the server with everything drawn in the meantime.

export type LocalProject = { name: string; category: string; model: Record<string, unknown>; createdAt: string };
type Storage = Pick<globalThis.Storage, "getItem" | "setItem" | "removeItem" | "key" | "length">;
const PREFIX = "blora-local-project:";

function storage(): Storage | null {
  try { return typeof window === "undefined" ? null : window.localStorage; } catch { return null; }
}

export const isLocalProjectId = (id: string | null | undefined) => !!id && /^local-[0-9a-f-]{8,40}$/.test(id);

export function createLocalProject(project: Omit<LocalProject, "createdAt">, store: Storage | null = storage(), now = new Date()): string | null {
  if (!store) return null;
  const id = "local-" + (globalThis.crypto?.randomUUID?.() ?? now.getTime().toString(16) + "-" + Math.random().toString(16).slice(2, 10));
  try { store.setItem(PREFIX + id, JSON.stringify({ ...project, createdAt: now.toISOString() })); return id; } catch { return null; }
}

export function loadLocalProject(id: string, store: Storage | null = storage()): LocalProject | null {
  if (!store || !isLocalProjectId(id)) return null;
  try {
    const parsed = JSON.parse(store.getItem(PREFIX + id) ?? "null") as LocalProject | null;
    return parsed && typeof parsed.name === "string" && typeof parsed.category === "string" && parsed.model && typeof parsed.model === "object" ? parsed : null;
  } catch { return null; }
}

export function removeLocalProject(id: string, store: Storage | null = storage()) {
  try { store?.removeItem(PREFIX + id); } catch { /* storage unavailable */ }
}

/** Local projects waiting to be uploaded, newest first. */
export function listLocalProjects(store: Storage | null = storage()): (LocalProject & { id: string })[] {
  if (!store) return [];
  const out: (LocalProject & { id: string })[] = [];
  for (let i = 0; i < store.length; i++) {
    const key = store.key(i);
    if (!key?.startsWith(PREFIX)) continue;
    const id = key.slice(PREFIX.length), project = loadLocalProject(id, store);
    if (project) out.push({ ...project, id });
  }
  return out.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

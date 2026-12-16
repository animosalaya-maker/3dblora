/** Shared rules for project presence, sync polling and chat. */
export const PRESENCE_TTL_MS = 45_000;
export const SYNC_INTERVAL_MS = 10_000;
export const MESSAGE_MAX_LENGTH = 2000;
export const EDITOR_MODES = ["draft", "studio", "cabinet", "viewer"] as const;
export type EditorMode = (typeof EDITOR_MODES)[number];

export function isEditorMode(value: unknown): value is EditorMode {
  return typeof value === "string" && (EDITOR_MODES as readonly string[]).includes(value);
}

/** Element reference attached to a comment: "cad:<shape id>", "part:<part code>" or "cabinet:<name>". */
export function isElementRef(value: unknown): value is string {
  return typeof value === "string" && /^(cad:\d{1,16}|part:[A-Z0-9_-]{2,24}|cabinet:[a-z0-9_-]{1,40})$/.test(value);
}

/** Trims, normalises line breaks, removes control characters; null when nothing is left. */
export function sanitizeMessageBody(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const cleaned = value.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, "").replace(/\n{4,}/g, "\n\n\n").trim();
  if (!cleaned || cleaned.length > MESSAGE_MAX_LENGTH) return null;
  return cleaned;
}

export function isPresenceActive(lastSeenAt: Date, now: Date = new Date()): boolean {
  return now.getTime() - lastSeenAt.getTime() <= PRESENCE_TTL_MS;
}

export const EDITOR_MODE_LABELS: Record<EditorMode, string> = { draft: "Draft", studio: "Studio", cabinet: "محرر الخزائن", viewer: "عرض" };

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

export type TeamMember = { id: string; name: string };

/**
 * Members mentioned as "@name" in a message. Longer names win so "@Sara Ali" is not read as "@Sara".
 * Matching is case-insensitive and the name must end at a space, punctuation or the end of the text.
 */
export function findMentions(body: string, team: TeamMember[]): string[] {
  const found = new Set<string>();
  const lower = body.toLocaleLowerCase();
  const sorted = [...team].filter(member => member.name.trim()).sort((a, b) => b.name.length - a.name.length);
  for (let at = lower.indexOf("@"); at >= 0; at = lower.indexOf("@", at + 1)) {
    const rest = lower.slice(at + 1);
    const match = sorted.find(member => {
      const name = member.name.trim().toLocaleLowerCase();
      if (!rest.startsWith(name)) return false;
      const next = rest.charAt(name.length);
      return next === "" || /[\s.,!?؟،:;)\]]/.test(next);
    });
    if (match) found.add(match.id);
  }
  return [...found];
}

/** Prisma filter: team messages plus private messages the user wrote or received. */
export function visibleMessagesWhere(projectId: string, userId: string) {
  return { projectId, deletedAt: null, OR: [{ recipientId: null }, { recipientId: userId }, { authorId: userId }] };
}

/** Live feed: how often the server checks for changes, and how long one stream lives before the browser reconnects. */
export const LIVE_CHECK_MS = 2_000;
export const LIVE_STREAM_MS = 4 * 60_000;

/** What changes the client cares about; presence order and timestamps are ignored. */
export function syncFingerprint(state: { present: { userId: string; mode: string; focus?: string | null }[]; latestVersion: { version: number } | null; lastMessage: { id: string } | null; sections?: { id: string; latestVersion: number }[] }): string {
  const people = state.present.map(person => person.userId + ":" + person.mode + ":" + (person.focus ?? "")).sort().join(",");
  const sections = (state.sections ?? []).map(section => section.id + ":" + section.latestVersion).join(",");
  return [people, state.latestVersion?.version ?? 0, state.lastMessage?.id ?? "", sections].join("|");
}

/** Presence heartbeat while the live feed is connected (must stay well under PRESENCE_TTL_MS). */
export const LIVE_HEARTBEAT_MS = 20_000;

/** Topics a user can pick when writing to support. */
export const SUPPORT_TOPICS = { problem: "مشكلة أو خطأ بالموقع", question: "سؤال عن الاستعمال", plan: "الاشتراك والدفع", idea: "اقتراح ميزة", other: "شي تاني" } as const;
export type SupportTopic = keyof typeof SUPPORT_TOPICS;

export const SUPPORT_STATUSES = { NEW: "جديدة", OPEN: "قيد المتابعة", CLOSED: "مغلقة" } as const;
export type SupportStatus = keyof typeof SUPPORT_STATUSES;

/** Where new support messages are emailed: SUPPORT_INBOX_EMAIL (comma-separated), else every active admin. */
export function supportInbox(env: NodeJS.ProcessEnv = process.env): string[] {
  return (env.SUPPORT_INBOX_EMAIL ?? "").split(",").map(s => s.trim()).filter(s => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s));
}

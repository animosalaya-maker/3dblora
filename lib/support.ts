/** Topics a user can pick when writing to support. */
export const SUPPORT_TOPICS = { problem: "مشكلة أو خطأ بالموقع", question: "سؤال عن الاستعمال", plan: "الاشتراك والدفع", idea: "اقتراح ميزة", other: "شي تاني" } as const;
export type SupportTopic = keyof typeof SUPPORT_TOPICS;

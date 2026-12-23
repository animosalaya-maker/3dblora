/**
 * Latency-oriented generation settings for short, validated CAD command extraction.
 * LOW keeps Gemini reasoning enabled at a reduced level. Thinking tokens count toward
 * the output cap, so the cap leaves room for both the reasoning and the JSON payload.
 */
/** Server timeout leaves a small margin before the editor's 65-second client timeout. */
export const assistantRequestTimeoutMs = 58_000;

/**
 * Greetings, thanks and small talk ("كيفك", "شكراً", "merhaba") carry no design request, so they are answered
 * with a short prompt on the fast model instead of the full CAD prompt.
 */
export function isSmallTalk(message: string): boolean {
  const text = message.trim().toLocaleLowerCase().replace(/[؟?!.,،…]+/g, " ").replace(/\s+/g, " ").trim();
  if (!text || text.length > 60 || /\d/.test(text)) return false;
  const words = text.split(" ");
  if (words.length > 7) return false;
  return /^(كيفك|كيف حالك|كيف الحال|شلونك|شو اخبارك|شو أخبارك|مرحبا|مرحباً|اهلا|أهلا|أهلاً|اهلين|هلا|السلام عليكم|سلام|صباح الخير|مساء الخير|شكرا|شكراً|تسلم|يعطيك العافية|مين انت|مين أنت|من انت|من أنت|شو بتعمل|شو بتقدر تعمل|hi|hello|hey|thanks|thank you|how are you|who are you|merhaba|selam|nasılsın|teşekkürler|teşekkür ederim|sen kimsin)(?:\s|$)/u.test(text);
}

export const SMALL_TALK_PROMPT = [
  "You are BLORA CAD's friendly engineering design assistant. The user is chatting, not asking for a design change.",
  "Answer briefly and warmly (one or two sentences) in the user's language and dialect, then say in one short sentence what you can do: draw, change sizes, add real standard parts, machines and moulds, explain how to make or install things.",
  "Return JSON only: {\"reply\": string, \"changes\": {}}."
].join("\n");

export const assistantGenerationConfig = {
  responseMimeType: "application/json",
  maxOutputTokens: 1024,
  thinkingConfig: { thinkingLevel: "LOW" }
} as const;

type GeminiPart = { text?: unknown; thought?: unknown };

/** Returns the first candidate's finish reason (e.g. STOP, MAX_TOKENS, SAFETY) or null. */
export function geminiFinishReason(payload: unknown): string | null {
  const candidates = (payload as { candidates?: unknown } | null)?.candidates;
  if (!Array.isArray(candidates) || candidates.length === 0) return null;
  const reason = (candidates[0] as { finishReason?: unknown })?.finishReason;
  return typeof reason === "string" ? reason : null;
}

/** Joins the non-thought text parts of the first candidate and strips accidental ```json fences. */
export function extractGeminiText(payload: unknown): string | null {
  const candidates = (payload as { candidates?: unknown } | null)?.candidates;
  if (!Array.isArray(candidates) || candidates.length === 0) return null;
  const parts = (candidates[0] as { content?: { parts?: unknown } })?.content?.parts;
  if (!Array.isArray(parts)) return null;
  const text = (parts as GeminiPart[])
    .filter((part) => part && typeof part.text === "string" && !part.thought)
    .map((part) => part.text as string)
    .join("")
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "")
    .trim();
  return text ? text : null;
}

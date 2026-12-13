/**
 * Latency-oriented generation settings for short, validated CAD command extraction.
 * LOW keeps Gemini reasoning enabled at a reduced level. Thinking tokens count toward
 * the output cap, so the cap leaves room for both the reasoning and the JSON payload.
 */
/** Server timeout leaves a small margin before the editor's 40-second client timeout. */
export const assistantRequestTimeoutMs = 35_000;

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

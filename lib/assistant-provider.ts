/**
 * Server-side provider boundary for assistant generation.
 * Gemini is the only enabled provider today; the interface keeps CAD routes
 * independent from the vendor transport so another provider can be added later
 * only with the owner's approval.
 */
export type AssistantProvider = {
  readonly id: "gemini";
  generateContent(model: string, apiKey: string, init: RequestInit): Promise<Response>;
};

const MODEL_ID_PATTERN = /^[a-z0-9][a-z0-9.-]{1,62}$/;
const DEFAULT_GEMINI_MODEL = "gemini-3.7-flash";

export function getGeminiModel(task: "fast" | "complex" = "fast"): string {
  const preferred = task === "complex" ? process.env.GEMINI_MODEL_COMPLEX : process.env.GEMINI_MODEL_FAST;
  const configured = [preferred, process.env.GEMINI_MODEL].map(value => (value || "").trim()).find(value => MODEL_ID_PATTERN.test(value));
  return configured ?? DEFAULT_GEMINI_MODEL;
}

export function createGeminiAssistantProvider(fetcher: typeof fetch = fetch): AssistantProvider {
  return {
    id: "gemini",
    generateContent(model, apiKey, init) {
      if (!MODEL_ID_PATTERN.test(model)) throw new Error("INVALID_ASSISTANT_MODEL");
      if (!apiKey.trim()) throw new Error("ASSISTANT_API_KEY_MISSING");
      return fetcher(
        "https://generativelanguage.googleapis.com/v1beta/models/" + model + ":generateContent",
        {
          ...init,
          method: "POST",
          headers: {
            ...(init.headers ?? {}),
            "x-goog-api-key": apiKey,
            "Content-Type": "application/json"
          }
        }
      );
    }
  };
}

export const assistantProvider = createGeminiAssistantProvider();

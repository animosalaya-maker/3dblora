/**
 * Latency-oriented generation settings for short, validated CAD command extraction.
 * LOW keeps Gemini reasoning enabled at a reduced level; the output cap is enough
 * for a brief Arabic reply and the supported multi-command JSON payload.
 */
export const assistantGenerationConfig = {
  responseMimeType: "application/json",
  maxOutputTokens: 512,
  thinkingConfig: { thinkingLevel: "LOW" }
} as const;

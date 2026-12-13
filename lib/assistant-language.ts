export const assistantLanguages = ["auto", "ar", "en", "tr"] as const;
export type AssistantLanguage = (typeof assistantLanguages)[number];

/**
 * Keeps assistant replies understandable without changing CAD command semantics.
 * "auto" follows the language of the latest user message; explicit values let the
 * editor add a language selector later without changing this API contract.
 */
export function assistantLanguageInstruction(language: AssistantLanguage = "auto"): string {
  switch (language) {
    case "ar":
      return "Reply in clear Arabic. Keep product names and standard technical terms when useful.";
    case "en":
      return "Reply in clear English. Keep standard engineering terminology and metric units.";
    case "tr":
      return "Reply in clear Turkish. Keep standard engineering terminology and metric units.";
    default:
      return "Detect the language of the user's latest message and reply in that same language (including Arabic, English, or Turkish). Do not force Arabic when the user writes in another language. Keep technical terminology and metric units clear.";
  }
}

/** Resolve the speech-synthesis locale from the selected mode and the latest user text. */
export function assistantSpeechLocale(language: AssistantLanguage, sampleText: string): string {
  if (language === "ar") return "ar-SA";
  if (language === "tr") return "tr-TR";
  if (language === "en") return "en-US";
  if (/[\u0600-\u06ff]/.test(sampleText)) return "ar-SA";
  if (/[çğıöşüİı]/i.test(sampleText) || /(?:merhaba|lütfen|teşekkürler|nasılsın|tamam|ölçü|yükseklik|genişlik)/i.test(sampleText)) return "tr-TR";
  return "en-US";
}

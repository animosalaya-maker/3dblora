// Helpers for the assistant's browser voice features (speech recognition and speech synthesis).

export type AssistantLanguage = "auto" | "ar" | "en" | "tr";

const ARABIC = /[\u0600-\u06FF]/;
const TURKISH = /[çğıöşüÇĞİÖŞÜ]/;

/** BCP-47 tag for the browser speech engines. With "auto", guess from the text, defaulting to Arabic. */
export function speechLang(language: AssistantLanguage, sample = ""): string {
  if (language === "ar") return "ar-SA";
  if (language === "en") return "en-US";
  if (language === "tr") return "tr-TR";
  if (!sample || ARABIC.test(sample)) return "ar-SA";
  if (TURKISH.test(sample)) return "tr-TR";
  return /[a-z]/i.test(sample) ? "en-US" : "ar-SA";
}

/** Strip markdown, code and links so speech reads naturally; cap length so a long reply stays controllable. */
export function speakableText(text: string, max = 1500): string {
  return text
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/[*_#>|~]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

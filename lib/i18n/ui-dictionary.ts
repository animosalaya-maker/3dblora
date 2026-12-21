// English and Turkish interface text, keyed by the Arabic source text. Loaded only when needed.
import entries from "./ui.json";
import type { Dictionary, Locale } from "./translate";

const table = entries as unknown as Record<string, [string, string]>;
const cache: Partial<Record<Locale, Dictionary>> = {};

export function dictionaryFor(locale: Locale): Dictionary {
  if (locale === "ar") return {};
  const cached = cache[locale];
  if (cached) return cached;
  const index = locale === "en" ? 0 : 1;
  const dict: Dictionary = {};
  for (const [arabic, translations] of Object.entries(table)) dict[arabic] = translations[index];
  cache[locale] = dict;
  return dict;
}

// Interface translation: Arabic is the source language; English and Turkish come from a dictionary keyed
// by the Arabic text. Numbers inside a phrase are matched as "#" so "نسخة 3" uses the entry for "نسخة #".

export type Locale = "ar" | "en" | "tr";
export const LOCALES: Locale[] = ["ar", "en", "tr"];
export const LOCALE_COOKIE = "blora-lang";
export type Dictionary = Record<string, string>;

const ARABIC = /[\u0600-\u06FF]/;
const EDGE = /^([\s·:،؛.\-—–/»«()|•]*)([\s\S]*?)([\s·:،؛.\-—–/»«()|•؟?!]*)$/;
const NUMBER = /\d+(?:[.,]\d+)?/g;
const PUNCTUATION: Record<string, string> = { "،": ",", "؛": ";", "؟": "?", "«": "\"", "»": "\"" };

export function isLocale(value: unknown): value is Locale {
  return value === "ar" || value === "en" || value === "tr";
}

/** Text direction for a locale. */
export function localeDir(locale: Locale): "rtl" | "ltr" {
  return locale === "ar" ? "rtl" : "ltr";
}

const latinPunctuation = (text: string) => text.replace(/[،؛؟«»]/g, char => PUNCTUATION[char] ?? char);

function lookup(core: string, dict: Dictionary): string | null {
  const direct = dict[core];
  if (direct !== undefined) return direct;
  const numbers = core.match(NUMBER);
  if (!numbers) return null;
  const pattern = dict[core.replace(NUMBER, "#")];
  if (pattern === undefined) return null;
  let index = 0;
  return pattern.replace(/#/g, () => numbers[index++] ?? "#");
}

/**
 * Translate one piece of interface text. Leading/trailing spaces and punctuation are kept (Arabic
 * punctuation becomes Latin). Returns null when the text has no Arabic or no dictionary entry.
 */
export function translateText(text: string, dict: Dictionary): string | null {
  if (!ARABIC.test(text)) return null;
  const normalized = text.replace(/\s+/g, " ");
  const whole = lookup(normalized.trim(), dict);
  const lead = normalized.match(/^\s*/)?.[0] ?? "";
  const trail = normalized.match(/\s*$/)?.[0] ?? "";
  if (whole !== null) return lead + whole + trail;
  const compound = translateParts(normalized.trim(), dict);
  if (compound !== null) return lead + compound + trail;
  const match = EDGE.exec(normalized);
  if (!match) return null;
  const [, before, core, after] = match;
  if (!core) return null;
  const translated = lookup(core, dict);
  if (translated === null) return null;
  return latinPunctuation(before) + translated + latinPunctuation(after);
}

const STAR_CACHE = new WeakMap<Dictionary, [RegExp, string][]>();
function starPatterns(dict: Dictionary): [RegExp, string][] {
  let list = STAR_CACHE.get(dict);
  if (!list) {
    const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    list = Object.keys(dict).filter(key => key.includes("*") && key.trim() !== "*")
      .sort((a, b) => b.length - a.length)
      .map(key => [new RegExp("^" + key.split("*").map(escape).join("(.+)") + "$"), dict[key]] as [RegExp, string]);
    STAR_CACHE.set(dict, list);
  }
  return list;
}

/**
 * Compound labels ("tool: what it does", "A · B", "Hide <name>") are translated part by part when the
 * whole has no entry; parts without Arabic (names, codes, numbers) stay as they are.
 */
function translateParts(core: string, dict: Dictionary): string | null {
  const parts = core.split(/(: | · | — )/);
  if (parts.length > 1) {
    let any = false;
    const out = parts.map((part, i) => {
      if (i % 2 === 1 || !ARABIC.test(part)) return part;
      const t = translateText(part, dict);
      if (t !== null) any = true;
      return t;
    });
    if (any && out.every(part => part !== null)) return out.join("");
  }
  // "Hide <name>", "Insert <part> at the centre": entries with a "*" keep or translate the matched part
  for (const [pattern, translation] of starPatterns(dict)) {
    const match = pattern.exec(core);
    if (match) { const rest = match[1]; return translation.replace("*", translateText(rest, dict)?.trim() ?? latinPunctuation(rest)); }
  }
  return null;
}

/** Reads the locale from a Cookie header value or document.cookie. */
export function localeFromCookie(cookie: string | undefined | null): Locale {
  const value = cookie?.split(/;\s*/).find(part => part.startsWith(LOCALE_COOKIE + "="))?.slice(LOCALE_COOKIE.length + 1);
  return isLocale(value) ? value : "ar";
}

"use client";
import { useEffect, useState } from "react";
import { LOCALE_COOKIE, translateText, type Dictionary, type Locale } from "@/lib/i18n/translate";

const ATTRIBUTES = ["placeholder", "title", "aria-label", "alt"] as const;
const SKIP = new Set(["SCRIPT", "STYLE", "TEXTAREA", "CODE", "PRE"]);

/**
 * Translates the Arabic interface in place for English and Turkish. React keeps owning the text nodes:
 * we only change their value, remember the Arabic original, and translate again whenever React updates them.
 * User content (inputs, textareas, editable areas, [data-no-translate]) is never touched.
 */
function startTranslator(dict: Dictionary): () => void {
  const originals = new WeakMap<Node, string>();
  const shown = new WeakMap<Node, string>();
  const attrOriginals = new WeakMap<Element, Map<string, string>>();
  const blocked = (element: Element | null): boolean => {
    for (let node = element; node; node = node.parentElement) {
      if (SKIP.has(node.tagName) || node.hasAttribute("data-no-translate") || (node as HTMLElement).isContentEditable) return true;
    }
    return false;
  };
  const textNode = (node: Text) => {
    const value = node.nodeValue ?? "";
    if (shown.get(node) === value) return;
    if (blocked(node.parentElement)) return;
    originals.set(node, value);
    const translated = translateText(value, dict);
    if (translated !== null && translated !== value) { shown.set(node, translated); node.nodeValue = translated; }
  };
  const element = (el: Element) => {
    if (blocked(el)) return;
    let store = attrOriginals.get(el);
    for (const name of ATTRIBUTES) {
      const value = el.getAttribute(name);
      if (!value) continue;
      if (store?.get(name + ":shown") === value) continue;
      const translated = translateText(value, dict);
      if (translated !== null && translated !== value) {
        if (!store) { store = new Map(); attrOriginals.set(el, store); }
        store.set(name, value); store.set(name + ":shown", translated);
        el.setAttribute(name, translated);
      }
    }
  };
  const walk = (root: Node) => {
    if (root.nodeType === Node.TEXT_NODE) { textNode(root as Text); return; }
    if (root.nodeType !== Node.ELEMENT_NODE && root.nodeType !== Node.DOCUMENT_FRAGMENT_NODE) return;
    if (root.nodeType === Node.ELEMENT_NODE) element(root as Element);
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (node.nodeType === Node.TEXT_NODE) textNode(node as Text); else element(node as Element);
    }
  };
  walk(document.body);
  const title = translateText(document.title, dict);
  if (title) document.title = title;
  const observer = new MutationObserver(records => {
    for (const record of records) {
      if (record.type === "characterData") textNode(record.target as Text);
      else if (record.type === "attributes") element(record.target as Element);
      else record.addedNodes.forEach(walk);
    }
  });
  observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: [...ATTRIBUTES] });
  return () => observer.disconnect();
}

/** Number fields show Latin digits (0-9) in every language: Chrome follows the field's lang for its digits. */
function latinNumberInputs(): () => void {
  const fix = (root: ParentNode) => root.querySelectorAll?.("input[type=number]:not([lang])").forEach(input => input.setAttribute("lang", "en"));
  fix(document);
  const observer = new MutationObserver(records => { for (const record of records) record.addedNodes.forEach(node => { if (node.nodeType === Node.ELEMENT_NODE) { const el = node as Element; if (el.matches("input[type=number]:not([lang])")) el.setAttribute("lang", "en"); fix(el); } }); });
  observer.observe(document.body, { subtree: true, childList: true });
  return () => observer.disconnect();
}

export function LanguageRoot({ locale }: { locale: Locale }) {
  useEffect(() => latinNumberInputs(), []);
  useEffect(() => {
    if (locale === "ar") return;
    let stop: (() => void) | undefined;
    let cancelled = false;
    void import("@/lib/i18n/ui-dictionary").then(({ dictionaryFor }) => {
      if (!cancelled) stop = startTranslator(dictionaryFor(locale));
    });
    return () => { cancelled = true; stop?.(); };
  }, [locale]);
  return null;
}

const LABELS: Record<Locale, { short: string; name: string }> = {
  ar: { short: "ع", name: "العربية" },
  en: { short: "EN", name: "English" },
  tr: { short: "TR", name: "Türkçe" }
};

export function LanguageSwitcher({ locale }: { locale: Locale }) {
  const [open, setOpen] = useState(false);
  const choose = (next: Locale) => {
    document.cookie = LOCALE_COOKIE + "=" + next + "; path=/; max-age=31536000; samesite=lax";
    window.location.reload();
  };
  return <div className="blora-lang" data-no-translate>
    <button type="button" className="blora-lang-current" onClick={() => setOpen(value => !value)} aria-expanded={open} aria-label="Language / اللغة / Dil">{LABELS[locale].short}</button>
    {open && <ul role="menu">{(Object.keys(LABELS) as Locale[]).map(item => <li key={item}><button type="button" role="menuitemradio" aria-checked={item === locale} onClick={() => choose(item)}>{LABELS[item].name}</button></li>)}</ul>}
  </div>;
}

"use client";

import { useEffect, useMemo, useState } from "react";
import { Plus, Search } from "lucide-react";

export type LibraryPart = { id: string; name: string; category: string[]; size: number };

let indexPromise: Promise<LibraryPart[] | null> | null = null;
function loadIndex() {
  indexPromise ??= fetch("/parts/index.json").then(response => response.ok ? response.json() : null).then(data => data?.items ?? null).catch(() => null);
  return indexPromise;
}

/** The site's library of real parts (STEP models): browse by section, search, insert into the design. */
export function PartsLibrary({ onInsert, disabled }: { onInsert: (part: LibraryPart) => void; disabled?: boolean }) {
  const [items, setItems] = useState<LibraryPart[] | null | undefined>(undefined);
  const [open, setOpen] = useState(false);
  const [section, setSection] = useState("");
  const [group, setGroup] = useState("");
  const [query, setQuery] = useState("");
  useEffect(() => { if (open && items === undefined) void loadIndex().then(setItems); }, [open, items]);
  const sections = useMemo(() => [...new Set((items ?? []).map(item => item.category[0]).filter(Boolean))], [items]);
  const groups = useMemo(() => [...new Set((items ?? []).filter(item => item.category[0] === section).map(item => item.category[1]).filter(Boolean))], [items, section]);
  const results = useMemo(() => {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return (items ?? []).filter(item => (!section || item.category[0] === section) && (!group || item.category[1] === group)
      && words.every(word => (item.name + " " + item.category.join(" ")).toLowerCase().includes(word))).slice(0, 80);
  }, [items, section, group, query]);
  return <details className="solid-standard parts-library" onToggle={e => setOpen((e.target as HTMLDetailsElement).open)}>
    <summary>مكتبة القطع الحقيقية</summary>
    {items === undefined && open && <p className="solid-hint">جارٍ تحميل المكتبة…</p>}
    {items === null && <p className="solid-hint">المكتبة غير متوفرة على هذا الخادم بعد.</p>}
    {items && <>
      <div className="solid-fields">
        <label>القسم<select aria-label="قسم المكتبة" value={section} onChange={e => { setSection(e.target.value); setGroup(""); }}><option value="">الكل ({items.length})</option>{sections.map(name => <option key={name} value={name}>{name}</option>)}</select></label>
        <label>النوع<select aria-label="نوع القطعة" value={group} disabled={!section} onChange={e => setGroup(e.target.value)}><option value="">الكل</option>{groups.map(name => <option key={name} value={name}>{name}</option>)}</select></label>
        <label className="wide parts-search"><Search size={13}/><input aria-label="بحث في المكتبة" placeholder="ابحث: 6204، M8، motor، USB، LED، door…" value={query} onChange={e => setQuery(e.target.value)}/></label>
      </div>
      <OfflineLibrary items={items}/>
      <ul className="parts-results" aria-label="نتائج المكتبة">
        {results.map(item => <li key={item.id}>
          <span><b data-no-translate>{item.name}</b><small>{item.category.join(" › ")}</small></span>
          <button type="button" disabled={disabled} aria-label={"إدراج " + item.name} onClick={() => onInsert(item)}><Plus size={13}/></button>
        </li>)}
        {!results.length && <li className="solid-empty">لا نتائج.</li>}
      </ul>
    </>}
  </details>;
}

const PARTS_CACHE = "blora-parts";
const partUrl = (id: string) => "/parts/f/" + id + ".step.gz";

/** Keeps the whole parts library on this device, so every part can be inserted without internet. */
export function OfflineLibrary({ items }: { items: LibraryPart[] }) {
  const [saved, setSaved] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const stop = useMemo(() => ({ current: false }), []);
  // index sizes are of the unpacked STEP files; the downloaded .gz files are about a fifth of that
  const total = items.reduce((sum, item) => sum + (item.size || 0), 0) * 0.18;
  const mb = (bytes: number) => Math.round(bytes / 1048576) + " MB";
  const count = async () => {
    if (typeof caches === "undefined") return setSaved(null);
    const keys = await (await caches.open(PARTS_CACHE)).keys();
    setSaved(keys.filter(k => new URL(k.url).pathname.startsWith("/parts/f/")).length);
  };
  useEffect(() => { void count(); }, []);
  if (typeof caches === "undefined") return null;
  const download = async () => {
    setBusy(true); setNote(""); stop.current = false;
    const cache = await caches.open(PARTS_CACHE);
    await cache.add("/parts/index.json").catch(() => undefined);
    const queue = [...items]; let done = 0, failed = 0;
    const worker = async () => {
      for (let item = queue.shift(); item && !stop.current; item = queue.shift()) {
        const url = partUrl(item.id);
        if (!(await cache.match(url))) {
          try { const res = await fetch(url); if (res.ok) await cache.put(url, res); else failed++; } catch { failed++; }
        }
        done++;
        if (done % 25 === 0) setSaved(s => Math.max(s ?? 0, done));
      }
    };
    await Promise.all(Array.from({ length: 6 }, worker));
    await count(); setBusy(false);
    setNote(stop.current ? "وقفت التنزيل — اللي نزل بيضل محفوظ." : failed ? failed + " قطعة ما نزلت، جرّب مرة تانية." : "المكتبة كلها صارت على هالجهاز وبتشتغل بدون إنترنت.");
  };
  const remove = async () => { await caches.delete(PARTS_CACHE); await count(); setNote("انحذفت المكتبة من هالجهاز. القطع اللي بتستعملها بترجع بتنحفظ لحالها."); };
  return <div className="parts-offline">
    <small>على هالجهاز: {saved ?? 0} من {items.length} قطعة. أي قطعة بتستعملها بتنحفظ لحالها.</small>
    {busy ? <button type="button" onClick={() => { stop.current = true; }}>إيقاف التنزيل ({saved ?? 0}/{items.length})</button>
      : <button type="button" disabled={saved !== null && saved >= items.length} onClick={() => void download()}>نزّل المكتبة كلها للعمل بدون إنترنت (≈ {mb(total)})</button>}
    {!busy && !!saved && <button type="button" onClick={() => void remove()}>احذفها من الجهاز</button>}
    {note && <small role="status">{note}</small>}
  </div>;
}

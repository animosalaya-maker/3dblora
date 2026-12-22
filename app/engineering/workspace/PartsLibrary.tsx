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

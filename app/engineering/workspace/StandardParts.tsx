"use client";
import { useState } from "react";
import { Ruler } from "lucide-react";
import { STANDARDS, STANDARD_CATEGORIES, normalizeStdParams, preferredHint, standardById, type StdDef, type StdParams } from "@/lib/standard-catalog";
import type { Solid } from "@/lib/solid-model";

/** The number/size inputs of a standard, shared by the picker and the selected part's spec. */
function SpecFields({ def, params, onChange, disabled }: { def: StdDef; params: StdParams; onChange: (next: StdParams) => void; disabled?: boolean }) {
  return <>{def.fields.map(f => f.kind === "size"
    ? <label key={f.key}>{f.label}<select value={String(params[f.key])} disabled={disabled} onChange={e => onChange({ ...params, [f.key]: e.target.value })}>{f.options.map(o => <option key={o} value={o}>{o}</option>)}</select></label>
    : <label key={f.key}>{f.label}<input type="number" lang="en" min={f.min} max={f.max} step={f.step ?? "any"} value={Number(params[f.key])} disabled={disabled} list={f.preferred ? "std-" + def.id + "-" + f.key : undefined}
      onChange={e => { const n = Number(e.target.value); if (e.target.value !== "" && Number.isFinite(n)) onChange({ ...params, [f.key]: n }); }}/>
      {f.preferred && <datalist id={"std-" + def.id + "-" + f.key}>{f.preferred.map(v => <option key={v} value={v}/>)}</datalist>}</label>)}</>;
}

/** Standards library: category → standard → size and length, then insert. */
export function StandardLibraryPicker({ onInsert, disabled }: { onInsert: (stdId: string, params: StdParams) => void; disabled?: boolean }) {
  const [category, setCategory] = useState(STANDARD_CATEGORIES[0]);
  const [stdId, setStdId] = useState(STANDARDS.find(s => s.category === STANDARD_CATEGORIES[0])!.id);
  const def = standardById(stdId)!;
  const [params, setParams] = useState<StdParams>(def.defaults);
  const pick = (id: string) => { const next = standardById(id)!; setStdId(id); setParams(next.defaults); };
  const p = normalizeStdParams(def, params);
  const hint = preferredHint(def, p);
  return <details className="solid-standards">
    <summary><Ruler size={14}/> مكتبة المواصفات القياسية (ISO / DIN / EN)</summary>
    <label>القسم<select value={category} onChange={e => { setCategory(e.target.value); pick(STANDARDS.find(s => s.category === e.target.value)!.id); }}>{STANDARD_CATEGORIES.map(c => <option key={c}>{c}</option>)}</select></label>
    <label>القطعة<select value={stdId} onChange={e => pick(e.target.value)}>{STANDARDS.filter(s => s.category === category).map(s => <option key={s.id} value={s.id}>{s.label} — {s.standard}</option>)}</select></label>
    <SpecFields def={def} params={p} onChange={setParams}/>
    <p className="solid-hint">{def.name(p)}{hint ? " · " + hint : ""}</p>
    <button type="button" disabled={disabled} onClick={() => onInsert(stdId, p)}>+ أضف القطعة</button>
  </details>;
}

/** Spec of a selected standard part: change a number and the part is redrawn from the table. */
export function StandardSpec({ solid, onChange, disabled }: { solid: Solid; onChange: (params: StdParams) => void; disabled?: boolean }) {
  const def = solid.standard ? standardById(solid.standard.id) : undefined;
  if (!def || !solid.standard) return null;
  const p = normalizeStdParams(def, solid.standard.params);
  const hint = preferredHint(def, p);
  return <div className="solid-standard-spec">
    <b><Ruler size={13}/> {def.label} — {def.standard}</b>
    <SpecFields def={def} params={p} onChange={onChange} disabled={disabled}/>
    {hint && <small className="solid-hint">{hint}</small>}
  </div>;
}

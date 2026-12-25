"use client";
import { useEffect, useState } from "react";
import { Maximize2, SlidersHorizontal } from "lucide-react";
import { ALL_TEMPLATES, rebuildTemplate } from "@/lib/device-templates";
import { resizeSolid } from "@/lib/solid-resize";
import type { Solid } from "@/lib/solid-model";

/** Numbers of a generated design (machine, engine, catalogue part): change them and the whole design is rebuilt. */
export function TemplateSpec({ solids, root, onChange, disabled }: { solids: Solid[]; root: Solid; onChange: (next: Solid[]) => void; disabled?: boolean }) {
  const t = root.template!, def = ALL_TEMPLATES.find(x => x.id === t.id);
  const [values, setValues] = useState(t.params);
  useEffect(() => setValues(t.params), [t]);
  if (!def) return null;
  const check = def.checks ? def.checks({ ...def.defaults, ...t.params }) : null;
  const changed = def.fields.some(f => values[f.key] !== t.params[f.key]);
  return <div className="solid-standard-spec">
    <b><SlidersHorizontal size={13}/> مقاسات التصميم — {def.label}</b>
    {def.fields.map(f => {
      const options = (f as { options?: { value: number; label: string }[] }).options;
      return options
        ? <label key={f.key}>{f.label}<select value={values[f.key]} disabled={disabled} onChange={e => setValues(v => ({ ...v, [f.key]: Number(e.target.value) }))}>{options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</select></label>
        : <label key={f.key}>{f.label}<input type="number" lang="en" min={f.min} max={f.max} step={(f as { step?: number }).step ?? "any"} value={values[f.key] ?? ""} disabled={disabled} onChange={e => { const n = Number(e.target.value); if (e.target.value !== "" && Number.isFinite(n)) setValues(v => ({ ...v, [f.key]: n })); }}/><small>{f.min} – {f.max}</small></label>;
    })}
    <button type="button" disabled={disabled || !changed} onClick={() => onChange(rebuildTemplate(solids, root.id, values))}>طبّق وارسم من جديد</button>
    {check && <div className="solid-machine-check" aria-label="حسابات الآلة">
      {check.lines.map(line => <small key={line}>{line}</small>)}
      {check.warnings.map(w => <small key={w} className="warn" role="alert">⚠ {w}</small>)}
      <small className="solid-hint">ملفات التصنيع مبدئية وبدها مراجعة مهندس قبل التنفيذ.</small>
    </div>}
    <small className="solid-hint">التعديلات اليدوية على قطع هالتصميم بترجع للحساب الجديد.</small>
  </div>;
}

/** Overall size of one part: type the new length, width or height; holes, threads and walls keep their real sizes. */
export function ResizePanel({ solid, bbox, onChange, disabled }: { solid: Solid; bbox: number[] | undefined; onChange: (next: Solid, note: string) => void; disabled?: boolean }) {
  const current: [number, number, number] | null = bbox ? [bbox[3] - bbox[0], bbox[4] - bbox[1], bbox[5] - bbox[2]].map(v => Math.round(v * 10) / 10) as [number, number, number] : null;
  const [target, setTarget] = useState<[number, number, number] | null>(current);
  const [uniform, setUniform] = useState(false);
  const key = current?.join("x");
  useEffect(() => setTarget(current), [key]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!current || !target) return null;
  const labels = ["الطول X", "العرض Y", "الارتفاع Z"];
  const set = (i: number, v: number) => setTarget(t => {
    const next = [...t!] as [number, number, number];
    if (uniform) { const k = v / current[i]; return current.map(c => Math.round(c * k * 10) / 10) as [number, number, number]; }
    next[i] = v; return next;
  });
  return <div className="solid-resize">
    <b><Maximize2 size={13}/> تغيير المقاس</b>
    <div className="joinery-row">{labels.map((l, i) => <label key={i}>{l} (mm)<input type="number" lang="en" min={0.1} value={target[i]} disabled={disabled} onChange={e => { const n = Number(e.target.value); if (n > 0) set(i, n); }}/></label>)}</div>
    <label className="solid-check"><input type="checkbox" checked={uniform} onChange={e => setUniform(e.target.checked)}/> تكبير متناسق (كل شي بنفس النسبة)</label>
    <button type="button" disabled={disabled || target.every((v, i) => v === current[i])} onClick={() => { const r = resizeSolid(solid, current, target, uniform); onChange(r.solid, r.note); }}>طبّق المقاس</button>
  </div>;
}

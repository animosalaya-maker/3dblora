"use client";
import { useEffect, useMemo, useState } from "react";
import { Boxes, Download, Loader2, Lock } from "lucide-react";
import { moldKind, type MoldChoice, type PackagePart } from "@/lib/production-package";
import type { Solid } from "@/lib/solid-model";

type Call = (message: object) => Promise<{ production?: { parts: PackagePart[] }; bytes?: Uint8Array; notes?: string[]; error?: string }>;
type Row = { solid: Solid; size: [number, number, number]; choice: MoldChoice };

const safe = (name: string) => name.replace(/[^\p{L}\p{N} ._-]/gu, "").trim().slice(0, 60) || "part";
function save(data: Uint8Array, name: string) {
  const url = URL.createObjectURL(new Blob([data as BlobPart], { type: "application/octet-stream" }));
  const a = document.createElement("a"); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** Moulds section: the right mould or die for every part, one mould for several parts, all moulds as a ZIP. */
export function MoldsPanel({ solids, call }: { solids: Solid[]; call: Call }) {
  const [allowed, setAllowed] = useState(false);
  const [sizes, setSizes] = useState<Record<string, PackagePart> | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notes, setNotes] = useState<string[]>([]);

  useEffect(() => {
    let alive = true;
    fetch("/api/auth/me", { credentials: "same-origin" }).then(r => r.ok ? r.json() : null).then(data => { if (alive) setAllowed(Boolean(data?.user?.planLimits?.molds)); }).catch(() => undefined);
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    let alive = true;
    setBusy("plan"); setError("");
    void call({ type: "production", solids }).then(data => {
      if (!alive) return;
      setBusy("");
      if (data.error) setError(data.error);
      else setSizes(Object.fromEntries((data.production?.parts ?? []).map(p => [p.id, p])));
    });
    return () => { alive = false; };
  }, [solids, call]);

  const rows = useMemo<Row[]>(() => sizes ? solids.filter(s => !s.hidden && sizes[s.id]).map(s => ({ solid: s, size: sizes[s.id].size, choice: moldKind(s, sizes[s.id].size, sizes[s.id].process) })) : [], [solids, sizes]);
  const moldable = rows.filter(r => r.choice.kind !== "none");
  const without = rows.filter(r => r.choice.kind === "none");
  const pickedRows = moldable.filter(r => picked.includes(r.solid.id));
  const sameKind = pickedRows.length > 1 && pickedRows.every(r => r.choice.kind === pickedRows[0].choice.kind && r.solid.material === pickedRows[0].solid.material);

  const run = async (key: string, message: object, name: string) => {
    setBusy(key); setError(""); setNotes([]);
    const data = await call({ solids, ...message });
    setBusy("");
    if (data.error || !data.bytes) { setError(data.error || "تعذر تجهيز القالب."); return; }
    if (data.notes) setNotes(data.notes);
    save(data.bytes, name);
  };
  const lock = <span className="production-locked" title="متاح في خطة أعلى"><Lock size={12}/> القوالب · PRO</span>;
  const spin = (key: string) => busy === key ? <Loader2 size={13} className="spin"/> : <Download size={13}/>;

  return <div className="production-panel molds-panel" aria-label="القوالب">
    <div className="production-head">
      <b><Boxes size={15}/> القوالب</b>
      <span>
        {allowed
          ? <>
            <button type="button" disabled={Boolean(busy) || !sameKind} title={pickedRows.length > 1 && !sameKind ? "اختر قطع من نفس المادة ونوع القالب" : ""} onClick={() => void run("multi", { type: "mold", solidIds: pickedRows.map(r => r.solid.id) }, "mold - " + pickedRows.length + " parts.step")}>{spin("multi")} قالب واحد للقطع المختارة ({pickedRows.length})</button>
            <button type="button" disabled={Boolean(busy) || !moldable.length} onClick={() => void run("all", { type: "molds" }, "molds.zip")}>{spin("all")} كل القوالب ZIP</button>
          </>
          : lock}
      </span>
    </div>
    {busy === "plan" && <p className="solid-hint"><Loader2 size={13} className="spin"/> جارٍ فحص القطع واختيار نوع القالب…</p>}
    {error && <div className="solid-error" role="alert">{error}</div>}
    {notes.length > 0 && <ul className="molds-notes">{notes.map((n, i) => <li key={i}>{n}</li>)}</ul>}
    {sizes && <>
      {!moldable.length && <p className="solid-hint">ما في قطع بحاجة لقالب بهالتصميم. حدد مادة القطعة (بلاستيك، معدن، مطاط…) ليطلع نوع القالب.</p>}
      <ul className="molds-list">
        {moldable.map(({ solid, size, choice }) => <li key={solid.id}>
          <label><input type="checkbox" checked={picked.includes(solid.id)} onChange={e => setPicked(p => e.target.checked ? [...p, solid.id] : p.filter(x => x !== solid.id))} aria-label={"اختيار " + solid.name}/>
            <b>{solid.name}</b><small>× {solid.quantity ?? 1}</small></label>
          <span className={"molds-kind k-" + choice.kind}>{choice.label}</span>
          <small>{solid.material} · {size.map(n => Math.round(n)).join(" × ")} mm · {choice.reason}</small>
          <div className="production-actions">
            {allowed ? <>
              <button type="button" disabled={Boolean(busy)} onClick={() => void run("s:" + solid.id, { type: "mold", solidIds: [solid.id] }, safe(solid.name) + " - mold.step")}>{spin("s:" + solid.id)} STEP</button>
              <button type="button" disabled={Boolean(busy)} onClick={() => void run("t:" + solid.id, { type: "mold", solidIds: [solid.id], format: "stl" }, safe(solid.name) + " - mold.stl")}>{spin("t:" + solid.id)} STL</button>
            </> : lock}
          </div>
        </li>)}
      </ul>
      {without.length > 0 && <details className="molds-without"><summary>ما بدها قالب ({without.length})</summary><ul>{without.map(({ solid, choice }) => <li key={solid.id}><b>{solid.name}</b> <small>{choice.reason}</small></li>)}</ul></details>}
      <p className="solid-hint">القوالب مبدئية ومحسوبة آلياً: نصفين مع مجرى صب وتنفيس ودبابيس توجيه وتعويض انكماش. راجعها مع صانع القوالب قبل التصنيع.</p>
    </>}
  </div>;
}

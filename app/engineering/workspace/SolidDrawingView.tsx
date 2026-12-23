"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Download, Loader2, Printer } from "lucide-react";
import type { Solid } from "@/lib/solid-model";

let nextId = 1;

/** 2D drawing of 3D designs: front, side and top views with overall dimensions, for the whole design or one part. */
export function SolidDrawingView({ solids }: { solids: Solid[] }) {
  const worker = useRef<Worker | null>(null);
  const pending = useRef(new Map<number, (data: { svg?: string; error?: string }) => void>());
  const [target, setTarget] = useState("");
  const [svg, setSvg] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const call = useCallback((message: object) => new Promise<{ svg?: string; error?: string }>(resolve => {
    if (!worker.current) {
      worker.current = new Worker(new URL("./solid.worker.ts", import.meta.url), { type: "module" });
      worker.current.onmessage = (event: MessageEvent<{ id: number; svg?: string; error?: string }>) => { const done = pending.current.get(event.data.id); pending.current.delete(event.data.id); done?.(event.data); };
      worker.current.onerror = () => resolve({ error: "تعذر تحميل محرك الرسم في هذا المتصفح." });
    }
    const id = nextId++;
    pending.current.set(id, resolve);
    worker.current.postMessage({ id, ...message });
  }), []);
  useEffect(() => () => { worker.current?.terminate(); worker.current = null; }, []);

  const parts = solids.filter(s => !s.hidden);
  const key = JSON.stringify(solids) + "|" + target;
  useEffect(() => {
    if (!solids.length) { setSvg(""); return; }
    let stale = false;
    const timer = setTimeout(() => {
      setBusy(true); setError("");
      void call({ type: "drawing", solids, ...(target ? { solidId: target } : {}) }).then(data => {
        if (stale) return;
        setBusy(false);
        if (data.svg) setSvg(data.svg); else setError(data.error ?? "تعذر رسم المخطط.");
      });
    }, 500);
    return () => { stale = true; clearTimeout(timer); };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = () => { const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" })); const a = document.createElement("a"); a.href = url; a.download = (target ? solids.find(s => s.id === target)?.name ?? "part" : "assembly") + ".svg"; a.click(); setTimeout(() => URL.revokeObjectURL(url), 2000); };
  const print = () => { const w = window.open("", "_blank"); if (!w) return; w.document.write(`<!doctype html><html><head><meta charset="utf-8"><style>@page{size:A3 landscape;margin:0}body{margin:0}svg{width:100vw;height:auto}</style></head><body>${svg}</body></html>`); w.document.close(); w.focus(); w.print(); };

  if (!solids.length) return <div className="solid-drawing-view"><p className="solid-hint">ما في مجسمات بعد. صمّم بالـ 3D وبيطلع رسمها هون لحاله.</p></div>;
  return <div className="solid-drawing-view" aria-label="الرسم ثنائي الأبعاد للمجسمات">
    <div className="solid-drawing-head">
      <label>الرسم<select value={target} onChange={e => setTarget(e.target.value)}><option value="">التصميم كله (رسم تجميعي)</option>{parts.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
      {busy && <Loader2 size={14} className="spin"/>}
      <span>
        <button type="button" disabled={!svg} onClick={save}><Download size={13}/> SVG</button>
        <button type="button" disabled={!svg} onClick={print}><Printer size={13}/> طباعة A3</button>
      </span>
    </div>
    {error && <div className="solid-error" role="alert">{error}</div>}
    {svg && <div className="solid-drawing-sheet" dangerouslySetInnerHTML={{ __html: svg }}/>}
  </div>;
}

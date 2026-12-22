"use client";
import { useEffect, useState } from "react";
import { Download, Factory, Loader2, Lock, Printer } from "lucide-react";
import type { AssemblyStep, PackagePart } from "@/lib/production-package";
import type { Solid } from "@/lib/solid-model";

type Features = { productionZip: boolean; molds: boolean; productionPrint: boolean };
type Call = (message: object) => Promise<{ production?: { parts: PackagePart[]; assembly: AssemblyStep[] }; bytes?: Uint8Array; notes?: string[]; error?: string }>;

const NONE: Features = { productionZip: false, molds: false, productionPrint: false };
const fmt = (n: number) => (Math.round(n * 10) / 10).toString();
const safe = (name: string) => name.replace(/[^\p{L}\p{N} ._-]/gu, "").trim().slice(0, 60) || "part";

function save(data: Uint8Array | string, name: string, type: string) {
  const url = URL.createObjectURL(new Blob([data as BlobPart], { type }));
  const a = document.createElement("a"); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** Production package for the solid model: how each part is made, drawings, moulds, assembly order. */
export function ProductionPanel({ solids, call }: { solids: Solid[]; call: Call }) {
  const [features, setFeatures] = useState<Features>(NONE);
  const [plan, setPlan] = useState<{ parts: PackagePart[]; assembly: AssemblyStep[] } | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    fetch("/api/auth/me", { credentials: "same-origin" }).then(r => r.ok ? r.json() : null).then(data => { if (alive && data?.user?.planLimits) setFeatures({ ...NONE, ...data.user.planLimits }); }).catch(() => undefined);
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    let alive = true;
    setBusy("plan"); setError("");
    void call({ type: "production", solids }).then(data => {
      if (!alive) return;
      setBusy("");
      if (data.error) setError(data.error); else setPlan(data.production ?? null);
    });
    return () => { alive = false; };
  }, [solids, call]);

  const run = async (key: string, message: object, name: string, type: string) => {
    setBusy(key); setError("");
    const data = await call(message);
    setBusy("");
    if (data.error || !data.bytes) { setError(data.error || "تعذر تجهيز الملف."); return; }
    save(data.bytes, name, type);
  };

  const printAll = () => {
    if (!plan) return;
    const win = window.open("", "_blank");
    if (!win) { setError("اسمح بالنوافذ المنبثقة للطباعة."); return; }
    const esc = (s: string) => s.replace(/[&<>]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]!));
    const pages = plan.parts.map(p => `<section><h2>${esc(p.name)} × ${p.quantity}</h2><p>${esc(p.material || "—")} · ${esc(p.processLabel)} · ${p.size.map(fmt).join(" × ")} mm${p.mass !== null ? " · " + fmt(p.mass) + " kg" : ""}</p><ol>${p.ops.map(o => `<li>${esc(o)}</li>`).join("")}</ol>${p.notes.map(n => `<p class="n">${esc(n)}</p>`).join("")}${p.drawingSvg ?? ""}</section>`).join("");
    win.document.write(`<!doctype html><html dir="rtl" lang="ar"><meta charset="utf-8"><title>ملف الإنتاج</title><style>body{font-family:sans-serif;margin:16px}section{page-break-after:always}svg{width:100%;height:auto;border:1px solid #ccc}.n{color:#8a5a00}</style><h1>ملف الإنتاج</h1>${pages}<section><h2>خطوات التركيب</h2><ol>${plan.assembly.map(s => `<li>${esc(s.text)}</li>`).join("")}</ol><p class="n">ملف مبدئي محسوب آلياً. راجعه مع مهندس أو ورشة مختصة قبل التصنيع والاستعمال.</p></section><script>setTimeout(()=>print(),400)</script></html>`);
    win.document.close();
  };

  const locked = (label: string) => <span className="production-locked" title="متاح في خطة أعلى"><Lock size={12}/> {label}</span>;

  return <div className="production-panel" aria-label="ملف الإنتاج">
    <div className="production-head">
      <b><Factory size={15}/> ملف الإنتاج</b>
      <span>
        {features.productionZip
          ? <button type="button" disabled={Boolean(busy) || !plan?.parts.length} onClick={() => void run("zip", { type: "package", solids, molds: features.molds }, "production-package.zip", "application/zip")}>{busy === "zip" ? <Loader2 size={13} className="spin"/> : <Download size={13}/>} ملف الورشة ZIP</button>
          : locked("ملف ZIP كامل · PRO")}
        {features.productionPrint
          ? <button type="button" disabled={!plan?.parts.length} onClick={printAll}><Printer size={13}/> طباعة / PDF</button>
          : locked("طباعة PDF · TEAM")}
      </span>
    </div>
    {busy === "plan" && <p className="solid-hint"><Loader2 size={13} className="spin"/> جارٍ حساب طرق التصنيع والرسومات…</p>}
    {error && <div className="solid-error" role="alert">{error}</div>}
    {plan && <>
      <ol className="production-parts">
        {plan.parts.map(p => <li key={p.id}>
          <div className="production-part-head">
            <b>{p.name}</b><small>× {p.quantity}</small>
            <span className={"production-process p-" + p.process}>{p.processLabel}</span>
          </div>
          <small>{p.material || "مادة غير محددة"} · {p.size.map(fmt).join(" × ")} mm{p.mass !== null ? " · " + (p.mass >= 1 ? fmt(p.mass) + " kg" : fmt(p.mass * 1000) + " g") : ""}{p.alternatives.length ? " · بدائل: " + p.alternatives.join("، ") : ""}</small>
          <ol className="production-ops">{p.ops.map((op, i) => <li key={i}>{op}</li>)}</ol>
          {p.notes.map((n, i) => <p key={i} className="production-note">{n}</p>)}
          {p.drawingError && <p className="production-note">{p.drawingError}</p>}
          <div className="production-actions">
            {p.drawingSvg && <button type="button" onClick={() => save(p.drawingSvg!, safe(p.name) + " - drawing.svg", "image/svg+xml")}><Download size={13}/> الرسمة</button>}
            {p.needsMold && (features.molds
              ? <button type="button" disabled={Boolean(busy)} onClick={() => void run("mold:" + p.id, { type: "mold", solids, solidId: p.id }, safe(p.name) + " - mold.step", "application/octet-stream")}>{busy === "mold:" + p.id ? <Loader2 size={13} className="spin"/> : <Download size={13}/>} القالب STEP</button>
              : locked("القالب · PRO"))}
          </div>
          {p.drawingSvg && <div className="production-drawing" dangerouslySetInnerHTML={{ __html: p.drawingSvg }}/>}
        </li>)}
      </ol>
      {plan.assembly.length > 0 && <div className="production-assembly"><b>خطوات التركيب</b><ol>{plan.assembly.map(s => <li key={s.n}>{s.text}</li>)}</ol></div>}
      <p className="solid-hint">ملف مبدئي محسوب آلياً من التصميم. راجعه مع مهندس أو ورشة مختصة قبل التصنيع والاستعمال.</p>
    </>}
  </div>;
}

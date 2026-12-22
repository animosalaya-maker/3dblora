"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, LifeBuoy, Send, CheckCircle2 } from "lucide-react";
import { SUPPORT_STATUSES, SUPPORT_TOPICS, type SupportStatus, type SupportTopic } from "@/lib/support";

type Mine = { id: string; topic: SupportTopic; message: string; status: SupportStatus; createdAt: string; replies: { id: string; body: string; fromStaff: boolean; createdAt: string }[] };

/** Contact support: the message reaches the site team by email. */
export default function SupportPage() {
  const [topic, setTopic] = useState<SupportTopic>("problem");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const [mine, setMine] = useState<Mine[]>([]);
  const loadMine = useCallback(async () => {
    const response = await fetch("/api/support", { credentials: "same-origin", cache: "no-store" }).catch(() => null);
    if (response?.ok) setMine((await response.json()).tickets ?? []);
  }, []);
  useEffect(() => { void loadMine(); }, [loadMine]);
  async function send(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true); setError("");
    try {
      const page = typeof document !== "undefined" && document.referrer.startsWith(window.location.origin) ? new URL(document.referrer).pathname : undefined;
      const response = await fetch("/api/support", { method: "POST", headers: { "Content-Type": "application/json" }, credentials: "same-origin", body: JSON.stringify({ topic, message, ...(page ? { page } : {}) }) });
      const data = await response.json().catch(() => ({}));
      if (response.status === 401) { window.location.href = "/login"; return; }
      if (!response.ok) throw new Error(data.error || "تعذر إرسال الرسالة.");
      setSent(true); setMessage(""); void loadMine();
    } catch (e) { setError(e instanceof Error ? e.message : "تعذر إرسال الرسالة."); }
    finally { setBusy(false); }
  }
  return <main className="support-shell">
    <header><Link href="/" className="engineering-back"><ArrowRight size={16}/> العودة لمساحة العمل</Link></header>
    <section className="support-card">
      <div className="support-icon"><LifeBuoy size={26}/></div>
      <h1>الدعم والتواصل</h1>
      <p>اكتب لنا مشكلتك أو سؤالك، وبيوصل لفريق BLORA CAD مباشرة. منرد عليك على بريد حسابك.</p>
      {sent ? <div className="support-sent" role="status"><CheckCircle2 size={20}/> وصلت رسالتك، شكراً. منرد عليك بأقرب وقت.<button type="button" onClick={() => setSent(false)}>رسالة جديدة</button></div> :
      <form onSubmit={send}>
        <label>الموضوع<select value={topic} onChange={e => setTopic(e.target.value as SupportTopic)}>{(Object.keys(SUPPORT_TOPICS) as SupportTopic[]).map(k => <option key={k} value={k}>{SUPPORT_TOPICS[k]}</option>)}</select></label>
        <label>رسالتك<textarea rows={7} value={message} onChange={e => setMessage(e.target.value)} minLength={5} maxLength={4000} required placeholder="احكيلنا شو صار، وبأي صفحة، وإذا في صورة اشرحها…"/></label>
        {error && <p className="support-error" role="alert">{error}</p>}
        <button type="submit" disabled={busy || message.trim().length < 5}><Send size={16}/> {busy ? "جارٍ الإرسال…" : "إرسال"}</button>
      </form>}
    </section>
    {mine.length > 0 && <section className="support-card support-history" aria-label="رسائلي">
      <h2>رسائلي</h2>
      {mine.map(t => <article key={t.id}>
        <header><b>{SUPPORT_TOPICS[t.topic] ?? t.topic}</b><span className={"s-" + t.status}>{SUPPORT_STATUSES[t.status]}</span><time>{new Date(t.createdAt).toLocaleDateString("en-GB")}</time></header>
        <p>{t.message}</p>
        {t.replies.map(r => <p key={r.id} className={r.fromStaff ? "support-reply" : ""}>{r.fromStaff ? "رد فريق BLORA CAD: " : ""}{r.body}</p>)}
      </article>)}
    </section>}
  </main>;
}

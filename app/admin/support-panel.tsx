"use client";
import { useCallback, useEffect, useState } from "react";
import { LifeBuoy, Send } from "lucide-react";
import { SUPPORT_STATUSES, SUPPORT_TOPICS, type SupportStatus, type SupportTopic } from "@/lib/support";

type Reply = { id: string; body: string; fromStaff: boolean; createdAt: string; author: { email: string } | null };
type Ticket = { id: string; topic: SupportTopic; message: string; page: string | null; status: SupportStatus; createdAt: string; updatedAt: string; user: { email: string; displayName: string | null }; replies: Reply[] };
type Data = { total: number; page: number; pages: number; tickets: Ticket[]; counts: Partial<Record<SupportStatus, number>> };

const fmt = (iso: string) => new Date(iso).toLocaleString("en-GB", { dateStyle: "short", timeStyle: "short" });

/** Support inbox: customers' messages, replies by email, status. */
export function AdminSupportPanel() {
  const [status, setStatus] = useState<"all" | SupportStatus>("NEW");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Data | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      const params = new URLSearchParams({ status, page: String(page), ...(q.trim() ? { q: q.trim() } : {}) });
      const response = await fetch("/api/admin/support?" + params, { credentials: "same-origin", cache: "no-store" });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "تعذر تحميل رسائل الدعم.");
      setData(body);
    } catch (e) { setError(e instanceof Error ? e.message : "تعذر تحميل رسائل الدعم."); }
  }, [status, page, q]);
  useEffect(() => { void load(); }, [load]);

  async function act(id: string, payload: object) {
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/admin/support/" + id, { method: "POST", headers: { "Content-Type": "application/json" }, credentials: "same-origin", body: JSON.stringify(payload) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "تعذر الحفظ.");
      setDraft("");
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : "تعذر الحفظ."); }
    finally { setBusy(false); }
  }

  const fresh = data?.counts.NEW ?? 0;
  return <section className="admin-panel admin-support" id="support" aria-label="المساعدة">
    <div className="admin-support-head">
      <h2><LifeBuoy size={16}/> المساعدة {fresh > 0 && <span className="admin-badge">{fresh}</span>}</h2>
      <div className="admin-support-filters">
        {(["NEW", "OPEN", "CLOSED", "all"] as const).map(s => <button key={s} type="button" aria-pressed={status === s} onClick={() => { setStatus(s); setPage(1); }}>{s === "all" ? "الكل" : SUPPORT_STATUSES[s]}{s !== "all" && data ? " (" + (data.counts[s] ?? 0) + ")" : ""}</button>)}
        <input value={q} onChange={e => { setQ(e.target.value); setPage(1); }} placeholder="بحث بالنص أو الإيميل" aria-label="بحث في رسائل الدعم"/>
      </div>
    </div>
    {error && <div className="admin-error">{error}</div>}
    {data && !data.tickets.length && <p className="admin-empty">ما في رسائل هون.</p>}
    <ul className="admin-tickets">
      {data?.tickets.map(t => <li key={t.id} className={"st-" + t.status}>
        <button type="button" className="admin-ticket-row" onClick={() => { setOpen(open === t.id ? null : t.id); setDraft(""); }} aria-expanded={open === t.id}>
          <span className={"admin-ticket-status s-" + t.status}>{SUPPORT_STATUSES[t.status]}</span>
          <b>{SUPPORT_TOPICS[t.topic] ?? t.topic}</b>
          <span className="admin-ticket-from" data-no-translate>{t.user.displayName ? t.user.displayName + " · " : ""}{t.user.email}</span>
          <span className="admin-ticket-preview" data-no-translate>{t.message.slice(0, 90)}</span>
          <time>{fmt(t.updatedAt)}</time>
        </button>
        {open === t.id && <div className="admin-ticket-body">
          {t.page && <small>الصفحة: <span dir="ltr">{t.page}</span></small>}
          <div className="admin-msg user" data-no-translate>{t.message}<time>{fmt(t.createdAt)}</time></div>
          {t.replies.map(r => <div key={r.id} className={"admin-msg " + (r.fromStaff ? "staff" : "user")} data-no-translate>{r.body}<time>{fmt(r.createdAt)}{r.author ? " · " + r.author.email : ""}</time></div>)}
          <textarea rows={4} value={draft} onChange={e => setDraft(e.target.value)} placeholder="اكتب ردّك… بيوصل للزبون على إيميله وبيبيّن عنده بصفحة الدعم" aria-label="الرد"/>
          <div className="admin-ticket-actions">
            <button type="button" disabled={busy || !draft.trim()} onClick={() => void act(t.id, { action: "reply", body: draft })}><Send size={14}/> إرسال الرد</button>
            {(["NEW", "OPEN", "CLOSED"] as const).filter(s => s !== t.status).map(s => <button key={s} type="button" disabled={busy} onClick={() => void act(t.id, { action: "status", status: s })}>تحويل إلى «{SUPPORT_STATUSES[s]}»</button>)}
          </div>
        </div>}
      </li>)}
    </ul>
    {data && data.pages > 1 && <div className="admin-pager"><button type="button" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>السابق</button><span>صفحة {page} من {data.pages}</span><button type="button" disabled={page >= data.pages} onClick={() => setPage(p => p + 1)}>التالي</button></div>}
  </section>;
}

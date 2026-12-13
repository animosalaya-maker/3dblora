"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, ClipboardList, Search } from "lucide-react";
import "./audit.css";

type AuditEvent = {
  id: string; action: string; targetType: string | null; targetId: string | null;
  metadata: unknown; createdAt: string; actor: { email: string; displayName: string | null } | null;
};
type Result = { page: number; pageSize: number; total: number; events: AuditEvent[] };

export default function AdminAuditPage() {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [appliedQuery, setAppliedQuery] = useState("");
  const [action, setAction] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Result | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const params = new URLSearchParams({ q: appliedQuery, action, page: String(page) });
      const response = await fetch(`/api/admin/audit?${params}`, { credentials: "same-origin", cache: "no-store" });
      const body = await response.json().catch(() => ({}));
      if (response.status === 401) { router.replace("/login"); return; }
      if (!response.ok) throw new Error(body.error || "تعذر تحميل سجل النشاط.");
      setData(body);
    } catch (e) {
      setError(e instanceof Error ? e.message : "حدث خطأ.");
    } finally { setLoading(false); }
  }, [appliedQuery, action, page, router]);

  useEffect(() => { void load(); }, [load]);

  function search(event: FormEvent) {
    event.preventDefault(); setPage(1); setAppliedQuery(query.trim());
  }

  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return <main className="admin-shell" dir="rtl">
    <header className="admin-header">
      <Link href="/" className="admin-brand">BELORA <span>ADMIN</span></Link>
      <div className="admin-projects-header-links"><Link href="/admin" className="admin-back"><ArrowRight size={15}/> لوحة الإدارة</Link><Link href="/admin/projects" className="admin-back">إدارة المشاريع</Link></div>
    </header>
    <section className="admin-content">
      <div className="admin-heading"><div><span>SECURITY & ACTIVITY</span><h1>سجل النشاط الإداري</h1><p>تتبّع تغييرات الحسابات والمشاريع والإجراءات المسجلة في قاعدة البيانات.</p></div><ClipboardList size={30}/></div>
      {error && <div className="admin-error" role="alert">{error}</div>}
      <section className="admin-panel">
        <div className="admin-audit-toolbar"><b>الأحداث المسجلة {data ? `(${data.total})` : ""}</b><form onSubmit={search}><Search size={15}/><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="بحث في الإجراء أو الحساب أو المعرّف" maxLength={120}/><input value={action} onChange={(event) => { setAction(event.target.value); setPage(1); }} placeholder="نوع الإجراء (اختياري)" maxLength={80}/><button type="submit">بحث</button></form></div>
        <div className="admin-audit-table" aria-busy={loading}>
          <div className="admin-audit-row head"><span>التاريخ</span><span>المنفّذ</span><span>الإجراء</span><span>الهدف</span><span>تفاصيل</span></div>
          {data?.events.map((event) => <div className="admin-audit-row" key={event.id}>
            <span>{new Date(event.createdAt).toLocaleString("en-US")}</span>
            <span>{event.actor?.displayName || event.actor?.email || "النظام"}<small dir="ltr">{event.actor?.displayName ? event.actor.email : ""}</small></span>
            <span><b>{event.action}</b></span>
            <span>{event.targetType || "—"}<small>{event.targetId || ""}</small></span>
            <span className="admin-audit-metadata">{event.metadata ? JSON.stringify(event.metadata) : "—"}</span>
          </div>)}
          {!loading && data && data.events.length === 0 && <p className="admin-empty">لا توجد أحداث مطابقة.</p>}
          {loading && <p className="admin-empty">جارٍ تحميل السجل...</p>}
        </div>
        {pages > 1 && <div className="admin-audit-pager"><button type="button" disabled={page <= 1 || loading} onClick={() => setPage((value) => value - 1)}>السابق</button><span>صفحة {page} من {pages}</span><button type="button" disabled={page >= pages || loading} onClick={() => setPage((value) => value + 1)}>التالي</button></div>}
      </section>
      <p className="admin-audit-note">يعرض هذا السجل الأحداث التي تسجلها وظائف المنصة؛ لا يعني ذلك أن كل قراءة أو مشاهدة داخل الموقع تُسجّل كحدث.</p>
    </section>
  </main>;
}

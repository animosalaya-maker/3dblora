"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { Download, Search } from "lucide-react";
import { buildAdminAuditCsv } from "@/lib/admin-audit-csv";

type AuditEvent = {
  id: string;
  action: string;
  targetType: string | null;
  targetId: string | null;
  createdAt: string;
  actorEmail: string | null;
};

const dateFormat = new Intl.DateTimeFormat("ar", { dateStyle: "medium", timeStyle: "short" });

/** Searchable, paginated, read-only audit history. */
export function AdminAuditPanel() {
  const [query, setQuery] = useState("");
  const [appliedQuery, setAppliedQuery] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ events: AuditEvent[]; total: number; pageSize: number } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ q: appliedQuery, page: String(page) });
      const response = await fetch(`/api/admin/audit?${params}`, {
        credentials: "same-origin",
        cache: "no-store"
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error || "تعذر تحميل سجل النشاط.");
      setData(body);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "حدث خطأ.");
    } finally {
      setLoading(false);
    }
  }, [appliedQuery, page]);

  useEffect(() => { void load(); }, [load]);

  function search(event: FormEvent) {
    event.preventDefault();
    setPage(1);
    setAppliedQuery(query.trim());
  }

  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  function exportCurrentPage() {
    if (!data?.events.length) return;
    const csv = buildAdminAuditCsv(data.events);
    const blob = new Blob(["﻿", csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `belora-audit-page-${page}.csv`;
    link.click();
    // Keep the object URL alive long enough for the browser to start the download.
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return <section className="admin-panel admin-audit" aria-labelledby="admin-audit-title">
    <div className="admin-accounts-head">
      <h2 id="admin-audit-title">سجل النشاط {data && <small>({data.total})</small>}</h2>
      <form onSubmit={search} className="admin-accounts-search">
        <Search size={15}/>
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="ابحث بالإجراء أو الهدف أو بريد المنفّذ"
          maxLength={120}
          aria-label="بحث في سجل النشاط"
        />
        <button type="submit">بحث</button>
        <button type="button" onClick={exportCurrentPage} disabled={!data?.events.length || loading}><Download size={14}/> تصدير الصفحة الحالية</button>
      </form>
    </div>
    {error && <div className="admin-error" role="alert">{error}</div>}
    <div className="admin-accounts-table" aria-busy={loading}>
      <div className="admin-accounts-row head">
        <span>الإجراء</span><span>نوع الهدف</span><span>معرّف الهدف</span><span>المنفّذ</span><span>التاريخ</span>
      </div>
      {data?.events.map((event) => <div className="admin-accounts-row" key={event.id}>
        <span><b>{event.action}</b></span>
        <span>{event.targetType || "—"}</span>
        <span dir="ltr">{event.targetId || "—"}</span>
        <span dir="ltr">{event.actorEmail || "النظام"}</span>
        <span>{dateFormat.format(new Date(event.createdAt))}</span>
      </div>)}
      {!loading && data && !data.events.length && <p className="admin-empty">لا توجد أحداث مطابقة.</p>}
      {loading && <p className="admin-empty">جارٍ تحميل سجل النشاط...</p>}
    </div>
    {pages > 1 && <div className="admin-accounts-pager">
      <button type="button" disabled={page <= 1 || loading} onClick={() => setPage((current) => current - 1)}>السابق</button>
      <span>صفحة {page} من {pages}</span>
      <button type="button" disabled={page >= pages || loading} onClick={() => setPage((current) => current + 1)}>التالي</button>
    </div>}
  </section>;
}

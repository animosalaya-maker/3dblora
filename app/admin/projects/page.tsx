"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, FolderKanban, Search } from "lucide-react";
import "./projects.css";

type ProjectStatus = "DRAFT" | "ACTIVE" | "ARCHIVED";
type AdminProject = {
  id: string; name: string; category: string; status: ProjectStatus; createdAt: string; updatedAt: string;
  owner: { id: string; email: string; displayName: string | null }; versions: number;
};
type Result = { page: number; pageSize: number; total: number; projects: AdminProject[] };

const statusLabel: Record<ProjectStatus, string> = { DRAFT: "مسودة", ACTIVE: "نشط", ARCHIVED: "مؤرشف" };

export default function AdminProjectsPage() {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [appliedQuery, setAppliedQuery] = useState("");
  const [status, setStatus] = useState<"all" | ProjectStatus>("all");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Result | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const params = new URLSearchParams({ q: appliedQuery, status, page: String(page) });
      const response = await fetch(`/api/admin/projects?${params}`, { credentials: "same-origin", cache: "no-store" });
      const body = await response.json().catch(() => ({}));
      if (response.status === 401) { router.replace("/login"); return; }
      if (!response.ok) throw new Error(body.error || "تعذر تحميل المشاريع.");
      setData(body);
    } catch (e) {
      setError(e instanceof Error ? e.message : "حدث خطأ.");
    } finally { setLoading(false); }
  }, [appliedQuery, status, page, router]);

  useEffect(() => { void load(); }, [load]);

  function search(event: FormEvent) {
    event.preventDefault(); setPage(1); setAppliedQuery(query.trim());
  }

  async function changeStatus(project: AdminProject, nextStatus: ProjectStatus) {
    if (project.status === nextStatus) return;
    if (!window.confirm(`تغيير حالة المشروع «${project.name}» إلى «${statusLabel[nextStatus]}»؟`)) return;
    setBusyId(project.id); setError(""); setMessage("");
    try {
      const response = await fetch(`/api/admin/projects/${project.id}/status`, {
        method: "POST", credentials: "same-origin",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status: nextStatus })
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error || "تعذر تحديث حالة المشروع.");
      setData((current) => current ? { ...current, projects: current.projects.map((item) => item.id === project.id ? { ...item, status: body.project.status } : item) } : current);
      setMessage(body.message || "تم تحديث المشروع.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "حدث خطأ أثناء تحديث المشروع.");
    } finally { setBusyId(null); }
  }

  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return <main className="admin-shell" dir="rtl">
    <header className="admin-header">
      <Link href="/" className="admin-brand">BLORA CAD <span>ADMIN</span></Link>
      <div className="admin-projects-header-links"><Link href="/admin" className="admin-back"><ArrowRight size={15}/> لوحة الإدارة</Link><Link href="/" className="admin-back">العودة إلى مساحة العمل</Link></div>
    </header>
    <section className="admin-content">
      <div className="admin-heading"><div><span>PROJECT CONTROL</span><h1>إدارة المشاريع</h1><p>استعراض مشاريع المنصة والبحث فيها وتغيير حالتها مع تسجيل كل إجراء.</p></div><FolderKanban size={30}/></div>
      {error && <div className="admin-error" role="alert">{error}</div>}
      {message && <div className="admin-projects-message" role="status">{message}</div>}
      <section className="admin-panel">
        <div className="admin-projects-toolbar">
          <b>جميع المشاريع {data ? `(${data.total})` : ""}</b>
          <form onSubmit={search}><Search size={15}/><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="ابحث باسم المشروع أو بريد المالك" maxLength={120}/><select value={status} onChange={(event) => { setStatus(event.target.value as "all" | ProjectStatus); setPage(1); }}><option value="all">كل الحالات</option><option value="DRAFT">مسودة</option><option value="ACTIVE">نشط</option><option value="ARCHIVED">مؤرشف</option></select><button type="submit">بحث</button></form>
        </div>
        <div className="admin-projects-table" aria-busy={loading}>
          <div className="admin-projects-row head"><span>المشروع</span><span>المالك</span><span>التصنيف</span><span>النسخ</span><span>آخر تحديث</span><span>الحالة والتحكم</span></div>
          {data?.projects.map((project) => <div className="admin-projects-row" key={project.id}>
            <span><b>{project.name}</b><small>{project.id}</small></span>
            <span>{project.owner.displayName || project.owner.email}<small dir="ltr">{project.owner.email}</small></span>
            <span>{project.category}</span>
            <span>{project.versions}</span>
            <span>{new Date(project.updatedAt).toLocaleDateString("en-US")}<small>أُنشئ {new Date(project.createdAt).toLocaleDateString("en-US")}</small></span>
            <span><select value={project.status} disabled={busyId === project.id} aria-label={`حالة المشروع ${project.name}`} onChange={(event) => void changeStatus(project, event.target.value as ProjectStatus)}><option value="DRAFT">مسودة</option><option value="ACTIVE">نشط</option><option value="ARCHIVED">مؤرشف</option></select></span>
          </div>)}
          {!loading && data && data.projects.length === 0 && <p className="admin-empty">لا توجد مشاريع مطابقة.</p>}
          {loading && <p className="admin-empty">جارٍ تحميل المشاريع...</p>}
        </div>
        {pages > 1 && <div className="admin-projects-pager"><button type="button" disabled={page <= 1 || loading} onClick={() => setPage((value) => value - 1)}>السابق</button><span>صفحة {page} من {pages}</span><button type="button" disabled={page >= pages || loading} onClick={() => setPage((value) => value + 1)}>التالي</button></div>}
      </section>
      <p className="admin-projects-note">تغيير الحالة لا يحذف بيانات المشروع. لا يتوفر حذف إداري للمشاريع في هذه المرحلة، حفاظاً على بيانات المستخدمين.</p>
    </section>
  </main>;
}

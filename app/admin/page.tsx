"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowRight, Activity, Archive, Box, CheckCircle2, Clock3, FolderOpen, ShieldCheck, UserCheck, UserX, Users } from "lucide-react";
import { AdminAccountsPanel } from "./accounts-panel";
import { AdminAuditPanel } from "./audit-panel";
import { AdminSupportPanel } from "./support-panel";

type Overview = {
  metrics: { users: number; activeUsers: number; verifiedUsers: number; disabledUsers: number; newUsers7d: number; projects: number; activeProjects: number; draftProjects: number; archivedProjects: number; newProjects7d: number; activeSessions: number };
  recentUsers: { id: string; email: string; displayName: string | null; role: string; createdAt: string; disabledAt: string | null }[];
  recentProjects: { id: string; name: string; category: string; status: string; updatedAt: string; owner: { email: string } }[];
  aiUsage?: { requests24h: number; limits: { perMinute: number; perDay: number }; topUsers: { email: string; requests: number }[] };
};

export default function AdminPage() {
  const router = useRouter();
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/auth/me", { credentials: "same-origin", cache: "no-store" })
      .then((response) => response.ok ? response.json() : null)
      .then((body) => setCurrentUserId(body?.user?.id ?? null))
      .catch(() => setCurrentUserId(null));
  }, []);

  useEffect(() => {
    fetch("/api/admin/overview", { credentials: "same-origin", cache: "no-store" })
      .then(async (response) => {
        const body = await response.json();
        if (response.status === 401) { router.replace("/login"); return; }
        if (!response.ok) throw new Error(body.error || "تعذر تحميل لوحة الإدارة.");
        setData(body);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "حدث خطأ."))
      .finally(() => setLoading(false));
  }, [router]);

  async function setUserEnabled(userId: string, enabled: boolean) {
    setBusyUserId(userId);
    setError("");
    try {
      const response = await fetch(`/api/admin/users/${userId}/status`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled })
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "تعذر تحديث حالة الحساب.");
      setData((current) => current ? {
        ...current,
        recentUsers: current.recentUsers.map((user) =>
          user.id === userId ? { ...user, disabledAt: body.user.disabledAt } : user
        )
      } : current);
    } catch (e) {
      setError(e instanceof Error ? e.message : "حدث خطأ أثناء تحديث الحساب.");
    } finally {
      setBusyUserId(null);
    }
  }

  return <main className="admin-shell">
    <header className="admin-header"><Link href="/" className="admin-brand">BLORA CAD <span>ADMIN</span></Link><div className="admin-projects-header-links"><a href="#support" className="admin-back">المساعدة</a><Link href="/admin/projects" className="admin-back">إدارة المشاريع</Link><Link href="/" className="admin-back"><ArrowRight size={16}/> العودة إلى مساحة العمل</Link></div></header>
    <section className="admin-content">
      <div className="admin-heading"><div><span>CONTROL CENTER</span><h1>لوحة الإدارة</h1><p>نظرة عامة على الحسابات والمشاريع ونشاط المنصة.</p></div><ShieldCheck size={30}/></div>
      {error && <div className="admin-error">{error}</div>}
      <div className="admin-metrics">
        <article><Users/><small>إجمالي المستخدمين</small><strong>{loading ? "—" : data?.metrics.users ?? 0}</strong></article>
        <article><UserCheck/><small>الحسابات المفعّلة</small><strong>{loading ? "—" : data?.metrics.activeUsers ?? 0}</strong></article>
        <article><CheckCircle2/><small>البريد الإلكتروني المؤكّد</small><strong>{loading ? "—" : data?.metrics.verifiedUsers ?? 0}</strong></article>
        <article><UserX/><small>الحسابات المعطّلة</small><strong>{loading ? "—" : data?.metrics.disabledUsers ?? 0}</strong></article>
        <article><Activity/><small>مستخدمون جدد خلال 7 أيام</small><strong>{loading ? "—" : data?.metrics.newUsers7d ?? 0}</strong></article>
        <article><Clock3/><small>الجلسات النشطة حالياً</small><strong>{loading ? "—" : data?.metrics.activeSessions ?? 0}</strong></article>
        <article><Activity/><small>طلبات المساعد خلال 24 ساعة</small><strong>{loading ? "—" : data?.aiUsage?.requests24h ?? 0}</strong>{data?.aiUsage && <small>الحد لكل حساب: {data.aiUsage.limits.perDay} يومياً · {data.aiUsage.limits.perMinute} بالدقيقة{data.aiUsage.topUsers.length > 0 && <> · الأكثر: {data.aiUsage.topUsers.map(item => item.email + " (" + item.requests + ")").join("، ")}</>}</small>}</article>
        <article><FolderOpen/><small>إجمالي المشاريع</small><strong>{loading ? "—" : data?.metrics.projects ?? 0}</strong></article>
        <article><Box/><small>المشاريع النشطة</small><strong>{loading ? "—" : data?.metrics.activeProjects ?? 0}</strong></article>
        <article><Archive/><small>المسودات / المؤرشفة</small><strong>{loading ? "—" : (data?.metrics.draftProjects ?? 0) + " / " + (data?.metrics.archivedProjects ?? 0)}</strong></article>
        <article><Activity/><small>مشاريع جديدة خلال 7 أيام</small><strong>{loading ? "—" : data?.metrics.newProjects7d ?? 0}</strong></article>
      </div>
      {data && <AdminSupportPanel/>}
      <div className="admin-columns">
        <section className="admin-panel"><h2>أحدث المستخدمين</h2>{data?.recentUsers.map((u)=><div className="admin-row" key={u.id}><div><b>{u.displayName || u.email}</b><small>{u.email}</small></div><span className={u.disabledAt ? "disabled" : ""}>{u.disabledAt ? "معطّل" : u.role}</span><button type="button" className="admin-user-toggle" disabled={busyUserId === u.id} onClick={() => setUserEnabled(u.id, Boolean(u.disabledAt))}>{busyUserId === u.id ? "جارٍ..." : u.disabledAt ? "تفعيل" : "تعطيل"}</button></div>)}{!loading && !data?.recentUsers.length && <p className="admin-empty">لا يوجد مستخدمون بعد.</p>}</section>
        <section className="admin-panel"><h2>أحدث المشاريع</h2>{data?.recentProjects.map((p)=><div className="admin-row" key={p.id}><div><b>{p.name}</b><small>{p.owner.email}</small></div><span>{p.status}</span></div>)}{!loading && !data?.recentProjects.length && <p className="admin-empty">لا توجد مشاريع بعد.</p>}</section>
      </div>
      {data && <AdminAccountsPanel currentUserId={currentUserId}/>}
      <AdminAuditPanel/>
    </section>
  </main>;
}

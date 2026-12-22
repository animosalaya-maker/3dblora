"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { Search, UserCheck, UserX } from "lucide-react";
import { PLAN_IDS, PLANS, type PlanId } from "@/lib/plans";
import "./accounts.css";

type AdminUser = {
  id: string; email: string; displayName: string | null; role: string; createdAt: string;
  disabledAt: string | null; emailVerifiedAt: string | null; signInMethods: string[]; projects: number; lastSeenAt: string | null;
  plan: PlanId; planExpiresAt: string | null;
};
type Status = "all" | "active" | "disabled" | "unverified";

const dateFormat = new Intl.DateTimeFormat("ar", { dateStyle: "medium" });
const fmt = (value: string | null) => value ? dateFormat.format(new Date(value)) : "—";

/** Searchable, paginated account management with enable / disable for administrators. */
export function AdminAccountsPanel({ currentUserId, onChanged }: { currentUserId: string | null; onChanged?: () => void }) {
  const [query, setQuery] = useState("");
  const [appliedQuery, setAppliedQuery] = useState("");
  const [status, setStatus] = useState<Status>("all");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ users: AdminUser[]; total: number; pageSize: number } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [roleBusyId, setRoleBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const params = new URLSearchParams({ q: appliedQuery, status, page: String(page) });
      const response = await fetch(`/api/admin/users?${params}`, { credentials: "same-origin", cache: "no-store" });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error || "تعذر تحميل الحسابات.");
      setData(body);
    } catch (e) {
      setError(e instanceof Error ? e.message : "حدث خطأ.");
    } finally {
      setLoading(false);
    }
  }, [appliedQuery, status, page]);

  useEffect(() => { void load(); }, [load]);

  function search(event: FormEvent) {
    event.preventDefault();
    setPage(1);
    setAppliedQuery(query.trim());
  }

  async function setEnabled(user: AdminUser, enabled: boolean) {
    if (!enabled && !window.confirm(`تعطيل الحساب ${user.email}؟ سيتم تسجيل خروجه من جميع الأجهزة.`)) return;
    setBusyId(user.id); setError("");
    try {
      const response = await fetch(`/api/admin/users/${user.id}/status`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled })
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error || "تعذر تحديث حالة الحساب.");
      setData((current) => current ? { ...current, users: current.users.map((u) => u.id === user.id ? { ...u, disabledAt: body.user.disabledAt } : u) } : current);
      onChanged?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : "حدث خطأ.");
    } finally {
      setBusyId(null);
    }
  }

  async function setRole(user: AdminUser, role: "USER" | "ADMIN") {
    if (role === user.role) return;
    if (role === "ADMIN" && (!user.emailVerifiedAt || user.disabledAt)) {
      setError("يجب أن يكون الحساب نشطاً ومؤكداً قبل ترقيته إلى مسؤول.");
      return;
    }
    const action = role === "ADMIN" ? "ترقية" : "إزالة صلاحية الإدارة من";
    if (!window.confirm(`${action} الحساب ${user.email}؟`)) return;
    setRoleBusyId(user.id); setError("");
    try {
      const response = await fetch(`/api/admin/users/${user.id}/role`, {
        method: "POST", credentials: "same-origin",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ role })
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error || "تعذر تحديث صلاحية الحساب.");
      setData((current) => current ? { ...current, users: current.users.map((item) => item.id === user.id ? { ...item, role: body.user.role } : item) } : current);
      onChanged?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : "حدث خطأ أثناء تحديث الصلاحية.");
      void load();
    } finally { setRoleBusyId(null); }
  }

  async function setPlan(user: AdminUser, plan: PlanId) {
    if (plan === user.plan) return;
    let expiresAt: string | null = null;
    if (plan !== "FREE") {
      const answer = window.prompt(`خطة «${PLANS[plan].label}» للحساب ${user.email}.\nتاريخ الانتهاء (YYYY-MM-DD)، أو اتركه فارغاً بلا انتهاء:`, "");
      if (answer === null) return;
      if (answer.trim()) {
        const date = new Date(answer.trim() + "T23:59:59Z");
        if (Number.isNaN(date.getTime())) { setError("تاريخ غير صالح. استخدم الصيغة YYYY-MM-DD."); return; }
        expiresAt = date.toISOString();
      }
    } else if (!window.confirm(`إرجاع ${user.email} إلى الخطة المجانية؟`)) return;
    setRoleBusyId(user.id); setError("");
    try {
      const response = await fetch(`/api/admin/users/${user.id}/plan`, { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ plan, expiresAt }) });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error || "تعذر تحديث خطة الاشتراك.");
      setData((current) => current ? { ...current, users: current.users.map((item) => item.id === user.id ? { ...item, plan: body.user.plan, planExpiresAt: body.user.planExpiresAt } : item) } : current);
      onChanged?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : "حدث خطأ أثناء تحديث الخطة.");
    } finally { setRoleBusyId(null); }
  }

  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return <section className="admin-panel admin-accounts" aria-labelledby="admin-accounts-title">
    <div className="admin-accounts-head">
      <h2 id="admin-accounts-title">إدارة الحسابات {data && <small>({data.total})</small>}</h2>
      <form onSubmit={search} className="admin-accounts-search">
        <Search size={15}/>
        <input value={query} onChange={(e)=>setQuery(e.target.value)} placeholder="ابحث بالبريد أو الاسم" maxLength={120} aria-label="بحث في الحسابات"/>
        <select value={status} onChange={(e)=>{ setStatus(e.target.value as Status); setPage(1); }} aria-label="تصفية حسب الحالة">
          <option value="all">كل الحسابات</option>
          <option value="active">النشطة</option>
          <option value="disabled">المعطّلة</option>
          <option value="unverified">غير المؤكدة</option>
        </select>
        <button type="submit">بحث</button>
      </form>
    </div>
    {error && <div className="admin-error" role="alert">{error}</div>}
    <div className="admin-accounts-table" role="table" aria-busy={loading}>
      <div className="admin-accounts-row head" role="row"><span>الحساب</span><span>الحالة</span><span>الصلاحية والخطة</span><span>الدخول</span><span>المشاريع</span><span>آخر نشاط</span><span/></div>
      {data?.users.map((user) => <div className="admin-accounts-row" role="row" key={user.id}>
        <span><b>{user.displayName || "بدون اسم"}{user.role === "ADMIN" && <em>مسؤول</em>}</b><small dir="ltr">{user.email}</small></span>
        <span>
          <i className={user.disabledAt ? "badge off" : "badge on"}>{user.disabledAt ? "معطّل" : "نشط"}</i>
          <i className={user.emailVerifiedAt ? "badge ok" : "badge warn"}>{user.emailVerifiedAt ? "مؤكد" : "غير مؤكد"}</i>
        </span>
        <span><select className="admin-accounts-role" aria-label={`صلاحية ${user.email}`} value={user.role} disabled={user.id === currentUserId || roleBusyId === user.id} onChange={(event) => void setRole(user, event.target.value as "USER" | "ADMIN")}><option value="USER">مستخدم</option><option value="ADMIN">مسؤول</option></select>
          <select className="admin-accounts-plan" aria-label={`خطة ${user.email}`} value={user.plan} disabled={roleBusyId === user.id} onChange={(event) => void setPlan(user, event.target.value as PlanId)}>{PLAN_IDS.map(id => <option key={id} value={id}>{PLANS[id].label}</option>)}</select>
          {user.plan !== "FREE" && <small>{user.planExpiresAt ? "حتى " + fmt(user.planExpiresAt) : "بلا انتهاء"}</small>}</span>
        <span>{user.signInMethods.map((m) => m === "google" ? "Google" : "كلمة مرور").join(" · ") || "—"}</span>
        <span>{user.projects}</span>
        <span>{fmt(user.lastSeenAt)}<small>انضم {fmt(user.createdAt)}</small></span>
        <span>{user.id === currentUserId ? <small>حسابك</small> : user.disabledAt
          ? <button type="button" className="admin-accounts-action enable" disabled={busyId === user.id} onClick={() => setEnabled(user, true)}><UserCheck size={14}/> تفعيل</button>
          : <button type="button" className="admin-accounts-action disable" disabled={busyId === user.id} onClick={() => setEnabled(user, false)}><UserX size={14}/> تعطيل</button>}</span>
      </div>)}
      {!loading && data && !data.users.length && <p className="admin-empty">لا توجد حسابات مطابقة.</p>}
      {loading && <p className="admin-empty">جارٍ التحميل...</p>}
    </div>
    {pages > 1 && <div className="admin-accounts-pager">
      <button type="button" disabled={page <= 1 || loading} onClick={() => setPage((p) => p - 1)}>السابق</button>
      <span>صفحة {page} من {pages}</span>
      <button type="button" disabled={page >= pages || loading} onClick={() => setPage((p) => p + 1)}>التالي</button>
    </div>}
  </section>;
}

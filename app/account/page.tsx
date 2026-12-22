"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, BadgeCheck, CircleAlert, Gem, KeyRound, LaptopMinimal, LogOut, MailWarning, ShieldCheck, UserRound } from "lucide-react";
import { PASSWORD_MIN_LENGTH } from "@/lib/password-policy";
import { PasswordStrength } from "../login/password-strength";
import { MfaCard } from "./mfa-card";
import "./account.css";

type Account = {
  id: string; email: string; displayName: string | null; role: string; createdAt: string;
  emailVerifiedAt: string | null; passwordChangedAt: string | null; hasPassword: boolean; googleLinked: boolean;
};
type PlanInfo = { id: string; label: string; limits: { projects: number; aiPerDay: number; membersPerProject: number }; expiresAt: string | null; usage: { projects: number } };
type SessionInfo = { id: string; device: string; createdAt: string; lastSeenAt: string; expiresAt: string; current: boolean };
type Flash = { kind: "ok" | "error"; text: string } | null;

const dateFormat = new Intl.DateTimeFormat("ar", { dateStyle: "medium", timeStyle: "short" });
const fmt = (value: string | null) => value ? dateFormat.format(new Date(value)) : "—";

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { credentials: "same-origin", cache: "no-store", ...init, headers: { "Content-Type": "application/json", ...(init?.headers || {}) } });
  const data = await response.json().catch(() => ({}));
  if (response.status === 401) throw Object.assign(new Error("UNAUTHORIZED"), { status: 401 });
  if (!response.ok) throw new Error(data.error || "تعذر إكمال العملية.");
  return data as T;
}

export default function AccountPage() {
  const router = useRouter();
  const [account, setAccount] = useState<Account | null>(null);
  const [sessions, setSessions] = useState<SessionInfo[]>([]);
  const [plan, setPlan] = useState<PlanInfo | null>(null);
  const [emailConfigured, setEmailConfigured] = useState(true);
  const [loading, setLoading] = useState(true);
  const [flash, setFlash] = useState<Flash>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [displayName, setDisplayName] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const handleError = useCallback((e: unknown) => {
    if (e instanceof Error && e.message === "UNAUTHORIZED") { router.replace("/login?next=/account"); return; }
    setFlash({ kind: "error", text: e instanceof Error ? e.message : "حدث خطأ غير متوقع." });
  }, [router]);

  const load = useCallback(async () => {
    try {
      const data = await api<{ account: Account; sessions: SessionInfo[]; emailConfigured: boolean; plan?: PlanInfo }>("/api/account");
      setPlan(data.plan ?? null);
      setAccount(data.account);
      setSessions(data.sessions);
      setEmailConfigured(data.emailConfigured);
      setDisplayName(data.account.displayName ?? "");
    } catch (e) { handleError(e); } finally { setLoading(false); }
  }, [handleError]);

  useEffect(() => { void load(); }, [load]);

  async function run(key: string, action: () => Promise<string | void>) {
    setBusy(key); setFlash(null);
    try {
      const text = await action();
      if (text) setFlash({ kind: "ok", text });
    } catch (e) { handleError(e); } finally { setBusy(null); }
  }

  const saveProfile = (event: FormEvent) => { event.preventDefault(); void run("profile", async () => {
    const data = await api<{ message: string }>("/api/account", { method: "PATCH", body: JSON.stringify({ displayName }) });
    await load(); return data.message;
  }); };

  const changePassword = (event: FormEvent) => { event.preventDefault(); void run("password", async () => {
    if (newPassword !== confirmPassword) throw new Error("كلمتا المرور الجديدتان غير متطابقتين.");
    const data = await api<{ message: string }>("/api/account/password", { method: "POST", body: JSON.stringify({ currentPassword, newPassword }) });
    setCurrentPassword(""); setNewPassword(""); setConfirmPassword("");
    await load(); return data.message;
  }); };

  const resendVerification = () => void run("verify", async () => {
    const data = await api<{ sent?: boolean; alreadyVerified?: boolean }>("/api/auth/verify-email/resend", { method: "POST" });
    if (data.alreadyVerified) { await load(); return "بريدك مؤكد بالفعل."; }
    return "أرسلنا رابط تأكيد جديداً إلى بريدك.";
  });

  const revokeSession = (session: SessionInfo) => void run(`session:${session.id}`, async () => {
    const data = await api<{ signedOut: boolean }>(`/api/account/sessions/${session.id}`, { method: "DELETE" });
    if (data.signedOut) { router.replace("/login"); return; }
    await load(); return "تم إنهاء الجلسة.";
  });

  const revokeOthers = () => void run("others", async () => {
    const data = await api<{ message: string }>("/api/account/sessions", { method: "DELETE" });
    await load(); return data.message;
  });

  const logout = () => void run("logout", async () => {
    await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" });
    router.replace("/login");
  });

  const showFlash = useCallback((kind: "ok" | "error", text: string) => setFlash({ kind, text }), []);
  const otherSessions = sessions.filter((s) => !s.current).length;

  return <main className="account-shell">
    <header className="account-header">
      <Link href="/" className="account-brand"><span className="brand-mark-logo"><img className="brand-logo" src="/brand/blora-cad-logo-64.png" alt="" width={32} height={32}/></span>BLORA CAD</Link>
      <Link href="/" className="account-back"><ArrowRight size={16}/> العودة إلى مساحة العمل</Link>
    </header>
    <section className="account-content">
      <div className="account-heading">
        <div><span>ACCOUNT SETTINGS</span><h1>حسابي</h1><p>إدارة ملفك الشخصي وأمان حسابك والأجهزة المسجّلة.</p></div>
        <button type="button" className="account-ghost" onClick={logout} disabled={busy === "logout"}><LogOut size={16}/> تسجيل الخروج</button>
      </div>
      {flash && <div className={`account-flash ${flash.kind}`} role={flash.kind === "error" ? "alert" : "status"}>{flash.text}</div>}
      {loading && <div className="account-card account-skeleton">جارٍ تحميل بيانات الحساب...</div>}

      {account && <>
        {!account.emailVerifiedAt && <div className="account-banner">
          <MailWarning size={20}/>
          <div><b>بريدك الإلكتروني غير مؤكد</b><small>أكّد بريدك لحماية حسابك والتمكن من استعادة كلمة المرور.</small></div>
          <button type="button" onClick={resendVerification} disabled={busy === "verify" || !emailConfigured}>{busy === "verify" ? "جارٍ الإرسال..." : "إرسال رابط التأكيد"}</button>
          {!emailConfigured && <small className="account-muted">خدمة البريد غير مهيأة بعد على الخادم.</small>}
        </div>}

        <div className="account-grid">
          <section className="account-card">
            <h2><UserRound size={18}/> الملف الشخصي</h2>
            <div className="account-identity">
              <div className="account-avatar">{(account.displayName || account.email).slice(0, 1).toUpperCase()}</div>
              <div><b>{account.displayName || "بدون اسم"}</b><small dir="ltr">{account.email}</small></div>
            </div>
            <dl className="account-facts">
              <div><dt>البريد</dt><dd>{account.emailVerifiedAt ? <span className="ok"><BadgeCheck size={14}/> مؤكد</span> : <span className="warn"><CircleAlert size={14}/> غير مؤكد</span>}</dd></div>
              <div><dt>نوع الحساب</dt><dd>{account.role === "ADMIN" ? "مسؤول" : "مستخدم"}</dd></div>
              <div><dt>طرق الدخول</dt><dd>{[account.hasPassword && "كلمة المرور", account.googleLinked && "Google"].filter(Boolean).join(" · ") || "—"}</dd></div>
              <div><dt>عضو منذ</dt><dd>{fmt(account.createdAt)}</dd></div>
            </dl>
            <form onSubmit={saveProfile} className="account-form">
              <label><span>الاسم الظاهر</span><input value={displayName} onChange={(e)=>setDisplayName(e.target.value)} minLength={2} maxLength={80} required/></label>
              <button className="account-primary" disabled={busy === "profile" || displayName.trim() === (account.displayName ?? "")}>{busy === "profile" ? "جارٍ الحفظ..." : "حفظ التغييرات"}</button>
            </form>
          </section>

          <section className="account-card">
            <h2><KeyRound size={18}/> كلمة المرور</h2>
            {account.hasPassword ? <form onSubmit={changePassword} className="account-form">
              <p className="account-muted">آخر تغيير: {fmt(account.passwordChangedAt)}. سيتم تسجيل خروجك من الأجهزة الأخرى بعد التغيير.</p>
              <label><span>كلمة المرور الحالية</span><input type="password" autoComplete="current-password" value={currentPassword} onChange={(e)=>setCurrentPassword(e.target.value)} required maxLength={128}/></label>
              <label><span>كلمة المرور الجديدة</span><input type="password" autoComplete="new-password" value={newPassword} onChange={(e)=>setNewPassword(e.target.value)} required minLength={PASSWORD_MIN_LENGTH} maxLength={128}/></label>
              <PasswordStrength value={newPassword}/>
              <label><span>تأكيد كلمة المرور الجديدة</span><input type="password" autoComplete="new-password" value={confirmPassword} onChange={(e)=>setConfirmPassword(e.target.value)} required minLength={PASSWORD_MIN_LENGTH} maxLength={128}/></label>
              <button className="account-primary" disabled={busy === "password"}>{busy === "password" ? "جارٍ التغيير..." : "تغيير كلمة المرور"}</button>
            </form> : <div className="account-form">
              <p className="account-muted">حسابك يستخدم Google لتسجيل الدخول ولا يملك كلمة مرور. يمكنك إضافة كلمة مرور عبر رابط يُرسل إلى بريدك.</p>
              <Link className="account-primary as-link" href="/forgot-password">إضافة كلمة مرور</Link>
            </div>}
          </section>
        </div>

        {plan && <section className="account-card account-plan" aria-label="خطة الاشتراك">
          <h2><Gem size={18}/> خطة الاشتراك</h2>
          <p><span className="account-chip">{plan.label}</span> {plan.expiresAt ? <span className="account-muted">حتى {fmt(plan.expiresAt)}</span> : null}</p>
          <dl className="account-facts">
            <div><dt>المشاريع</dt><dd>{plan.usage.projects} / {plan.limits.projects}</dd></div>
            <div><dt>طلبات المساعد يومياً</dt><dd>{plan.limits.aiPerDay}</dd></div>
            <div><dt>أعضاء لكل مشروع</dt><dd>{plan.limits.membersPerProject}</dd></div>
          </dl>
          <p className="account-muted">للترقية تواصل مع إدارة الموقع؛ الدفع الإلكتروني غير متاح بعد.</p>
        </section>}

        <MfaCard onFlash={showFlash}/>

        <section className="account-card">
          <div className="account-card-head">
            <h2><ShieldCheck size={18}/> الأجهزة والجلسات النشطة</h2>
            <button type="button" className="account-ghost" onClick={revokeOthers} disabled={busy === "others" || otherSessions === 0}>تسجيل الخروج من الأجهزة الأخرى</button>
          </div>
          <ul className="account-sessions">
            {sessions.map((session) => <li key={session.id} className={session.current ? "current" : ""}>
              <LaptopMinimal size={20}/>
              <div><b>{session.device}{session.current && <span className="account-chip">هذا الجهاز</span>}</b><small>آخر نشاط: {fmt(session.lastSeenAt)} · بدأت: {fmt(session.createdAt)}</small></div>
              <button type="button" className="account-danger" onClick={() => revokeSession(session)} disabled={busy === `session:${session.id}`}>{session.current ? "خروج" : "إنهاء"}</button>
            </li>)}
            {!sessions.length && <li className="account-muted">لا توجد جلسات نشطة.</li>}
          </ul>
        </section>
      </>}
    </section>
  </main>;
}

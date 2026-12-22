"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, LockKeyhole, Mail, ShieldCheck, UserRound } from "lucide-react";
import { safeNextPath } from "@/lib/safe-redirect";
import { PASSWORD_MIN_LENGTH } from "@/lib/password-policy";
import "./login.css";

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [nextPath, setNextPath] = useState("/");
  const [mfaStep, setMfaStep] = useState(false);
  const [mfaCode, setMfaCode] = useState("");

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setNextPath(safeNextPath(params.get("next")));
    if (params.get("reset") === "1") setNotice("تم تعيين كلمة المرور الجديدة. سجّل الدخول بها الآن.");
    if (params.get("verified") === "1") setNotice("تم تأكيد بريدك الإلكتروني. سجّل الدخول للمتابعة.");
    if (params.get("mode") === "register") setMode("register");
    if (params.get("mfa") === "1") setMfaStep(true);
    const code = params.get("error");
    const messages: Record<string, string> = {
      google_not_configured: "تسجيل Google لم يُفعّل بعد. جرّب البريد وكلمة المرور حالياً.",
      google_cancelled: "تم إلغاء تسجيل الدخول بواسطة Google.",
      google_session_expired: "انتهت جلسة تسجيل Google. حاول مرة ثانية.",
      google_try_later: "محاولات كثيرة. حاول بعد قليل.",
      google_email_exists: "هذا البريد مسجّل مسبقاً. ادخل بالطريقة الأصلية لهذا الحساب.",
      google_account_unavailable: "هذا الحساب غير متاح حالياً.",
      google_failed: "تعذر إكمال تسجيل الدخول بواسطة Google. حاول مرة ثانية."
    };
    if (code && messages[code]) setError(messages[code]);
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const response = await fetch(mode === "login" ? "/api/auth/login" : "/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ email, password, ...(mode === "register" ? { displayName } : {}) })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "تعذر إكمال العملية.");
      if (data.mfaRequired) { setMfaStep(true); setPassword(""); return; }
      router.replace(nextPath);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "حدث خطأ غير متوقع.");
    } finally {
      setBusy(false);
    }
  }

  async function submitMfa(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const response = await fetch("/api/auth/mfa", { method: "POST", headers: { "Content-Type": "application/json" }, credentials: "same-origin", body: JSON.stringify({ code: mfaCode }) });
      const data = await response.json();
      if (!response.ok) {
        if (data.kind === "mfa_expired") { setMfaStep(false); setMfaCode(""); }
        throw new Error(data.error || "تعذر التحقق.");
      }
      router.replace(nextPath);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "حدث خطأ غير متوقع.");
    } finally {
      setBusy(false);
    }
  }

  if (mfaStep) return <main className="auth-shell">
    <Link href="/" className="auth-brand"><span className="brand-mark-logo"><img className="brand-logo" src="/brand/blora-cad-logo-64.png" alt="" width={32} height={32}/></span><b>BLORA CAD</b></Link>
    <section className="auth-card">
      <div className="auth-kicker">BLORA CAD</div>
      <h1>التحقق بخطوتين</h1>
      <p>اكتب الرمز المكوّن من 6 أرقام من تطبيق المصادقة، أو أحد رموز الاسترداد.</p>
      <form onSubmit={submitMfa}>
        <label><span>رمز التحقق</span><div><ShieldCheck size={17}/><input aria-label="رمز التحقق" inputMode="text" autoComplete="one-time-code" dir="ltr" autoFocus value={mfaCode} onChange={e=>setMfaCode(e.target.value)} required minLength={6} maxLength={20} placeholder="123456"/></div></label>
        {error && <div className="auth-error" role="alert">{error}</div>}
        <button className="auth-submit" disabled={busy}>{busy ? "جارٍ التحقق..." : "تأكيد"} <ArrowLeft size={17}/></button>
      </form>
      <div className="auth-switch"><button type="button" onClick={()=>{setMfaStep(false);setMfaCode("");setError("");}}>الرجوع إلى تسجيل الدخول</button></div>
    </section>
    <small className="auth-foot">© 2026 BLORA CAD</small>
  </main>;

  return <main className="auth-shell">
    <Link href="/" className="auth-brand"><span className="brand-mark-logo"><img className="brand-logo" src="/brand/blora-cad-logo-64.png" alt="" width={32} height={32}/></span><b>BLORA CAD</b></Link>
    <section className="auth-card">
      <div className="auth-kicker">BLORA CAD</div>
      <h1>{mode === "login" ? "أهلاً بعودتك" : "أنشئ حسابك"}</h1>
      <p>{mode === "login" ? "سجّل الدخول للمتابعة إلى مساحة تصميمك." : "ابدأ بحفظ مشاريعك وتصاميمك في مكان واحد."}</p>
      <form onSubmit={submit}>
        {mode === "register" && <label><span>الاسم</span><div><UserRound size={17}/><input value={displayName} onChange={e=>setDisplayName(e.target.value)} minLength={2} maxLength={80} required placeholder="اسمك"/></div></label>}
        <label><span>البريد الإلكتروني</span><div><Mail size={17}/><input type="email" autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} required maxLength={254} placeholder="name@example.com"/></div></label>
        <label><span>كلمة المرور</span><div><LockKeyhole size={17}/><input type="password" autoComplete={mode === "login" ? "current-password" : "new-password"} value={password} onChange={e=>setPassword(e.target.value)} required minLength={mode === "register" ? PASSWORD_MIN_LENGTH : 1} maxLength={128} placeholder={mode === "register" ? `${PASSWORD_MIN_LENGTH} حرفاً على الأقل` : "كلمة المرور"}/></div></label>
        {mode === "login" && <Link className="auth-forgot" href="/forgot-password">نسيت كلمة المرور؟</Link>}
        {notice && !error && <div className="auth-notice" role="status">{notice}</div>}
        {error && <div className="auth-error" role="alert">{error}</div>}
        <button className="auth-submit" disabled={busy}>{busy ? "جارٍ التنفيذ..." : mode === "login" ? "تسجيل الدخول" : "إنشاء الحساب"} <ArrowLeft size={17}/></button>
      </form>
      <div className="auth-divider"><span>أو</span></div>
      <a className="auth-google" href="/api/auth/google" aria-label="المتابعة باستخدام Google">
        <svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5Z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.72 7.18l7.62 5.91c4.45-4.11 7.14-10.17 7.14-17.56Z"/><path fill="#FBBC05" d="M10.53 28.59A14.4 14.4 0 0 1 9.75 24c0-1.59.27-3.13.76-4.59l-7.98-6.19A23.9 23.9 0 0 0 0 24c0 3.87.93 7.53 2.56 10.78l7.97-6.19Z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.9-5.89l-7.62-5.91c-2.11 1.41-4.81 2.25-8.28 2.25-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48Z"/></svg>
        <span>المتابعة باستخدام Google</span>
      </a>
      <div className="auth-switch">{mode === "login" ? "ليس لديك حساب؟" : "لديك حساب بالفعل؟"} <button type="button" onClick={()=>{setMode(mode === "login" ? "register" : "login");setError("");setNotice("");}}>{mode === "login" ? "إنشاء حساب" : "تسجيل الدخول"}</button></div>
    </section>
    <small className="auth-foot">© 2026 BLORA CAD</small>
  </main>;
}

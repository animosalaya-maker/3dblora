"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, LockKeyhole } from "lucide-react";
import { PASSWORD_MIN_LENGTH } from "@/lib/password-policy";
import { PasswordStrength } from "../login/password-strength";
import "../login/login.css";

export default function ResetPasswordPage() {
  const router = useRouter();
  const [token, setToken] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const value = new URLSearchParams(window.location.search).get("token");
    setToken(value);
    // Drop the token from the address bar and history once it has been read.
    if (value) window.history.replaceState(null, "", "/reset-password");
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (password !== confirm) { setError("كلمتا المرور غير متطابقتين."); return; }
    setBusy(true);
    try {
      const response = await fetch("/api/auth/password/reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ token, password })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "تعذر تعيين كلمة المرور.");
      router.replace("/login?reset=1");
    } catch (e) {
      setError(e instanceof Error ? e.message : "حدث خطأ غير متوقع.");
    } finally {
      setBusy(false);
    }
  }

  return <main className="auth-shell" dir="rtl">
    <Link href="/" className="auth-brand"><span className="brand-mark-logo"><img className="brand-logo" src="/brand/blora-cad-logo-64.png" alt="" width={32} height={32}/></span><b>BLORA CAD</b></Link>
    <section className="auth-card">
      <div className="auth-kicker">NEW PASSWORD</div>
      <h1>تعيين كلمة مرور جديدة</h1>
      <p>اختر كلمة مرور قوية. سيتم تسجيل خروجك من جميع الأجهزة بعد الحفظ.</p>
      {token === null ? <div className="auth-error" role="alert">الرابط غير مكتمل. افتح الرابط من رسالة البريد مرة أخرى أو اطلب رابطاً جديداً.</div> :
      <form onSubmit={submit}>
        <label><span>كلمة المرور الجديدة</span><div><LockKeyhole size={17}/><input type="password" autoComplete="new-password" value={password} onChange={(e)=>setPassword(e.target.value)} required minLength={PASSWORD_MIN_LENGTH} maxLength={128} placeholder={`${PASSWORD_MIN_LENGTH} حرفاً على الأقل`}/></div></label>
        <PasswordStrength value={password}/>
        <label><span>تأكيد كلمة المرور</span><div><LockKeyhole size={17}/><input type="password" autoComplete="new-password" value={confirm} onChange={(e)=>setConfirm(e.target.value)} required minLength={PASSWORD_MIN_LENGTH} maxLength={128}/></div></label>
        {error && <div className="auth-error" role="alert">{error}</div>}
        <button className="auth-submit" disabled={busy}>{busy ? "جارٍ الحفظ..." : "حفظ كلمة المرور"} <ArrowLeft size={17}/></button>
      </form>}
      <div className="auth-link-row"><Link href="/forgot-password">طلب رابط جديد</Link><span>·</span><Link href="/login">تسجيل الدخول</Link></div>
    </section>
    <small className="auth-foot">© 2026 BLORA CAD</small>
  </main>;
}

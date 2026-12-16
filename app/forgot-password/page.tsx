"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Mail, MailCheck } from "lucide-react";
import "../login/login.css";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const response = await fetch("/api/auth/password/forgot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ email })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "تعذر إرسال الرابط حالياً.");
      setSent(data.message || "إذا كان البريد مسجلاً فستصلك رسالة خلال دقائق.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "حدث خطأ غير متوقع.");
    } finally {
      setBusy(false);
    }
  }

  return <main className="auth-shell" dir="rtl">
    <Link href="/" className="auth-brand"><span className="brand-mark-logo"><img className="brand-logo" src="/brand/blora-cad-logo-64.png" alt="" width={32} height={32}/></span><b>BLORA CAD</b></Link>
    <section className="auth-card">
      <div className="auth-kicker">ACCOUNT RECOVERY</div>
      <h1>نسيت كلمة المرور؟</h1>
      <p>أدخل بريدك الإلكتروني وسنرسل لك رابطاً آمناً لتعيين كلمة مرور جديدة.</p>
      {sent ? <div className="auth-success" role="status"><MailCheck size={38}/><div className="auth-notice">{sent}</div><p className="auth-hint">لم تصلك الرسالة؟ تحقّق من مجلد الرسائل غير المرغوب فيها، أو أعد المحاولة بعد دقائق.</p></div> :
      <form onSubmit={submit}>
        <label><span>البريد الإلكتروني</span><div><Mail size={17}/><input type="email" autoComplete="email" value={email} onChange={(e)=>setEmail(e.target.value)} required maxLength={254} placeholder="name@example.com"/></div></label>
        {error && <div className="auth-error" role="alert">{error}</div>}
        <button className="auth-submit" disabled={busy}>{busy ? "جارٍ الإرسال..." : "إرسال رابط الاستعادة"} <ArrowLeft size={17}/></button>
      </form>}
      <div className="auth-link-row"><span>تذكرت كلمة المرور؟</span><Link href="/login">تسجيل الدخول</Link></div>
    </section>
    <small className="auth-foot">© 2026 BLORA CAD</small>
  </main>;
}

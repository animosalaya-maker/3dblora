"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, LockKeyhole, Mail, UserRound } from "lucide-react";
import "./login.css";

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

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
      router.replace("/");
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "حدث خطأ غير متوقع.");
    } finally {
      setBusy(false);
    }
  }

  return <main className="auth-shell" dir="rtl">
    <Link href="/" className="auth-brand"><span>B</span><b>BELORA</b></Link>
    <section className="auth-card">
      <div className="auth-kicker">BELORA DESIGN STUDIO</div>
      <h1>{mode === "login" ? "أهلاً بعودتك" : "أنشئ حسابك"}</h1>
      <p>{mode === "login" ? "سجّل الدخول للمتابعة إلى مساحة تصميمك." : "ابدأ بحفظ مشاريعك وتصاميمك في مكان واحد."}</p>
      <form onSubmit={submit}>
        {mode === "register" && <label><span>الاسم</span><div><UserRound size={17}/><input value={displayName} onChange={e=>setDisplayName(e.target.value)} minLength={2} maxLength={80} required placeholder="اسمك"/></div></label>}
        <label><span>البريد الإلكتروني</span><div><Mail size={17}/><input type="email" autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} required maxLength={254} placeholder="name@example.com"/></div></label>
        <label><span>كلمة المرور</span><div><LockKeyhole size={17}/><input type="password" autoComplete={mode === "login" ? "current-password" : "new-password"} value={password} onChange={e=>setPassword(e.target.value)} required minLength={mode === "register" ? 12 : 1} maxLength={128} placeholder={mode === "register" ? "12 حرفاً على الأقل" : "كلمة المرور"}/></div></label>
        {error && <div className="auth-error" role="alert">{error}</div>}
        <button className="auth-submit" disabled={busy}>{busy ? "جارٍ التنفيذ..." : mode === "login" ? "تسجيل الدخول" : "إنشاء الحساب"} <ArrowLeft size={17}/></button>
      </form>
      <div className="auth-switch">{mode === "login" ? "ليس لديك حساب؟" : "لديك حساب بالفعل؟"} <button onClick={()=>{setMode(mode === "login" ? "register" : "login");setError("");}}>{mode === "login" ? "إنشاء حساب" : "تسجيل الدخول"}</button></div>
    </section>
    <small className="auth-foot">© 2026 BELORA Studio</small>
  </main>;
}

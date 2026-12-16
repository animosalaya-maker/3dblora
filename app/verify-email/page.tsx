"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { CircleAlert, CircleCheck, LoaderCircle } from "lucide-react";
import "../login/login.css";

export default function VerifyEmailPage() {
  const [state, setState] = useState<"working" | "done" | "failed">("working");
  const [message, setMessage] = useState("");
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const token = new URLSearchParams(window.location.search).get("token");
    window.history.replaceState(null, "", "/verify-email");
    if (!token) { setState("failed"); setMessage("الرابط غير مكتمل. افتحه من رسالة البريد مرة أخرى."); return; }
    fetch("/api/auth/verify-email", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({ token })
    })
      .then(async (response) => {
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || "تعذر تأكيد البريد الإلكتروني.");
        setState("done");
      })
      .catch((e) => { setState("failed"); setMessage(e instanceof Error ? e.message : "حدث خطأ غير متوقع."); });
  }, []);

  return <main className="auth-shell" dir="rtl">
    <Link href="/" className="auth-brand"><span className="brand-mark-logo"><img className="brand-logo" src="/brand/blora-cad-logo-64.png" alt="" width={32} height={32}/></span><b>BLORA CAD</b></Link>
    <section className="auth-card">
      <div className="auth-kicker">EMAIL VERIFICATION</div>
      <h1>تأكيد البريد الإلكتروني</h1>
      <div className="auth-success" role="status">
        {state === "working" && <><LoaderCircle size={38} className="auth-spin"/><p>جارٍ تأكيد بريدك...</p></>}
        {state === "done" && <><CircleCheck size={40}/><div className="auth-notice">تم تأكيد بريدك الإلكتروني بنجاح.</div><Link className="auth-submit" href="/" style={{ width: "100%", textDecoration: "none" }}>المتابعة إلى مساحة العمل</Link></>}
        {state === "failed" && <><CircleAlert size={40} color="#e59a8c"/><div className="auth-error">{message}</div><Link className="auth-switch" href="/account">إرسال رابط جديد من صفحة الحساب</Link></>}
      </div>
    </section>
    <small className="auth-foot">© 2026 BLORA CAD</small>
  </main>;
}

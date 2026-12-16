"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CircleAlert, LoaderCircle, Users } from "lucide-react";
import "../login/login.css";

type Preview = { projectName: string; roleLabel: string; inviter: string; emailMatches: boolean };

export default function InvitePage() {
  const router = useRouter();
  const [token, setToken] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "accepting" | "failed">("loading");
  const [message, setMessage] = useState("");
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const value = new URLSearchParams(window.location.search).get("token") ?? "";
    setToken(value);
    if (!value) { setState("failed"); setMessage("رابط الدعوة غير مكتمل. افتحه من رسالة البريد مرة أخرى."); return; }
    fetch("/api/invitations/accept?token=" + encodeURIComponent(value), { credentials: "same-origin" })
      .then(async response => {
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || "تعذر قراءة الدعوة.");
        setPreview(data as Preview);
        setState("ready");
      })
      .catch(error => { setState("failed"); setMessage(error instanceof Error ? error.message : "حدث خطأ غير متوقع."); });
  }, []);

  const accept = async () => {
    setState("accepting");
    try {
      const response = await fetch("/api/invitations/accept", {
        method: "POST", headers: { "Content-Type": "application/json" }, credentials: "same-origin", body: JSON.stringify({ token })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "تعذر قبول الدعوة.");
      window.history.replaceState(null, "", "/invite");
      router.replace("/?shared=" + encodeURIComponent(data.projectId));
    } catch (error) {
      setState("failed");
      setMessage(error instanceof Error ? error.message : "حدث خطأ غير متوقع.");
    }
  };

  return <main className="auth-shell" dir="rtl">
    <Link href="/" className="auth-brand"><span className="brand-mark-logo"><img className="brand-logo" src="/brand/blora-cad-logo-64.png" alt="" width={32} height={32}/></span><b>BLORA CAD</b></Link>
    <section className="auth-card">
      <div className="auth-kicker">PROJECT INVITATION</div>
      <h1>دعوة للمشاركة في مشروع</h1>
      <div className="auth-success" role="status">
        {state === "loading" && <><LoaderCircle size={38} className="auth-spin"/><p>جارٍ قراءة الدعوة...</p></>}
        {(state === "ready" || state === "accepting") && preview && <>
          <Users size={40}/>
          <div className="auth-notice"><b>{preview.inviter}</b> دعاك إلى مشروع <b>«{preview.projectName}»</b> بصلاحية <b>{preview.roleLabel}</b>.</div>
          {preview.emailMatches
            ? <button type="button" className="auth-submit" onClick={accept} disabled={state === "accepting"}>{state === "accepting" ? "جارٍ القبول..." : "قبول الدعوة وفتح المشروع"}</button>
            : <div className="auth-error">هذه الدعوة مرسلة إلى بريد آخر غير الحساب المسجّل حالياً. سجّل الخروج وادخل بالحساب الذي يملك البريد المدعو.</div>}
        </>}
        {state === "failed" && <><CircleAlert size={40} color="#e59a8c"/><div className="auth-error">{message}</div><Link className="auth-switch" href="/">العودة إلى مشاريعي</Link></>}
      </div>
    </section>
    <small className="auth-foot">© 2026 BLORA CAD</small>
  </main>;
}

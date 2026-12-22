"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { Smartphone } from "lucide-react";

type Status = { enabled: boolean; enabledAt: string | null; recoveryLeft: number };
type Setup = { secret: string; uri: string; qrSvg: string };

async function call<T>(body?: object): Promise<T> {
  const response = await fetch("/api/account/mfa", { method: body ? "POST" : "GET", credentials: "same-origin", cache: "no-store", headers: { "Content-Type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "تعذر إكمال العملية.");
  return data as T;
}

/** Two-step sign-in card on the account page: set up with an authenticator app, recovery codes, turn off. */
export function MfaCard({ onFlash }: { onFlash: (kind: "ok" | "error", text: string) => void }) {
  const [status, setStatus] = useState<Status | null>(null);
  const [setup, setSetup] = useState<Setup | null>(null);
  const [codes, setCodes] = useState<string[]>([]);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => { try { setStatus(await call<Status>()); } catch (e) { onFlash("error", e instanceof Error ? e.message : "تعذر التحميل."); } }, [onFlash]);
  useEffect(() => { void load(); }, [load]);

  async function run(body: object, after: (data: Record<string, unknown>) => void) {
    setBusy(true);
    try { const data = await call<Record<string, unknown>>(body); after(data); if (typeof data.message === "string") onFlash("ok", data.message); }
    catch (e) { onFlash("error", e instanceof Error ? e.message : "حدث خطأ."); }
    finally { setBusy(false); }
  }

  const submit = (action: "enable" | "disable" | "recovery") => (event: FormEvent) => {
    event.preventDefault();
    void run({ action, code }, data => {
      setCode("");
      if (Array.isArray(data.recoveryCodes)) setCodes(data.recoveryCodes as string[]);
      if (action !== "recovery") setSetup(null);
      if (action === "disable") setCodes([]);
      void load();
    });
  };

  const download = () => {
    const blob = new Blob(["BLORA CAD — رموز الاسترداد / recovery codes\n\n" + codes.join("\n") + "\n"], { type: "text/plain;charset=utf-8" });
    const link = document.createElement("a"); link.href = URL.createObjectURL(blob); link.download = "blora-recovery-codes.txt"; link.click(); URL.revokeObjectURL(link.href);
  };

  return <section className="account-card account-mfa" aria-label="التحقق بخطوتين">
    <h2><Smartphone size={18}/> التحقق بخطوتين</h2>
    {!status ? <p className="account-muted">جارٍ التحميل...</p> : status.enabled ? <>
      <p><span className="account-chip ok">مفعّل</span> يُطلب رمز من تطبيق المصادقة عند كل تسجيل دخول. رموز الاسترداد المتبقية: <b>{status.recoveryLeft}</b></p>
      <form className="account-form" onSubmit={submit("recovery")}>
        <label><span>رمز التطبيق (6 أرقام)</span><input inputMode="numeric" autoComplete="one-time-code" dir="ltr" value={code} onChange={e => setCode(e.target.value)} required minLength={6} maxLength={20}/></label>
        <div className="account-mfa-actions">
          <button className="account-primary" disabled={busy}>رموز استرداد جديدة</button>
          <button type="button" className="account-danger" disabled={busy || code.trim().length < 6} onClick={submit("disable")}>إيقاف التحقق بخطوتين</button>
        </div>
        <small className="account-muted">لإيقافه يمكنك أيضاً كتابة أحد رموز الاسترداد.</small>
      </form>
    </> : setup ? <form className="account-form" onSubmit={submit("enable")}>
      <p>1. امسح الرمز بتطبيق مصادقة (Google Authenticator أو Microsoft Authenticator أو غيرهما).</p>
      <div className="account-mfa-qr" aria-label="رمز QR لتطبيق المصادقة" dangerouslySetInnerHTML={{ __html: setup.qrSvg }}/>
      <p className="account-muted">أو أدخل المفتاح يدوياً: <code dir="ltr" data-no-translate>{setup.secret.match(/.{1,4}/g)?.join(" ")}</code></p>
      <label><span>2. اكتب الرمز الظاهر في التطبيق</span><input inputMode="numeric" autoComplete="one-time-code" dir="ltr" value={code} onChange={e => setCode(e.target.value)} required minLength={6} maxLength={10}/></label>
      <div className="account-mfa-actions">
        <button className="account-primary" disabled={busy}>تفعيل</button>
        <button type="button" className="account-ghost" onClick={() => { setSetup(null); setCode(""); }}>إلغاء</button>
      </div>
    </form> : <>
      <p className="account-muted">احمِ حسابك برمز إضافي من هاتفك عند تسجيل الدخول، حتى لو عرف أحد كلمة مرورك.</p>
      <button type="button" className="account-primary" disabled={busy} onClick={() => void run({ action: "setup" }, data => setSetup(data as unknown as Setup))}>إعداد التحقق بخطوتين</button>
    </>}
    {codes.length > 0 && <div className="account-mfa-codes" role="status">
      <b>رموز الاسترداد — احفظها في مكان آمن. كل رمز يعمل مرة واحدة ولن تظهر مرة أخرى.</b>
      <ol dir="ltr" data-no-translate>{codes.map(item => <li key={item}><code>{item}</code></li>)}</ol>
      <div className="account-mfa-actions"><button type="button" className="account-ghost" onClick={download}>تنزيل الرموز</button><button type="button" className="account-ghost" onClick={() => setCodes([])}>حفظتها</button></div>
    </div>}
  </section>;
}

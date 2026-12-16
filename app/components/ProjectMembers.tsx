"use client";
import { useCallback, useEffect, useState } from "react";
import { Copy, UserMinus, Users, X } from "lucide-react";

type Role = "OWNER" | "EDITOR" | "REVIEWER" | "VIEWER";
type Member = { id: string; displayName: string; email?: string; role: Role };
type Invitation = { id: string; email: string; role: Exclude<Role, "OWNER">; expiresAt: string };

export const ROLE_LABELS: Record<Role, string> = { OWNER: "مالك", EDITOR: "محرر", REVIEWER: "مراجع", VIEWER: "مشاهد" };
const ROLE_HINTS: Record<Exclude<Role, "OWNER">, string> = {
  EDITOR: "يفتح المشروع ويعدّل التصميم ويحفظ نسخاً جديدة",
  REVIEWER: "يفتح المشروع ويصدّره ويراجعه دون حفظ تعديلات",
  VIEWER: "يفتح المشروع ويصدّره للقراءة فقط"
};

/** Button + dialog listing project members; the owner can invite, change roles and remove members. */
export default function ProjectMembers({ projectId, role, onLeft }: { projectId: string; role: Role; onLeft?: () => void }) {
  const [open, setOpen] = useState(false);
  const [members, setMembers] = useState<Member[]>([]);
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [email, setEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<Exclude<Role, "OWNER">>("EDITOR");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [link, setLink] = useState("");
  const [currentUserId, setCurrentUserId] = useState("");
  const owner = role === "OWNER";

  const load = useCallback(async () => {
    const response = await fetch("/api/projects/" + encodeURIComponent(projectId) + "/members", { credentials: "same-origin" });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) { setError(data.error || "تعذر تحميل الأعضاء."); return; }
    setMembers(data.members ?? []);
    setInvitations(data.invitations ?? []);
    setCurrentUserId(data.userId ?? "");
  }, [projectId]);
  useEffect(() => { if (open) { setError(""); void load(); } }, [open, load]);

  const call = async (url: string, init: RequestInit, success: string) => {
    setBusy(true); setError(""); setMessage("");
    try {
      const response = await fetch(url, { credentials: "same-origin", headers: { "Content-Type": "application/json" }, ...init });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "تعذر تنفيذ العملية.");
      setMessage(success);
      await load();
      return data;
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "تعذر تنفيذ العملية.");
      return null;
    } finally { setBusy(false); }
  };

  const invite = async (event: React.FormEvent) => {
    event.preventDefault();
    setLink("");
    const data = await call("/api/projects/" + encodeURIComponent(projectId) + "/invitations", { method: "POST", body: JSON.stringify({ email, role: inviteRole }) }, "تم إنشاء الدعوة.");
    if (data) {
      setEmail("");
      setLink(data.link);
      setMessage(data.emailSent ? "تم إرسال الدعوة بالبريد. يمكنك أيضاً نسخ الرابط ومشاركته." : "تم إنشاء الدعوة. البريد غير مهيأ، انسخ الرابط وأرسله بنفسك.");
    }
  };

  return <>
    <button type="button" className="project-members-button" onClick={() => setOpen(true)} aria-haspopup="dialog"><Users size={16}/>الأعضاء{role !== "OWNER" ? " · " + ROLE_LABELS[role] : ""}</button>
    {open && <div className="project-members-overlay" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setOpen(false); }}>
      <section className="project-members-dialog" role="dialog" aria-modal="true" aria-labelledby="project-members-title">
        <header><h2 id="project-members-title">أعضاء المشروع</h2><button type="button" onClick={() => setOpen(false)} aria-label="إغلاق"><X size={16}/></button></header>
        <p className="project-members-role">صلاحيتك: <b>{ROLE_LABELS[role]}</b>{role !== "OWNER" && role !== "EDITOR" ? " — للقراءة فقط، لا يمكنك حفظ تعديلات." : ""}</p>
        <ul className="project-members-list" aria-label="قائمة الأعضاء">
          {members.map(member => <li key={member.id}>
            <span><b>{member.displayName}</b>{member.email && member.email !== member.displayName && <small>{member.email}</small>}</span>
            {owner && member.role !== "OWNER"
              ? <span className="project-members-actions">
                  <select aria-label={"صلاحية " + member.displayName} value={member.role} disabled={busy} onChange={event => void call("/api/projects/" + encodeURIComponent(projectId) + "/members/" + member.id, { method: "PATCH", body: JSON.stringify({ role: event.target.value }) }, "تم تعديل الصلاحية.")}>
                    <option value="EDITOR">محرر</option><option value="REVIEWER">مراجع</option><option value="VIEWER">مشاهد</option>
                  </select>
                  <button type="button" disabled={busy} aria-label={"إزالة " + member.displayName} onClick={() => { if (window.confirm("إزالة " + member.displayName + " من المشروع؟")) void call("/api/projects/" + encodeURIComponent(projectId) + "/members/" + member.id, { method: "DELETE" }, "تمت إزالة العضو."); }}><UserMinus size={15}/></button>
                </span>
              : <em>{ROLE_LABELS[member.role]}</em>}
          </li>)}
        </ul>
        {owner && <>
          <form className="project-members-invite" onSubmit={invite}>
            <b>دعوة عضو جديد</b>
            <label>البريد الإلكتروني<input type="email" required maxLength={254} value={email} onChange={event => setEmail(event.target.value)} placeholder="name@example.com" dir="ltr"/></label>
            <label>الصلاحية<select value={inviteRole} onChange={event => setInviteRole(event.target.value as Exclude<Role, "OWNER">)}><option value="EDITOR">محرر</option><option value="REVIEWER">مراجع</option><option value="VIEWER">مشاهد</option></select></label>
            <small>{ROLE_HINTS[inviteRole]}. الرابط صالح 7 أيام ولمرة واحدة، ويجب قبوله بالبريد نفسه.</small>
            <button type="submit" disabled={busy || !email.trim()}>{busy ? "جارٍ..." : "إرسال الدعوة"}</button>
          </form>
          {link && <div className="project-members-link"><input readOnly value={link} aria-label="رابط الدعوة" dir="ltr" onFocus={event => event.currentTarget.select()}/><button type="button" onClick={() => { void navigator.clipboard?.writeText(link).then(() => setMessage("تم نسخ الرابط.")).catch(() => undefined); }}><Copy size={14}/> نسخ</button></div>}
          {invitations.length > 0 && <><b>دعوات قيد الانتظار</b><ul className="project-members-list">{invitations.map(invitation => <li key={invitation.id}>
            <span><b dir="ltr">{invitation.email}</b><small>{ROLE_LABELS[invitation.role]} · تنتهي {new Date(invitation.expiresAt).toLocaleDateString("en-GB")}</small></span>
            <button type="button" disabled={busy} onClick={() => void call("/api/projects/" + encodeURIComponent(projectId) + "/invitations/" + invitation.id, { method: "DELETE" }, "تم إلغاء الدعوة.")}>إلغاء</button>
          </li>)}</ul></>}
        </>}
        {!owner && currentUserId && <button type="button" className="project-members-leave" disabled={busy} onClick={async () => {
          if (!window.confirm("مغادرة المشروع؟ لن تتمكن من فتحه إلا بدعوة جديدة.")) return;
          const done = await call("/api/projects/" + encodeURIComponent(projectId) + "/members/" + currentUserId, { method: "DELETE" }, "غادرت المشروع.");
          if (done) onLeft?.();
        }}>مغادرة المشروع</button>}
        {message && <p className="engineering-success" role="status">{message}</p>}
        {error && <p className="engineering-error" role="alert">{error}</p>}
      </section>
    </div>}
  </>;
}

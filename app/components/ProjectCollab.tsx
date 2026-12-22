"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AtSign, CheckCheck, History, Lock, MessageSquare, RefreshCw, Send, Trash2, X } from "lucide-react";
import { EDITOR_MODE_LABELS, LIVE_HEARTBEAT_MS, SYNC_INTERVAL_MS, type EditorMode } from "@/lib/project-collab";

type Presence = { userId: string; name: string; mode: string; focus?: string | null; you: boolean };

/** "part:PART-003" → "PART-003", "cad:123" → "عنصر رسم". */
function focusLabel(focus: string): string {
  if (focus.startsWith("part:")) return focus.slice(5);
  if (focus.startsWith("cad:")) return "عنصر رسم";
  return focus.split(":").pop() ?? focus;
}
type Sync = {
  present: Presence[];
  latestVersion: { version: number; at: string; byYou: boolean; by: string | null } | null;
  sections?: { id: string; latestVersion: number; byYou: boolean; by: string | null }[];
  lastMessage: { id: string; at: string; byYou: boolean; forYou?: boolean } | null;
};
type Message = { id: string; body: string; elementRef: string | null; resolvedAt: string | null; createdAt: string; mine: boolean; author: string; private?: boolean; to?: string | null; mentionsYou?: boolean };
type Member = { id: string; name: string };
type Activity = { kind: "version" | "team"; at: string; who: string; text: string };

const initials = (name: string) => name.trim().split(/\s+/).map(part => part[0]).join("").slice(0, 2).toUpperCase() || "؟";
const time = (value: string) => new Date(value).toLocaleString("en-GB", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" });

/**
 * Presence avatars, "someone saved a newer version" notice and the project chat / activity panel.
 * Polls the server every 10 s while the tab is visible; all permissions are enforced by the APIs.
 */
export default function ProjectCollab({ projectId, mode, focus = null, baseVersion, sectionId, sectionBaseVersion, onLoadLatest, onMergeLatest, autoSync = false }: {
  /** Element this member is working on, shared with teammates (part:CODE or cad:ID). */
  focus?: string | null;
  /** When set, "newer version" tracking follows this section instead of the project. */
  sectionId?: string | null;
  sectionBaseVersion?: number;
  projectId: string;
  mode: EditorMode;
  baseVersion: number | undefined;
  onLoadLatest: () => void;
  /** Merges the latest saved version into the open editor without losing other local edits. */
  onMergeLatest?: () => Promise<void>;
  /** When nothing is edited locally, newer versions are pulled in automatically (live view). */
  autoSync?: boolean;
}) {
  const [sync, setSync] = useState<Sync | null>(null);
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<"chat" | "activity">("chat");
  const [messages, setMessages] = useState<Message[]>([]);
  const [canPost, setCanPost] = useState(false);
  const [canModerate, setCanModerate] = useState(false);
  const [activity, setActivity] = useState<Activity[]>([]);
  const [draft, setDraft] = useState("");
  const [team, setTeam] = useState<Member[]>([]);
  const [recipientId, setRecipientId] = useState("");
  const [chatFilter, setChatFilter] = useState<"all" | "private" | "mentions">("all");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [seenMessageAt, setSeenMessageAt] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const focusRef = useRef(focus);
  focusRef.current = focus;
  const base = `/api/projects/${encodeURIComponent(projectId)}`;

  const poll = useCallback(async () => {
    if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
    try {
      const response = await fetch(base + "/sync", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mode: modeRef.current, focus: focusRef.current }) });
      if (response.ok) setSync(await response.json());
    } catch { /* offline: try again on the next tick */ }
  }, [base]);
  // Live feed: the server pushes changes within ~2 s. The POST heartbeat keeps presence fresh and is the
  // fallback when the stream is unavailable (proxy, offline); EventSource reconnects on its own.
  const [live, setLive] = useState(false);
  useEffect(() => {
    if (typeof EventSource === "undefined") return;
    const source = new EventSource(base + "/events");
    source.addEventListener("open", () => setLive(true));
    source.addEventListener("sync", event => { try { setSync(JSON.parse((event as MessageEvent).data)); setLive(true); } catch { /* ignore malformed event */ } });
    source.addEventListener("revoked", () => { source.close(); setLive(false); });
    source.onerror = () => setLive(false);
    return () => source.close();
  }, [base]);
  useEffect(() => {
    void poll();
    const timer = window.setInterval(() => void poll(), live ? LIVE_HEARTBEAT_MS : SYNC_INTERVAL_MS);
    const onVisible = () => { if (document.visibilityState === "visible") void poll(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange", onVisible); };
  }, [poll, live]);
  useEffect(() => { void poll(); }, [mode, poll]);
  // Tell teammates promptly (debounced) when this member starts working on another element.
  useEffect(() => { const timer = window.setTimeout(() => void poll(), 600); return () => window.clearTimeout(timer); }, [focus, poll]);

  const loadMessages = useCallback(async () => {
    const response = await fetch(base + "/messages", { credentials: "same-origin" });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) { setError(data.error || "تعذر تحميل المحادثة."); return; }
    setMessages(data.messages ?? []);
    setTeam(Array.isArray(data.team) ? data.team : []);
    setCanPost(!!data.canPost);
    setCanModerate(!!data.canModerate);
    const last = (data.messages as Message[] | undefined)?.at(-1);
    if (last) setSeenMessageAt(last.createdAt);
  }, [base]);
  const loadActivity = useCallback(async () => {
    const response = await fetch(base + "/activity", { credentials: "same-origin" });
    const data = await response.json().catch(() => ({}));
    if (response.ok) setActivity(data.activity ?? []);
  }, [base]);

  // While the panel is open, refresh the chat whenever the sync feed reports a newer message.
  const lastMessageAt = sync?.lastMessage?.at ?? null;
  useEffect(() => { if (open && tab === "chat") void loadMessages(); }, [open, tab, lastMessageAt, loadMessages]);
  useEffect(() => { if (open && tab === "activity") void loadActivity(); }, [open, tab, sync?.latestVersion?.version, loadActivity]);
  useEffect(() => { listRef.current?.scrollTo({ top: listRef.current.scrollHeight }); }, [messages]);

  const send = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!draft.trim() || sending) return;
    setSending(true); setError("");
    try {
      const response = await fetch(base + "/messages", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ body: draft, ...(recipientId ? { recipientId } : {}) }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "تعذر إرسال الرسالة.");
      setDraft("");
      setMessages(value => [...value, data.message]);
      setSeenMessageAt(data.message.createdAt);
    } catch (failure) { setError(failure instanceof Error ? failure.message : "تعذر إرسال الرسالة."); }
    finally { setSending(false); }
  };
  const act = async (url: string, init: RequestInit) => {
    const response = await fetch(url, { credentials: "same-origin", headers: { "Content-Type": "application/json" }, ...init });
    if (!response.ok) { const data = await response.json().catch(() => ({})); setError(data.error || "تعذر تنفيذ العملية."); return; }
    await loadMessages();
  };

  const others = (sync?.present ?? []).filter(person => !person.you);
  const sectionHead = sectionId ? sync?.sections?.find(section => section.id === sectionId) : undefined;
  const projectHead = sync?.latestVersion;
  const newer = useMemo(() => sectionId
    ? (sectionHead && sectionBaseVersion !== undefined && sectionHead.latestVersion > sectionBaseVersion && !sectionHead.byYou ? { version: sectionHead.latestVersion, by: sectionHead.by } : null)
    : (projectHead && baseVersion !== undefined && projectHead.version > baseVersion && !projectHead.byYou ? projectHead : null),
  [sectionId, sectionHead, sectionBaseVersion, projectHead, baseVersion]);
  const [merging, setMerging] = useState(false);
  const autoSynced = useRef<number | null>(null);
  useEffect(() => {
    if (!newer || !autoSync || !onMergeLatest || merging || autoSynced.current === newer.version) return;
    autoSynced.current = newer.version;
    setMerging(true);
    void onMergeLatest().finally(() => setMerging(false));
  }, [newer, autoSync, onMergeLatest, merging]);
  const mentionQuery = /(?:^|\s)@([^\s@]{0,30})$/.exec(draft)?.[1];
  const mentionOptions = mentionQuery === undefined ? [] : team.filter(member => member.name.toLocaleLowerCase().startsWith(mentionQuery.toLocaleLowerCase()) && (!recipientId || member.id === recipientId)).slice(0, 6);
  const insertMention = (name: string) => setDraft(value => value.replace(/@([^\s@]{0,30})$/, "@" + name + " "));
  const shown = messages.filter(message => chatFilter === "all" || (chatFilter === "private" ? message.private : message.mentionsYou));
  const forYou = !!sync?.lastMessage?.forYou;
  const unread = !!sync?.lastMessage && !sync.lastMessage.byYou && (!seenMessageAt || new Date(sync.lastMessage.at) > new Date(seenMessageAt)) && !open;

  return <>
    <div className="project-collab-bar" aria-label="المتصلون الآن">
      {others.map(person => <span key={person.userId} className="project-collab-avatar" title={person.name + " · " + (EDITOR_MODE_LABELS[person.mode as EditorMode] ?? person.mode) + (person.focus ? " · " + focusLabel(person.focus) : "")}>
        {initials(person.name)}<small>{EDITOR_MODE_LABELS[person.mode as EditorMode] ?? person.mode}</small>{person.focus && <small className="project-collab-focus" data-no-translate>{focusLabel(person.focus)}</small>}
      </span>)}
      <span className={"project-collab-live" + (live ? " on" : "")} title={live ? "التحديثات تصل مباشرة" : "التحديث كل 10 ثوانٍ"}>{live ? "مباشر" : "كل 10 ث"}</span>
      {others.length > 0 && <span className="project-collab-count">{others.length === 1 ? "عضو آخر متصل" : others.length + " أعضاء متصلون"}</span>}
      <button type="button" className="project-collab-toggle" onClick={() => setOpen(value => !value)} aria-expanded={open}>
        <MessageSquare size={16}/>المحادثة{unread && (forYou ? <i className="project-collab-dot for-you" aria-label="رسالة لك"><AtSign size={10}/></i> : <i className="project-collab-dot" aria-label="رسائل جديدة"/>)}
      </button>
    </div>
    {newer && <div className="project-collab-newer" role="status">
      <span>حفظ {newer.by ?? "عضو آخر"} نسخة أحدث ({newer.version}) من هذا المشروع.{onMergeLatest ? " ادمجها مع تعديلاتك قبل الحفظ؛ العناصر التي لم تعدّلها أنت تُحدَّث وتبقى تعديلاتك." : " أي حفظ منك الآن سيُرفض حتى تحمّل أحدث نسخة."}</span>
      {onMergeLatest
        ? <button type="button" disabled={merging} onClick={() => { setMerging(true); void onMergeLatest().finally(() => setMerging(false)); }}><RefreshCw size={14}/> {merging ? "جارٍ الدمج..." : "دمج تعديلاتي مع أحدث نسخة"}</button>
        : <button type="button" onClick={() => { if (window.confirm("تحميل أحدث نسخة؟ ستفقد التعديلات غير المحفوظة في هذه الصفحة.")) onLoadLatest(); }}><RefreshCw size={14}/> تحميل أحدث نسخة</button>}
    </div>}
    {open && <aside className="project-collab-panel" aria-label="محادثة المشروع">
      <header>
        <div role="tablist">
          <button type="button" role="tab" aria-selected={tab === "chat"} onClick={() => setTab("chat")}><MessageSquare size={14}/> المحادثة</button>
          <button type="button" role="tab" aria-selected={tab === "activity"} onClick={() => setTab("activity")}><History size={14}/> السجل</button>
        </div>
        <button type="button" onClick={() => setOpen(false)} aria-label="إغلاق المحادثة"><X size={15}/></button>
      </header>
      {tab === "chat" ? <>
        <div className="project-collab-filter" role="group" aria-label="تصفية الرسائل">
          {([["all", "الكل"], ["private", "الخاصة"], ["mentions", "منشن لي"]] as const).map(([value, label]) => <button key={value} type="button" aria-pressed={chatFilter === value} onClick={() => setChatFilter(value)}>{label}</button>)}
        </div>
        <div className="project-collab-messages" ref={listRef}>
          {shown.length === 0 && <p className="project-collab-empty">{chatFilter === "all" ? "لا توجد رسائل بعد. اكتب ملاحظة لفريق المشروع." : "لا توجد رسائل هنا."}</p>}
          {shown.map(message => <article key={message.id} className={"project-collab-message" + (message.mine ? " mine" : "") + (message.resolvedAt ? " resolved" : "") + (message.private ? " private" : "") + (message.mentionsYou ? " mention" : "")}>
            <header><b>{message.author}</b>{message.private && <span className="project-collab-private"><Lock size={11}/> خاصة {message.mine ? "إلى " + message.to : "لك"}</span>}<small>{time(message.createdAt)}</small></header>
            {message.elementRef && <span className="project-collab-ref">{message.elementRef}</span>}
            <p>{message.body}</p>
            {(canPost || message.mine || canModerate) && <footer>
              {canPost && <button type="button" onClick={() => void act(base + "/messages/" + message.id, { method: "PATCH", body: JSON.stringify({ resolved: !message.resolvedAt }) })}><CheckCheck size={13}/>{message.resolvedAt ? "إعادة فتح" : "تمت المعالجة"}</button>}
              {(message.mine || canModerate) && <button type="button" aria-label="حذف الرسالة" onClick={() => { if (window.confirm("حذف الرسالة؟")) void act(base + "/messages/" + message.id, { method: "DELETE" }); }}><Trash2 size={13}/></button>}
            </footer>}
          </article>)}
        </div>
        {canPost
          ? <form className="project-collab-form" onSubmit={send}>
              <select aria-label="إرسال إلى" value={recipientId} onChange={event => setRecipientId(event.target.value)}>
                <option value="">كل الفريق</option>
                {team.map(member => <option key={member.id} value={member.id}>رسالة خاصة: {member.name}</option>)}
              </select>
              {mentionOptions.length > 0 && <ul className="project-collab-mentions" role="listbox" aria-label="اقتراحات المنشن">
                {mentionOptions.map(member => <li key={member.id}><button type="button" onClick={() => insertMention(member.name)}>@{member.name}</button></li>)}
              </ul>}
              <textarea aria-label="رسالة إلى فريق المشروع" value={draft} maxLength={2000} rows={2} placeholder={recipientId ? "رسالة خاصة… لا يراها غيركما" : "اكتب رسالة للفريق… استخدم @ للمنشن"} onChange={event => setDraft(event.target.value)} onKeyDown={event => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); void send(event); } }}/>
              <button type="submit" disabled={sending || !draft.trim()} aria-label="إرسال"><Send size={15}/></button>
            </form>
          : <p className="project-collab-empty">صلاحية المشاهدة تسمح بقراءة المحادثة فقط.</p>}
      </> : <ol className="project-collab-activity">
        {activity.length === 0 && <li className="project-collab-empty">لا يوجد نشاط بعد.</li>}
        {activity.map((item, index) => <li key={index}><b>{item.who}</b> {item.text}<small>{time(item.at)}</small></li>)}
      </ol>}
      {error && <p className="engineering-error" role="alert">{error}</p>}
    </aside>}
  </>;
}

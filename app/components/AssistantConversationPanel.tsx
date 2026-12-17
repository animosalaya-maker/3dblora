"use client";
import { summarizeDxfForAssistant } from "@/lib/assistant-files";

import { useEffect, useRef, useState } from "react";
import { AudioLines, LoaderCircle, MessageCircle, Mic, MicOff, PhoneOff, Paperclip, Send, Square, Volume2, VolumeX } from "lucide-react";
import { speechLang, speakableText } from "@/lib/assistant-voice";
import "./assistant-chat.css";

type Message = {
  id: string;
  role: "USER" | "ASSISTANT" | "SYSTEM";
  body: string;
  createdAt: string;
  metadata?: Record<string, unknown>;
};

type Props = { projectId?: string; title?: string; compact?: boolean; onConversationReady?: (id: string | null) => void };

export default function AssistantConversationPanel({ projectId, title = "محادثة مساعد BLORA CAD", compact = false, onConversationReady }: Props) {
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [language, setLanguage] = useState<"auto" | "ar" | "en" | "tr">("auto");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [image, setImage] = useState<File | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  // Voice: browser speech recognition for input and speech synthesis for replies. Nothing is recorded on the server.
  type Recognition = { lang: string; interimResults: boolean; continuous: boolean; start: () => void; stop: () => void; abort: () => void; onresult: ((event: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null; onerror: ((event: { error: string }) => void) | null; onend: (() => void) | null };
  const recognitionRef = useRef<Recognition | null>(null);
  const [listening, setListening] = useState(false);
  const [voiceSupported, setVoiceSupported] = useState({ input: false, output: false });
  const [speakReplies, setSpeakReplies] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    const w = window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown };
    setVoiceSupported({ input: !!(w.SpeechRecognition || w.webkitSpeechRecognition), output: "speechSynthesis" in window });
    try { setSpeakReplies(localStorage.getItem("blora-speak-replies") === "1"); } catch { /* storage unavailable */ }
    return () => { conversingRef.current = false; recognitionRef.current?.abort(); if ("speechSynthesis" in window) window.speechSynthesis.cancel(); };
  }, []);
  // Voice conversation: listen → send automatically → speak the reply → listen again, until stopped.
  const [conversing, setConversing] = useState(false);
  const conversingRef = useRef(false);
  const heardRef = useRef("");
  const sendTextRef = useRef<(text: string) => Promise<string | null>>(async () => null);
  function startConversation() {
    if (!voiceSupported.input || !voiceSupported.output) { setError("المحادثة الصوتية تحتاج متصفحاً يدعم الميكروفون والصوت معاً، مثل Chrome أو Edge."); return; }
    conversingRef.current = true;
    setConversing(true);
    toggleListening(true);
  }
  function stopConversation() {
    conversingRef.current = false;
    setConversing(false);
    recognitionRef.current?.abort();
    stopSpeaking();
  }
  function toggleListening(fromConversation = false) {
    if (listening && !fromConversation) { recognitionRef.current?.stop(); return; }
    const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
    const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Ctor) { setError("متصفحك لا يدعم الإدخال الصوتي. جرّب Chrome أو Edge."); return; }
    const recognition = new Ctor();
    recognition.lang = speechLang(language);
    recognition.interimResults = true;
    recognition.continuous = false;
    const base = fromConversation ? "" : input.trim();
    heardRef.current = "";
    recognition.onresult = (event) => {
      let text = "";
      for (let i = 0; i < event.results.length; i += 1) text += event.results[i][0].transcript;
      const value = ((base ? base + " " : "") + text).slice(0, 2000);
      heardRef.current = value;
      setInput(value);
    };
    recognition.onerror = (event) => { if (event.error !== "aborted" && event.error !== "no-speech") setError(event.error === "not-allowed" ? "اسمح للموقع باستخدام الميكروفون من إعدادات المتصفح." : "تعذر التعرف على الصوت."); };
    recognition.onend = () => {
      setListening(false);
      recognitionRef.current = null;
      if (!conversingRef.current) return;
      const heard = heardRef.current.trim();
      // Silence: keep listening. Otherwise send what was said and answer by voice.
      if (!heard) { window.setTimeout(() => { if (conversingRef.current) toggleListening(true); }, 300); return; }
      void sendTextRef.current(heard).then(reply => {
        if (!conversingRef.current) return;
        if (reply) speak(reply, () => { if (conversingRef.current) toggleListening(true); });
        else toggleListening(true);
      });
    };
    recognitionRef.current = recognition;
    setError("");
    setListening(true);
    recognition.start();
  }
  function speak(text: string, after?: () => void) {
    if (!("speechSynthesis" in window)) return;
    const clean = speakableText(text);
    if (!clean) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(clean);
    utterance.lang = speechLang(language, clean);
    utterance.onend = () => { setSpeaking(false); setPaused(false); after?.(); };
    utterance.onerror = () => { setSpeaking(false); setPaused(false); };
    setSpeaking(true); setPaused(false);
    window.speechSynthesis.speak(utterance);
  }
  function toggleSpeakReplies() {
    const next = !speakReplies;
    setSpeakReplies(next);
    try { localStorage.setItem("blora-speak-replies", next ? "1" : "0"); } catch { /* storage unavailable */ }
    if (!next) { window.speechSynthesis?.cancel(); setSpeaking(false); setPaused(false); }
  }
  function pauseOrResume() {
    if (!speaking) return;
    if (paused) { window.speechSynthesis.resume(); setPaused(false); } else { window.speechSynthesis.pause(); setPaused(true); }
  }
  function stopSpeaking() { window.speechSynthesis?.cancel(); setSpeaking(false); setPaused(false); }

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setConversationId(null);
      onConversationReady?.(null);
      setMessages([]);
      setLoading(true);
      setError("");
      try {
        const scope = projectId ? "project" : "account";
        const query = new URLSearchParams({ scope, ...(projectId ? { projectId } : {}) });
        const existingResponse = await fetch("/api/assistant/conversations?" + query.toString(), {
          credentials: "same-origin", cache: "no-store", signal: controller.signal
        });
        const existingData = await existingResponse.json();
        if (!existingResponse.ok) throw new Error(existingData.error || "تعذر تحميل محادثة المساعد.");
        let id = existingData.conversation?.id as string | undefined;
        if (!id) {
          const createdResponse = await fetch("/api/assistant/conversations", {
            method: "POST", headers: { "Content-Type": "application/json" }, credentials: "same-origin",
            body: JSON.stringify({ scope: projectId ? "PROJECT_PRIVATE" : "ACCOUNT", ...(projectId ? { projectId } : {}), title }),
            signal: controller.signal
          });
          const createdData = await createdResponse.json();
          if (!createdResponse.ok) throw new Error(createdData.error || "تعذر إنشاء محادثة المساعد.");
          id = createdData.conversation?.id;
        }
        if (!id) throw new Error("لم يتم إنشاء معرّف للمحادثة.");
        setConversationId(id);
        onConversationReady?.(id);
        const historyResponse = await fetch("/api/assistant/conversations/" + encodeURIComponent(id) + "/messages", {
          credentials: "same-origin", cache: "no-store", signal: controller.signal
        });
        const historyData = await historyResponse.json();
        if (!historyResponse.ok) throw new Error(historyData.error || "تعذر تحميل سجل المحادثة.");
        setMessages(Array.isArray(historyData.messages) ? historyData.messages : []);
      } catch (cause) {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "تعذر تحميل المحادثة.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [projectId, title, onConversationReady]);

  async function send(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (listening) recognitionRef.current?.stop();
    await sendText(input);
  }
  sendTextRef.current = sendText;
  /** Sends a message (and any attached file); returns the assistant's reply text, or null on failure. */
  async function sendText(text: string): Promise<string | null> {
    const clean = text.trim();
    if ((!clean && !image) || !conversationId || busy) return null;
    setBusy(true);
    setError("");
    try {
      let imageData: string | undefined;
      let body = clean;
      const isDxf = !!image && /\.dxf$/i.test(image.name);
      if (image && isDxf) {
        // DXF drawings are read in the browser; only a short structured summary is sent to the assistant.
        if (image.size > 5 * 1024 * 1024) throw new Error("ملف DXF أكبر من 5 MB.");
        const summary = summarizeDxfForAssistant(await image.text());
        body = (clean ? clean + "\n\n" : "اشرح لي هذا المخطط.\n\n") + "ملف DXF مرفق (" + image.name.slice(0, 80) + "):\n" + summary;
        body = body.slice(0, 2000);
      } else if (image) {
        imageData = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => {
            const value = typeof reader.result === "string" ? reader.result : "";
            const comma = value.indexOf(",");
            if (comma < 0) reject(new Error("تعذرت قراءة الصورة."));
            else resolve(value.slice(comma + 1));
          };
          reader.onerror = () => reject(new Error("تعذرت قراءة ملف الصورة."));
          reader.readAsDataURL(image);
        });
      }
      const response = await fetch("/api/assistant/conversations/" + encodeURIComponent(conversationId) + "/messages", {
        method: "POST", headers: { "Content-Type": "application/json" }, credentials: "same-origin",
        body: JSON.stringify({ body: body || undefined, language, ...(imageData && image && !isDxf ? { imageData, mimeType: image.type } : {}) })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "تعذر إرسال الرسالة.");
      setMessages((current) => [...current, data.userMessage, data.assistantMessage].filter(Boolean));
      if (speakReplies && !conversingRef.current && data.assistantMessage?.body) speak(String(data.assistantMessage.body));
      setInput("");
      setImage(null);
      if (inputRef.current) inputRef.current.value = "";
      return data.assistantMessage?.body ? String(data.assistantMessage.body) : null;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "حدث خطأ أثناء إرسال الرسالة.");
      return null;
    } finally {
      setBusy(false);
    }
  }

  return <section className={"assistant-chat-panel" + (compact ? " compact" : "")} aria-label={title}>
    <header className="assistant-chat-header">
      <div><MessageCircle size={18}/><strong>{title}</strong><small>{projectId ? "محادثة خاصة بك داخل هذا المشروع" : "محادثة خاصة بحسابك"}</small></div>
      <label className="assistant-chat-language"><span>اللغة</span><select value={language} onChange={(event) => setLanguage(event.target.value as typeof language)} aria-label="لغة المساعد"><option value="auto">تلقائي</option><option value="ar">العربية</option><option value="en">English</option><option value="tr">Türkçe</option></select></label>
    </header>
    <div className="assistant-chat-messages" aria-live="polite">
      {loading ? <p className="assistant-chat-empty">جارٍ تحميل المحادثة...</p> : messages.length === 0 ? <p className="assistant-chat-empty">اكتب سؤالك أو أرفق صورة لمخطط أو منتج. لن يغيّر هذا الحوار التصميم تلقائياً.</p> : messages.filter((message) => message.role !== "SYSTEM").map((message) =>
        <article className={"assistant-chat-message " + message.role.toLowerCase()} key={message.id}>
          <b>{message.role === "USER" ? "أنت" : "مساعد BLORA CAD"}{message.role === "ASSISTANT" && voiceSupported.output && <button type="button" className="assistant-chat-read" onClick={() => speak(message.body)} aria-label="قراءة الرد بصوت" title="قراءة الرد بصوت"><Volume2 size={14}/></button>}</b><p>{message.body}</p>
          {message.metadata?.imageAttached === true && <small>{message.metadata?.mimeType === "application/pdf" ? "أُرفق ملف PDF بهذه الرسالة" : "أُرفقت صورة بهذه الرسالة"}</small>}
        </article>
      )}
    </div>
    {(voiceSupported.output || voiceSupported.input) && <div className="assistant-chat-voice" role="group" aria-label="التحكم الصوتي">
      {voiceSupported.output && <button type="button" onClick={toggleSpeakReplies} aria-pressed={speakReplies} title="قراءة ردود المساعد بصوت تلقائياً">{speakReplies ? <Volume2 size={15}/> : <VolumeX size={15}/>} {speakReplies ? "الردود بصوت" : "الردود بدون صوت"}</button>}
      {speaking && <button type="button" onClick={pauseOrResume}>{paused ? "استئناف" : "إيقاف مؤقت"}</button>}
      {speaking && <button type="button" onClick={stopSpeaking} aria-label="إيقاف القراءة"><Square size={13}/> إيقاف</button>}
      {voiceSupported.input && voiceSupported.output && (conversing
        ? <button type="button" className="assistant-chat-converse active" onClick={stopConversation}><PhoneOff size={15}/> إنهاء المحادثة الصوتية</button>
        : <button type="button" className="assistant-chat-converse" onClick={startConversation} disabled={busy || loading}><AudioLines size={15}/> محادثة صوتية</button>)}
      {listening && <span className="assistant-chat-listening" role="status">جارٍ الاستماع… تكلّم الآن</span>}
      {conversing && busy && <span className="assistant-chat-listening" role="status">المساعد يفكّر…</span>}
    </div>}
    {error && <p className="assistant-chat-error" role="alert">{error}</p>}
    {image && <div className="assistant-chat-file">{image.name} <button type="button" onClick={() => { setImage(null); if (inputRef.current) inputRef.current.value = ""; }}>إزالة</button></div>}
    <form className="assistant-chat-compose" onSubmit={send}>
      <label className="assistant-chat-attach" title="إرفاق صورة أو PDF أو DXF"><Paperclip size={17}/><input ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp,application/pdf,.dxf" onChange={(event) => setImage(event.target.files?.[0] ?? null)} disabled={busy}/></label>
      <input value={input} onChange={(event) => setInput(event.target.value)} maxLength={2000} placeholder={listening ? "جارٍ الاستماع..." : "اكتب رسالتك أو اضغط الميكروفون..."} disabled={busy || loading} aria-label="رسالة إلى المساعد"/>
      {voiceSupported.input && <button type="button" className={"assistant-chat-mic" + (listening ? " active" : "")} onClick={() => toggleListening()} disabled={busy || loading || conversing} aria-pressed={listening} aria-label={listening ? "إيقاف الإدخال الصوتي" : "إدخال صوتي"} title={listening ? "إيقاف الاستماع" : "تكلّم بدل الكتابة"}>{listening ? <MicOff size={17}/> : <Mic size={17}/>}</button>}
      <button type="submit" disabled={busy || loading || (!input.trim() && !image)} aria-label="إرسال">{busy ? <LoaderCircle size={17} className="assistant-chat-spin"/> : <Send size={17}/>}</button>
    </form>
    <small className="assistant-chat-note">الصور حتى 5 MB. التحليل استشاري؛ لا تُعتمد القياسات قبل التحقق منها.</small>
  </section>;
}

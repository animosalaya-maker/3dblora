"use client";
// Undo/redo for the whole design (3D parts, holes, sizes, 2D drawing, dimensions…), saved with the project so the
// steps are still there after closing the browser or switching computers. Each member undoes only their own steps.
import { useCallback, useEffect, useRef, useState } from "react";
import { History, Redo2, Undo2 } from "lucide-react";
import { applyPatch, describePatch, diffModels, patchConflicts, type HistoryPatch } from "@/lib/model-history";

export type HistoryStep = { id: string; label: string; patch: HistoryPatch; undone: boolean; at: string; mine: boolean; who: string; local?: boolean };
type QueuedOp = { add: { id: string; label: string; patch: HistoryPatch } } | { undone: { id: string; value: boolean } };

const LIMIT = 200, MAX_PATCH = 1_500_000, IDLE_MS = 700;
const normalize = <T extends object>(m: T) => ({ ...m, solids: (m as { solids?: unknown[] }).solids ?? [] }) as T;
const newId = () => (globalThis.crypto?.randomUUID?.() ?? "00000000-0000-4000-8000-" + Math.random().toString(16).slice(2, 14).padEnd(12, "0"));

export function useDesignHistory<T extends object>({ projectId, section, model, apply, canEdit }: {
  projectId: string | null; section: string | null; model: T; apply: (next: T) => void; canEdit: boolean;
}) {
  const [steps, setSteps] = useState<HistoryStep[]>([]);
  const [notice, setNotice] = useState("");
  const modelRef = useRef(model); modelRef.current = model;
  const applyRef = useRef(apply); applyRef.current = apply;
  const baseline = useRef<T | null>(null);
  const resetNext = useRef(true);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const queue = useRef<QueuedOp[]>([]);
  const target = useRef({ projectId, section: (section ?? "main").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 80) || "main" });
  const stepsRef = useRef(steps); stepsRef.current = steps;

  const flushQueue = useCallback((keepalive = false) => {
    const { projectId: id, section: key } = target.current;
    if (!id || !queue.current.length) return;
    const ops = queue.current.splice(0, 30);
    void fetch("/api/projects/" + encodeURIComponent(id) + "/history", {
      method: "POST", headers: { "Content-Type": "application/json" }, credentials: "same-origin", keepalive,
      body: JSON.stringify({ section: key, ops })
    }).then(r => { if (!r.ok && (r.status >= 500 || r.status === 429)) queue.current.unshift(...ops); /* 4xx (invalid, forbidden, too big) would fail again */ }).catch(() => { queue.current.unshift(...ops); });
  }, []);

  /** Turns whatever changed since the last step into a new step. */
  const record = useCallback(() => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    const before = baseline.current, after = normalize(modelRef.current);
    baseline.current = after;
    if (!before || !canEdit) return;
    const patch = diffModels(before, after);
    if (!patch.length) return;
    const step: HistoryStep = { id: newId(), label: describePatch(patch, before, after), patch, undone: false, at: new Date().toISOString(), mine: true, who: "أنت" };
    step.local = JSON.stringify(patch).length > MAX_PATCH;
    setSteps(list => [...list.filter(s => !(s.mine && s.undone)), step].slice(-LIMIT));
    if (!step.local) queue.current.push({ add: { id: step.id, label: step.label, patch } });
  }, [canEdit]);

  /** Call before loading a model from the server, another section or a draft: it is not a step of yours. */
  const markExternal = useCallback(() => { record(); resetNext.current = true; }, [record]);

  // load the saved steps of this project section
  useEffect(() => {
    flushQueue();
    target.current = { projectId, section: (section ?? "main").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 80) || "main" };
    setSteps([]); resetNext.current = true;
    if (!projectId) return;
    let live = true;
    fetch("/api/projects/" + encodeURIComponent(projectId) + "/history?section=" + encodeURIComponent(target.current.section), { credentials: "same-origin", cache: "no-store" })
      .then(r => r.ok ? r.json() : null)
      .then(data => { if (live && Array.isArray(data?.steps)) setSteps(list => [...(data.steps as HistoryStep[]), ...list.filter(s => !data.steps.some((d: HistoryStep) => d.id === s.id))].slice(-LIMIT)); })
      .catch(() => { /* offline: steps of this visit still work */ });
    return () => { live = false; };
  }, [projectId, section, flushQueue]);

  // every change becomes a step once editing pauses
  useEffect(() => {
    if (resetNext.current) { resetNext.current = false; baseline.current = normalize(model); return; }
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(record, IDLE_MS);
  }, [model, record]);

  useEffect(() => {
    const id = setInterval(() => flushQueue(), 2500);
    const away = () => { record(); flushQueue(true); };
    window.addEventListener("pagehide", away);
    return () => { clearInterval(id); window.removeEventListener("pagehide", away); away(); };
  }, [flushQueue, record]);

  /** Moves through your own steps: undo back to (and including) `untilId`, or redo forward to it. */
  const move = useCallback((direction: "undo" | "redo", untilId?: string) => {
    record();
    const own = stepsRef.current.filter(s => s.mine);
    const chain = direction === "undo" ? own.filter(s => !s.undone).reverse() : own.filter(s => s.undone);
    const end = untilId ? chain.findIndex(s => s.id === untilId) : 0;
    if (!chain.length || end < 0) { setNotice(direction === "undo" ? "ما في شي ترجعه." : "ما في شي تعيده."); return; }
    let next = normalize(modelRef.current);
    let conflict = false;
    for (const step of chain.slice(0, end + 1)) {
      if (direction === "undo" && patchConflicts(next, step.patch)) conflict = true;
      next = applyPatch(next, step.patch, direction);
    }
    const ids = new Set(chain.slice(0, end + 1).map(s => s.id));
    setSteps(list => list.map(s => ids.has(s.id) ? { ...s, undone: direction === "undo" } : s));
    for (const s of chain.slice(0, end + 1)) if (!s.local) queue.current.push({ undone: { id: s.id, value: direction === "undo" } });
    baseline.current = next; resetNext.current = true;
    applyRef.current(next);
    const last = chain[end];
    setNotice((direction === "undo" ? "رجعت: " : "أعدت: ") + last.label + (conflict ? " — انتبه: حدا تاني عدّل نفس الشي بعدك، وتعديله رجع معه." : ""));
  }, [record]);

  const undo = useCallback(() => move("undo"), [move]);
  const redo = useCallback(() => move("redo"), [move]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const key = e.key.toLowerCase();
      if (key !== "z" && key !== "y") return;
      if ((e.target as HTMLElement | null)?.closest?.("input,textarea,select,[contenteditable=true]")) return;
      if (document.querySelector(".belora-cad")) return; // the 2D board has its own Ctrl+Z
      e.preventDefault();
      if (key === "y" || e.shiftKey) redo(); else undo();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undo, redo]);

  const canUndo = steps.some(s => s.mine && !s.undone), canRedo = steps.some(s => s.mine && s.undone);
  return { steps, undo, redo, move, canUndo, canRedo, notice, setNotice, markExternal };
}

export function HistoryBar({ history, disabled }: { history: ReturnType<typeof useDesignHistory>; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const { steps, canUndo, canRedo, undo, redo, move, notice, setNotice } = history;
  useEffect(() => { if (!notice) return; const t = setTimeout(() => setNotice(""), 6000); return () => clearTimeout(t); }, [notice, setNotice]);
  const time = (at: string) => { const d = new Date(at); return d.toLocaleDateString("ar", { day: "numeric", month: "short" }) + " " + d.toLocaleTimeString("ar", { hour: "2-digit", minute: "2-digit" }); };
  return <div className="design-history">
    <button type="button" onClick={undo} disabled={disabled || !canUndo} title="رجوع (Ctrl+Z)"><Undo2 size={15}/> رجوع</button>
    <button type="button" onClick={redo} disabled={disabled || !canRedo} title="إعادة (Ctrl+Y)"><Redo2 size={15}/> إعادة</button>
    <button type="button" onClick={() => setOpen(v => !v)} aria-expanded={open} title="سجل الخطوات"><History size={15}/> الخطوات ({steps.length})</button>
    {notice && <span className="design-history-notice" role="status">{notice}</span>}
    {open && <div className="design-history-list" role="list">
      {steps.length === 0 ? <p>ما في خطوات لسا. أي تعديل بتعمله بينحفظ هون، حتى لو سكّرت الموقع.</p> : [...steps].reverse().map(step =>
        <button type="button" role="listitem" key={step.id} className={(step.undone ? "undone " : "") + (step.mine ? "mine" : "other")} disabled={disabled || !step.mine}
          title={step.mine ? (step.undone ? "إعادة لحد هالخطوة" : "رجوع لقبل هالخطوة") : "خطوة عضو تاني"}
          onClick={() => move(step.undone ? "redo" : "undo", step.id)}>
          <b>{step.label}</b><small>{step.who} · {time(step.at)}{step.undone ? " · مرجوعة" : ""}{step.local ? " · كبيرة، محفوظة بهالجلسة بس" : ""}</small>
        </button>)}
    </div>}
  </div>;
}

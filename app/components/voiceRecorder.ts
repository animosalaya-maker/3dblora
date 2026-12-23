"use client";
// Voice input that works everywhere, including the Windows app (where the browser's own speech recognition is
// unavailable): records the microphone, turns it into 16 kHz mono WAV and asks the server (Gemini) for the text.

export type VoiceRecording = { stop: () => Promise<string>; cancel: () => void };
const MAX_SECONDS = 60;

/** True where the browser's own speech recognition cannot work (the Windows app) or does not exist. */
export function needsRecorderVoice(): boolean {
  if (typeof window === "undefined") return false;
  const w = window as unknown as { bloraDesktop?: unknown; SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown };
  return !!w.bloraDesktop || !(w.SpeechRecognition || w.webkitSpeechRecognition);
}

export function canRecordVoice(): boolean {
  return typeof window !== "undefined" && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== "undefined";
}

function wav(samples: Float32Array, rate: number): ArrayBuffer {
  const buffer = new ArrayBuffer(44 + samples.length * 2), view = new DataView(buffer);
  const text = (o: number, s: string) => { for (let i = 0; i < s.length; i++) view.setUint8(o + i, s.charCodeAt(i)); };
  text(0, "RIFF"); view.setUint32(4, 36 + samples.length * 2, true); text(8, "WAVE"); text(12, "fmt ");
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true); view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true); text(36, "data"); view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) { const v = Math.max(-1, Math.min(1, samples[i])); view.setInt16(44 + i * 2, v < 0 ? v * 0x8000 : v * 0x7fff, true); }
  return buffer;
}

async function toWavBase64(blob: Blob): Promise<string> {
  const ctx = new AudioContext();
  const decoded = await ctx.decodeAudioData(await blob.arrayBuffer());
  void ctx.close();
  const rate = 16000, length = Math.min(Math.ceil(decoded.duration * rate), rate * MAX_SECONDS);
  const offline = new OfflineAudioContext(1, Math.max(1, length), rate);
  const source = offline.createBufferSource(); source.buffer = decoded; source.connect(offline.destination); source.start();
  const rendered = await offline.startRendering();
  const bytes = new Uint8Array(wav(rendered.getChannelData(0), rate));
  let binary = ""; for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

/** Starts recording; `stop()` resolves with the transcript (empty when nothing was said). */
export async function startVoiceRecording(language: string, onAutoStop?: () => void): Promise<VoiceRecording> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
  const recorder = new MediaRecorder(stream), chunks: Blob[] = [];
  recorder.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
  const done = new Promise<Blob>(resolve => { recorder.onstop = () => { stream.getTracks().forEach(t => t.stop()); resolve(new Blob(chunks, { type: recorder.mimeType })); }; });
  recorder.start();
  const limit = setTimeout(() => { if (recorder.state === "recording") { recorder.stop(); onAutoStop?.(); } }, MAX_SECONDS * 1000);
  return {
    cancel: () => { clearTimeout(limit); if (recorder.state === "recording") recorder.stop(); },
    stop: async () => {
      clearTimeout(limit);
      if (recorder.state === "recording") recorder.stop();
      const blob = await done;
      if (blob.size < 2000) return "";
      const audio = await toWavBase64(blob);
      const response = await fetch("/api/assistant/transcribe", { method: "POST", headers: { "Content-Type": "application/json" }, credentials: "same-origin", body: JSON.stringify({ audio, language: ["ar", "en", "tr"].includes(language) ? language : "auto" }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "تعذر تحويل الصوت لكتابة.");
      return String(data.text ?? "").trim();
    }
  };
}

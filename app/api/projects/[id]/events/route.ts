import { NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { enforceRateLimit } from "@/lib/rate-limit";
import { getProjectAccess } from "@/lib/project-access-server";
import { projectSyncState, syncFingerprint } from "@/lib/project-sync-state";
import { LIVE_CHECK_MS, LIVE_STREAM_MS } from "@/lib/project-collab";
import { jsonError } from "@/lib/api-helpers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };

const HEARTBEAT_MS = 15_000;
const ACCESS_CHECK_MS = 30_000;

/**
 * Live change feed (Server-Sent Events). Pushes a "sync" event within ~2 s of a new version, chat message
 * or presence change, instead of waiting for the 10 s poll. PostgreSQL stays the source of truth.
 * The stream ends after a few minutes (or when access is removed) and EventSource reconnects by itself,
 * so a revoked session or membership stops receiving updates quickly.
 */
export async function GET(request: NextRequest, context: Context) {
  const user = await getCurrentUser();
  if (!user) return jsonError("يلزم تسجيل الدخول.", 401);
  if (!(await enforceRateLimit(user.id, "projects")).success) return jsonError("طلبات كثيرة، حاول لاحقاً.", 429);
  const { id } = await context.params;
  const role = await getProjectAccess(user.id, id);
  if (!role) return jsonError("المشروع غير موجود.", 404);

  const encoder = new TextEncoder();
  let closed = false;
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const started = Date.now();
      let lastPrint = "";
      let lastBeat = started;
      let lastAccess = started;
      let currentRole: string | null = role;
      const send = (chunk: string) => { if (!closed) controller.enqueue(encoder.encode(chunk)); };
      const close = () => { if (!closed) { closed = true; try { controller.close(); } catch { /* already closed */ } } };
      request.signal.addEventListener("abort", close);
      send("retry: 3000\n\n");
      while (!closed) {
        const now = Date.now();
        try {
          if (now - lastAccess >= ACCESS_CHECK_MS) {
            lastAccess = now;
            currentRole = await getProjectAccess(user.id, id);
            if (!currentRole) { send("event: revoked\ndata: {}\n\n"); break; }
          }
          const state = await projectSyncState(id, user.id, currentRole!);
          const print = syncFingerprint(state);
          if (print !== lastPrint) { lastPrint = print; lastBeat = now; send("event: sync\ndata: " + JSON.stringify(state) + "\n\n"); }
          else if (now - lastBeat >= HEARTBEAT_MS) { lastBeat = now; send(": ping\n\n"); }
        } catch {
          send("event: error\ndata: {}\n\n");
          break;
        }
        if (now - started >= LIVE_STREAM_MS) break;
        await new Promise(resolve => setTimeout(resolve, LIVE_CHECK_MS));
      }
      close();
    },
    cancel() { closed = true; }
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-store, no-transform",
      "Connection": "keep-alive",
      "X-Accel-Buffering": "no"
    }
  });
}

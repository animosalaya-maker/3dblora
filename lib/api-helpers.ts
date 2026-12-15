import { NextRequest, NextResponse } from "next/server";
import type { z } from "zod";
import { hasTrustedOrigin } from "@/lib/request-security";
import { clientIpFromHeaders, hashClientIp, normalizeUserAgent } from "@/lib/client-meta";
import type { SessionMeta } from "@/lib/auth";
import { readRequestTextLimited } from "@/lib/request-body";

export const NO_STORE = { "Cache-Control": "no-store" } as const;

export function jsonError(message: string, status: number, extra: Record<string, unknown> = {}) {
  return NextResponse.json({ error: message, ...extra }, { status, headers: NO_STORE });
}

export function untrustedOrigin(request: NextRequest) {
  return hasTrustedOrigin(request) ? null : jsonError("مصدر الطلب غير موثوق.", 403);
}

/** Reads a size-limited JSON body and validates it against a strict schema. */
export async function readJson<T extends z.ZodTypeAny>(request: NextRequest, schema: T, maxBytes = 10_000, invalidMessage = "البيانات المرسلة غير صالحة."):
  Promise<{ ok: true; data: z.infer<T> } | { ok: false; response: NextResponse }> {
  let raw: string | null;
  try { raw = await readRequestTextLimited(request, maxBytes); } catch { return { ok: false, response: jsonError("تعذرت قراءة الطلب.", 400) }; }
  if (raw === null) return { ok: false, response: jsonError("حجم الطلب أكبر من الحد المسموح.", 413) };
  let body: unknown;
  try { body = JSON.parse(raw); } catch { return { ok: false, response: jsonError("صيغة الطلب غير صالحة.", 400) }; }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return { ok: false, response: jsonError(invalidMessage, 400) };
  return { ok: true, data: parsed.data };
}

export function sessionMetaFrom(request: NextRequest): SessionMeta {
  return {
    userAgent: normalizeUserAgent(request.headers.get("user-agent")),
    ipHash: hashClientIp(clientIpFromHeaders(request.headers))
  };
}

/** Maps known configuration errors to a 503, everything else to a generic 500. */
export function serviceError(error: unknown, fallback: string) {
  if (error instanceof Error && (error.message === "RATE_LIMIT_NOT_CONFIGURED" || error.message === "AUTH_SECRET_NOT_CONFIGURED")) {
    return jsonError("خدمة الحماية غير مهيأة بعد.", 503);
  }
  return jsonError(fallback, 500);
}

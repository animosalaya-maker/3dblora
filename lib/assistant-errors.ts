export type AssistantFailure = { status: number; error: string; kind: "config" | "quota" | "busy" | "upstream" };

/**
 * Maps a Google Gemini API HTTP failure to a user-safe Arabic message.
 * Never includes key material, request URLs or upstream bodies in the result.
 */
export async function mapGeminiFailure(response: Response): Promise<AssistantFailure> {
  let status = "";
  let reason = "";
  try {
    const body = (await response.json()) as { error?: { status?: unknown; details?: { reason?: unknown }[] } };
    status = String(body?.error?.status ?? "");
    reason = String(body?.error?.details?.find((item) => item && typeof item.reason === "string")?.reason ?? "");
  } catch { /* ignore unreadable upstream body */ }

  const badKey = reason === "API_KEY_INVALID" || reason === "API_KEY_SERVICE_BLOCKED" || response.status === 401 || response.status === 403 || status === "PERMISSION_DENIED" || status === "UNAUTHENTICATED";
  if (badKey) {
    return { status: 503, error: "مساعد BLORA CAD غير متاح حالياً بسبب إعدادات الخدمة. يمكنك متابعة التصميم يدوياً.", kind: "config" };
  }
  if (response.status === 404 || status === "NOT_FOUND") {
    return { status: 503, error: "نموذج الذكاء الاصطناعي المحدد غير متاح حالياً. يمكنك متابعة التصميم يدوياً.", kind: "config" };
  }
  if (response.status === 429 || status === "RESOURCE_EXHAUSTED") {
    return { status: 503, error: "تم الوصول إلى حد الاستخدام المجاني لمساعد التصميم مؤقتاً. حاول بعد قليل، ويمكنك متابعة التصميم يدوياً.", kind: "quota" };
  }
  if (response.status === 503 || status === "UNAVAILABLE") {
    return { status: 503, error: "خدمة الذكاء الاصطناعي مزدحمة الآن، حاول بعد قليل.", kind: "busy" };
  }
  return { status: 502, error: "تعذر على مساعد التصميم معالجة الطلب حالياً، حاول مرة أخرى.", kind: "upstream" };
}

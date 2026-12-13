/** Maps an OpenAI HTTP failure to a user-safe Arabic message. Never includes key material or upstream bodies. */
export async function mapOpenAiFailure(response: Response) {
  let code = "";
  try {
    const body = (await response.json()) as { error?: { code?: unknown; type?: unknown } };
    code = String(body?.error?.code ?? body?.error?.type ?? "");
  } catch { /* ignore unreadable upstream body */ }
  if (response.status === 401 || response.status === 403) {
    return { status: 503, error: "مساعد BELORA غير متاح حالياً بسبب إعدادات الخدمة. يمكنك متابعة التصميم يدوياً.", kind: "config" };
  }
  if (response.status === 404 || code === "model_not_found") {
    return { status: 503, error: "نموذج الذكاء الاصطناعي المحدد غير متاح حالياً. يمكنك متابعة التصميم يدوياً.", kind: "config" };
  }
  if (response.status === 429) {
    return code === "insufficient_quota"
      ? { status: 503, error: "تم استهلاك رصيد خدمة الذكاء الاصطناعي. يمكنك متابعة التصميم يدوياً.", kind: "quota" }
      : { status: 503, error: "خدمة الذكاء الاصطناعي مزدحمة الآن، حاول بعد قليل.", kind: "busy" };
  }
  return { status: 502, error: "تعذر على مساعد التصميم معالجة الطلب حالياً، حاول مرة أخرى.", kind: "upstream" };
}


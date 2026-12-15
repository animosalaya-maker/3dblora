import { NextRequest, NextResponse } from "next/server";
import { hasTrustedOrigin } from "@/lib/request-security";
import { readRequestTextLimited } from "@/lib/request-body";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { applyCadCommand, cadCommandSchema } from "@/lib/cad-commands";
import { enforceRateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";

const requestSchema = z.object({
  model: z.record(z.string(), z.unknown()),
  command: z.unknown()
}).strict();

export async function POST(request: NextRequest) {
  if (!hasTrustedOrigin(request)) return NextResponse.json({ error: "مصدر الطلب غير موثوق." }, { status: 403 });
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 });

  try {
    const limit = await enforceRateLimit(user.id, "projects");
    if (!limit.success) return NextResponse.json({ error: "طلبات كثيرة، حاول لاحقاً." }, { status: 429 });
    const raw = await readRequestTextLimited(request, 100000);
    if (raw === null) return NextResponse.json({ error: "حجم الطلب أكبر من الحد المسموح." }, { status: 413 });
    let body: unknown;
    try { body = JSON.parse(raw); } catch { return NextResponse.json({ error: "صيغة الطلب غير صالحة." }, { status: 400 }); }
    const parsed = requestSchema.safeParse(body);
    if (!parsed.success) return NextResponse.json({ error: "بيانات الأمر غير صالحة." }, { status: 400 });
    const command = cadCommandSchema.safeParse(parsed.data.command);
    if (!command.success) return NextResponse.json({ error: "أمر CAD غير معروف أو خارج حدود التصميم." }, { status: 422 });
    const model = applyCadCommand(parsed.data.model, command.data);
    return NextResponse.json({
      model,
      appliedCommand: command.data,
      message: "تم تطبيق الأمر والتحقق من المقاسات. احفظ المشروع لتثبيت التعديل."
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof Error && error.message === "RATE_LIMIT_NOT_CONFIGURED") {
      return NextResponse.json({ error: "خدمة الحماية غير مهيأة بعد." }, { status: 503 });
    }
    return NextResponse.json({ error: "تعذر تطبيق أمر التصميم." }, { status: 422 });
  }
}

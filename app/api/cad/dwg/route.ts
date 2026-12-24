import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { enforceRateLimit } from "@/lib/rate-limit";
import { hasTrustedOrigin } from "@/lib/request-security";
import { DWG_LIMITS, DwgConvertError, DwgUnavailableError, dwgToDxf } from "@/lib/dwg-convert";

export const runtime = "nodejs";
export const maxDuration = 90;

const MESSAGES: Record<string, string> = {
  NOT_DWG: "هالملف مش ملف DWG.",
  TOO_LARGE: "الملف أكبر من 40MB.",
  TIMEOUT: "التحويل أخد وقت كتير. جرّب ملف أصغر.",
  NO_OUTPUT: "ما قدرت حوّل الملف. ممكن يكون تالف أو نسخة DWG مش مدعومة.",
  TRUNCATED: "التحويل طلع ناقص. ممكن يكون الملف تالف أو فيه عناصر مش مدعومة."
};

async function readBytes(request: NextRequest, max: number): Promise<Uint8Array | null> {
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > max) return null;
  const buf = new Uint8Array(await request.arrayBuffer());
  return buf.byteLength > max ? null : buf;
}

/** POST ?to=dxf with a DWG body → DXF text. */
export async function POST(request: NextRequest) {
  if (!hasTrustedOrigin(request)) return NextResponse.json({ error: "مصدر الطلب غير موثوق." }, { status: 403 });
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 });
  try {
    const limit = await enforceRateLimit(user.id, "projects");
    if (!limit.success) return NextResponse.json({ error: "طلبات كثيرة، حاول لاحقاً." }, { status: 429 });
    const to = request.nextUrl.searchParams.get("to");
    if (to === "dxf") {
      const dwg = await readBytes(request, DWG_LIMITS.inputBytes);
      if (!dwg) return NextResponse.json({ error: MESSAGES.TOO_LARGE }, { status: 413 });
      const dxf = await dwgToDxf(dwg);
      return new NextResponse(dxf, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
    }
    return NextResponse.json({ error: "طلب غير صالح." }, { status: 400 });
  } catch (error) {
    if (error instanceof DwgUnavailableError) return NextResponse.json({ error: "تحويل DWG مش متوفر على السيرفر حالياً." }, { status: 503 });
    if (error instanceof DwgConvertError) return NextResponse.json({ error: MESSAGES[error.message] ?? MESSAGES.NO_OUTPUT }, { status: 422 });
    if (error instanceof Error && error.message === "RATE_LIMIT_NOT_CONFIGURED") return NextResponse.json({ error: "خدمة الحماية غير مهيأة بعد." }, { status: 503 });
    return NextResponse.json({ error: "تعذر تحويل الملف." }, { status: 500 });
  }
}

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { recordAudit } from "@/lib/account-service";
import { enforceRateLimit } from "@/lib/rate-limit";
import { sendEmail } from "@/lib/mailer";
import { escapeHtml } from "@/lib/email-templates";
import { NO_STORE, jsonError, readJson, serviceError, untrustedOrigin } from "@/lib/api-helpers";

export const runtime = "nodejs";
const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("reply"), body: z.string().trim().min(1).max(4000) }).strict(),
  z.object({ action: z.literal("status"), status: z.enum(["NEW", "OPEN", "CLOSED"]) }).strict()
]);

/** Reply to a support message (emailed to the user) or change its status. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const blocked = untrustedOrigin(request);
  if (blocked) return blocked;
  const actor = await getCurrentUser();
  if (!actor) return jsonError("يلزم تسجيل الدخول.", 401);
  if (actor.role !== "ADMIN") return jsonError("ليس لديك صلاحية الوصول.", 403);
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) return jsonError("الرسالة غير موجودة.", 404);
  try {
    const limit = await enforceRateLimit(`admin:${actor.id}`, "admin");
    if (!limit.success) return jsonError("طلبات كثيرة، حاول لاحقاً.", 429);
    const body = await readJson(request, schema, 10_000);
    if (!body.ok) return body.response;
    const ticket = await db.supportTicket.findUnique({ where: { id }, select: { id: true, topic: true, message: true, user: { select: { email: true, displayName: true } } } });
    if (!ticket) return jsonError("الرسالة غير موجودة.", 404);
    if (body.data.action === "status") {
      await db.supportTicket.update({ where: { id }, data: { status: body.data.status } });
      await recordAudit(actor.id, "SUPPORT_STATUS", id, { status: body.data.status });
      return NextResponse.json({ ok: true }, { headers: NO_STORE });
    }
    const reply = body.data.body;
    await db.$transaction([
      db.supportReply.create({ data: { ticketId: id, authorId: actor.id, fromStaff: true, body: reply } }),
      db.supportTicket.update({ where: { id }, data: { status: "OPEN" } })
    ]);
    const origin = process.env.APP_ORIGIN ?? "";
    const subject = "رد من دعم BLORA CAD";
    const html = `<div dir="rtl" style="font-family:sans-serif"><p>مرحباً ${escapeHtml(ticket.user.displayName ?? "")}،</p><p style="white-space:pre-wrap">${escapeHtml(reply)}</p><hr><p style="color:#777">رسالتك: ${escapeHtml(ticket.message.slice(0, 500))}</p><p><a href="${escapeHtml(origin)}/support">عرض المحادثة بالموقع</a></p></div>`;
    let delivered = false;
    try { delivered = (await sendEmail(ticket.user.email, { subject, html, text: reply + "\n\n" + origin + "/support" })).delivered; } catch { /* reply stays visible on the site */ }
    await recordAudit(actor.id, "SUPPORT_REPLY", id, { delivered });
    return NextResponse.json({ ok: true, delivered }, { headers: NO_STORE });
  } catch (error) {
    return serviceError(error, "تعذر حفظ الرد.");
  }
}

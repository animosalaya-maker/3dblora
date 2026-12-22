import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getCurrentSession } from "@/lib/auth";
import { recordAudit } from "@/lib/account-service";
import { enforceRateLimit } from "@/lib/rate-limit";
import { sendEmail } from "@/lib/mailer";
import { escapeHtml } from "@/lib/email-templates";
import { SUPPORT_TOPICS, type SupportTopic } from "@/lib/support";
import { NO_STORE, jsonError, readJson, serviceError, untrustedOrigin } from "@/lib/api-helpers";

export const runtime = "nodejs";


const schema = z.object({
  topic: z.enum(Object.keys(SUPPORT_TOPICS) as [SupportTopic, ...SupportTopic[]]),
  message: z.string().trim().min(5).max(4000),
  page: z.string().trim().max(300).optional()
}).strict();

/** A signed-in user writes to support: the message goes by email to every active admin and into the audit log. */
export async function POST(request: NextRequest) {
  const blocked = untrustedOrigin(request);
  if (blocked) return blocked;
  const current = await getCurrentSession();
  if (!current) return jsonError("يلزم تسجيل الدخول.", 401);
  try {
    const limit = await enforceRateLimit(`support:${current.user.id}`, "projects");
    if (!limit.success) return jsonError("أرسلت رسائل كثيرة، حاول بعد قليل.", 429);
    const body = await readJson(request, schema, 10_000);
    if (!body.ok) return body.response;
    const { topic, message, page } = body.data;
    const admins = await db.user.findMany({ where: { role: "ADMIN", disabledAt: null }, select: { email: true } });
    const who = (current.user.displayName ? current.user.displayName + " · " : "") + current.user.email;
    const subject = "دعم BLORA CAD: " + SUPPORT_TOPICS[topic];
    const text = `${subject}\nمن: ${who}\n${page ? "الصفحة: " + page + "\n" : ""}\n${message}`;
    const html = `<div dir="rtl" style="font-family:sans-serif"><h2>${escapeHtml(subject)}</h2><p><b>من:</b> ${escapeHtml(who)}</p>${page ? `<p><b>الصفحة:</b> ${escapeHtml(page)}</p>` : ""}<p style="white-space:pre-wrap">${escapeHtml(message)}</p></div>`;
    let delivered = 0;
    for (const admin of admins) { try { if ((await sendEmail(admin.email, { subject, html, text })).delivered) delivered++; } catch { /* keep going */ } }
    await recordAudit(current.user.id, "SUPPORT_MESSAGE", current.user.id, { topic, message: message.slice(0, 1000), page: page ?? null, delivered });
    return NextResponse.json({ ok: true }, { headers: NO_STORE });
  } catch (error) {
    return serviceError(error, "تعذر إرسال الرسالة حالياً.");
  }
}

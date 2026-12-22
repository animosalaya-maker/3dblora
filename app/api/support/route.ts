import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getCurrentSession } from "@/lib/auth";
import { enforceRateLimit } from "@/lib/rate-limit";
import { sendEmail } from "@/lib/mailer";
import { escapeHtml } from "@/lib/email-templates";
import { SUPPORT_TOPICS, supportInbox, type SupportTopic } from "@/lib/support";
import { NO_STORE, jsonError, readJson, serviceError, untrustedOrigin } from "@/lib/api-helpers";

export const runtime = "nodejs";

const schema = z.object({
  topic: z.enum(Object.keys(SUPPORT_TOPICS) as [SupportTopic, ...SupportTopic[]]),
  message: z.string().trim().min(5).max(4000),
  page: z.string().trim().max(300).optional()
}).strict();

/** The signed-in user's own support messages, with the team's replies. */
export async function GET() {
  const current = await getCurrentSession();
  if (!current) return jsonError("يلزم تسجيل الدخول.", 401);
  const tickets = await db.supportTicket.findMany({
    where: { userId: current.user.id }, orderBy: { createdAt: "desc" }, take: 30,
    select: { id: true, topic: true, message: true, status: true, createdAt: true, replies: { orderBy: { createdAt: "asc" }, select: { id: true, body: true, fromStaff: true, createdAt: true } } }
  });
  return NextResponse.json({ tickets }, { headers: NO_STORE });
}

/** A signed-in user writes to support: the message is stored for the admin panel and emailed to the support inbox. */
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
    const ticket = await db.supportTicket.create({ data: { userId: current.user.id, topic, message, page: page ?? null }, select: { id: true } });
    const inbox = supportInbox();
    const to = inbox.length ? inbox : (await db.user.findMany({ where: { role: "ADMIN", disabledAt: null }, select: { email: true } })).map(a => a.email);
    const who = (current.user.displayName ? current.user.displayName + " · " : "") + current.user.email;
    const subject = "دعم BLORA CAD: " + SUPPORT_TOPICS[topic];
    const origin = process.env.APP_ORIGIN ?? "";
    const text = `${subject}\nمن: ${who}\n${page ? "الصفحة: " + page + "\n" : ""}\n${message}\n\nالرد من لوحة الإدارة: ${origin}/admin#support`;
    const html = `<div dir="rtl" style="font-family:sans-serif"><h2>${escapeHtml(subject)}</h2><p><b>من:</b> ${escapeHtml(who)}</p>${page ? `<p><b>الصفحة:</b> ${escapeHtml(page)}</p>` : ""}<p style="white-space:pre-wrap">${escapeHtml(message)}</p><p><a href="${escapeHtml(origin)}/admin#support">الرد من لوحة الإدارة</a></p></div>`;
    for (const address of to) { try { await sendEmail(address, { subject, html, text }); } catch { /* the message is stored either way */ } }
    return NextResponse.json({ ok: true, id: ticket.id }, { headers: NO_STORE });
  } catch (error) {
    return serviceError(error, "تعذر إرسال الرسالة حالياً.");
  }
}

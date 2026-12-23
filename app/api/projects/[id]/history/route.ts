import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { getProjectAccess } from "@/lib/project-access-server";
import { projectCan } from "@/lib/project-access";
import { enforceRateLimit } from "@/lib/rate-limit";
import { jsonError, NO_STORE, readJson, serviceError, untrustedOrigin } from "@/lib/api-helpers";

export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };

/** How many undo steps are kept per project section (older ones live on as saved versions). */
const HISTORY_LIMIT = 200;
const sectionKey = z.string().trim().min(1).max(80).regex(/^[A-Za-z0-9_-]+$/);
const opSchema = z.union([
  z.object({ add: z.object({ id: z.string().uuid(), label: z.string().trim().min(1).max(160), patch: z.array(z.record(z.string(), z.unknown())).min(1).max(5000) }).strict() }).strict(),
  z.object({ undone: z.object({ id: z.string().uuid(), value: z.boolean() }).strict() }).strict()
]);
const bodySchema = z.object({ section: sectionKey, ops: z.array(opSchema).min(1).max(30) }).strict();
const who = (person: { displayName: string | null; email: string } | null) => person ? person.displayName ?? person.email.split("@")[0] : "عضو سابق";

/** Undo/redo steps of one section, oldest first. */
export async function GET(request: NextRequest, context: Context) {
  const user = await getCurrentUser();
  if (!user) return jsonError("يلزم تسجيل الدخول.", 401);
  const { id } = await context.params;
  if (!await getProjectAccess(user.id, id)) return jsonError("المشروع غير موجود.", 404);
  const section = sectionKey.safeParse(request.nextUrl.searchParams.get("section"));
  if (!section.success) return jsonError("القسم غير صالح.", 400);
  const rows = await db.projectHistoryStep.findMany({
    where: { projectId: id, sectionKey: section.data }, orderBy: { createdAt: "desc" }, take: HISTORY_LIMIT,
    select: { id: true, label: true, patch: true, undone: true, createdAt: true, authorId: true, author: { select: { displayName: true, email: true } } }
  });
  const steps = rows.reverse().map(row => ({ id: row.id, label: row.label, patch: row.patch, undone: row.undone, at: row.createdAt, mine: row.authorId === user.id, who: who(row.author) }));
  return NextResponse.json({ steps }, { headers: NO_STORE });
}

/** Records new steps and undo/redo toggles, in order. A new step clears the author's own redo steps. */
export async function POST(request: NextRequest, context: Context) {
  const bad = untrustedOrigin(request); if (bad) return bad;
  const user = await getCurrentUser();
  if (!user) return jsonError("يلزم تسجيل الدخول.", 401);
  try {
    const limit = await enforceRateLimit(user.id, "projects");
    if (!limit.success) return jsonError("طلبات كثيرة، حاول لاحقاً.", 429);
    const { id } = await context.params;
    const role = await getProjectAccess(user.id, id);
    if (!role) return jsonError("المشروع غير موجود.", 404);
    if (!projectCan(role, "edit")) return jsonError("صلاحيتك للقراءة فقط.", 403);
    const body = await readJson(request, bodySchema, 2_000_000, "خطوات التعديل غير صالحة.");
    if (!body.ok) return body.response;
    const { section, ops } = body.data;
    await db.$transaction(async tx => {
      for (const op of ops) {
        if ("add" in op) {
          await tx.projectHistoryStep.deleteMany({ where: { projectId: id, sectionKey: section, authorId: user.id, undone: true } });
          await tx.projectHistoryStep.upsert({
            where: { id: op.add.id },
            update: {},
            create: { id: op.add.id, projectId: id, sectionKey: section, authorId: user.id, label: op.add.label, patch: op.add.patch as Prisma.InputJsonValue }
          });
        } else {
          await tx.projectHistoryStep.updateMany({ where: { id: op.undone.id, projectId: id, authorId: user.id }, data: { undone: op.undone.value } });
        }
      }
      const old = await tx.projectHistoryStep.findMany({ where: { projectId: id, sectionKey: section }, orderBy: { createdAt: "desc" }, skip: HISTORY_LIMIT, select: { id: true } });
      if (old.length) await tx.projectHistoryStep.deleteMany({ where: { id: { in: old.map(o => o.id) } } });
    });
    return NextResponse.json({ ok: true }, { headers: NO_STORE });
  } catch (error) {
    return serviceError(error, "تعذر حفظ خطوات التعديل.");
  }
}

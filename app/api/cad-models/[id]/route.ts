import { NextRequest, NextResponse } from "next/server";
import { gunzipSync } from "node:zlib";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { getProjectAccess } from "@/lib/project-access-server";
import { jsonError, serviceError } from "@/lib/api-helpers";

export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };

/** The file of an imported model: for its owner, or for members of the project it belongs to. */
export async function GET(_request: NextRequest, context: Context) {
  const user = await getCurrentUser();
  if (!user) return jsonError("يلزم تسجيل الدخول.", 401);
  const { id } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return jsonError("الملف غير موجود.", 404);
  try {
    const model = await db.cadModel.findUnique({ where: { id }, select: { ownerId: true, projectId: true, format: true, data: true, sha256: true } });
    if (!model) return jsonError("الملف غير موجود.", 404);
    if (model.ownerId !== user.id && !(model.projectId && await getProjectAccess(user.id, model.projectId))) return jsonError("الملف غير موجود.", 404);
    const bytes = gunzipSync(model.data);
    return new NextResponse(new Uint8Array(bytes), { headers: {
      "Content-Type": model.format === "step" ? "application/step" : "model/stl",
      "Cache-Control": "private, max-age=86400, immutable", ETag: '"' + model.sha256 + '"', "X-Content-Type-Options": "nosniff"
    } });
  } catch (error) {
    return serviceError(error, "تعذر تحميل الملف.");
  }
}

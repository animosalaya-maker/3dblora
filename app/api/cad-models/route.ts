import { NextRequest, NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { getProjectAccess } from "@/lib/project-access-server";
import { projectCan } from "@/lib/project-access";
import { enforceRateLimit } from "@/lib/rate-limit";
import { CAD_MODEL_MAX_BYTES, detectCadFormat, safeModelName } from "@/lib/cad-model-files";
import { NO_STORE, jsonError, serviceError, untrustedOrigin } from "@/lib/api-helpers";

export const runtime = "nodejs";

async function readBytes(request: NextRequest, max: number): Promise<Uint8Array | null> {
  const declared = request.headers.get("content-length");
  if (declared && Number(declared) > max) return null;
  if (!request.body) return new Uint8Array();
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) { await reader.cancel(); return null; }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { out.set(chunk, offset); offset += chunk.byteLength; }
  return out;
}

/** Upload a STEP or STL file (raw body). Query: name, projectId (the user must be able to edit it). */
export async function POST(request: NextRequest) {
  const blocked = untrustedOrigin(request);
  if (blocked) return blocked;
  const user = await getCurrentUser();
  if (!user) return jsonError("يلزم تسجيل الدخول.", 401);
  try {
    if (!(await enforceRateLimit(user.id, "projects")).success) return jsonError("طلبات كثيرة، حاول لاحقاً.", 429);
    const projectId = request.nextUrl.searchParams.get("projectId");
    if (projectId) {
      const role = await getProjectAccess(user.id, projectId);
      if (!role) return jsonError("المشروع غير موجود.", 404);
      if (!projectCan(role, "edit")) return jsonError("ليس لديك صلاحية التعديل على هذا المشروع.", 403);
    }
    const bytes = await readBytes(request, CAD_MODEL_MAX_BYTES);
    if (!bytes) return jsonError("الملف أكبر من 25 MB.", 413);
    const format = detectCadFormat(bytes);
    if (!format) return jsonError("الملف ليس STEP أو STL صالحاً.", 400);
    const count = await db.cadModel.count({ where: { ownerId: user.id } });
    if (count >= 500) return jsonError("وصلت إلى حد الملفات المستوردة (500).", 403);
    const model = await db.cadModel.create({
      data: { ownerId: user.id, projectId, name: safeModelName(request.nextUrl.searchParams.get("name") ?? "model"), format, size: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex"), data: Buffer.from(gzipSync(bytes)) },
      select: { id: true, name: true, format: true, size: true }
    });
    return NextResponse.json({ model }, { status: 201, headers: NO_STORE });
  } catch (error) {
    return serviceError(error, "تعذر رفع الملف.");
  }
}

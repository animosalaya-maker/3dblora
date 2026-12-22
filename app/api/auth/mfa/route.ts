import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { z } from "zod";
import { db } from "@/lib/db";
import { createSession } from "@/lib/auth";
import { recordAudit } from "@/lib/account-service";
import { consumeRecoveryCode, decryptSecret, MFA_TICKET_COOKIE, readMfaTicket, verifyTotp } from "@/lib/mfa";
import { clearMfaChallenge } from "@/lib/mfa-session";
import { enforceRateLimit } from "@/lib/rate-limit";
import { NO_STORE, jsonError, readJson, serviceError, sessionMetaFrom, untrustedOrigin } from "@/lib/api-helpers";

export const runtime = "nodejs";

const schema = z.object({ code: z.string().trim().min(6).max(20) }).strict();

/** Second sign-in step: a 6-digit app code or a one-time recovery code. */
export async function POST(request: NextRequest) {
  const blocked = untrustedOrigin(request);
  if (blocked) return blocked;
  try {
    const jar = await cookies();
    const userId = readMfaTicket(jar.get(MFA_TICKET_COOKIE)?.value);
    if (!userId) return jsonError("انتهت مهلة التحقق. سجّل الدخول من جديد.", 401, { kind: "mfa_expired" });
    const limit = await enforceRateLimit(`mfa:${userId}`, "auth");
    if (!limit.success) return jsonError("محاولات كثيرة، حاول لاحقاً.", 429);
    const body = await readJson(request, schema, 1_000, "أدخل رمز التحقق.");
    if (!body.ok) return body.response;
    const user = await db.user.findUnique({ where: { id: userId }, select: { id: true, email: true, displayName: true, role: true, disabledAt: true, mfaEnabledAt: true, mfaSecretEnc: true, mfaLastStep: true, mfaRecoveryHashes: true } });
    if (!user || user.disabledAt || !user.mfaEnabledAt || !user.mfaSecretEnc) return jsonError("انتهت مهلة التحقق. سجّل الدخول من جديد.", 401, { kind: "mfa_expired" });

    const code = body.data.code;
    let method: "totp" | "recovery" | null = null;
    if (/^\d[\d\s]*$/.test(code)) {
      const step = verifyTotp(decryptSecret(user.mfaSecretEnc), code, user.mfaLastStep);
      if (step !== null) {
        // Conditional update: a code used in a parallel request cannot be used again.
        const updated = await db.user.updateMany({ where: { id: user.id, OR: [{ mfaLastStep: null }, { mfaLastStep: { lt: step } }] }, data: { mfaLastStep: step } });
        if (updated.count === 1) method = "totp";
      }
    } else {
      const left = consumeRecoveryCode(user.mfaRecoveryHashes, code);
      if (left) {
        const updated = await db.user.updateMany({ where: { id: user.id, mfaRecoveryHashes: { equals: user.mfaRecoveryHashes } }, data: { mfaRecoveryHashes: left } });
        if (updated.count === 1) method = "recovery";
      }
    }
    const meta = sessionMetaFrom(request);
    if (!method) {
      await recordAudit(user.id, "MFA_FAILED", user.id, {}, meta.ipHash);
      return jsonError("رمز التحقق غير صحيح.", 400, { kind: "wrong_code" });
    }
    await clearMfaChallenge();
    await createSession(user.id, meta);
    await recordAudit(user.id, "USER_LOGIN", user.id, { method: "mfa-" + method }, meta.ipHash);
    const recoveryLeft = method === "recovery" ? user.mfaRecoveryHashes.length - 1 : undefined;
    return NextResponse.json({ user: { id: user.id, email: user.email, displayName: user.displayName, role: user.role }, ...(recoveryLeft !== undefined ? { recoveryLeft } : {}) }, { headers: NO_STORE });
  } catch (error) {
    return serviceError(error, "تعذر التحقق حالياً.");
  }
}

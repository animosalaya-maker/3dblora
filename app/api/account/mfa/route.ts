import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import QRCode from "qrcode";
import { db } from "@/lib/db";
import { getCurrentSession, revokeUserSessions } from "@/lib/auth";
import { recordAudit } from "@/lib/account-service";
import { decryptSecret, encryptSecret, generateRecoveryCodes, generateTotpSecret, hashRecoveryCode, otpauthUri, verifyTotp, consumeRecoveryCode } from "@/lib/mfa";
import { enforceRateLimit } from "@/lib/rate-limit";
import { NO_STORE, jsonError, readJson, serviceError, untrustedOrigin } from "@/lib/api-helpers";

export const runtime = "nodejs";

const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("setup") }).strict(),
  z.object({ action: z.literal("enable"), code: z.string().trim().min(6).max(10) }).strict(),
  z.object({ action: z.literal("disable"), code: z.string().trim().min(6).max(20) }).strict(),
  z.object({ action: z.literal("recovery"), code: z.string().trim().min(6).max(10) }).strict()
]);

/** Two-step sign-in status for the signed-in account. */
export async function GET() {
  const current = await getCurrentSession();
  if (!current) return jsonError("يلزم تسجيل الدخول.", 401);
  const user = await db.user.findUnique({ where: { id: current.user.id }, select: { mfaEnabledAt: true, mfaRecoveryHashes: true } });
  return NextResponse.json({ enabled: Boolean(user?.mfaEnabledAt), enabledAt: user?.mfaEnabledAt ?? null, recoveryLeft: user?.mfaEnabledAt ? user.mfaRecoveryHashes.length : 0 }, { headers: NO_STORE });
}

/** setup → secret + otpauth link; enable (with a code) → recovery codes; disable (code or recovery code); recovery → new recovery codes. */
export async function POST(request: NextRequest) {
  const blocked = untrustedOrigin(request);
  if (blocked) return blocked;
  const current = await getCurrentSession();
  if (!current) return jsonError("يلزم تسجيل الدخول.", 401);
  try {
    const limit = await enforceRateLimit(`mfa-manage:${current.user.id}`, "auth");
    if (!limit.success) return jsonError("محاولات كثيرة، حاول لاحقاً.", 429);
    const body = await readJson(request, schema, 1_000);
    if (!body.ok) return body.response;
    const user = await db.user.findUnique({ where: { id: current.user.id }, select: { id: true, email: true, mfaEnabledAt: true, mfaSecretEnc: true, mfaPendingEnc: true, mfaLastStep: true, mfaRecoveryHashes: true } });
    if (!user) return jsonError("يلزم تسجيل الدخول.", 401);
    const action = body.data.action;

    if (action === "setup") {
      if (user.mfaEnabledAt) return jsonError("التحقق بخطوتين مفعّل مسبقاً.", 409);
      const secret = generateTotpSecret();
      await db.user.update({ where: { id: user.id }, data: { mfaPendingEnc: encryptSecret(secret) } });
      const uri = otpauthUri(secret, user.email);
      const qrSvg = await QRCode.toString(uri, { type: "svg", margin: 1, errorCorrectionLevel: "M" });
      return NextResponse.json({ secret, uri, qrSvg }, { headers: NO_STORE });
    }

    if (action === "enable") {
      if (user.mfaEnabledAt) return jsonError("التحقق بخطوتين مفعّل مسبقاً.", 409);
      if (!user.mfaPendingEnc) return jsonError("ابدأ الإعداد أولاً.", 400);
      const secret = decryptSecret(user.mfaPendingEnc);
      const step = verifyTotp(secret, body.data.code, null);
      if (step === null) return jsonError("الرمز غير صحيح. تأكد من وقت جهازك وجرّب الرمز الجديد.", 400, { kind: "wrong_code" });
      const codes = generateRecoveryCodes();
      await db.user.update({ where: { id: user.id }, data: { mfaSecretEnc: user.mfaPendingEnc, mfaPendingEnc: null, mfaEnabledAt: new Date(), mfaLastStep: step, mfaRecoveryHashes: codes.map(hashRecoveryCode) } });
      const signedOut = await revokeUserSessions(user.id, current.sessionId);
      await recordAudit(user.id, "MFA_ENABLED", user.id, { otherSessionsRevoked: signedOut });
      return NextResponse.json({ enabled: true, recoveryCodes: codes, message: "تم تفعيل التحقق بخطوتين." }, { headers: NO_STORE });
    }

    if (!user.mfaEnabledAt || !user.mfaSecretEnc) return jsonError("التحقق بخطوتين غير مفعّل.", 409);
    const code = body.data.code;
    const step = /^\d[\d\s]*$/.test(code) ? verifyTotp(decryptSecret(user.mfaSecretEnc), code, user.mfaLastStep) : null;
    const recoveryLeft = step === null && action === "disable" ? consumeRecoveryCode(user.mfaRecoveryHashes, code) : null;
    if (step === null && !recoveryLeft) return jsonError("رمز التحقق غير صحيح.", 400, { kind: "wrong_code" });

    if (action === "disable") {
      await db.user.update({ where: { id: user.id }, data: { mfaSecretEnc: null, mfaPendingEnc: null, mfaEnabledAt: null, mfaLastStep: null, mfaRecoveryHashes: [] } });
      await recordAudit(user.id, "MFA_DISABLED", user.id, {});
      return NextResponse.json({ enabled: false, message: "تم إيقاف التحقق بخطوتين." }, { headers: NO_STORE });
    }
    const codes = generateRecoveryCodes();
    await db.user.update({ where: { id: user.id }, data: { mfaLastStep: step, mfaRecoveryHashes: codes.map(hashRecoveryCode) } });
    await recordAudit(user.id, "MFA_RECOVERY_REGENERATED", user.id, {});
    return NextResponse.json({ recoveryCodes: codes, message: "تم إنشاء رموز استرداد جديدة؛ القديمة لم تعد تعمل." }, { headers: NO_STORE });
  } catch (error) {
    return serviceError(error, "تعذر تحديث التحقق بخطوتين حالياً.");
  }
}

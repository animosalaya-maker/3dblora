export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_MAX_LENGTH = 128;

const COMMON_PASSWORDS = new Set([
  "123456789012", "1234567890123", "password1234", "password12345", "passwordpassword",
  "qwertyuiopas", "qwerty123456", "111111111111", "000000000000", "aaaaaaaaaaaa",
  "iloveyou1234", "abcdefghijkl", "abc123456789", "123123123123", "welcome12345",
  "admin1234567", "letmein12345", "belora123456", "belora2026!!", "1q2w3e4r5t6y"
]);

/**
 * Returns an Arabic error message when a new password is too weak, otherwise null.
 * Length is the main control (NIST 800-63B); obvious patterns and personal data are rejected.
 */
export function validateNewPassword(password: unknown, context: { email?: string | null; displayName?: string | null } = {}): string | null {
  if (typeof password !== "string") return "كلمة المرور غير صالحة.";
  if (password.length < PASSWORD_MIN_LENGTH) return `كلمة المرور يجب أن تكون ${PASSWORD_MIN_LENGTH} حرفاً على الأقل.`;
  if (password.length > PASSWORD_MAX_LENGTH) return `كلمة المرور يجب ألا تزيد عن ${PASSWORD_MAX_LENGTH} حرفاً.`;
  if (password.trim().length === 0) return "كلمة المرور لا يمكن أن تكون مسافات فقط.";
  const lower = password.toLowerCase();
  if (new Set(lower).size <= 2) return "كلمة المرور بسيطة جداً. استخدم مزيجاً من الأحرف والأرقام.";
  if (COMMON_PASSWORDS.has(lower)) return "كلمة المرور شائعة جداً. اختر كلمة مرور أخرى.";
  const localPart = context.email?.split("@")[0]?.toLowerCase() ?? "";
  if (localPart.length >= 4 && lower.includes(localPart)) return "لا تستخدم بريدك الإلكتروني داخل كلمة المرور.";
  if (context.email && lower === context.email.toLowerCase()) return "لا تستخدم بريدك الإلكتروني داخل كلمة المرور.";
  const name = context.displayName?.replace(/\s+/g, "").toLowerCase() ?? "";
  if (name.length >= 4 && lower.includes(name)) return "لا تستخدم اسمك داخل كلمة المرور.";
  return null;
}

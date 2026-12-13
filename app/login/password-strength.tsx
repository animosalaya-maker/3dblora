"use client";

import { PASSWORD_MIN_LENGTH } from "@/lib/password-policy";

/** Lightweight visual hint only; the server enforces the real password policy. */
export function passwordStrength(value: string): { score: 0 | 1 | 2 | 3 | 4; label: string } {
  if (!value) return { score: 0, label: "" };
  if (value.length < PASSWORD_MIN_LENGTH) return { score: 1, label: `قصيرة — ${PASSWORD_MIN_LENGTH} حرفاً على الأقل` };
  const variety = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((re) => re.test(value)).length;
  if (value.length >= 20 || (value.length >= 14 && variety >= 3)) return { score: 4, label: "قوية جداً" };
  if (variety >= 3) return { score: 3, label: "جيدة" };
  return { score: 2, label: "مقبولة — أضف أرقاماً أو رموزاً" };
}

export function PasswordStrength({ value }: { value: string }) {
  const { score, label } = passwordStrength(value);
  if (!score) return null;
  const colors = ["", "#c8664f", "#d0a24f", "#a8bf62", "#6fbf73"];
  return <div aria-live="polite">
    <div className="auth-strength"><i style={{ width: `${score * 25}%`, background: colors[score] }}/></div>
    <p className="auth-hint">قوة كلمة المرور: {label}</p>
  </div>;
}

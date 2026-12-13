import { createHash } from "node:crypto";

/** Hash normalized account identifiers before using them as rate-limit keys. */
export function authAccountRateLimitKey(email: string): string {
  const normalized = email.trim().toLowerCase();
  const digest = createHash("sha256").update(normalized).digest("hex");
  return `account:${digest}`;
}

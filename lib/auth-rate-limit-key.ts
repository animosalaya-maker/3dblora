import { createHmac } from "node:crypto";

/** Derive a privacy-preserving, secret-keyed rate-limit identifier for an account. */
export function authAccountRateLimitKey(email: string): string {
  const secret = process.env.AUTH_SECRET;
  if (!secret && process.env.NODE_ENV === "production") {
    throw new Error("AUTH_SECRET_NOT_CONFIGURED");
  }
  const digest = createHmac("sha256", secret ?? "belora-development-rate-limit-key")
    .update(email.trim().toLowerCase())
    .digest("hex");
  return `account:${digest}`;
}

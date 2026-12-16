const ALLOWED_SECTIONS = ["/editor", "/engineering", "/account", "/admin", "/invite"];

/**
 * Accepts only same-site relative paths into known app sections for post-login redirects
 * (no scheme, host, protocol-relative "//", backslashes or control characters).
 * Anything else falls back to "/".
 */
export function safeNextPath(value: string | null | undefined): string {
  if (!value || typeof value !== "string" || value.length > 300) return "/";
  if (!value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return "/";
  if (/[\u0000-\u001f\u007f]/.test(value)) return "/";
  let parsed: URL;
  try {
    parsed = new URL(value, "https://belora.invalid");
  } catch {
    return "/";
  }
  if (parsed.origin !== "https://belora.invalid") return "/";
  const path = parsed.pathname;
  if (path === "/") return "/";
  const allowed = ALLOWED_SECTIONS.some((section) => path === section || path.startsWith(section + "/"));
  return allowed ? path + parsed.search : "/";
}

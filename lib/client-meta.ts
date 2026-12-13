import { createHmac } from "node:crypto";

/** First hop of X-Forwarded-For as set by the reverse proxy (Traefik/Coolify), else "unknown". */
export function clientIpFromHeaders(headers: Headers): string {
  return headers.get("x-forwarded-for")?.split(",")[0]?.trim() || headers.get("x-real-ip")?.trim() || "unknown";
}

/** Keyed hash of the client IP so sessions can be compared without storing raw addresses. */
export function hashClientIp(ip: string): string {
  const secret = process.env.AUTH_SECRET || "belora-development-ip-key";
  return createHmac("sha256", secret).update(`ip:${ip}`).digest("hex");
}

export function normalizeUserAgent(value: string | null | undefined): string | null {
  if (!value) return null;
  const cleaned = value.replace(/[\u0000-\u001f\u007f]/g, " ").trim();
  return cleaned ? cleaned.slice(0, 255) : null;
}

/** Short, human-readable Arabic device label such as "Chrome على Windows". */
export function describeUserAgent(value: string | null | undefined): string {
  const ua = value ?? "";
  const browser =
    /Edg\//.test(ua) ? "Edge" :
    /OPR\/|Opera/.test(ua) ? "Opera" :
    /SamsungBrowser\//.test(ua) ? "Samsung Internet" :
    /Firefox\//.test(ua) ? "Firefox" :
    /Chrome\/|CriOS\//.test(ua) ? "Chrome" :
    /Safari\//.test(ua) ? "Safari" :
    /curl\//i.test(ua) ? "curl" : "متصفح غير معروف";
  const os =
    /Windows NT/.test(ua) ? "Windows" :
    /Android/.test(ua) ? "Android" :
    /iPhone|iPad|iPod/.test(ua) ? "iOS" :
    /Mac OS X|Macintosh/.test(ua) ? "macOS" :
    /CrOS/.test(ua) ? "ChromeOS" :
    /Linux/.test(ua) ? "Linux" : "";
  return os ? `${browser} على ${os}` : browser;
}

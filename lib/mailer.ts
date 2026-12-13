import type { RenderedEmail } from "@/lib/email-templates";

export type EmailDeliveryMode = "resend" | "log" | "disabled";

function isLocalOrigin(origin: string | undefined): boolean {
  if (!origin) return false;
  try {
    const host = new URL(origin).hostname;
    return host === "localhost" || host === "127.0.0.1" || host === "::1";
  } catch {
    return false;
  }
}

/**
 * resend   – RESEND_API_KEY and EMAIL_FROM are set (production delivery).
 * log      – EMAIL_DELIVERY=log on a localhost APP_ORIGIN only (local development / CI), prints the message.
 * disabled – anything else; account flows report that email is not configured.
 */
export function emailDeliveryMode(env: NodeJS.ProcessEnv = process.env): EmailDeliveryMode {
  if (env.RESEND_API_KEY && env.EMAIL_FROM) return "resend";
  if (env.EMAIL_DELIVERY === "log" && isLocalOrigin(env.APP_ORIGIN)) return "log";
  return "disabled";
}

export async function sendEmail(to: string, message: RenderedEmail): Promise<{ delivered: boolean; mode: EmailDeliveryMode }> {
  const mode = emailDeliveryMode();
  if (mode === "disabled") return { delivered: false, mode };
  if (mode === "log") {
    process.stdout.write(`[belora-mail] to=${to} subject=${message.subject}\n${message.text}\n`);
    return { delivered: true, mode };
  }
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Authorization": "Bearer " + process.env.RESEND_API_KEY,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ from: process.env.EMAIL_FROM, to: [to], subject: message.subject, html: message.html, text: message.text }),
      signal: AbortSignal.timeout(10_000)
    });
    return { delivered: response.ok, mode };
  } catch {
    return { delivered: false, mode };
  }
}

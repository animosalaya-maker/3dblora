import { createPublicKey, verify as verifySignature } from "node:crypto";

type GoogleClaims = {
  iss?: string;
  aud?: string | string[];
  azp?: string;
  exp?: number;
  iat?: number;
  nonce?: string;
  sub?: string;
  email?: string;
  email_verified?: boolean | string;
  name?: string;
};

function decodePart(value: string): Record<string, unknown> {
  return JSON.parse(Buffer.from(value, "base64url").toString("utf8")) as Record<string, unknown>;
}

export async function verifyGoogleIdToken(idToken: string, expectedNonce: string, clientId: string) {
  const parts = idToken.split(".");
  if (parts.length !== 3) throw new Error("GOOGLE_TOKEN_INVALID");

  const header = decodePart(parts[0]);
  const claims = decodePart(parts[1]) as GoogleClaims;
  if (header.alg !== "RS256" || typeof header.kid !== "string") throw new Error("GOOGLE_TOKEN_INVALID");

  const response = await fetch("https://www.googleapis.com/oauth2/v3/certs", {
    cache: "no-store",
    signal: AbortSignal.timeout(8_000)
  });
  if (!response.ok) throw new Error("GOOGLE_KEYS_UNAVAILABLE");
  const keySet = await response.json() as { keys?: Array<Record<string, unknown>> };
  const jwk = keySet.keys?.find((key) => key.kid === header.kid && key.kty === "RSA");
  if (!jwk) throw new Error("GOOGLE_SIGNING_KEY_NOT_FOUND");

  const publicKey = createPublicKey({ key: jwk as import("node:crypto").JsonWebKey, format: "jwk" });
  const validSignature = verifySignature(
    "RSA-SHA256",
    Buffer.from(`${parts[0]}.${parts[1]}`),
    publicKey,
    Buffer.from(parts[2], "base64url")
  );
  const now = Math.floor(Date.now() / 1000);
  const audienceMatches = claims.aud === clientId ||
    (Array.isArray(claims.aud) && claims.aud.includes(clientId));
  const issuerMatches = claims.iss === "accounts.google.com" || claims.iss === "https://accounts.google.com";
  const authorizedPartyMatches =
    (claims.azp === undefined || claims.azp === clientId) &&
    (!Array.isArray(claims.aud) || claims.aud.length <= 1 || claims.azp === clientId);

  if (
    !validSignature ||
    !issuerMatches ||
    !audienceMatches ||
    !authorizedPartyMatches ||
    typeof claims.exp !== "number" ||
    !Number.isFinite(claims.exp) ||
    claims.exp <= now ||
    typeof claims.iat !== "number" ||
    !Number.isFinite(claims.iat) ||
    claims.iat > now + 60 ||
    claims.nonce !== expectedNonce ||
    typeof claims.sub !== "string" ||
    claims.sub.length === 0 ||
    typeof claims.email !== "string" ||
    claims.email.trim().length === 0 ||
    !(claims.email_verified === true || claims.email_verified === "true")
  ) {
    throw new Error("GOOGLE_TOKEN_INVALID");
  }

  return {
    subject: claims.sub,
    email: claims.email.trim().toLowerCase(),
    displayName: typeof claims.name === "string" ? claims.name.slice(0, 80) : null
  };
}

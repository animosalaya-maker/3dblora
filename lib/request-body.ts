/**
 * Read a request body without buffering more than the configured byte limit.
 * Returns null when the declared or streamed body exceeds the limit.
 */
export async function readRequestTextLimited(request: { headers: Headers; body: ReadableStream<Uint8Array<ArrayBufferLike>> | null }, maxBytes: number): Promise<string | null> {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 0) {
    throw new RangeError("Request body limit must be a non-negative safe integer.");
  }

  const declaredLength = request.headers.get("content-length");
  if (declaredLength && /^\d+$/.test(declaredLength.trim()) && Number(declaredLength) > maxBytes) {
    return null;
  }

  if (!request.body) return "";
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let byteCount = 0;
  let output = "";

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      byteCount += value.byteLength;
      if (byteCount > maxBytes) {
        await reader.cancel();
        return null;
      }
      output += decoder.decode(value, { stream: true });
    }
    output += decoder.decode();
    return output;
  } finally {
    reader.releaseLock();
  }
}

/** Limits for design models: big CAD drawings (up to 100 000 objects) are sent gzip-compressed by the editors. */
export const MODEL_BODY_LIMITS = { compressed: 6_000_000, text: 24_000_000 } as const;

async function readRequestBytesLimited(request: { headers: Headers; body: ReadableStream<Uint8Array<ArrayBufferLike>> | null }, maxBytes: number): Promise<Uint8Array | null> {
  const declaredLength = request.headers.get("content-length");
  if (declaredLength && /^\d+$/.test(declaredLength.trim()) && Number(declaredLength) > maxBytes) return null;
  if (!request.body) return new Uint8Array();
  const reader = request.body.getReader(), chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) { await reader.cancel(); return null; }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const out = new Uint8Array(total); let at = 0;
  for (const c of chunks) { out.set(c, at); at += c.byteLength; }
  return out;
}

/**
 * Body of a request that carries a design model: plain JSON, or gzip ("Content-Encoding: gzip") for big drawings.
 * Returns null when the body (compressed or expanded) is over the limit, and throws on a corrupt gzip stream.
 */
export async function readModelRequestText(request: { headers: Headers; body: ReadableStream<Uint8Array<ArrayBufferLike>> | null }, limits: { compressed: number; text: number } = MODEL_BODY_LIMITS): Promise<string | null> {
  const encoding = (request.headers.get("content-encoding") ?? "").trim().toLowerCase();
  if (!encoding || encoding === "identity") return readRequestTextLimited(request, limits.text);
  if (encoding !== "gzip") throw new Error("UNSUPPORTED_ENCODING");
  const bytes = await readRequestBytesLimited(request, limits.compressed);
  if (bytes === null) return null;
  const { gunzipSync } = await import("node:zlib");
  try { return new TextDecoder().decode(gunzipSync(bytes, { maxOutputLength: limits.text })); }
  catch (error) { if (error instanceof RangeError || (error as { code?: string }).code === "ERR_BUFFER_TOO_LARGE") return null; throw error; }
}

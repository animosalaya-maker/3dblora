/**
 * Request body for a design model: plain JSON, or gzip when it is big and the browser can compress
 * (the project APIs accept "Content-Encoding: gzip"). Big CAD drawings shrink about 8×.
 */
export async function jsonRequestBody(value: unknown, compressAbove = 256_000): Promise<{ body: BodyInit; headers: Record<string, string> }> {
  const text = JSON.stringify(value);
  if (text.length < compressAbove || typeof CompressionStream === "undefined") return { body: text, headers: { "Content-Type": "application/json" } };
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream("gzip"));
  return { body: await new Response(stream).arrayBuffer(), headers: { "Content-Type": "application/json", "Content-Encoding": "gzip" } };
}

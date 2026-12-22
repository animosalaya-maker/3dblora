// Validation for imported CAD files (STEP / STL).
export const CAD_MODEL_MAX_BYTES = 25 * 1024 * 1024;
export type CadModelFormat = "step" | "stl";

/** Detects the format from the content (not the file name) and rejects anything else. */
export function detectCadFormat(bytes: Uint8Array): CadModelFormat | null {
  const head = new TextDecoder("latin1").decode(bytes.subarray(0, Math.min(bytes.length, 400)));
  if (/^\s*ISO-10303-21;/.test(head)) return "step";
  if (/^\s*solid\s/i.test(head) && /facet\s+normal/i.test(new TextDecoder("latin1").decode(bytes.subarray(0, Math.min(bytes.length, 4000))))) return "stl";
  if (bytes.length >= 84) {
    const triangles = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(80, true);
    if (triangles > 0 && 84 + triangles * 50 === bytes.length) return "stl";
  }
  return null;
}

export function safeModelName(name: string): string {
  return name.replace(/[\u0000-\u001f\u007f\\/:*?"<>|]/g, "_").trim().slice(0, 200) || "model";
}

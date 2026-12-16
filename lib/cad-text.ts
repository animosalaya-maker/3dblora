/**
 * Text annotations in BLORA CAD drawings.
 *
 * A text shape stores two points: points[0] is the insertion point (left end of the
 * baseline) and points[1] lies `height` millimetres away along the text's "up" direction.
 * Keeping the text as two points means move, rotate, mirror and scale tools work on it
 * like on any other shape, and height/rotation stay recoverable after editing.
 * Coordinates are screen coordinates (Y grows downwards).
 */
export type CadPoint = { x: number; y: number };

export const CAD_TEXT_MAX_LENGTH = 500;
export const CAD_TEXT_DEFAULT_HEIGHT = 25;

/** Removes control characters (except line breaks), trims and caps the length. */
export function sanitizeCadText(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const cleaned = value
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, CAD_TEXT_MAX_LENGTH);
  return cleaned.length ? cleaned : null;
}

/** Builds the two defining points for a text placed at `anchor` with height and rotation (degrees, counter-clockwise). */
export function cadTextPoints(anchor: CadPoint, height: number, rotationDegrees = 0): [CadPoint, CadPoint] {
  const angle = rotationDegrees * Math.PI / 180;
  // "Up" for unrotated text is -Y on screen; rotate it counter-clockwise as seen on screen.
  return [
    { x: anchor.x, y: anchor.y },
    { x: anchor.x - Math.sin(angle) * height, y: anchor.y - Math.cos(angle) * height }
  ];
}

/** Height (mm), rotation (degrees, counter-clockwise on screen) and mirror state recovered from a text shape. */
export function cadTextFrame(points: CadPoint[]): { anchor: CadPoint; height: number; rotation: number } {
  const [anchor, up] = points;
  const dx = up.x - anchor.x;
  const dy = up.y - anchor.y;
  const height = Math.hypot(dx, dy) || CAD_TEXT_DEFAULT_HEIGHT;
  const rotation = Math.atan2(-dx, -dy) * 180 / Math.PI;
  return { anchor, height, rotation: Math.abs(rotation) < 1e-9 ? 0 : rotation };
}

/** Approximate width of a line of text (average glyph ≈ 0.6 × height). */
export const cadTextWidth = (text: string, height: number) =>
  Math.max(...text.split("\n").map(line => line.length), 1) * height * 0.6;

/** Corners of the text's bounding box (for hit tests, extents and exports). Extra lines go below the first. */
export function cadTextCorners(points: CadPoint[], text: string): CadPoint[] {
  const { anchor, height, rotation } = cadTextFrame(points);
  const lines = Math.max(1, text.split("\n").length);
  const width = cadTextWidth(text, height);
  const angle = rotation * Math.PI / 180;
  const along = { x: Math.cos(angle), y: -Math.sin(angle) };
  const up = { x: -Math.sin(angle), y: -Math.cos(angle) };
  const bottom = -(height * 0.25 + (lines - 1) * height * 1.4);
  const corner = (a: number, u: number) => ({ x: anchor.x + along.x * a + up.x * u, y: anchor.y + along.y * a + up.y * u });
  return [corner(0, bottom), corner(width, bottom), corner(width, height), corner(0, height)];
}

/** Text of a DXF MTEXT value with inline formatting codes removed. */
export function plainDxfMText(value: string): string {
  return value
    .replace(/\\P/g, "\n")
    .replace(/\\[~]/g, " ")
    .replace(/\\[ACcFfHhQTtWw][^;]*;/g, "")
    .replace(/\\[LlOoKk]/g, "")
    .replace(/\\S([^;^/#]*)[\^/#]([^;]*);/g, "$1/$2")
    .replace(/\\U\+([0-9A-Fa-f]{4})/g, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/\\\\/g, "\\")
    .replace(/\\([{}])/g, "$1")
    .replace(/[{}]/g, "");
}

/** Decodes the %%c / %%d / %%p special codes of DXF TEXT. */
export function plainDxfText(value: string): string {
  return value
    .replace(/%%[cC]/g, "Ø")
    .replace(/%%[dD]/g, "°")
    .replace(/%%[pP]/g, "±")
    .replace(/%%[uUoOkK]/g, "")
    .replace(/%%%/g, "%")
    .replace(/\\U\+([0-9A-Fa-f]{4})/g, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));
}

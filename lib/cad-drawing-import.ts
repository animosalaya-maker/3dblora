export type CadDrawingImportShape = {
  id: number;
  type: "pen" | "line" | "rect" | "circle" | "arc" | "dimension" | "poly";
  points: { x: number; y: number }[];
  layer: string;
};

export type CadDrawingImport = {
  shapes: CadDrawingImportShape[];
  layers: string[];
};

const validLayerName = (value: unknown): value is string =>
  typeof value === "string" &&
  value.trim().length > 0 &&
  value.length <= 255 &&
  !/[\u0000-\u001f\u007f]/.test(value);

/** Validates a BELORA CAD JSON payload against the workspace's persistence limits. */
export function parseCadDrawingImport(value: unknown): CadDrawingImport | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const data = value as Record<string, unknown>;
  if (data.format !== "BELORA-CAD" || data.version !== 1 || !Array.isArray(data.shapes)) return null;
  if (data.shapes.length > 5000) return null;

  const sourceLayers = data.layers ?? [];
  if (!Array.isArray(sourceLayers) || sourceLayers.length > 100 || !sourceLayers.every(validLayerName)) return null;

  const ids = new Set<number>();
  let pointCount = 0;
  const validTypes = new Set(["pen", "line", "rect", "circle", "arc", "dimension", "poly"]);
  const shapes: CadDrawingImportShape[] = [];

  for (const candidate of data.shapes) {
    if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) return null;
    const shape = candidate as Record<string, unknown>;
    if (
      !Number.isSafeInteger(shape.id) ||
      ids.has(shape.id as number) ||
      typeof shape.type !== "string" ||
      !validTypes.has(shape.type) ||
      !validLayerName(shape.layer) ||
      !Array.isArray(shape.points) ||
      shape.points.length < 2 ||
      shape.points.length > 10000
    ) return null;

    const points: { x: number; y: number }[] = [];
    for (const candidatePoint of shape.points) {
      if (!candidatePoint || typeof candidatePoint !== "object" || Array.isArray(candidatePoint)) return null;
      const point = candidatePoint as Record<string, unknown>;
      if (
        typeof point.x !== "number" ||
        typeof point.y !== "number" ||
        !Number.isFinite(point.x) ||
        !Number.isFinite(point.y) ||
        Math.abs(point.x) > 10000000 ||
        Math.abs(point.y) > 10000000
      ) return null;
      points.push({ x: point.x, y: point.y });
    }

    pointCount += points.length;
    if (pointCount > 20000) return null;
    ids.add(shape.id as number);
    shapes.push({
      id: shape.id as number,
      type: shape.type as CadDrawingImportShape["type"],
      points,
      layer: shape.layer
    });
  }

  const layers = [...new Set(["0", ...sourceLayers, ...shapes.map(shape => shape.layer)])];
  if (layers.length > 100) return null;
  return { shapes, layers };
}

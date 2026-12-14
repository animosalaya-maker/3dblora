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


type DxfPair = { code: number; value: string };
const dxfNumber = (pairs: DxfPair[], code: number): number | null => {
  const value = pairs.find(pair => pair.code === code)?.value;
  if (value === undefined || value.trim() === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

/** Imports common ASCII DXF entities emitted by BELORA and basic external CAD tools. */
export function parseCadDxfImport(source: string): CadDrawingImport | null {
  if (typeof source !== "string" || source.length > 5 * 1024 * 1024 || source.includes("\u0000")) return null;
  const lines = source.replace(/^\uFEFF/, "").split(/\r?\n/);
  while (lines.length && lines[lines.length - 1].trim() === "") lines.pop();
  if (lines.length < 4 || lines.length % 2 !== 0) return null;
  const pairs: DxfPair[] = [];
  for (let index = 0; index < lines.length; index += 2) {
    const code = Number(lines[index].trim());
    if (!Number.isInteger(code) || code < 0 || code > 1071) return null;
    pairs.push({ code, value: lines[index + 1].trim() });
  }

  let inEntities = false;
  const records: Array<{ type: string; pairs: DxfPair[] }> = [];
  let current: { type: string; pairs: DxfPair[] } | null = null;
  for (let index = 0; index < pairs.length; index++) {
    const pair = pairs[index];
    if (pair.code === 0 && pair.value === "SECTION" && pairs[index + 1]?.code === 2) {
      inEntities = pairs[index + 1].value === "ENTITIES";
      index++;
      continue;
    }
    if (!inEntities) continue;
    if (pair.code === 0 && pair.value === "ENDSEC") {
      if (current) records.push(current);
      current = null;
      inEntities = false;
      continue;
    }
    if (pair.code === 0) {
      if (current) records.push(current);
      current = { type: pair.value.toUpperCase(), pairs: [] };
    } else if (current) current.pairs.push(pair);
  }

  const shapes: CadDrawingImportShape[] = [];
  const layers = new Set<string>(["0"]);
  const addShape = (type: CadDrawingImportShape["type"], points: {x:number;y:number}[], layer: string) => {
    if (points.length < 2 || shapes.length >= 5000 || points.some(point =>
      !Number.isFinite(point.x) || !Number.isFinite(point.y) ||
      Math.abs(point.x) > 10000000 || Math.abs(point.y) > 10000000
    )) return;
    const safeLayer = validLayerName(layer) ? layer : "0";
    const nextPointCount = shapes.reduce((count, shape) => count + shape.points.length, 0) + points.length;
    if (nextPointCount > 20000) return;
    layers.add(safeLayer);
    shapes.push({ id: shapes.length + 1, type, points, layer: safeLayer });
  };

  for (const record of records) {
    const layer = record.pairs.find(pair => pair.code === 8)?.value ?? "0";
    if (record.type === "LINE") {
      const x1 = dxfNumber(record.pairs, 10), y1 = dxfNumber(record.pairs, 20);
      const x2 = dxfNumber(record.pairs, 11), y2 = dxfNumber(record.pairs, 21);
      if (x1 !== null && y1 !== null && x2 !== null && y2 !== null) addShape("line", [{x:x1,y:-y1},{x:x2,y:-y2}], layer);
    } else if (record.type === "CIRCLE") {
      const x = dxfNumber(record.pairs, 10), y = dxfNumber(record.pairs, 20), radius = dxfNumber(record.pairs, 40);
      if (x !== null && y !== null && radius !== null && radius > 0) addShape("circle", [{x,y:-y},{x:x+radius,y:-y}], layer);
    } else if (record.type === "LWPOLYLINE") {
      const vertices: {x:number;y:number}[] = [];
      let pendingX: number | null = null;
      for (const pair of record.pairs) {
        if (pair.code === 10) {
          if (pendingX !== null) pendingX = null;
          const value = Number(pair.value);
          pendingX = Number.isFinite(value) ? value : null;
        } else if (pair.code === 20 && pendingX !== null) {
          const y = Number(pair.value);
          if (Number.isFinite(y)) vertices.push({x:pendingX,y:-y});
          pendingX = null;
        }
      }
      const flags = dxfNumber(record.pairs, 70) ?? 0;
      if (vertices.length >= 2) addShape((Math.trunc(flags) & 1) === 1 && vertices.length >= 3 ? "poly" : "pen", vertices, layer);
    } else if (record.type === "ARC") {
      const x = dxfNumber(record.pairs, 10), y = dxfNumber(record.pairs, 20);
      const radius = dxfNumber(record.pairs, 40), start = dxfNumber(record.pairs, 50), end = dxfNumber(record.pairs, 51);
      if (x !== null && y !== null && radius !== null && radius > 0 && start !== null && end !== null) {
        let sweep = (end - start + 360) % 360;
        if (sweep === 0) sweep = 360;
        const points = Array.from({length:33},(_,index)=>{
          const angle=(start+sweep*index/32)*Math.PI/180;
          return {x:x+radius*Math.cos(angle),y:-(y+radius*Math.sin(angle))};
        });
        addShape("arc", points, layer);
      }
    }
    if (shapes.length >= 5000) break;
  }
  if (!shapes.length) return null;
  return { shapes, layers: [...layers].slice(0, 100) };
}

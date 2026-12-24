import { cadTextWidth, plainDxfMText, plainDxfText, sanitizeCadText } from "./cad-text";
export type CadDrawingImportShape = {
  id: number;
  type: "pen" | "line" | "rect" | "circle" | "arc" | "dimension" | "poly" | "text";
  text?: string;
  points: { x: number; y: number }[];
  layer: string;
};

export type CadDrawingImport = {
  shapes: CadDrawingImportShape[];
  layers: string[];
  warnings?: string[];
};

const validLayerName = (value: unknown): value is string =>
  typeof value === "string" &&
  value.trim().length > 0 &&
  value.length <= 255 &&
  !/[\u0000-\u001f\u007f]/.test(value);

/** Most objects one 2D drawing may hold (same as the project schema). */
export const CAD_MAX_SHAPES = 100_000;
/** Most points in one drawing import. */
export const CAD_MAX_POINTS = 2_000_000;

/** Validates a BELORA CAD JSON payload against the workspace's persistence limits. */
export function parseCadDrawingImport(value: unknown): CadDrawingImport | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const data = value as Record<string, unknown>;
  if (data.format !== "BELORA-CAD" || data.version !== 1 || !Array.isArray(data.shapes)) return null;
  if (data.shapes.length > CAD_MAX_SHAPES) return null;

  const sourceLayers = data.layers ?? [];
  if (!Array.isArray(sourceLayers) || sourceLayers.length > 100 || !sourceLayers.every(validLayerName)) return null;

  const ids = new Set<number>();
  let pointCount = 0;
  const validTypes = new Set(["pen", "line", "rect", "circle", "arc", "dimension", "poly", "text"]);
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

    const text = shape.type === "text" ? sanitizeCadText(shape.text) : null;
    if (shape.type === "text" && (text === null || points.length !== 2)) return null;
    pointCount += points.length;
    if (pointCount > CAD_MAX_POINTS) return null;
    ids.add(shape.id as number);
    shapes.push({
      id: shape.id as number,
      type: shape.type as CadDrawingImportShape["type"],
      points,
      layer: shape.layer,
      ...(text !== null ? { text } : {})
    });
  }

  const layers = [...new Set(["0", ...sourceLayers, ...shapes.map(shape => shape.layer)])];
  if (layers.length > 100) return null;
  return { shapes, layers };
}


type DxfPair = { code: number; value: string };
type DxfRecord = { type: string; pairs: DxfPair[] };
/** 2D affine transform in DXF (Y-up) coordinates: x' = a*x + c*y + e, y' = b*x + d*y + f. */
type DxfTransform = { a: number; b: number; c: number; d: number; e: number; f: number };
const IDENTITY_TRANSFORM: DxfTransform = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
const composeTransforms = (outer: DxfTransform, inner: DxfTransform): DxfTransform => ({
  a: outer.a * inner.a + outer.c * inner.b,
  b: outer.b * inner.a + outer.d * inner.b,
  c: outer.a * inner.c + outer.c * inner.d,
  d: outer.b * inner.c + outer.d * inner.d,
  e: outer.a * inner.e + outer.c * inner.f + outer.e,
  f: outer.b * inner.e + outer.d * inner.f + outer.f
});
/** True when the transform keeps circles circular (rotation, mirror and uniform scale only). */
const isConformalTransform = (t: DxfTransform) =>
  Math.abs(Math.hypot(t.a, t.b) - Math.hypot(t.c, t.d)) <= 1e-9 * Math.max(1, Math.hypot(t.a, t.b)) &&
  Math.abs(t.a * t.c + t.b * t.d) <= 1e-9 * Math.max(1, t.a * t.a + t.b * t.b);

/**
 * Evaluates a (rational) B-spline with de Boor's algorithm. Returns null when the
 * knot vector, weights or control points are inconsistent.
 */
export function sampleDxfSpline(
  degree: number,
  knots: number[],
  control: { x: number; y: number }[],
  weights: number[] | null,
  samples: number
): { x: number; y: number }[] | null {
  const count = control.length;
  if (!Number.isInteger(degree) || degree < 1 || degree > 11 || count < degree + 1) return null;
  if (knots.length !== count + degree + 1 || knots.some((knot, index) => index > 0 && knot < knots[index - 1])) return null;
  if (weights && (weights.length !== count || weights.some(weight => !(weight > 0) || !Number.isFinite(weight)))) return null;
  const start = knots[degree];
  const end = knots[count];
  if (!(end > start)) return null;
  const homogeneous = control.map((point, index) => {
    const weight = weights ? weights[index] : 1;
    return { x: point.x * weight, y: point.y * weight, w: weight };
  });
  const result: { x: number; y: number }[] = [];
  for (let sample = 0; sample <= samples; sample++) {
    const u = sample === samples ? end : start + (end - start) * sample / samples;
    let span = degree;
    while (span < count - 1 && knots[span + 1] <= u) span++;
    const d = Array.from({ length: degree + 1 }, (_, j) => ({ ...homogeneous[span - degree + j] }));
    for (let r = 1; r <= degree; r++) {
      for (let j = degree; j >= r; j--) {
        const i = span - degree + j;
        const denominator = knots[i + degree - r + 1] - knots[i];
        const alpha = denominator === 0 ? 0 : (u - knots[i]) / denominator;
        d[j] = {
          x: (1 - alpha) * d[j - 1].x + alpha * d[j].x,
          y: (1 - alpha) * d[j - 1].y + alpha * d[j].y,
          w: (1 - alpha) * d[j - 1].w + alpha * d[j].w
        };
      }
    }
    const point = d[degree];
    if (!(point.w > 0)) return null;
    result.push({ x: point.x / point.w, y: point.y / point.w });
  }
  return result;
}
const dxfNumber = (pairs: DxfPair[], code: number): number | null => {
  const value = pairs.find(pair => pair.code === code)?.value;
  if (value === undefined || value.trim() === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

/** Imports common ASCII DXF entities (including SPLINE, DIMENSION and INSERT blocks) emitted by BLORA CAD and external CAD tools. */
export function parseCadDxfImport(source: string): CadDrawingImport | null {
  if (typeof source !== "string" || source.length > 64 * 1024 * 1024 || source.includes("\u0000")) return null;
  const lines = source.replace(/^\uFEFF/, "").split(/\r\n|\n|\r/);
  while (lines.length && lines[lines.length - 1].trim() === "") lines.pop();
  // Keep pair/record allocation bounded even when a small DXF contains a huge
  // number of unsupported or empty entities.
  if (lines.length < 4 || lines.length % 2 !== 0 || lines.length / 2 > 3_000_000) return null;

  const pairs: DxfPair[] = [];
  for (let index = 0; index < lines.length; index += 2) {
    const code = Number(lines[index].trim());
    if (!Number.isInteger(code) || code < 0 || code > 1071) return null;
    // Text values (codes 1 and 3) keep their spaces: MTEXT splits long strings into chunks.
    pairs.push({ code, value: code === 1 || code === 3 ? lines[index + 1] : lines[index + 1].trim() });
  }

  // Reject truncated streams instead of silently importing partial drawings.
  if (pairs[pairs.length - 1]?.code !== 0 || pairs[pairs.length - 1]?.value.toUpperCase() !== "EOF") return null;

  // DXF coordinates are converted into BELORA's millimeter workspace units.
  const unitsVariableIndex = pairs.findIndex(pair => pair.code === 9 && pair.value.toUpperCase() === "$INSUNITS");
  let unitsValue: string | undefined;
  if (unitsVariableIndex >= 0) {
    // Header variables are delimited by the next group-code 9. Do not let a
    // later variable's group-code 70 accidentally become the INSUNITS value.
    for (let index = unitsVariableIndex + 1; index < pairs.length; index++) {
      const pair = pairs[index];
      if (pair.code === 9 || pair.code === 0) break;
      if (pair.code === 70) {
        unitsValue = pair.value;
        break;
      }
    }
  }
  const parsedUnitsCode = unitsValue === undefined ? null : Number(unitsValue);
  const unitsCode = parsedUnitsCode !== null && Number.isInteger(parsedUnitsCode) && parsedUnitsCode >= 0
    ? parsedUnitsCode
    : null;
  const millimetersPerUnit: Record<number, number> = {
    1: 25.4,       // inches
    2: 304.8,      // feet
    3: 1609344,    // miles
    4: 1,          // millimeters
    5: 10,         // centimeters
    6: 1000,       // meters
    7: 1000000,    // kilometers
    8: 0.0000254,  // microinches
    9: 0.0254,     // mils
    10: 914.4      // yards
  };
  const unitScale = unitsCode !== null && Number.isFinite(unitsCode)
    ? millimetersPerUnit[unitsCode] ?? 1
    : 1;

  let section: string | null = null;
  let sawEntitiesSection = false;
  let closedEntitiesSection = false;
  const records: DxfRecord[] = [];
  const blockRecords: DxfRecord[] = [];
  let current: DxfRecord | null = null;
  for (let index = 0; index < pairs.length; index++) {
    const pair = pairs[index];
    if (pair.code === 0 && pair.value === "SECTION" && pairs[index + 1]?.code === 2) {
      if (section !== null) return null;
      section = pairs[index + 1].value.toUpperCase();
      if (section === "ENTITIES") {
        if (sawEntitiesSection) return null;
        sawEntitiesSection = true;
      }
      index++;
      continue;
    }
    if (section !== "ENTITIES" && section !== "BLOCKS") {
      if (pair.code === 0 && pair.value === "ENDSEC") section = null;
      continue;
    }
    const target = section === "ENTITIES" ? records : blockRecords;
    if (pair.code === 0 && pair.value === "ENDSEC") {
      if (current) target.push(current);
      current = null;
      if (section === "ENTITIES") closedEntitiesSection = true;
      section = null;
      continue;
    }
    if (pair.code === 0) {
      if (current) target.push(current);
      current = { type: pair.value.toUpperCase(), pairs: [] };
    } else if (current) current.pairs.push(pair);
  }

  if (!sawEntitiesSection || !closedEntitiesSection || section !== null || current) return null;

  // BLOCK ... ENDBLK definitions, referenced by INSERT and by DIMENSION geometry blocks.
  const blocks = new Map<string, { baseX: number; baseY: number; records: DxfRecord[] }>();
  for (let index = 0; index < blockRecords.length; index++) {
    const record = blockRecords[index];
    if (record.type !== "BLOCK") continue;
    const name = record.pairs.find(pair => pair.code === 2)?.value ?? "";
    const body: DxfRecord[] = [];
    let cursor = index + 1;
    while (cursor < blockRecords.length && blockRecords[cursor].type !== "ENDBLK" && blockRecords[cursor].type !== "BLOCK") {
      body.push(blockRecords[cursor]);
      cursor++;
    }
    index = cursor - (blockRecords[cursor]?.type === "BLOCK" ? 1 : 0);
    if (!name || blocks.has(name.toUpperCase())) continue;
    blocks.set(name.toUpperCase(), {
      baseX: dxfNumber(record.pairs, 10) ?? 0,
      baseY: dxfNumber(record.pairs, 20) ?? 0,
      records: body
    });
  }

  const shapes: CadDrawingImportShape[] = [];
  const layers = new Set<string>(["0"]);
  const warnings: string[] = [];
  const unsupported = new Map<string, number>();
  let pointCount = 0;
  const addWarning = (message: string) => {
    if (!warnings.includes(message) && warnings.length < 20) warnings.push(message);
  };
  let currentTransform: DxfTransform = IDENTITY_TRANSFORM;
  let processedRecords = 0;
  let stopped = false;
  const addShape = (type: CadDrawingImportShape["type"], points: {x:number;y:number}[], layer: string, text?: string): boolean => {
    if (points.length < 2 || shapes.length >= CAD_MAX_SHAPES || points.some(point =>
      !Number.isFinite(point.x) || !Number.isFinite(point.y) ||
      Math.abs(point.x) > 10000000 || Math.abs(point.y) > 10000000
    )) return false;
    const normalizeCoordinate = (value: number) => {
      const scaled = value * unitScale;
      return scaled === 0 ? 0 : scaled;
    };
    const t = currentTransform;
    const normalizedPoints = points.map(point => {
      const dxfY = -point.y;
      return {
        x: normalizeCoordinate(t.a * point.x + t.c * dxfY + t.e),
        y: normalizeCoordinate(-(t.b * point.x + t.d * dxfY + t.f))
      };
    });
    if (normalizedPoints.some(point => !Number.isFinite(point.x) || !Number.isFinite(point.y) ||
      Math.abs(point.x) > 10000000 || Math.abs(point.y) > 10000000)) return false;
    const safeLayer = validLayerName(layer) ? layer : "0";
    if (pointCount + normalizedPoints.length > 20000) return false;
    layers.add(safeLayer);
    pointCount += normalizedPoints.length;
    shapes.push({ id: shapes.length + 1, type, points: normalizedPoints, layer: safeLayer, ...(text !== undefined ? { text } : {}) });
    return true;
  };

  const importText = (record: DxfRecord, layer: string, multiline: boolean): boolean => {
    const x = dxfNumber(record.pairs, 10), y = dxfNumber(record.pairs, 20);
    const height = dxfNumber(record.pairs, 40);
    if (x === null || y === null || height === null || !(height > 0) || height > 1e6) return false;
    const raw = multiline
      ? record.pairs.filter(pair => pair.code === 3).map(pair => pair.value).join("") + (record.pairs.find(pair => pair.code === 1)?.value ?? "")
      : record.pairs.find(pair => pair.code === 1)?.value ?? "";
    const text = sanitizeCadText(multiline ? plainDxfMText(raw) : plainDxfText(raw));
    if (!text) return false;
    let rotation = dxfNumber(record.pairs, 50) ?? 0; // degrees for TEXT/ATTRIB
    if (multiline) {
      const dirX = dxfNumber(record.pairs, 11), dirY = dxfNumber(record.pairs, 21);
      // MTEXT stores rotation in radians in code 50; a direction vector (11/21) wins when present.
      rotation = dirX !== null && dirY !== null && Math.hypot(dirX, dirY) > 0
        ? Math.atan2(dirY, dirX) * 180 / Math.PI
        : rotation * 180 / Math.PI;
    }
    if (!Number.isFinite(rotation)) return false;
    const angle = rotation * Math.PI / 180;
    const along = { x: Math.cos(angle), y: Math.sin(angle) }; // DXF Y-up
    const up = { x: -Math.sin(angle), y: Math.cos(angle) };
    let anchorX = x, anchorY = y;
    if (multiline) {
      const attachment = Math.trunc(dxfNumber(record.pairs, 71) ?? 1);
      const lines = text.split("\n").length;
      const total = height + (lines - 1) * height * 1.4;
      const vertical = attachment <= 3 ? -height : attachment <= 6 ? total / 2 - height : (lines - 1) * height * 1.4;
      const column = (attachment - 1) % 3;
      const horizontal = column === 0 ? 0 : -cadTextWidth(text, height) * (column === 1 ? 0.5 : 1);
      anchorX = x + up.x * vertical + along.x * horizontal;
      anchorY = y + up.y * vertical + along.y * horizontal;
    }
    return addShape("text", [
      { x: anchorX, y: -anchorY },
      { x: anchorX + up.x * height, y: -(anchorY + up.y * height) }
    ], layer, text);
  };

  const importSpline = (record: DxfRecord, layer: string): boolean => {
    const degree = dxfNumber(record.pairs, 71);
    const flags = Math.trunc(dxfNumber(record.pairs, 70) ?? 0);
    const knots: number[] = [];
    const weights: number[] = [];
    const control: { x: number; y: number; z: number }[] = [];
    const fit: { x: number; y: number; z: number }[] = [];
    let lastList: typeof control | null = null;
    for (const pair of record.pairs) {
      if (![10, 20, 30, 11, 21, 31, 40, 41].includes(pair.code)) continue;
      const value = Number(pair.value);
      if (!Number.isFinite(value)) return false;
      if (pair.code === 40) knots.push(value);
      else if (pair.code === 41) weights.push(value);
      else if (pair.code === 10 || pair.code === 11) {
        lastList = pair.code === 10 ? control : fit;
        lastList.push({ x: value, y: Number.NaN, z: 0 });
      } else if (lastList && lastList === (pair.code === 20 || pair.code === 30 ? control : fit)) {
        const point = lastList[lastList.length - 1];
        if (pair.code === 20 || pair.code === 21) point.y = value;
        else point.z = value;
      }
      if (control.length > 5000 || fit.length > 5000 || knots.length > 5100) return false;
    }
    const usable = (points: typeof control) => points.length >= 2 && points.every(point => Number.isFinite(point.y)) &&
      points.every(point => Math.abs(point.z - points[0].z) <= 1e-8);
    const closed = (flags & 1) === 1 || (flags & 2) === 2;
    let sampled: { x: number; y: number }[] | null = null;
    if (degree !== null && control.length && knots.length) {
      if (!usable(control)) return false;
      const samples = Math.max(16, Math.min(4000, 16 * (control.length - degree)));
      sampled = sampleDxfSpline(degree, knots, control, weights.length ? weights : null, samples);
    } else if (usable(fit)) {
      // Fit-point-only splines: Catmull-Rom curve through every fit point.
      sampled = [];
      for (let index = 0; index < fit.length - 1; index++) {
        const p0 = fit[Math.max(0, index - 1)], p1 = fit[index], p2 = fit[index + 1], p3 = fit[Math.min(fit.length - 1, index + 2)];
        for (let step = 0; step < 12; step++) {
          const t = step / 12, t2 = t * t, t3 = t2 * t;
          sampled.push({
            x: 0.5 * (2 * p1.x + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
            y: 0.5 * (2 * p1.y + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3)
          });
        }
      }
      sampled.push({ x: fit[fit.length - 1].x, y: fit[fit.length - 1].y });
    }
    if (!sampled || sampled.length < 2 || sampled.length > 10000 || pointCount + sampled.length > 20000) return false;
    const points = sampled.map(point => ({ x: point.x, y: point.y === 0 ? 0 : -point.y }));
    const first = points[0], last = points[points.length - 1];
    const gap = Math.hypot(last.x - first.x, last.y - first.y);
    if (closed && points.length > 3 && gap <= 1e-9 * Math.max(1, Math.abs(first.x) + Math.abs(first.y))) {
      return addShape("poly", points.slice(0, -1), layer);
    }
    return addShape("pen", points, layer);
  };

  const importDimension = (record: DxfRecord, layer: string, depth: number, blockStack: string[]): boolean => {
    const kind = Math.trunc(dxfNumber(record.pairs, 70) ?? 0) & 7;
    const x13 = dxfNumber(record.pairs, 13), y13 = dxfNumber(record.pairs, 23);
    const x14 = dxfNumber(record.pairs, 14), y14 = dxfNumber(record.pairs, 24);
    const x10 = dxfNumber(record.pairs, 10), y10 = dxfNumber(record.pairs, 20);
    if ((kind === 0 || kind === 1) && x13 !== null && y13 !== null && x14 !== null && y14 !== null && x10 !== null && y10 !== null) {
      // Linear (rotated/horizontal/vertical) or aligned: rebuild the dimension line
      // through point 10 so the BLORA CAD measurement equals the CAD measurement.
      let ux: number, uy: number;
      if (kind === 1) {
        const length = Math.hypot(x14 - x13, y14 - y13);
        if (!(length > 0)) return false;
        ux = (x14 - x13) / length; uy = (y14 - y13) / length;
      } else {
        const angle = (dxfNumber(record.pairs, 50) ?? 0) * Math.PI / 180;
        ux = Math.cos(angle); uy = Math.sin(angle);
      }
      const project = (x: number, y: number) => {
        const along = (x - x10) * ux + (y - y10) * uy;
        return { x: x10 + ux * along, y: y10 + uy * along };
      };
      const a = project(x13, y13), b = project(x14, y14);
      if (!(Math.hypot(b.x - a.x, b.y - a.y) > 0)) return false;
      const ok = addShape("dimension", [{ x: a.x, y: -a.y }, { x: b.x, y: -b.y }], layer);
      if (ok) {
        if (Math.hypot(a.x - x13, a.y - y13) > 1e-9) addShape("line", [{ x: x13, y: -y13 }, { x: a.x, y: -a.y }], layer);
        if (Math.hypot(b.x - x14, b.y - y14) > 1e-9) addShape("line", [{ x: x14, y: -y14 }, { x: b.x, y: -b.y }], layer);
      }
      return ok;
    }
    // Angular, radial, diameter and ordinate dimensions: import the dimension's
    // own geometry block (lines/arcs, already in drawing coordinates) as plain shapes.
    const blockName = record.pairs.find(pair => pair.code === 2)?.value.toUpperCase();
    const block = blockName ? blocks.get(blockName) : undefined;
    const names: Record<number, string> = { 2: "زاوية", 3: "قطر", 4: "نصف قطر", 5: "زاوية بثلاث نقاط", 6: "إحداثي" };
    if (block && blockName && depth < 8 && !blockStack.includes(blockName)) {
      const before = shapes.length;
      processRecords(block.records, depth + 1, [...blockStack, blockName]);
      if (shapes.length > before) {
        addWarning(`أبعاد DIMENSION من نوع (${names[kind] ?? kind}) استُوردت كخطوط وأقواس عادية بدون قيمة قياس قابلة للتعديل.`);
        return true;
      }
    }
    addWarning(`تم تخطي DIMENSION من نوع (${names[kind] ?? kind}) لعدم وجود نقاط تعريف أو بلوك هندسي صالح.`);
    return false;
  };

  const importInsert = (record: DxfRecord, depth: number, blockStack: string[]): boolean => {
    const rawName = record.pairs.find(pair => pair.code === 2)?.value ?? "";
    const name = rawName.toUpperCase();
    const block = blocks.get(name);
    if (!block) {
      addWarning(`تم تخطي INSERT لأن البلوك "${rawName.slice(0, 60)}" غير موجود في قسم BLOCKS.`);
      return false;
    }
    if (blockStack.includes(name) || depth >= 8) {
      addWarning("تم تخطي INSERT متداخل بعمق كبير أو يشير إلى نفسه.");
      return false;
    }
    const x = dxfNumber(record.pairs, 10) ?? 0, y = dxfNumber(record.pairs, 20) ?? 0;
    const sx = dxfNumber(record.pairs, 41) ?? 1, sy = dxfNumber(record.pairs, 42) ?? 1;
    const rotation = (dxfNumber(record.pairs, 50) ?? 0) * Math.PI / 180;
    const columns = Math.trunc(dxfNumber(record.pairs, 70) ?? 1) || 1, rows = Math.trunc(dxfNumber(record.pairs, 71) ?? 1) || 1;
    const columnSpacing = dxfNumber(record.pairs, 44) ?? 0, rowSpacing = dxfNumber(record.pairs, 45) ?? 0;
    const ex = dxfNumber(record.pairs, 210) ?? 0, ey = dxfNumber(record.pairs, 220) ?? 0, ez = dxfNumber(record.pairs, 230) ?? 1;
    if (!(sx !== 0 && sy !== 0 && Math.abs(sx) < 1e6 && Math.abs(sy) < 1e6) || columns < 1 || rows < 1 || columns * rows > 1000 ||
        Math.abs(ex) > 1e-8 || Math.abs(ey) > 1e-8 || Math.abs(Math.abs(ez) - 1) > 1e-8) {
      addWarning("تم تخطي INSERT لوجود مقياس أو مصفوفة أو اتجاه Extrusion غير مدعوم.");
      return false;
    }
    const cos = Math.cos(rotation), sin = Math.sin(rotation);
    const parent = currentTransform;
    const before = shapes.length;
    for (let row = 0; row < rows && !stopped; row++) {
      for (let column = 0; column < columns && !stopped; column++) {
        const offsetX = column * columnSpacing, offsetY = row * rowSpacing;
        // Insertion point + rotated array offset, then rotation and scale about the block base point.
        const local: DxfTransform = {
          a: cos * sx, b: sin * sx, c: -sin * sy, d: cos * sy,
          e: x + cos * offsetX - sin * offsetY - (cos * sx * block.baseX - sin * sy * block.baseY),
          f: y + sin * offsetX + cos * offsetY - (sin * sx * block.baseX + cos * sy * block.baseY)
        };
        // Extrusion (0,0,-1) mirrors the OCS X axis into world coordinates.
        const world = ez < 0 ? composeTransforms({ a: -1, b: 0, c: 0, d: 1, e: 0, f: 0 }, local) : local;
        currentTransform = composeTransforms(parent, world);
        try {
          processRecords(block.records, depth + 1, [...blockStack, name]);
        } finally {
          currentTransform = parent;
        }
      }
    }
    return shapes.length > before;
  };

  const processRecords = (list: DxfRecord[], depth: number, blockStack: string[]): void => {
  for (let recordIndex = 0; recordIndex < list.length && !stopped; recordIndex++) {
    const record = list[recordIndex];
    if (++processedRecords > 1_000_000) {
      addWarning("تم إيقاف توسيع البلوكات بعد معالجة مليون عنصر لحماية المتصفح.");
      stopped = true;
      break;
    }
    const layer = record.pairs.find(pair => pair.code === 8)?.value ?? "0";
    let imported = false;
    if (record.type === "LINE") {
      const x1 = dxfNumber(record.pairs, 10), y1 = dxfNumber(record.pairs, 20);
      const x2 = dxfNumber(record.pairs, 11), y2 = dxfNumber(record.pairs, 21);
      imported = x1 !== null && y1 !== null && x2 !== null && y2 !== null &&
        addShape("line", [{x:x1,y:-y1},{x:x2,y:-y2}], layer);
      if (!imported) addWarning("تم تخطي LINE لوجود إحداثيات غير صالحة أو حدود غير مسموحة.");
    } else if (record.type === "CIRCLE") {
      const x = dxfNumber(record.pairs, 10), y = dxfNumber(record.pairs, 20), radius = dxfNumber(record.pairs, 40);
      imported = x !== null && y !== null && radius !== null && radius > 0 && (isConformalTransform(currentTransform)
        ? addShape("circle", [{x,y:-y},{x:x+radius,y:-y}], layer)
        : addShape("poly", Array.from({ length: 72 }, (_, index) => {
          const angle = index * Math.PI / 36;
          return { x: x + radius * Math.cos(angle), y: -(y + radius * Math.sin(angle)) };
        }), layer));
      if (!imported) addWarning("تم تخطي CIRCLE لوجود مركز أو نصف قطر غير صالح.");
    } else if (record.type === "LWPOLYLINE") {
      const vertices: Array<{ x: number; y: number; bulge: number }> = [];
      let pendingX: number | null = null;
      let pendingBulge = 0;
      let invalidPolylineData = false;
      for (const pair of record.pairs) {
        if (pair.code === 10) {
          if (pendingX !== null) invalidPolylineData = true;
          const x = Number(pair.value);
          pendingX = Number.isFinite(x) ? x : null;
          if (pendingX === null) invalidPolylineData = true;
          pendingBulge = 0;
        } else if (pair.code === 20) {
          const y = Number(pair.value);
          if (pendingX === null || !Number.isFinite(y)) {
            invalidPolylineData = true;
          } else {
            vertices.push({ x: pendingX, y: y === 0 ? 0 : -y, bulge: pendingBulge });
          }
          pendingX = null;
        } else if (pair.code === 42) {
          const bulge = Number(pair.value);
          if (!Number.isFinite(bulge)) {
            invalidPolylineData = true;
          } else if (pendingX !== null) {
            pendingBulge = bulge;
          } else if (vertices.length) {
            vertices[vertices.length - 1].bulge = bulge;
          } else {
            invalidPolylineData = true;
          }
        }
      }
      if (pendingX !== null) invalidPolylineData = true;
      const declaredVertexCount = dxfNumber(record.pairs, 90);
      if (declaredVertexCount !== null && declaredVertexCount !== vertices.length) invalidPolylineData = true;
      const flags = dxfNumber(record.pairs, 70) ?? 0;
      const closed = (Math.trunc(flags) & 1) === 1;
      const expanded: { x: number; y: number }[] = [];
      // Enforce both the per-shape persistence cap and remaining drawing budget
      // while tessellating, not only after allocating the expanded point array.
      const maxExpandedPoints = Math.min(10000, 20000 - pointCount);
      let expansionLimitExceeded = false;
      const segmentCount = closed ? vertices.length : Math.max(0, vertices.length - 1);
      for (let index = 0; index < vertices.length; index++) {
        if (expanded.length >= maxExpandedPoints) {
          expansionLimitExceeded = true;
          break;
        }
        const start = vertices[index];
        expanded.push({ x: start.x, y: start.y });
        if (index >= segmentCount || start.bulge === 0) continue;
        const end = vertices[(index + 1) % vertices.length];
        const dx = end.x - start.x;
        const dy = end.y - start.y;
        const chord = Math.hypot(dx, dy);
        if (chord === 0) continue;
        const sweep = 4 * Math.atan(start.bulge);
        const radius = chord * (1 + start.bulge * start.bulge) / (4 * Math.abs(start.bulge));
        const midpointX = (start.x + end.x) / 2;
        const midpointY = (start.y + end.y) / 2;
        const offset = chord * (1 - start.bulge * start.bulge) / (4 * start.bulge);
        const centerX = midpointX - (dy / chord) * offset;
        const centerY = midpointY + (dx / chord) * offset;
        const startAngle = Math.atan2(start.y - centerY, start.x - centerX);
        const maxStepFromAngle = Math.PI / 18;
        const maxStepFromError = radius > 0.5
          ? 2 * Math.acos(Math.max(-1, 1 - Math.min(0.5 / unitScale, radius) / radius))
          : Math.PI / 18;
        const step = Math.max(0.01, Math.min(maxStepFromAngle, maxStepFromError));
        const steps = Math.min(2048, Math.max(1, Math.ceil(Math.abs(sweep) / step)));
        for (let part = 1; part < steps; part++) {
          if (expanded.length >= maxExpandedPoints) {
            expansionLimitExceeded = true;
            break;
          }
          const angle = startAngle + sweep * part / steps;
          expanded.push({ x: centerX + radius * Math.cos(angle), y: centerY + radius * Math.sin(angle) });
        }
        if (expansionLimitExceeded) break;
      }
      if (expansionLimitExceeded) {
        addWarning("تم تخطي LWPOLYLINE لأن تقسيم الأقواس يتجاوز حد النقاط المسموح للرسم.");
      }
      imported = !invalidPolylineData && !expansionLimitExceeded && vertices.length >= 2 && addShape(
        closed && vertices.length >= 3 ? "poly" : "pen",
        expanded,
        layer
      );
      if (!imported && !expansionLimitExceeded) addWarning("تم تخطي LWPOLYLINE لعدم كفاية الرؤوس أو لوجود بيانات غير صالحة أو غير مكتملة.");
    } else if (record.type === "POLYLINE") {
      // Classic POLYLINE is a parent entity followed by VERTEX records and
      // one SEQEND marker. Only planar 2D polylines are representable here.
      const flags = Math.trunc(dxfNumber(record.pairs, 70) ?? 0);
      const extrusionX = dxfNumber(record.pairs, 210) ?? 0;
      const extrusionY = dxfNumber(record.pairs, 220) ?? 0;
      const extrusionZ = dxfNumber(record.pairs, 230) ?? 1;
      const vertices: Array<{x:number;y:number;bulge:number;z:number}> = [];
      let cursor = recordIndex + 1;
      while (cursor < list.length && list[cursor].type === "VERTEX") {
        const vertex = list[cursor];
        const x = dxfNumber(vertex.pairs, 10);
        const y = dxfNumber(vertex.pairs, 20);
        const z = dxfNumber(vertex.pairs, 30) ?? 0;
        const bulge = dxfNumber(vertex.pairs, 42) ?? 0;
        if (x === null || y === null || !Number.isFinite(z) || !Number.isFinite(bulge)) {
          vertices.length = 0;
          break;
        }
        vertices.push({x,y:-y,z,bulge});
        cursor++;
      }
      const hasSeqEnd = cursor < list.length && list[cursor].type === "SEQEND";
      if (hasSeqEnd) recordIndex = cursor;
      const unsupportedFlags = (flags & (2 | 4 | 8 | 16 | 64)) !== 0;
      const planar = vertices.length >= 2 && vertices.every(vertex => Math.abs(vertex.z - vertices[0].z) <= 1e-8);
      const standardExtrusion = Math.abs(extrusionX) <= 1e-8 && Math.abs(extrusionY) <= 1e-8 && Math.abs(extrusionZ - 1) <= 1e-8;
      const closed = (flags & 1) === 1;
      const expanded: {x:number;y:number}[] = [];
      const maxExpandedPoints = Math.min(10000, 20000 - pointCount);
      let expansionLimitExceeded = false;
      const segmentCount = closed ? vertices.length : Math.max(0, vertices.length - 1);
      for (let index = 0; index < vertices.length && !expansionLimitExceeded; index++) {
        const start = vertices[index];
        if (expanded.length >= maxExpandedPoints) {
          expansionLimitExceeded = true;
          break;
        }
        expanded.push({x:start.x,y:start.y});
        if (index >= segmentCount || start.bulge === 0) continue;
        const end = vertices[(index + 1) % vertices.length];
        const dx = end.x - start.x, dy = end.y - start.y;
        const chord = Math.hypot(dx,dy);
        if (chord === 0) continue;
        const sweep = 4 * Math.atan(start.bulge);
        const radius = chord * (1 + start.bulge * start.bulge) / (4 * Math.abs(start.bulge));
        const offset = chord * (1 - start.bulge * start.bulge) / (4 * start.bulge);
        const centerX = (start.x + end.x) / 2 - (dy / chord) * offset;
        const centerY = (start.y + end.y) / 2 + (dx / chord) * offset;
        const startAngle = Math.atan2(start.y-centerY,start.x-centerX);
        const step = Math.max(0.01, Math.min(Math.PI/18, radius > 0.5
          ? 2*Math.acos(Math.max(-1,1-Math.min(0.5/unitScale,radius)/radius))
          : Math.PI/18));
        const steps = Math.min(2048,Math.max(1,Math.ceil(Math.abs(sweep)/step)));
        for (let part=1;part<steps;part++) {
          if (expanded.length >= maxExpandedPoints) {
            expansionLimitExceeded = true;
            break;
          }
          const angle=startAngle+sweep*part/steps;
          expanded.push({x:centerX+radius*Math.cos(angle),y:centerY+radius*Math.sin(angle)});
        }
      }
      imported = hasSeqEnd && !unsupportedFlags && standardExtrusion && planar &&
        !expansionLimitExceeded && vertices.length >= 2 &&
        addShape(closed && vertices.length >= 3 ? "poly" : "pen",expanded,layer);
      if (expansionLimitExceeded) {
        addWarning("تم تخطي POLYLINE لأن تقسيم الأقواس يتجاوز حد النقاط المسموح للرسم.");
      } else if (!imported) {
        addWarning("تم تخطي POLYLINE غير مكتمل أو ثلاثي الأبعاد أو غير مستوٍ أو يستخدم اتجاه Extrusion غير مدعوم.");
      }
    } else if (record.type === "ELLIPSE") {
      const cx=dxfNumber(record.pairs,10), cy=dxfNumber(record.pairs,20);
      const majorX=dxfNumber(record.pairs,11), majorY=dxfNumber(record.pairs,21);
      const majorZ=dxfNumber(record.pairs,31) ?? 0;
      const ratio=dxfNumber(record.pairs,40);
      const start=dxfNumber(record.pairs,41) ?? 0;
      const end=dxfNumber(record.pairs,42) ?? 2*Math.PI;
      const extrusionX=dxfNumber(record.pairs,210) ?? 0;
      const extrusionY=dxfNumber(record.pairs,220) ?? 0;
      const extrusionZ=dxfNumber(record.pairs,230) ?? 1;
      if (cx !== null && cy !== null && majorX !== null && majorY !== null &&
          Math.hypot(majorX,majorY) > 0 && Math.abs(majorZ) <= 1e-8 && ratio !== null && ratio > 0 && ratio <= 1 &&
          Number.isFinite(start) && Number.isFinite(end) && Math.abs(end-start) <= 2*Math.PI + 1e-8 &&
          Math.abs(extrusionX) <= 1e-8 && Math.abs(extrusionY) <= 1e-8 && Math.abs(extrusionZ-1) <= 1e-8) {
        let sweep=end-start;
        if (Math.abs(sweep) < 1e-10) sweep=2*Math.PI;
        else if (sweep < 0) sweep += 2*Math.PI;
        const estimatedSteps=Math.ceil(Math.abs(sweep)/(Math.PI/36));
        const steps=Math.max(24,Math.min(720,estimatedSteps));
        const closed=Math.abs(Math.abs(sweep)-2*Math.PI)<1e-8;
        const sampleCount=closed?steps:steps+1;
        const points:{x:number;y:number}[]=[];
        for(let index=0;index<sampleCount;index++){
          const angle=start+sweep*index/steps;
          const cos=Math.cos(angle),sin=Math.sin(angle);
          points.push({
            x:cx+majorX*cos-majorY*ratio*sin,
            y:-(cy+majorY*cos+majorX*ratio*sin)
          });
        }
        imported=addShape(closed?"poly":"arc",points,layer);
      }
      if(!imported) addWarning("تم تخطي ELLIPSE لوجود محاور أو نسبة أو اتجاه غير صالح أو حدود نقاط غير مسموحة.");
    } else if (record.type === "ARC") {
      const x = dxfNumber(record.pairs, 10), y = dxfNumber(record.pairs, 20);
      const radius = dxfNumber(record.pairs, 40), startAngle = dxfNumber(record.pairs, 50), endAngle = dxfNumber(record.pairs, 51);
      if (x !== null && y !== null && radius !== null && radius > 0 && startAngle !== null && endAngle !== null) {
        let sweep = (endAngle - startAngle + 360) % 360;
        if (sweep === 0) sweep = 360;
        const points = Array.from({length:33},(_,index)=>{
          const angle=(startAngle+sweep*index/32)*Math.PI/180;
          return {x:x+radius*Math.cos(angle),y:-(y+radius*Math.sin(angle))};
        });
        imported = addShape("arc", points, layer);
      }
      if (!imported) addWarning("تم تخطي ARC لوجود مركز أو نصف قطر أو زوايا غير صالحة.");
    } else if (record.type === "SPLINE") {
      imported = importSpline(record, layer);
      if (!imported) addWarning("تم تخطي SPLINE لوجود درجة أو عُقد أو نقاط تحكم غير متناسقة أو لأنه غير مستوٍ.");
    } else if (record.type === "DIMENSION") {
      imported = importDimension(record, layer, depth, blockStack);
    } else if (record.type === "INSERT") {
      imported = importInsert(record, depth, blockStack);
      // Attribute values (ATTRIB ... SEQEND) follow their INSERT and are positioned in the same
      // coordinate system as the INSERT itself; visible ones become text shapes.
      let cursor = recordIndex + 1;
      while (cursor < list.length && list[cursor].type === "ATTRIB") {
        const attribute = list[cursor];
        const invisible = (Math.trunc(dxfNumber(attribute.pairs, 70) ?? 0) & 1) === 1;
        if (!invisible && !importText(attribute, attribute.pairs.find(pair => pair.code === 8)?.value ?? layer, false)) {
          addWarning("تم تخطي قيمة ATTRIB لوجود نص أو موضع غير صالح.");
        }
        cursor++;
      }
      if (cursor > recordIndex + 1) {
        if (cursor < list.length && list[cursor].type === "SEQEND") cursor++;
        recordIndex = cursor - 1;
      }
    } else if (record.type === "TEXT" || record.type === "MTEXT") {
      imported = importText(record, layer, record.type === "MTEXT");
      if (!imported) addWarning(`تم تخطي ${record.type} لوجود نص فارغ أو موضع أو ارتفاع غير صالح.`);
    } else if (record.type !== "SEQEND" && record.type !== "ENDSEC") {
      unsupported.set(record.type, (unsupported.get(record.type) ?? 0) + 1);
    }
    if (shapes.length >= CAD_MAX_SHAPES) {
      addWarning("تم الوصول إلى الحد الأقصى البالغ 100,000 عنصر؛ لم تتم معالجة بقية الملف.");
      stopped = true;
      break;
    }
  }
  };

  processRecords(records, 0, []);

  // Unit assumptions matter only when the file actually contains entities.
  // Keep structurally empty DXF files classified as empty rather than warning-only imports.
  if (records.length > 0) {
    if (unitsCode === 0) {
      addWarning("ملف DXF يحدد وحدات غير معرّفة؛ تم تفسير القيم على أنها mm.");
    } else if (unitsCode === null) {
      addWarning("ملف DXF لا يحدد قيمة INSUNITS صالحة؛ تم افتراض mm. تحقق من الوحدات الأصلية قبل اعتماد الأبعاد.");
    } else if (!Object.prototype.hasOwnProperty.call(millimetersPerUnit, unitsCode)) {
      addWarning("وحدة DXF غير مدعومة للتحويل؛ تم تفسير القيم على أنها mm.");
    }
  }

  if (unsupported.size) {
    const summary = [...unsupported.entries()].map(([type,count]) => `${type} (${count})`).join("، ");
    addWarning(`عناصر DXF غير مدعومة وتم تجاهلها: ${summary}. الأنواع المدعومة حالياً: LINE وCIRCLE وARC وELLIPSE وLWPOLYLINE وPOLYLINE وSPLINE وDIMENSION وINSERT وTEXT وMTEXT.`);
  }
  if (layers.size > 100) return null;
  if (pointCount >= 20000) addWarning("تم الوصول إلى حد 20,000 نقطة؛ قد تكون بعض العناصر قد تخطّيت.");
  if (!shapes.length && !warnings.length) return null;
  return { shapes, layers: [...layers], warnings };
}

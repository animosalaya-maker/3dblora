import type { CutPart } from "./cutlist";

export type CabinetSheetOptions = {
  sheetWidthMm: number;
  sheetHeightMm: number;
  marginMm: number;
  gapMm: number;
  /** Allow 90-degree panel rotation when material grain/orientation permits. */
  allowRotation?: boolean;
  /** Permit fractional cut dimensions after edge-banding allowance has been deducted. */
  allowFractionalParts?: boolean;
};

export const defaultCabinetSheetOptions: CabinetSheetOptions = {
  sheetWidthMm: 2440,
  sheetHeightMm: 1220,
  marginMm: 10,
  gapMm: 4,
  allowRotation: false
};

export type PlacedCabinetPart = CutPart & {
  unitIndex: number;
  x: number;
  y: number;
  placedWidthMm?: number;
  placedHeightMm?: number;
  rotated?: boolean;
};

export type CabinetSheetLayout = {
  options: CabinetSheetOptions;
  sheets: Array<{ number: number; material: string; thicknessMm: number; parts: PlacedCabinetPart[] }>;
  unplaced: Array<{ code: string; part: string; unitIndex: number; reason: string }>;
};

function validateSheetOptions(options: CabinetSheetOptions): void {
  if (!Number.isFinite(options.sheetWidthMm) || options.sheetWidthMm < 100 || options.sheetWidthMm > 10000 ||
      !Number.isFinite(options.sheetHeightMm) || options.sheetHeightMm < 100 || options.sheetHeightMm > 10000 ||
      !Number.isFinite(options.marginMm) || options.marginMm < 0 || options.marginMm > 100 ||
      !Number.isFinite(options.gapMm) || options.gapMm < 0 || options.gapMm > 50 ||
      (options.allowRotation !== undefined && typeof options.allowRotation !== "boolean") ||
      (options.allowFractionalParts !== undefined && typeof options.allowFractionalParts !== "boolean")) {
    throw new RangeError("Invalid cabinet sheet layout settings.");
  }
  if (options.sheetWidthMm <= options.marginMm * 2 || options.sheetHeightMm <= options.marginMm * 2) {
    throw new RangeError("Sheet margins leave no usable area.");
  }
}

type FreeSheetRect = { x: number; y: number; width: number; height: number };

function splitFreeRectangles(freeRects: FreeSheetRect[], used: FreeSheetRect): FreeSheetRect[] {
  const next: FreeSheetRect[] = [];
  for (const free of freeRects) {
    const intersects = used.x < free.x + free.width && used.x + used.width > free.x &&
      used.y < free.y + free.height && used.y + used.height > free.y;
    if (!intersects) { next.push(free); continue; }
    if (used.x > free.x) next.push({ x: free.x, y: free.y, width: used.x - free.x, height: free.height });
    if (used.x + used.width < free.x + free.width) next.push({ x: used.x + used.width, y: free.y, width: free.x + free.width - (used.x + used.width), height: free.height });
    if (used.y > free.y) next.push({ x: free.x, y: free.y, width: free.width, height: used.y - free.y });
    if (used.y + used.height < free.y + free.height) next.push({ x: free.x, y: used.y + used.height, width: free.width, height: free.y + free.height - (used.y + used.height) });
  }
  const valid = next.filter(rect => rect.width > 0 && rect.height > 0);
  return valid.filter((rect, index) => !valid.some((other, otherIndex) =>
    index !== otherIndex && rect.x >= other.x && rect.y >= other.y &&
    rect.x + rect.width <= other.x + other.width && rect.y + rect.height <= other.y + other.height
  ));
}

/** MaxRects-style best-short-side-fit layout. The kerf gap is reserved between parts. */
function buildRotatableSheetLayout(parts: CutPart[], options: CabinetSheetOptions): CabinetSheetLayout {
  const usableWidth = options.sheetWidthMm - options.marginMm * 2;
  const usableHeight = options.sheetHeightMm - options.marginMm * 2;
  const items = parts.flatMap((part, partIndex) => Array.from({ length: part.quantity }, (_, index) => ({
    part, partIndex, unitIndex: index + 1
  }))).sort((a, b) => {
    const areaA = a.part.lengthMm * a.part.widthMm;
    const areaB = b.part.lengthMm * b.part.widthMm;
    return areaB - areaA || Math.max(b.part.lengthMm, b.part.widthMm) - Math.max(a.part.lengthMm, a.part.widthMm) || a.partIndex - b.partIndex;
  });
  const sheets: CabinetSheetLayout["sheets"] = [];
  const unplaced: CabinetSheetLayout["unplaced"] = [];
  const material = parts[0]?.material ?? "unspecified";
  const thicknessMm = parts[0]?.thicknessMm ?? 0;
  let freeRects: FreeSheetRect[] = [{ x: options.marginMm, y: options.marginMm, width: usableWidth, height: usableHeight }];
  let current = { number: 1, material, thicknessMm, parts: [] as PlacedCabinetPart[] };
  const finishSheet = () => {
    if (current.parts.length) sheets.push(current);
    current = { number: current.number + 1, material, thicknessMm, parts: [] };
    freeRects = [{ x: options.marginMm, y: options.marginMm, width: usableWidth, height: usableHeight }];
  };

  for (const item of items) {
    const canRotate = options.allowRotation && (item.part.grain === undefined || item.part.grain === "none");
    const orientations = canRotate
      ? [{ width: item.part.lengthMm, height: item.part.widthMm, rotated: false }, { width: item.part.widthMm, height: item.part.lengthMm, rotated: true }]
      : [{ width: item.part.lengthMm, height: item.part.widthMm, rotated: false }];
    type Placement = { x: number; y: number; width: number; height: number; rotated: boolean; short: number; long: number };
    const findBest = (): Placement | null => {
      let candidate: Placement | null = null;
      const sheetRight = options.sheetWidthMm - options.marginMm;
      const sheetBottom = options.sheetHeightMm - options.marginMm;
      for (const free of freeRects) for (const orientation of orientations) {
        // A clearance gap is needed beside another part, but not between a part and the sheet edge.
        const reachesRightEdge = free.x + free.width >= sheetRight - 1e-9;
        const reachesBottomEdge = free.y + free.height >= sheetBottom - 1e-9;
        const reservedGapX = reachesRightEdge ? 0 : options.gapMm;
        const reservedGapY = reachesBottomEdge ? 0 : options.gapMm;
        const packedWidth = orientation.width + reservedGapX;
        const packedHeight = orientation.height + reservedGapY;
        if (packedWidth > free.width + 1e-9 || packedHeight > free.height + 1e-9) continue;
        const leftoverWidth = free.width - packedWidth;
        const leftoverHeight = free.height - packedHeight;
        const short = Math.min(leftoverWidth, leftoverHeight);
        const long = Math.max(leftoverWidth, leftoverHeight);
        if (!candidate || short < candidate.short || (short === candidate.short && long < candidate.long) ||
          (short === candidate.short && long === candidate.long && (free.y < candidate.y || (free.y === candidate.y && free.x < candidate.x)))) {
          candidate = { x: free.x, y: free.y, width: orientation.width, height: orientation.height, rotated: orientation.rotated, short, long };
        }
      }
      return candidate;
    };
    let placement = findBest();
    if (!placement && current.parts.length) {
      finishSheet();
      placement = findBest();
    }
    if (!placement) {
      unplaced.push({ code: item.part.part, part: item.part.part, unitIndex: item.unitIndex, reason: "Part exceeds usable sheet dimensions in every allowed orientation." });
      continue;
    }
    current.parts.push({
      ...item.part, unitIndex: item.unitIndex, x: placement.x, y: placement.y,
      placedWidthMm: placement.width, placedHeightMm: placement.height, rotated: placement.rotated
    });
    // Reserve clearance only inside the usable sheet; the outer margin is not a part-to-part gap.
    freeRects = splitFreeRectangles(freeRects, {
      x: placement.x, y: placement.y,
      width: Math.min(placement.width + options.gapMm, options.sheetWidthMm - options.marginMm - placement.x),
      height: Math.min(placement.height + options.gapMm, options.sheetHeightMm - options.marginMm - placement.y)
    });
  }
  if (current.parts.length) sheets.push(current);
  return { options, sheets, unplaced };
}

/**
 * Conservative row-based placement remains the default to preserve grain direction.
 * Opt-in rotation uses a MaxRects best-short-side-fit heuristic; neither mode creates CNC toolpaths.
 */
function buildRowSheetLayout(parts: CutPart[], options: CabinetSheetOptions): CabinetSheetLayout {
  const sheets: CabinetSheetLayout["sheets"] = [];
  const unplaced: CabinetSheetLayout["unplaced"] = [];
  const usableWidth = options.sheetWidthMm - options.marginMm * 2;
  const usableHeight = options.sheetHeightMm - options.marginMm * 2;
  const material = parts[0]?.material ?? "unspecified";
  const thicknessMm = parts[0]?.thicknessMm ?? 0;
  let current = { number: 1, material, thicknessMm, parts: [] as PlacedCabinetPart[] };
  let x = options.marginMm;
  let y = options.marginMm;
  let rowHeight = 0;

  const finishSheet = () => {
    if (current.parts.length) sheets.push(current);
    current = { number: current.number + 1, material, thicknessMm, parts: [] };
    x = options.marginMm;
    y = options.marginMm;
    rowHeight = 0;
  };

  for (const part of parts) {
    for (let unitIndex = 1; unitIndex <= part.quantity; unitIndex++) {
      const width = part.lengthMm;
      const height = part.widthMm;
      if (width > usableWidth || height > usableHeight) {
        unplaced.push({
          code: part.part,
          part: part.part,
          unitIndex,
          reason: "Part exceeds usable sheet dimensions without rotation."
        });
        continue;
      }

      if (x + width > options.sheetWidthMm - options.marginMm) {
        x = options.marginMm;
        y += rowHeight + options.gapMm;
        rowHeight = 0;
      }
      if (y + height > options.sheetHeightMm - options.marginMm) {
        finishSheet();
      }
      if (x + width > options.sheetWidthMm - options.marginMm ||
          y + height > options.sheetHeightMm - options.marginMm) {
        unplaced.push({
          code: part.part,
          part: part.part,
          unitIndex,
          reason: "Part could not be placed on the configured sheet."
        });
        continue;
      }

      current.parts.push({ ...part, unitIndex, x, y, placedWidthMm: width, placedHeightMm: height, rotated: false });
      x += width + options.gapMm;
      rowHeight = Math.max(rowHeight, height);
    }
  }
  if (current.parts.length) sheets.push(current);
  return { options, sheets, unplaced };
}


/**
 * Stock sheets are separated by material and thickness. Different board grades or
 * gauges must never be nested together on one physical sheet.
 */
const MAX_LAYOUT_PART_UNITS = 5000;

function validateCutParts(parts: CutPart[], allowFractionalParts = false): void {
  if (!Array.isArray(parts)) throw new RangeError("Cabinet cut parts must be an array.");
  let totalUnits = 0;
  for (const [index, part] of parts.entries()) {
    if (!part || typeof part !== "object") throw new RangeError("Invalid cabinet cut part at index " + index + ".");
    if (typeof part.part !== "string" || !part.part.trim() || part.part.length > 160 ||
        typeof part.material !== "string" || !part.material.trim() || part.material.length > 120 ||
        typeof part.edgeBanding !== "string" || part.edgeBanding.length > 160) {
      throw new RangeError("Cabinet cut part labels are invalid at index " + index + ".");
    }
    const validCutDimension = (value: number) => Number.isFinite(value) && value > 0 && value <= 10000 &&
      (allowFractionalParts || Number.isSafeInteger(value));
    if (!Number.isSafeInteger(part.quantity) || part.quantity < 1 || part.quantity > MAX_LAYOUT_PART_UNITS ||
        !validCutDimension(part.lengthMm) || !validCutDimension(part.widthMm) ||
        !Number.isSafeInteger(part.thicknessMm) || part.thicknessMm < 1 || part.thicknessMm > 1000 ||
        (part.grain !== undefined && !["length", "width", "none"].includes(part.grain))) {
      throw new RangeError("Cabinet cut part dimensions or quantity are invalid at index " + index + ".");
    }
    totalUnits += part.quantity;
    if (totalUnits > MAX_LAYOUT_PART_UNITS) {
      throw new RangeError("Cabinet sheet layout exceeds the maximum of " + MAX_LAYOUT_PART_UNITS + " individual parts.");
    }
  }
}

export function buildCabinetSheetLayout(
  parts: CutPart[],
  options: CabinetSheetOptions = defaultCabinetSheetOptions
): CabinetSheetLayout {
  validateSheetOptions(options);
  validateCutParts(parts, options.allowFractionalParts === true);
  const groups = new Map<string, CutPart[]>();
  for (const part of parts) {
    const key = JSON.stringify([part.material, part.thicknessMm]);
    const group = groups.get(key) ?? [];
    group.push(part);
    groups.set(key, group);
  }

  const sheets: CabinetSheetLayout["sheets"] = [];
  const unplaced: CabinetSheetLayout["unplaced"] = [];
  for (const group of groups.values()) {
    const result = options.allowRotation
      ? buildRotatableSheetLayout(group, options)
      : buildRowSheetLayout(group, options);
    for (const sheet of result.sheets) {
      sheets.push({ ...sheet, number: sheets.length + 1 });
    }
    unplaced.push(...result.unplaced);
  }
  return { options, sheets, unplaced };
}

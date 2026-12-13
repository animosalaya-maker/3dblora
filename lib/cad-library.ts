export type CadLibraryKind = "plate" | "flange" | "shaft";
export type CadLibraryShape = {
  id: number;
  type: "line" | "rect" | "circle";
  points: { x: number; y: number }[];
  layer: string;
};

/** Returns reusable, schematic 2D mechanical profiles in millimetres. */
export function createCadLibraryShapes(
  kind: CadLibraryKind,
  startingId: number,
  layer: string
): CadLibraryShape[] {
  if (!Number.isSafeInteger(startingId) || startingId < 0) {
    throw new RangeError("CAD library starting ID must be a non-negative safe integer.");
  }
  if (!layer.trim() || layer.length > 255 || /[\u0000-\u001f\u007f]/.test(layer)) {
    throw new TypeError("CAD library layer name is invalid.");
  }

  const templates: Record<CadLibraryKind, Array<{
    type: CadLibraryShape["type"];
    points: { x: number; y: number }[];
  }>> = {
    plate: [
      { type: "rect", points: [{ x: 380, y: 250 }, { x: 620, y: 370 }] },
      ...[{ x: 405, y: 275 }, { x: 595, y: 275 }, { x: 405, y: 345 }, { x: 595, y: 345 }]
        .map(point => ({ type: "circle" as const, points: [point, { x: point.x + 9, y: point.y }] }))
    ],
    flange: [
      { type: "circle", points: [{ x: 500, y: 310 }, { x: 580, y: 310 }] },
      { type: "circle", points: [{ x: 500, y: 310 }, { x: 525, y: 310 }] },
      ...[{ x: 500, y: 260 }, { x: 550, y: 310 }, { x: 500, y: 360 }, { x: 450, y: 310 }]
        .map(point => ({ type: "circle" as const, points: [point, { x: point.x + 7, y: point.y }] }))
    ],
    shaft: [
      { type: "rect", points: [{ x: 410, y: 295 }, { x: 590, y: 325 }] },
      { type: "line", points: [{ x: 390, y: 310 }, { x: 610, y: 310 }] },
      { type: "line", points: [{ x: 410, y: 285 }, { x: 410, y: 335 }] },
      { type: "line", points: [{ x: 590, y: 285 }, { x: 590, y: 335 }] }
    ]
  };

  const template = templates[kind];
  if (startingId + template.length - 1 > Number.MAX_SAFE_INTEGER) {
    throw new RangeError("CAD library shape IDs exceed the safe integer range.");
  }
  return template.map((shape, index) => ({
    ...shape,
    id: startingId + index,
    layer
  }));
}

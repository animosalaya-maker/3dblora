export type EngineeringPlacedPart = {
  code: string;
  name: string;
  quantity: number;
  shape: "box" | "cylinder" | "ring";
  dimensions: { width: number; height: number; depth: number };
  position?: { x: number; y: number; z: number };
};

export type PotentialPartIntersection = {
  firstCode: string;
  secondCode: string;
  overlapMm: { x: number; y: number; z: number };
};

type Bounds = { minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number };

function getConservativeBounds(part: EngineeringPlacedPart): Bounds | null {
  const { width, height, depth } = part.dimensions;
  const position = part.position ?? { x: 0, y: height / 2, z: 0 };
  if (
    ![width, height, depth, position.x, position.y, position.z].every(Number.isFinite) ||
    width <= 0 || height <= 0 || depth <= 0 ||
    width > 2000 || height > 2000 || depth > 2000 ||
    Math.abs(position.x) > 10000 || Math.abs(position.y) > 10000 || Math.abs(position.z) > 10000 ||
    !Number.isSafeInteger(part.quantity) || part.quantity <= 0 || part.quantity > 100000 ||
    (part.shape === "ring" && depth >= width)
  ) return null;

  // Cylinders and rings use their outer rectangular envelope. This deliberately
  // over-reports some possible intersections rather than claiming exact CAD solids.
  const halfWidth = width / 2;
  const halfHeight = height / 2;
  const halfDepth = depth / 2;
  return {
    minX: position.x - halfWidth,
    maxX: position.x + halfWidth,
    minY: position.y - halfHeight,
    maxY: position.y + halfHeight,
    minZ: position.z - halfDepth,
    maxZ: position.z + halfDepth
  };
}

/** Conservative axis-aligned bounding-box overlap warnings for custom components. */
export function findPotentialPartIntersections(
  parts: EngineeringPlacedPart[]
): PotentialPartIntersection[] {
  const placed = parts
    .map(part => ({ part, bounds: getConservativeBounds(part) }))
    .filter((entry): entry is { part: EngineeringPlacedPart; bounds: Bounds } => entry.bounds !== null);
  const intersections: PotentialPartIntersection[] = [];

  for (let i = 0; i < placed.length; i++) {
    for (let j = i + 1; j < placed.length; j++) {
      const a = placed[i].bounds;
      const b = placed[j].bounds;
      const overlapMm = {
        x: Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX),
        y: Math.min(a.maxY, b.maxY) - Math.max(a.minY, b.minY),
        z: Math.min(a.maxZ, b.maxZ) - Math.max(a.minZ, b.minZ)
      };
      if (overlapMm.x > 0 && overlapMm.y > 0 && overlapMm.z > 0) {
        intersections.push({
          firstCode: placed[i].part.code,
          secondCode: placed[j].part.code,
          overlapMm
        });
      }
    }
  }

  return intersections;
}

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
  firstInstance: number;
  secondInstance: number;
  overlapMm: { x: number; y: number; z: number };
};

type Bounds = { minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number };
type PlacedInstance = { part: EngineeringPlacedPart; instance: number; bounds: Bounds };

/**
 * Validate and expand only the same first eight instances shown by the 3D preview.
 * The full BOM quantity remains untouched; this is a bounded visual collision check.
 */
function getPreviewInstances(part: EngineeringPlacedPart): PlacedInstance[] {
  const { width, height, depth } = part.dimensions;
  const base = part.position ?? { x: 0, y: height / 2, z: 0 };
  if (
    ![width, height, depth, base.x, base.y, base.z].every(Number.isFinite) ||
    width <= 0 || height <= 0 || depth <= 0 ||
    width > 2000 || height > 2000 || depth > 2000 ||
    Math.abs(base.x) > 10000 || Math.abs(base.y) > 10000 || Math.abs(base.z) > 10000 ||
    !Number.isSafeInteger(part.quantity) || part.quantity <= 0 || part.quantity > 100000 ||
    (part.shape === "ring" && depth >= width)
  ) return [];

  const halfWidth = width / 2;
  const halfHeight = height / 2;
  const halfDepth = depth / 2;
  const count = Math.min(8, part.quantity);
  return Array.from({ length: count }, (_, index) => {
    const column = index % 4;
    const row = Math.floor(index / 4);
    const position = {
      x: base.x + column * (width + 10),
      y: base.y,
      z: base.z + row * (depth + 10)
    };
    return {
      part,
      instance: index + 1,
      bounds: {
        minX: position.x - halfWidth,
        maxX: position.x + halfWidth,
        minY: position.y - halfHeight,
        maxY: position.y + halfHeight,
        minZ: position.z - halfDepth,
        maxZ: position.z + halfDepth
      }
    };
  });
}

/**
 * Conservative axis-aligned bounding-box overlap warnings for visible custom-part
 * instances. Cylinders and rings use their outer rectangular envelope, so some
 * warnings can be conservative; this is not exact solid interference analysis.
 */
export function findPotentialPartIntersections(
  parts: EngineeringPlacedPart[]
): PotentialPartIntersection[] {
  const placed = parts.flatMap(getPreviewInstances);
  const intersections: PotentialPartIntersection[] = [];

  for (let i = 0; i < placed.length; i++) {
    for (let j = i + 1; j < placed.length; j++) {
      // Instances of the same component are included: manually positioned or
      // legacy data may still overlap despite the default preview spacing.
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
          firstInstance: placed[i].instance,
          secondInstance: placed[j].instance,
          overlapMm
        });
      }
    }
  }

  return intersections;
}

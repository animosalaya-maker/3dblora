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
 * Expand only explicitly positioned custom parts, matching the placement formula
 * used by the 3D preview. Legacy parts without a saved position use a separate
 * viewport auto-layout that depends on project dimensions, so they are skipped
 * rather than assigned a guessed location.
 */
function getPreviewInstances(part: EngineeringPlacedPart): PlacedInstance[] {
  const { width, height, depth } = part.dimensions;
  const position = part.position;
  if (
    !position ||
    ![width, height, depth, position.x, position.y, position.z].every(Number.isFinite) ||
    width <= 0 || height <= 0 || depth <= 0 ||
    width > 10000 || height > 10000 || depth > 10000 ||
    Math.abs(position.x) > 10000 || Math.abs(position.y) > 10000 || Math.abs(position.z) > 10000 ||
    !Number.isSafeInteger(part.quantity) || part.quantity <= 0 || part.quantity > 100000 ||
    (part.shape === "ring" && depth >= width)
  ) return [];

  // The preview's cylinder and ring use width as the outer diameter in both
  // horizontal axes. For a ring, depth is the inner diameter, not its Z extent.
  const halfX = width / 2;
  const halfY = part.shape === "ring"
    ? Math.max(height / 2, (width - depth) / 4)
    : height / 2;
  const ringDepthScale = part.shape === "ring" ? Math.max(0.2, Math.min(2, height / width)) : 1;
  const halfZ = (width / 2) * ringDepthScale;
  const count = Math.min(8, part.quantity);
  return Array.from({ length: count }, (_, index) => {
    const column = index % 4;
    const row = Math.floor(index / 4);
    const instancePosition = {
      x: position.x + column * (width + 10),
      y: position.y,
      z: position.z + row * (depth + 10)
    };
    return {
      part,
      instance: index + 1,
      bounds: {
        minX: instancePosition.x - halfX,
        maxX: instancePosition.x + halfX,
        minY: instancePosition.y - halfY,
        maxY: instancePosition.y + halfY,
        minZ: instancePosition.z - halfZ,
        maxZ: instancePosition.z + halfZ
      }
    };
  });
}

/**
 * Conservative axis-aligned bounding-box overlap warnings for visible custom-part
 * instances. Curved parts use their outer diameter envelope; this can produce
 * conservative warnings and is not exact solid interference analysis.
 */
export function findPotentialPartIntersections(
  parts: EngineeringPlacedPart[]
): PotentialPartIntersection[] {
  const placed = parts.flatMap(getPreviewInstances);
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
          firstInstance: placed[i].instance,
          secondInstance: placed[j].instance,
          overlapMm
        });
      }
    }
  }

  return intersections;
}

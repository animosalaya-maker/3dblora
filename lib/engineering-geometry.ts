export type EngineeringPlacedPart = {
  code: string;
  name: string;
  quantity: number;
  shape: "box" | "cylinder" | "ring";
  dimensions: { width: number; height: number; depth: number };
  position?: { x: number; y: number; z: number };
  /** Degrees, applied like Three.js Euler "XYZ" (matrix Rx·Ry·Rz). */
  rotation?: { x: number; y: number; z: number };
};

/** Half extents of the axis-aligned box that encloses a rotated box with the given half extents. */
export function rotatedHalfExtents(
  half: { x: number; y: number; z: number },
  rotation?: { x: number; y: number; z: number }
): { x: number; y: number; z: number } {
  if (!rotation || (!rotation.x && !rotation.y && !rotation.z)) return half;
  const [a, b, c] = [rotation.x, rotation.y, rotation.z].map(value => value * Math.PI / 180);
  const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), cc = Math.cos(c), sc = Math.sin(c);
  const m = [
    [cb * cc, -cb * sc, sb],
    [ca * sc + sa * sb * cc, ca * cc - sa * sb * sc, -sa * cb],
    [sa * sc - ca * sb * cc, sa * cc + ca * sb * sc, ca * cb]
  ];
  const extent = (row: number[]) => Math.abs(row[0]) * half.x + Math.abs(row[1]) * half.y + Math.abs(row[2]) * half.z;
  return { x: extent(m[0]), y: extent(m[1]), z: extent(m[2]) };
}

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

  // Match the corrected Three.js preview geometry: cylinders use width/depth on X/Z;
  // rings use the outer diameter on both radial axes and axial thickness on Y.
  const half = rotatedHalfExtents(
    { x: width / 2, y: height / 2, z: part.shape === "ring" ? width / 2 : depth / 2 },
    part.rotation
  );
  const halfX = half.x;
  const halfY = half.y;
  const halfZ = half.z;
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

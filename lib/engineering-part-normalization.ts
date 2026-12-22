import type { EngineeringProjectModel } from "./engineering";

/** Normalize persisted custom parts without inventing assembly coordinates for legacy records. */
export function normalizeEngineeringCustomParts(value: unknown): EngineeringProjectModel["customParts"] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is Record<string, unknown> => typeof item === "object" && item !== null && !Array.isArray(item))
    .slice(0, 100)
    .map((item, index) => {
      const rawDimensions = typeof item.dimensions === "object" && item.dimensions !== null && !Array.isArray(item.dimensions)
        ? item.dimensions as Record<string, unknown>
        : {};
      const dimension = (key: "width" | "height" | "depth", fallback: number) => {
        const candidate = rawDimensions[key];
        return typeof candidate === "number" && Number.isFinite(candidate) && candidate > 0 && candidate <= 10000
          ? candidate
          : fallback;
      };
      const coordinate = (candidate: unknown) =>
        typeof candidate === "number" && Number.isFinite(candidate)
          ? Math.max(-10000, Math.min(10000, candidate))
          : 0;
      const width = dimension("width", 40);
      const height = dimension("height", 40);
      let depth = dimension("depth", 40);
      const shape = item.shape === "cylinder" || item.shape === "ring" ? item.shape : "box";
      if (shape === "ring" && depth >= width) depth = Math.max(1, width * 0.6);

      const rawPosition = typeof item.position === "object" && item.position !== null && !Array.isArray(item.position)
        ? item.position as Record<string, unknown>
        : null;
      const position = rawPosition
        ? { x: coordinate(rawPosition.x), y: coordinate(rawPosition.y), z: coordinate(rawPosition.z) }
        : undefined;

      const rawRotation = typeof item.rotation === "object" && item.rotation !== null && !Array.isArray(item.rotation)
        ? item.rotation as Record<string, unknown>
        : null;
      // Rotation is stored in degrees, normalised into (-360, 360).
      const angle = (candidate: unknown) =>
        typeof candidate === "number" && Number.isFinite(candidate) ? (candidate % 360 === 0 ? 0 : candidate % 360) : 0;
      const rotation = rawRotation ? { x: angle(rawRotation.x), y: angle(rawRotation.y), z: angle(rawRotation.z) } : undefined;
      const hasRotation = rotation !== undefined && (rotation.x !== 0 || rotation.y !== 0 || rotation.z !== 0);
      const color = typeof item.color === "string" && /^#[0-9a-fA-F]{6}$/.test(item.color) ? item.color.toLowerCase() : undefined;
      const material = typeof item.material === "string" && item.material.trim() ? item.material.trim().slice(0, 80) : undefined;

      return {
        code: typeof item.code === "string" && /^[A-Z0-9_-]{2,24}$/.test(item.code)
          ? item.code
          : "USER-" + String(index + 1).padStart(3, "0"),
        name: typeof item.name === "string" && item.name.trim() ? item.name.slice(0, 100) : "مكوّن مخصص",
        quantity: typeof item.quantity === "number" && Number.isInteger(item.quantity)
          ? Math.max(0, Math.min(100000, item.quantity))
          : 1,
        shape,
        dimensions: { width, height, depth },
        ...(position ? { position } : {}),
        ...(hasRotation ? { rotation } : {}),
        ...(color ? { color } : {}),
        ...(material ? { material } : {}),
        ...(item.locked === true ? { locked: true } : {}),
        specification: typeof item.specification === "string" ? item.specification.slice(0, 300) : ""
      };
    });
}

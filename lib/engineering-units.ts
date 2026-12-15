import type { EngineeringProjectModel } from "./engineering";

export type EngineeringLengthUnit = "mm" | "inch";

const MM_PER_INCH = 25.4;

// Only parameters representing lengths are converted. Counts, angles, power,
// volume, capacity, material density and prices retain their original values.
const LENGTH_PARAMETERS = [
  "wheelDiameter",
  "seatWidth",
  "casterDiameter",
  "boardThickness",
  "shaftDiameter",
  "flangeDiameter",
  "platformTravel",
  "hydraulicStroke",
  "wheelbase",
  "frameTube",
  "wallThickness",
  "turntableDiameter"
] as const;

function assertFiniteLength(value: number, label: string): void {
  if (!Number.isFinite(value)) throw new RangeError(label + " must be a finite number.");
}

/** Convert every dimensional field in an engineering model without mutating its source. */
export function convertEngineeringModelUnits(
  model: EngineeringProjectModel,
  targetUnit: EngineeringLengthUnit
): EngineeringProjectModel {
  if (targetUnit !== "mm" && targetUnit !== "inch") {
    throw new RangeError("Target unit must be mm or inch.");
  }
  if (model.units !== "mm" && model.units !== "inch") {
    throw new RangeError("Source model unit must be mm or inch.");
  }
  if (model.units === targetUnit) return structuredClone(model);

  const factor = model.units === "inch" ? MM_PER_INCH : 1 / MM_PER_INCH;
  const scale = (value: number, label: string) => {
    assertFiniteLength(value, label);
    const converted = Number((value * factor).toFixed(9));
    if (!Number.isFinite(converted) || Math.abs(converted) > 10000) {
      throw new RangeError(label + " exceeds the supported 10000 " + targetUnit + " model limit after conversion.");
    }
    return converted;
  };

  const scaleCoordinate = (value: number, label: string) => {
    assertFiniteLength(value, label);
    const converted = Number((value * factor).toFixed(9));
    if (!Number.isFinite(converted) || Math.abs(converted) > 10000000) {
      throw new RangeError(label + " exceeds the supported CAD coordinate limit after conversion.");
    }
    return converted;
  };

  const dimensions = {
    width: scale(model.dimensions.width, "Model width"),
    height: scale(model.dimensions.height, "Model height"),
    depth: scale(model.dimensions.depth, "Model depth")
  };

  const parameters = { ...model.parameters };
  for (const key of LENGTH_PARAMETERS) {
    const value = parameters[key];
    if (value !== undefined) parameters[key] = scale(value, "Parameter " + key);
  }

  const customParts = model.customParts.map((part) => ({
    ...part,
    dimensions: {
      width: scale(part.dimensions.width, "Part " + part.code + " width"),
      height: scale(part.dimensions.height, "Part " + part.code + " height"),
      depth: scale(part.dimensions.depth, "Part " + part.code + " depth")
    },
    ...(part.position ? {
      position: {
        x: scale(part.position.x, "Part " + part.code + " X position"),
        y: scale(part.position.y, "Part " + part.code + " Y position"),
        z: scale(part.position.z, "Part " + part.code + " Z position")
      }
    } : {})
  }));

  const cadDrawing = model.cadDrawing ? {
    ...model.cadDrawing,
    shapes: model.cadDrawing.shapes.map(shape => ({
      ...shape,
      points: shape.points.map(point => ({
        x: scaleCoordinate(point.x, "CAD X coordinate"),
        y: scaleCoordinate(point.y, "CAD Y coordinate")
      }))
    }))
  } : undefined;

  const converted: EngineeringProjectModel = {
    ...model,
    units: targetUnit,
    dimensions,
    parameters,
    customParts,
    ...(cadDrawing ? { cadDrawing } : {})
  };

  return converted;
}

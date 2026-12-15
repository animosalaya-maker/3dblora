import test from "node:test";
import assert from "node:assert/strict";
import { convertEngineeringModelUnits } from "../lib/engineering-units";
import type { EngineeringProjectModel } from "../lib/engineering";

const model: EngineeringProjectModel = {
  schemaVersion: 1,
  domain: "engineering",
  kind: "mechanical",
  units: "inch",
  dimensions: { width: 10, height: 20, depth: 5 },
  parameters: { shaftDiameter: 1, flangeDiameter: 4, boltHoleCount: 4 },
  customParts: [{
    code: "PLATE-01",
    name: "Plate",
    quantity: 2,
    shape: "box",
    dimensions: { width: 4, height: 0.5, depth: 2 },
    position: { x: 1, y: 2, z: -1 },
    specification: "Test"
  }],
  cadDrawing: {
    layers: ["0"],
    shapes: [{ id: 1, type: "line", layer: "0", points: [{ x: 0, y: 0 }, { x: 4, y: 2 }] }]
  },
  notes: "Keep unchanged"
};

test("inch to mm conversion scales all model, parameter, part and drawing lengths", () => {
  const converted = convertEngineeringModelUnits(model, "mm");
  assert.equal(converted.units, "mm");
  assert.deepEqual(converted.dimensions, { width: 254, height: 508, depth: 127 });
  assert.equal(converted.parameters.shaftDiameter, 25.4);
  assert.equal(converted.parameters.flangeDiameter, 101.6);
  assert.equal(converted.parameters.boltHoleCount, 4);
  assert.deepEqual(converted.customParts[0].dimensions, { width: 101.6, height: 12.7, depth: 50.8 });
  assert.deepEqual(converted.customParts[0].position, { x: 25.4, y: 50.8, z: -25.4 });
  assert.deepEqual(converted.cadDrawing?.shapes[0].points[1], { x: 101.6, y: 50.8 });
  assert.equal(converted.notes, model.notes);
  assert.equal(model.units, "inch");
  assert.equal(model.dimensions.width, 10);
});

test("mm to inch conversion round-trips without accumulating mutation", () => {
  const mm = convertEngineeringModelUnits(model, "mm");
  const inches = convertEngineeringModelUnits(mm, "inch");
  assert.ok(Math.abs(inches.dimensions.width - 10) < 1e-12);
  assert.ok(Math.abs(inches.customParts[0].dimensions.height - 0.5) < 1e-12);
  assert.ok(Math.abs(inches.cadDrawing!.shapes[0].points[1].x - 4) < 1e-12);
});

test("same-unit conversion returns an independent copy", () => {
  const mm = convertEngineeringModelUnits(model, "inch");
  assert.notEqual(mm, model);
  assert.notEqual(mm.customParts, model.customParts);
  assert.equal(mm.dimensions.width, model.dimensions.width);
});

test("conversion rejects dimensions that exceed model limits after scaling", () => {
  const tooLarge = { ...model, dimensions: { width: 500, height: 20, depth: 5 } };
  assert.throws(() => convertEngineeringModelUnits(tooLarge, "mm"), /supported 10000 mm model limit/);
});


test("unit conversion covers every declared length parameter and preserves non-length values", () => {
  const complete: EngineeringProjectModel = {
    ...model,
    parameters: {
      wheelDiameter: 1,
      seatWidth: 2,
      casterDiameter: 3,
      boardThickness: 4,
      shaftDiameter: 5,
      flangeDiameter: 6,
      platformTravel: 7,
      hydraulicStroke: 8,
      wheelbase: 9,
      frameTube: 10,
      wallThickness: 11,
      turntableDiameter: 12,
      boltHoleCount: 4,
      pcbLayers: 6,
      connectorCount: 8,
      loadCapacity: 120,
      motorPower: 750,
      cupVolume: 350,
      passengerCapacity: 40,
      waterTankCapacity: 120,
      heaterPower: 2000,
      heaterLevels: 3,
      microwavePower: 900,
      microwaveCapacity: 25
    }
  };

  const converted = convertEngineeringModelUnits(complete, "mm");
  const expectedLengths = {
    wheelDiameter: 25.4,
    seatWidth: 50.8,
    casterDiameter: 76.2,
    boardThickness: 101.6,
    shaftDiameter: 127,
    flangeDiameter: 152.4,
    platformTravel: 177.8,
    hydraulicStroke: 203.2,
    wheelbase: 228.6,
    frameTube: 254,
    wallThickness: 279.4,
    turntableDiameter: 304.8
  } as const;
  for (const key of Object.keys(expectedLengths) as (keyof typeof expectedLengths)[]) {
    assert.ok(Math.abs((converted.parameters[key] ?? 0) - expectedLengths[key]) < 1e-12, key + " must be converted");
  }

  for (const key of [
    "boltHoleCount", "pcbLayers", "connectorCount", "loadCapacity", "motorPower",
    "cupVolume", "passengerCapacity", "waterTankCapacity", "heaterPower",
    "heaterLevels", "microwavePower", "microwaveCapacity"
  ] as const) {
    assert.equal(converted.parameters[key], complete.parameters[key], key + " must remain unchanged");
  }
});


test("inch conversion rounds exported dimensions and CAD positions to stable decimal precision", () => {
  const positioned: EngineeringProjectModel = {
    ...model,
    customParts: [{
      ...model.customParts[0],
      position: { x: 1, y: 2, z: 3 }
    }]
  };
  const converted = convertEngineeringModelUnits(positioned, "mm");
  assert.equal(converted.customParts[0].position?.x, 25.4);
  assert.equal(converted.customParts[0].position?.y, 50.8);
  assert.equal(converted.customParts[0].position?.z, 76.2);
});

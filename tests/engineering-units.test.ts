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

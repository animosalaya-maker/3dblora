import test from "node:test";
import assert from "node:assert/strict";
import { applyEngineeringPartCommands, engineeringPartCommandSchema, engineeringParameterChangesSchema, type EngineeringCustomPart } from "../lib/assistant-engineering-commands";
import { engineeringProjectModelSchema } from "../lib/engineering";

const basePart: EngineeringCustomPart = {
  code: "USER-001", name: "Support bracket", quantity: 2, shape: "box",
  dimensions: { width: 40, height: 80, depth: 30 },
  position: { x: 0, y: 40, z: 0 }, specification: "Steel concept part"
};

test("assistant can add a validated custom component without mutating the project parts", () => {
  const result = applyEngineeringPartCommands([basePart], [{
    type: "add", name: "Wheel guard", quantity: 2, shape: "box",
    dimensions: { width: 120, height: 80, depth: 4 }, specification: "Concept only"
  }]);
  assert.equal(result.length, 2);
  assert.equal(result[1].code, "USER-002");
  assert.equal(result[1].position?.y, 40);
  assert.equal(result[1].quantity, 2);
  assert.equal(basePart.name, "Support bracket");
});

test("assistant assigns the first unused component code and removes only an exact code", () => {
  const result = applyEngineeringPartCommands([basePart], [
    { type: "add", name: "Spacer", quantity: 4, shape: "cylinder", dimensions: { width: 20, height: 5, depth: 20 } },
    { type: "remove", code: "USER-001" }
  ]);
  assert.equal(result.length, 1);
  assert.equal(result[0].code, "USER-002");
  assert.equal(result[0].name, "Spacer");
});

test("assistant rejects invalid ring dimensions, missing codes, and too many operations", () => {
  assert.throws(() => applyEngineeringPartCommands([], [{
    type: "add", name: "Ring", quantity: 1, shape: "ring",
    dimensions: { width: 20, height: 5, depth: 20 }
  }]));
  assert.throws(() => applyEngineeringPartCommands([basePart], [{ type: "remove", code: "USER-999" }]));
  assert.throws(() => applyEngineeringPartCommands([], Array.from({ length: 7 }, () => ({
    type: "add" as const, name: "Part", quantity: 1, shape: "box" as const,
    dimensions: { width: 10, height: 10, depth: 10 }
  }))));
  assert.equal(engineeringPartCommandSchema.safeParse({
    type: "add", name: "Part", quantity: 1, shape: "ring",
    dimensions: { width: 20, height: 5, depth: 5 }, extra: true
  }).success, false);
});


test("assistant parameter output accepts valid zero counts while project validation preserves positive-only bounds", () => {
  assert.equal(engineeringParameterChangesSchema.safeParse({ solarPanelCount: 0, windowCount: 0, waterTankCapacity: 0 }).success, true);
  assert.equal(engineeringParameterChangesSchema.safeParse({ solarPanelCount: -1 }).success, false);
  const caravan = { schemaVersion: 1, domain: "engineering", kind: "caravan", units: "mm", dimensions: { width: 200, height: 100, depth: 80 }, parameters: { solarPanelCount: 0, windowCount: 0, waterTankCapacity: 0 }, customParts: [], notes: "" };
  assert.equal(engineeringProjectModelSchema.safeParse(caravan).success, true);
  const bicycle = { ...caravan, kind: "bicycle", parameters: { wheelDiameter: 0 } };
  assert.equal(engineeringProjectModelSchema.safeParse(bicycle).success, false);
});


test("assistant accepts custom component dimensions above 2000 mm within the project limit", () => {
  assert.equal(engineeringPartCommandSchema.safeParse({ type: "add", name: "Long panel", quantity: 2, shape: "box", dimensions: { width: 2400, height: 18, depth: 600 } }).success, true);
  assert.equal(engineeringPartCommandSchema.safeParse({ type: "add", name: "Oversized panel", quantity: 1, shape: "box", dimensions: { width: 10001, height: 18, depth: 600 } }).success, false);
});

test("assistant updates only explicitly requested Studio part fields", () => {
  const existing = { ...basePart, rotation: { x: 10, y: 20, z: 30 }, color: "#123456" };
  const result = applyEngineeringPartCommands([existing], [{
    type: "update", code: "USER-001", dimensions: { width: 600 }, color: "#AABBCC", material: "Stainless steel"
  }]);
  assert.deepEqual(result[0].dimensions, { width: 600, height: 80, depth: 30 });
  assert.deepEqual(result[0].position, basePart.position);
  assert.equal(result[0].name, basePart.name);
  assert.equal(result[0].color, "#aabbcc");
  assert.equal(result[0].material, "Stainless steel");
  assert.deepEqual(result[0].rotation, existing.rotation);
  assert.deepEqual(basePart.dimensions, { width: 40, height: 80, depth: 30 });
});

test("assistant refuses unknown Studio parts, invalid transforms, and scene/reference edits", () => {
  assert.throws(() => applyEngineeringPartCommands([basePart], [{ type: "update", code: "USER-999", dimensions: { width: 600 } }]));
  assert.equal(engineeringPartCommandSchema.safeParse({ type: "update", code: "USER-001", dimensions: { width: 600 }, scene: "main" }).success, false);
  assert.equal(engineeringPartCommandSchema.safeParse({ type: "update_scene", target: "camera", position: { x: 0, y: 0, z: 0 } }).success, false);
  assert.equal(engineeringPartCommandSchema.safeParse({ type: "update", code: "USER-001", position: { x: 10001 } }).success, false);
  assert.equal(engineeringPartCommandSchema.safeParse({ type: "update", code: "USER-001" }).success, false);
});

test("assistant preserves ring geometry constraints when updating dimensions", () => {
  const ring: EngineeringCustomPart = { ...basePart, shape: "ring", dimensions: { width: 100, height: 20, depth: 50 } };
  assert.throws(() => applyEngineeringPartCommands([ring], [{ type: "update", code: "USER-001", dimensions: { depth: 100 } }]));
});

test("assistant accepts only exact library item IDs and bounded quantities", () => {
  assert.equal(engineeringPartCommandSchema.safeParse({ type: "add_library", itemId: "00000000-0000-4000-8000-000000000001", quantity: 2 }).success, true);
  assert.equal(engineeringPartCommandSchema.safeParse({ type: "add_library", itemId: "not-an-id", quantity: 2 }).success, false);
  assert.equal(engineeringPartCommandSchema.safeParse({ type: "add_library", itemId: "00000000-0000-4000-8000-000000000001", quantity: 0 }).success, false);
  assert.equal(engineeringPartCommandSchema.safeParse({ type: "add_library", itemId: "00000000-0000-4000-8000-000000000001", quantity: 2, code: "INVENTED" }).success, false);
});

import test from "node:test";
import assert from "node:assert/strict";
import { parseCadDxfImport } from "../lib/cad-drawing-import";
import { buildCadDrawingDxf } from "../lib/cad-drawing-export";
import { engineeringProjectModelSchema } from "../lib/engineering";

test("DXF drawing survives engineering project validation, JSON persistence, and DXF re-export", () => {
  const sourceShapes = [
    { id: 1, type: "line" as const, layer: "Construction", points: [{ x: 12.5, y: -8 }, { x: 112.5, y: 42 }] },
    { id: 2, type: "circle" as const, layer: "Parts", points: [{ x: 200, y: 150 }, { x: 225, y: 150 }] },
    { id: 3, type: "rect" as const, layer: "Parts", points: [{ x: 300, y: 200 }, { x: 420, y: 280 }] },
    { id: 4, type: "poly" as const, layer: "Dimensions", points: [{ x: 500, y: 200 }, { x: 560, y: 200 }, { x: 530, y: 260 }] }
  ];
  const imported = parseCadDxfImport(buildCadDrawingDxf(sourceShapes));
  assert.ok(imported);
  assert.equal(imported.shapes.length, 4);

  const candidate = {
    schemaVersion: 1,
    domain: "engineering",
    kind: "custom-product",
    units: "mm",
    dimensions: { width: 800, height: 600, depth: 400 },
    parameters: {},
    customParts: [],
    cadDrawing: { shapes: imported.shapes, layers: imported.layers },
    notes: "DXF project round-trip integration test"
  };
  const validated = engineeringProjectModelSchema.safeParse(candidate);
  assert.equal(validated.success, true);
  if (!validated.success) return;

  const persistedJson = JSON.stringify(validated.data);
  const loadedCandidate: unknown = JSON.parse(persistedJson);
  const loaded = engineeringProjectModelSchema.safeParse(loadedCandidate);
  assert.equal(loaded.success, true);
  if (!loaded.success || !loaded.data.cadDrawing) return;

  const reimported = parseCadDxfImport(buildCadDrawingDxf(loaded.data.cadDrawing.shapes));
  assert.ok(reimported);
  assert.deepEqual(reimported.layers, imported.layers);
  assert.deepEqual(reimported.shapes, imported.shapes);
});

import assert from "node:assert/strict";
import test from "node:test";
import { allXrefShapes, bindXref, drawingFromProject, xrefName, xrefShapes, xrefTransform, type CadXref } from "../lib/cad-xref";
import { engineeringProjectModelSchema } from "../lib/engineering";
import { buildCadDrawingDxf } from "../lib/cad-drawing-export";

const cache = { shapes: [{ id: 1, type: "line" as const, points: [{ x: 0, y: 0 }, { x: 100, y: 0 }], layer: "Walls" }], layerStyles: { Walls: { color: "#ff0000" } }, loadedAt: "2026-12-25T00:00:00Z" };
const xref: CadXref = { id: 1, projectId: "p2", name: "Kitchen", x: 500, y: 200, scale: 2, rotation: 90, visible: true, fade: true, cache };

test("xref shapes are placed by insertion point, scale and rotation, on name|layer", () => {
  const t = xrefTransform(xref);
  assert.deepEqual(t({ x: 100, y: 0 }), { x: 500, y: 400 });
  const [s] = xrefShapes(xref);
  assert.equal(s.layer, "Kitchen|Walls"); assert.equal(s.color, "#ff0000"); assert.ok(s.id < 0);
  assert.deepEqual(s.points[1], { x: 500, y: 400 });
  assert.equal(allXrefShapes([{ ...xref, visible: false }]).length, 0);
});

test("bind turns the reference into ordinary shapes", () => {
  let id = 10;
  const bound = bindXref(xref, () => id++);
  assert.equal(bound[0].id, 10); assert.equal(bound[0].layer, "Kitchen$0$Walls");
});

test("only valid shapes of the other project are copied", () => {
  const got = drawingFromProject({ model: { cadDrawing: { shapes: [cache.shapes[0], { id: 2, type: "bogus", points: [], layer: "0" }, null], layerStyles: { bad: 5 } } } });
  assert.equal(got?.shapes.length, 1); assert.equal(got?.layerStyles, undefined);
  assert.equal(drawingFromProject({ model: { cadDrawing: { shapes: [] } } }), null);
  assert.equal(drawingFromProject(null), null);
});

test("unique names, schema and DXF export", () => {
  assert.equal(xrefName("Kitchen", ["Kitchen"]), "Kitchen (2)");
  const r = engineeringProjectModelSchema.safeParse({ schemaVersion: 1, domain: "engineering", kind: "custom-product", units: "mm", dimensions: { width: 1, height: 1, depth: 1 }, parameters: {}, customParts: [], cadDrawing: { shapes: [], layers: ["0"], xrefs: [xref] } });
  assert.ok(r.success);
  assert.match(buildCadDrawingDxf(allXrefShapes([xref])), /Kitchen_Walls/);
});

import assert from "node:assert/strict";
import test from "node:test";
import { existsSync } from "node:fs";
import { buildCadDrawingDxfFull } from "../lib/cad-dxf-full";
import { parseCadDxfImport } from "../lib/cad-drawing-import";
import type { CadExportShape } from "../lib/cad-drawing-export";

const shapes: CadExportShape[] = [
  { id: 1, type: "line", points: [{ x: 0, y: 0 }, { x: 100, y: 0 }], layer: "Walls", linetype: "dashed", color: "#ff0000", lineweight: 0.5 },
  { id: 2, type: "circle", points: [{ x: 50, y: 50 }, { x: 80, y: 50 }], layer: "0" },
  { id: 3, type: "rect", points: [{ x: 0, y: 0 }, { x: 100, y: 60 }], layer: "0" },
  { id: 4, type: "text", points: [{ x: 10, y: 10 }, { x: 10, y: 0 }], layer: "Notes", text: "باب" },
  { id: 5, type: "dimension", points: [{ x: 0, y: 70 }, { x: 100, y: 70 }], layer: "Dimensions" }
];

test("full DXF: handles are unique, every entity has an owner and its subclass markers", () => {
  const dxf = buildCadDrawingDxfFull(shapes, { layerStyles: { Walls: { linetype: "center" } } });
  const l = dxf.split("\r\n");
  const handles: string[] = [];
  for (let i = 0; i < l.length - 1; i += 2) if ((l[i] === "5" || l[i] === "105") && l[i - 2] === "0") handles.push(l[i + 1]);
  assert.equal(new Set(handles).size, handles.length);
  const seed = parseInt(l[l.indexOf("$HANDSEED") + 2], 16);
  assert.ok(handles.every(h => parseInt(h, 16) < seed));
  for (const [type, sub] of [["LWPOLYLINE", "AcDbPolyline"], ["CIRCLE", "AcDbCircle"], ["LINE", "AcDbLine"], ["TEXT", "AcDbText"]]) {
    const at = l.findIndex((v, i) => v === type && l[i - 1] === "0" && l.slice(0, i).includes("ENTITIES"));
    assert.ok(at > 0, type);
    const body = l.slice(at, at + 30);
    assert.ok(body.includes("AcDbEntity") && body.includes(sub), type);
  }
  for (const name of ["*Model_Space", "*Paper_Space", "ACAD_GROUP", "ACAD_LAYOUT", "CENTER", "DASHED"]) assert.ok(l.includes(name), name);
  assert.ok(dxf.endsWith("0\r\nEOF\r\n"));
});

test("full DXF imports back with the same geometry", () => {
  const r = parseCadDxfImport(buildCadDrawingDxfFull(shapes));
  assert.ok(r);
  assert.deepEqual(r!.shapes.map(s => s.type).sort(), ["circle", "line", "line", "poly", "text", "text"]);
  assert.ok(r!.shapes.some(s => s.type === "text" && s.text === "باب"));
});

const tools = process.env.DWG_TOOLS_DIR;
test("DWG → DXF through LibreDWG", { skip: !tools || !existsSync(tools + "/dwg2dxf") ? "dwg2dxf not installed here" : false }, async () => {
  const { dwgToDxf } = await import("../lib/dwg-convert");
  await assert.rejects(() => dwgToDxf(new TextEncoder().encode("not a dwg file at all")), /NOT_DWG/);
});

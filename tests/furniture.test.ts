import test from "node:test";
import assert from "node:assert/strict";
import { defaultCabinet } from "../lib/furniture";
import { buildCabinetCutList, cutListCsv } from "../lib/cutlist";
import { buildCabinetDxf } from "../lib/dxf";
import { applyCadCommand, cadCommandSchema } from "../lib/cad-commands";

test("default cabinet dimensions stay within engineering limits", () => {
  assert.equal(defaultCabinet.width, 2400);
  assert.equal(cadCommandSchema.safeParse({ type: "set_dimensions", width: 2400 }).success, true);
});

test("cut list creates expected core panels and shelf quantity", () => {
  const parts = buildCabinetCutList(defaultCabinet);
  assert.equal(parts.find((part) => part.part === "Side panel")?.quantity, 2);
  assert.equal(parts.find((part) => part.part === "Door")?.quantity, 4);
  assert.equal(parts.find((part) => part.part === "Shelf")?.quantity, 3);
});

test("cut list rejects unsafe or out-of-range dimensions", () => {
  assert.throws(() => buildCabinetCutList({ ...defaultCabinet, width: 100 }));
  assert.throws(() => buildCabinetCutList({ ...defaultCabinet, doors: 0 }));
});

test("CSV export includes UTF-8 BOM and quoted headings", () => {
  const csv = cutListCsv(buildCabinetCutList(defaultCabinet));
  assert.ok(csv.startsWith("\uFEFF"));
  assert.ok(csv.includes('"Length (mm)"'));
});

test("DXF export declares millimeter units and all required layers", () => {
  const dxf = buildCabinetDxf(defaultCabinet);
  assert.ok(dxf.includes("$INSUNITS"));
  assert.ok(dxf.includes("OUTLINE"));
  assert.ok(dxf.includes("ANNOTATION"));
  assert.ok(dxf.endsWith("0\r\nEOF\r\n"));
});

test("CAD commands return validated immutable model updates", () => {
  const updated = applyCadCommand(defaultCabinet, { type: "set_dimensions", width: 2600 });
  assert.equal(updated.width, 2600);
  assert.equal(defaultCabinet.width, 2400);
  assert.throws(() => applyCadCommand(defaultCabinet, { type: "set_dimensions" }));
});

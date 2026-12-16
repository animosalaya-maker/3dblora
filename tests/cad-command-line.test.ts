import { test } from "node:test";
import assert from "node:assert/strict";
import { parseCadCommand, pointTowards } from "../lib/cad-command-line";

test("tool and action commands are case-insensitive", () => {
  assert.deepEqual(parseCadCommand("l", null), { kind: "tool", tool: "line" });
  assert.deepEqual(parseCadCommand("REC", null), { kind: "tool", tool: "rect" });
  assert.deepEqual(parseCadCommand("Tr", null), { kind: "tool", tool: "trim" });
  assert.deepEqual(parseCadCommand("mi", null), { kind: "action", name: "mirror" });
  assert.deepEqual(parseCadCommand("co", null), { kind: "action", name: "duplicate" });
  assert.deepEqual(parseCadCommand("u", null), { kind: "action", name: "undo" });
  assert.deepEqual(parseCadCommand("", null), { kind: "action", name: "finish" });
  assert.deepEqual(parseCadCommand("ro -45", null), { kind: "rotate", degrees: -45 });
});

test("absolute and relative cartesian points", () => {
  assert.deepEqual(parseCadCommand("100,50", null), { kind: "point", point: { x: 100, y: 50 } });
  assert.deepEqual(parseCadCommand(" -10.5 , 2 ", null), { kind: "point", point: { x: -10.5, y: 2 } });
  assert.deepEqual(parseCadCommand("@200,0", { x: 100, y: 50 }), { kind: "point", point: { x: 300, y: 50 } });
  assert.equal(parseCadCommand("@200,0", null).kind, "error");
});

test("polar input: 0° is right and 90° is up on screen (negative Y)", () => {
  assert.deepEqual(parseCadCommand("@500<0", { x: 0, y: 0 }), { kind: "point", point: { x: 500, y: 0 } });
  assert.deepEqual(parseCadCommand("@500<90", { x: 0, y: 0 }), { kind: "point", point: { x: 0, y: -500 } });
  assert.deepEqual(parseCadCommand("@100<180", { x: 50, y: 50 }), { kind: "point", point: { x: -50, y: 50 } });
  assert.deepEqual(parseCadCommand("100<270", null), { kind: "point", point: { x: 0, y: 100 } });
});

test("bare numbers and Arabic digits", () => {
  assert.deepEqual(parseCadCommand("25.5", null), { kind: "number", value: 25.5 });
  assert.deepEqual(parseCadCommand("١٠٠،٥٠", null), { kind: "point", point: { x: 100, y: 50 } });
});

test("invalid input and coordinates beyond the limit are rejected", () => {
  assert.equal(parseCadCommand("hello", null).kind, "error");
  assert.equal(parseCadCommand("20000000,0", null).kind, "error");
  assert.equal(parseCadCommand("@1,2,3", { x: 0, y: 0 }).kind, "error");
});

test("direct distance entry follows the cursor direction", () => {
  assert.deepEqual(pointTowards({ x: 0, y: 0 }, { x: 30, y: 40 }, 100), { x: 60, y: 80 });
  assert.equal(pointTowards({ x: 0, y: 0 }, { x: 0, y: 0 }, 100), null);
  assert.equal(pointTowards({ x: 0, y: 0 }, { x: 1, y: 0 }, -5), null);
});

import { engineeringProjectModelSchema } from "../lib/engineering";

test("engineering model accepts layer colours and locks, and rejects bad colours", () => {
  const base = {
    schemaVersion: 1, domain: "engineering", kind: "wheelchair", units: "mm",
    dimensions: { width: 650, height: 950, depth: 1050 }, customParts: [], notes: "",
    cadDrawing: { shapes: [], layers: ["0", "Construction"], layerStyles: { "0": { color: "#ff8800" }, Construction: { locked: true } } }
  };
  assert.equal(engineeringProjectModelSchema.safeParse(base).success, true);
  const withoutStyles = { ...base, cadDrawing: { shapes: [], layers: ["0"] } };
  assert.equal(engineeringProjectModelSchema.safeParse(withoutStyles).success, true, "older drawings without layerStyles stay valid");
  const badColour = { ...base, cadDrawing: { ...base.cadDrawing, layerStyles: { "0": { color: "red" } } } };
  assert.equal(engineeringProjectModelSchema.safeParse(badColour).success, false);
  const extraKey = { ...base, cadDrawing: { ...base.cadDrawing, layerStyles: { "0": { color: "#ffffff", script: "x" } } } };
  assert.equal(engineeringProjectModelSchema.safeParse(extraKey).success, false);
});

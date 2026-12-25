import assert from "node:assert/strict";
import test from "node:test";
import { findCadOsnap, quickSelect, regularPolygon } from "../lib/cad-osnap";

const L = (id: number, a: [number, number], b: [number, number], layer = "0") => ({ id, type: "line", points: [{ x: a[0], y: a[1] }, { x: b[0], y: b[1] }], layer });
const C = (id: number, c: [number, number], r: number) => ({ id, type: "circle", points: [{ x: c[0], y: c[1] }, { x: c[0] + r, y: c[1] }], layer: "0" });
const near = (p: { x: number; y: number } | undefined, x: number, y: number) => p && Math.abs(p.x - x) < 1e-6 && Math.abs(p.y - y) < 1e-6;

test("endpoint, midpoint, center and quadrant", () => {
  const shapes = [L(1, [0, 0], [100, 0]), C(2, [300, 0], 50)];
  assert.equal(findCadOsnap(shapes, { x: 2, y: 1 }, 5)?.kind, "endpoint");
  assert.equal(findCadOsnap(shapes, { x: 51, y: 2 }, 5)?.kind, "midpoint");
  assert.equal(findCadOsnap(shapes, { x: 301, y: 1 }, 5)?.kind, "center");
  const q = findCadOsnap(shapes, { x: 300, y: -48 }, 5);
  assert.equal(q?.kind, "quadrant"); assert.ok(near(q?.point, 300, -50));
});

test("intersection of lines, line/circle and circles", () => {
  const x = findCadOsnap([L(1, [0, 0], [200, 200]), L(2, [0, 100], [150, -50])], { x: 52, y: 49 }, 6);
  assert.equal(x?.kind, "intersection"); assert.ok(near(x?.point, 50, 50));
  const lc = findCadOsnap([L(1, [-100, 0], [100, 0]), C(2, [0, 0], 30)], { x: 29, y: 2 }, 5, { modes: ["intersection"] });
  assert.ok(near(lc?.point, 30, 0));
  const cc = findCadOsnap([C(1, [0, 0], 50), C(2, [60, 0], 50)], { x: 31, y: 41 }, 6, { modes: ["intersection"] });
  assert.ok(near(cc?.point, 30, 40));
});

test("perpendicular and tangent need a base point", () => {
  const line = [L(1, [0, 0], [200, 0])];
  assert.equal(findCadOsnap(line, { x: 72, y: 2 }, 5, { modes: ["perpendicular"] }), null);
  const p = findCadOsnap(line, { x: 72, y: 2 }, 5, { modes: ["perpendicular"], from: { x: 70, y: 80 } });
  assert.equal(p?.kind, "perpendicular"); assert.ok(near(p?.point, 70, 0));
  const t = findCadOsnap([C(1, [0, 0], 30)], { x: 18, y: 24 }, 3, { modes: ["tangent"], from: { x: 50, y: 0 } });
  assert.equal(t?.kind, "tangent"); assert.ok(near(t?.point, 18, 24));
});

test("nearest only when nothing better; hidden layers ignored", () => {
  const shapes = [L(1, [0, 0], [100, 0])];
  const n = findCadOsnap(shapes, { x: 30, y: 3 }, 5, { modes: ["endpoint", "nearest"] });
  assert.equal(n?.kind, "nearest"); assert.ok(near(n?.point, 30, 0));
  assert.equal(findCadOsnap([L(1, [0, 0], [100, 0], "H")], { x: 1, y: 0 }, 5, { hiddenLayers: ["H"] }), null);
});

test("quick select by type, layer, colour and length", () => {
  const shapes = [{ ...L(1, [0, 0], [10, 0]), color: "#ff0000" }, L(2, [0, 0], [100, 0], "A"), C(3, [0, 0], 5)];
  assert.deepEqual(quickSelect(shapes, { type: "line" }), [1, 2]);
  assert.deepEqual(quickSelect(shapes, { layer: "A" }), [2]);
  assert.deepEqual(quickSelect(shapes, { color: "#FF0000" }), [1]);
  assert.deepEqual(quickSelect(shapes, { minLength: 50 }), [2]);
  assert.deepEqual(quickSelect(shapes, {}, ["A"]), [1, 3]);
});

test("regular polygon inscribed and circumscribed", () => {
  const hex = regularPolygon({ x: 0, y: 0 }, { x: 10, y: 0 }, 6);
  assert.equal(hex.length, 6); assert.ok(near(hex[0], 10, 0));
  const sq = regularPolygon({ x: 0, y: 0 }, { x: 10, y: 0 }, 4, "circumscribed");
  const mid = { x: (sq[0].x + sq[3].x) / 2, y: (sq[0].y + sq[3].y) / 2 };
  assert.ok(Math.abs(Math.hypot(mid.x, mid.y) - 10) < 1e-3);
});

test("associative dimensions follow their objects and detach when they are gone", async () => {
  const { applyDimAssociations, resolveSnapRef } = await import("../lib/cad-osnap");
  const rect = { id: 1, type: "rect", points: [{ x: 0, y: 0 }, { x: 100, y: 50 }], layer: "0" };
  const hit = findCadOsnap([rect], { x: 99, y: 49 }, 5);
  assert.deepEqual(hit?.ref, { k: "end", i: 2 });
  const dim = { id: 2, type: "dimension", points: [{ x: 0, y: 0 }, { x: 100, y: 50 }], layer: "0", assoc: { a: { id: 1, k: "end" as const, i: 0 }, b: { id: 1, k: "end" as const, i: 2 } } };
  const moved = applyDimAssociations([{ ...rect, points: [{ x: 10, y: 10 }, { x: 210, y: 60 }] }, dim]);
  assert.deepEqual(moved[1].points, [{ x: 10, y: 10 }, { x: 210, y: 60 }]);
  const gone = applyDimAssociations([dim]);
  assert.equal(gone[0].assoc, undefined);
  assert.deepEqual(resolveSnapRef(rect, { k: "mid", i: 1 }), { x: 100, y: 25 });
  assert.deepEqual(resolveSnapRef({ id: 3, type: "circle", points: [{ x: 0, y: 0 }, { x: 10, y: 0 }], layer: "0" }, { k: "quad", i: 1 }), { x: 0, y: 10 });
  const same = [rect];
  assert.equal(applyDimAssociations(same), same);
});

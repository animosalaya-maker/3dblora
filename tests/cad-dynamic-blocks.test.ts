import assert from "node:assert/strict";
import test from "node:test";
import { blockDataCsv, blockDataTable, dynamicBlockShapes, extractBlockData, instanceShapes, newStretch, type CadDynamicBlock } from "../lib/cad-dynamic-blocks";

const door: CadDynamicBlock = { name: "باب", base: { x: 0, y: 0 }, shapes: [
  { id: 1, type: "rect", points: [{ x: 0, y: 0 }, { x: 900, y: 50 }], layer: "0" },
  { id: 2, type: "arc", points: [{ x: 900, y: 0 }, { x: 0, y: 900 }], layer: "0" },
  { id: 3, type: "text", points: [{ x: 10, y: 30 }, { x: 10, y: 20 }], layer: "0", text: "D-{{رقم}}" }] };

test("stretch parameter: points past the middle move by the change in size", () => {
  const st = newStretch(door, "x", "العرض");
  assert.deepEqual(st, { name: "العرض", axis: "x", at: 450, size: 900 });
  const shapes = dynamicBlockShapes({ ...door, stretches: [st] }, { sizes: { "العرض": 1000 } });
  assert.deepEqual(shapes[0].points, [{ x: 0, y: 0 }, { x: 1000, y: 50 }]);
  assert.equal(shapes[2].points[0].x, 10);
  assert.throws(() => newStretch(door, "x", "  "));
});

test("visibility states, flips, rotation and attributes", () => {
  const block = { ...door, states: [{ name: "بدون قوس", hidden: [1] }] };
  let id = 100;
  const out = instanceShapes(block, { group: 7, block: "باب", x: 1000, y: 0, scale: 1, rotation: 0, flipX: true, state: "بدون قوس", values: { "رقم": "12" } }, () => id++);
  assert.equal(out.length, 2);
  assert.ok(out.every(s => s.group === 7));
  assert.deepEqual(out[0].points, [{ x: 1000, y: 0 }, { x: 100, y: 50 }]);
  assert.equal(out[1].text, "D-12");
});

test("data extraction groups identical instances and exports CSV and a table", () => {
  const instances = [
    { group: 1, block: "باب", x: 0, y: 0, scale: 1, rotation: 0, values: { "رقم": "1" }, sizes: { "العرض": 900 } },
    { group: 2, block: "باب", x: 0, y: 0, scale: 1, rotation: 0, values: { "رقم": "1" }, sizes: { "العرض": 900 } },
    { group: 3, block: "شباك", x: 0, y: 0, scale: 1, rotation: 0 },
    { group: 4, block: "شباك", x: 0, y: 0, scale: 1, rotation: 0 }];
  const data = extractBlockData(instances, new Set([1, 2, 3]));
  assert.deepEqual(data.rows.map(r => [r.block, r.count]), [["باب", 2], ["شباك", 1]]);
  assert.deepEqual(data.columns, ["العرض", "رقم"]);
  const csv = blockDataCsv(data);
  assert.ok(csv.startsWith("\ufeffالبلوك,العدد,العرض,رقم\r\nباب,2,900,1"));
  let id = 1;
  const table = blockDataTable(data, { x: 0, y: 0 }, "0", () => id++);
  assert.ok(table.some(s => s.type === "text" && s.text === "شباك"));
  assert.equal(blockDataCsv({ columns: [], rows: [{ block: "=cmd", count: 1, values: {}, sizes: {} }] }).includes("\"'=cmd\""), true);
});

test("data extraction fills a never-resized instance with the block's own size", () => {
  const blocks = [{ name: "خزانة", base: { x: 0, y: 0 }, shapes: [], stretches: [{ name: "العرض", axis: "x" as const, at: 100, size: 200 }] }];
  const instances = [
    { group: 1, block: "خزانة", x: 0, y: 0, scale: 1, rotation: 0 },
    { group: 2, block: "خزانة", x: 0, y: 0, scale: 1, rotation: 0, sizes: { "العرض": 200 } },
    { group: 3, block: "خزانة", x: 0, y: 0, scale: 1, rotation: 0, sizes: { "العرض": 400 } }];
  const data = extractBlockData(instances, undefined, blocks);
  assert.deepEqual(data.rows.map(r => [r.count, r.sizes["العرض"]]), [[2, 200], [1, 400]]);
});

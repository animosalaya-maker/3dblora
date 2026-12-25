import test from "node:test";
import assert from "node:assert/strict";
import { projectArea } from "../lib/project-area";

test("project area: furniture, facades and building plans are architecture; the rest is general design", () => {
  assert.equal(projectArea("kitchen", {}), "architecture");
  assert.equal(projectArea("custom-product", { solids: [{ id: "a", joinery: { system: "x" } }] }), "architecture");
  assert.equal(projectArea("custom-product", { cadDrawing: { layers: ["0", "A-WALL"] } }), "architecture");
  assert.equal(projectArea("custom-product", { cadDrawing: { layers: ["0", "M-PWR"] } }), "architecture");
  assert.equal(projectArea("custom-product", { area: "architecture" }), "architecture");
  assert.equal(projectArea("mechanical", { cadDrawing: { layers: ["0"] } }), "general");
  assert.equal(projectArea("custom-product", { area: "general", solids: [{ joinery: {} }] }), "general");
  assert.equal(projectArea("bicycle", null), "general");
});

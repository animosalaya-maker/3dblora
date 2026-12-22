import { test } from "node:test";
import assert from "node:assert/strict";
import { appearanceOf } from "../lib/solid-appearance";

test("materials look like themselves; colour on metal is paint unless grey", () => {
  assert.equal(appearanceOf("ستانلس", undefined).metalness, 1);
  assert.equal(appearanceOf("مطاط", undefined).roughness, 0.92);
  assert.equal(appearanceOf("فولاذ", "#c3ccd5").metalness, 1); // grey tint stays metal
  const paint = appearanceOf("فولاذ", "#1f5aa6");
  assert.equal(paint.clearcoat, 1);
  assert.ok(paint.metalness < 0.5);
  assert.equal(appearanceOf("زجاج", undefined).transmission, 0.9);
});

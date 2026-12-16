import test from "node:test";
import assert from "node:assert/strict";
import { defaultCabinet, validateCabinet } from "../lib/furniture";

test("default cabinet passes furniture validation", () => {
  assert.deepEqual(validateCabinet(defaultCabinet), []);
});

test("cabinet validation rejects non-finite dimensions and thickness", () => {
  const errors = validateCabinet({
    ...defaultCabinet,
    width: Number.NaN,
    height: Number.POSITIVE_INFINITY,
    depth: Number.NEGATIVE_INFINITY,
    thickness: Number.NaN
  });

  assert.equal(errors.length, 4);
  assert.ok(errors.some((error) => error.startsWith("العرض")));
  assert.ok(errors.some((error) => error.startsWith("الارتفاع")));
  assert.ok(errors.some((error) => error.startsWith("العمق")));
  assert.ok(errors.some((error) => error.startsWith("سماكة الألواح")));
});

test("cabinet door and shelf counts must be whole numbers", () => {
  assert.ok(validateCabinet({ ...defaultCabinet, doors: 1.5 }).includes("عدد الأبواب يجب أن يكون عدداً صحيحاً."));
  assert.ok(validateCabinet({ ...defaultCabinet, shelves: 2.25 }).includes("عدد الرفوف يجب أن يكون عدداً صحيحاً."));
});

test("cabinet validation retains the existing dimension and count limits", () => {
  assert.ok(validateCabinet({ ...defaultCabinet, width: 299 }).some((error) => error.includes("300 و6000")));
  assert.ok(validateCabinet({ ...defaultCabinet, doors: 13 }).some((error) => error.includes("1 و12")));
  assert.ok(validateCabinet({ ...defaultCabinet, shelves: -1 }).some((error) => error.includes("0 و20")));
});


test("cabinet dimensions and board thickness must be whole millimetres", () => {
  assert.ok(validateCabinet({ ...defaultCabinet, width: 2400.5 }).some((error) => error.includes("عدداً صحيحاً")));
  assert.ok(validateCabinet({ ...defaultCabinet, thickness: 18.5 }).some((error) => error.includes("عدداً صحيحاً")));
});

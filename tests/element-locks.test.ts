import test from "node:test";
import assert from "node:assert/strict";
import { lockViolations } from "../lib/element-locks";

const model = (...parts: object[]) => ({ customParts: parts });
const part = (code: string, width: number, locked?: boolean) => ({ code, dimensions: { width }, ...(locked === undefined ? {} : { locked }) });

test("members can't change, remove or unlock locked parts", () => {
  const current = model(part("PA", 10, true), part("PB", 20));
  assert.deepEqual(lockViolations(current, model(part("PA", 10, true), part("PB", 25)), false), []);
  assert.deepEqual(lockViolations(current, model(part("PA", 11, true), part("PB", 20)), false), ["PA"]);
  assert.deepEqual(lockViolations(current, model(part("PB", 20)), false), ["PA"]);
  assert.deepEqual(lockViolations(current, model(part("PA", 10, false), part("PB", 20)), false), ["PA"]);
  assert.deepEqual(lockViolations(current, model(part("PA", 10, true), part("PB", 20, true)), false), ["PB"]);
});

test("the owner can do anything", () => {
  assert.deepEqual(lockViolations(model(part("PA", 10, true)), model(), true), []);
});

test("new locked parts from a member are rejected, unlocked new parts are fine", () => {
  assert.deepEqual(lockViolations(model(), model(part("PC", 5, true)), false), ["PC"]);
  assert.deepEqual(lockViolations(model(), model(part("PC", 5)), false), []);
});

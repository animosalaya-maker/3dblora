import { test } from "node:test";
import assert from "node:assert/strict";
import { isStaleProjectSave, projectSaveConflictMessage } from "../lib/project-save-conflict";

test("saves without a base version keep the old behaviour (no conflict check)", () => {
  assert.equal(isStaleProjectSave(undefined, 7), false);
  assert.equal(isStaleProjectSave(undefined, null), false);
});

test("first save of a project with no versions uses base 0", () => {
  assert.equal(isStaleProjectSave(0, null), false);
  assert.equal(isStaleProjectSave(0, undefined), false);
  assert.equal(isStaleProjectSave(0, 1), true);
});

test("a save based on the latest version is accepted, an older base is rejected", () => {
  assert.equal(isStaleProjectSave(3, 3), false);
  assert.equal(isStaleProjectSave(2, 3), true);
  assert.equal(isStaleProjectSave(4, 3), true);
});

test("conflict message names the newer version and keeps English digits", () => {
  const message = projectSaveConflictMessage(12);
  assert.match(message, /12/);
  assert.doesNotMatch(message, /[٠-٩]/);
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { isEditorMode, isElementRef, isPresenceActive, sanitizeMessageBody, PRESENCE_TTL_MS } from "../lib/project-collab";

test("chat messages are cleaned and limited", () => {
  assert.equal(sanitizeMessageBody("  مرحبا\u0007\r\nفريق  "), "مرحبا\nفريق");
  assert.equal(sanitizeMessageBody("a\n\n\n\n\n\nb"), "a\n\n\nb");
  assert.equal(sanitizeMessageBody("   "), null);
  assert.equal(sanitizeMessageBody("x".repeat(2001)), null);
  assert.equal(sanitizeMessageBody(5), null);
});

test("element references and editor modes are whitelisted", () => {
  for (const ok of ["cad:17", "part:PART-001", "cabinet:door-left"]) assert.equal(isElementRef(ok), true, ok);
  for (const bad of ["cad:", "part:lower", "javascript:x", "cad:1;drop", "cabinet:" + "a".repeat(41)]) assert.equal(isElementRef(bad), false, bad);
  assert.equal(isEditorMode("studio"), true);
  assert.equal(isEditorMode("admin"), false);
});

test("presence expires after the TTL", () => {
  const now = new Date("2026-12-16T12:00:00Z");
  assert.equal(isPresenceActive(new Date(now.getTime() - 1000), now), true);
  assert.equal(isPresenceActive(new Date(now.getTime() - PRESENCE_TTL_MS - 1), now), false);
});

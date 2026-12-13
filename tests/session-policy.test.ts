import test from "node:test";
import assert from "node:assert/strict";
import { isSessionActive } from "../lib/session-policy";

const now = new Date("2026-12-13T12:00:00.000Z");

test("accepts an unrevoked session that expires in the future for an active user", () => {
  assert.equal(isSessionActive({
    expiresAt: new Date("2026-12-14T12:00:00.000Z"),
    revokedAt: null,
    userDisabledAt: null
  }, now), true);
});

test("rejects an expired session", () => {
  assert.equal(isSessionActive({
    expiresAt: new Date("2026-12-13T11:59:59.999Z"),
    revokedAt: null,
    userDisabledAt: null
  }, now), false);
});

test("rejects a session at its exact expiry time", () => {
  assert.equal(isSessionActive({
    expiresAt: now,
    revokedAt: null,
    userDisabledAt: null
  }, now), false);
});

test("rejects a revoked session even before expiry", () => {
  assert.equal(isSessionActive({
    expiresAt: new Date("2026-12-14T12:00:00.000Z"),
    revokedAt: new Date("2026-12-13T11:00:00.000Z"),
    userDisabledAt: null
  }, now), false);
});

test("rejects sessions belonging to disabled users", () => {
  assert.equal(isSessionActive({
    expiresAt: new Date("2026-12-14T12:00:00.000Z"),
    revokedAt: null,
    userDisabledAt: new Date("2026-12-13T10:00:00.000Z")
  }, now), false);
});

test("rejects a session with an invalid expiry timestamp", () => {
  assert.equal(isSessionActive({
    expiresAt: new Date(Number.NaN),
    revokedAt: null,
    userDisabledAt: null
  }, now), false);
});

import test from "node:test";
import assert from "node:assert/strict";
import { getAdminRoleChangeError } from "../lib/admin-policy";

const base = {
  actorId: "admin-1",
  targetId: "user-2",
  currentRole: "USER" as const,
  nextRole: "ADMIN" as const,
  targetDisabledAt: null,
  targetEmailVerifiedAt: new Date("2026-12-01T00:00:00.000Z"),
  activeAdminCount: 1
};

test("allows promoting an active verified user", () => {
  assert.equal(getAdminRoleChangeError(base), null);
});

test("does not treat a no-op role assignment as a change", () => {
  assert.equal(getAdminRoleChangeError({ ...base, currentRole: "ADMIN", nextRole: "ADMIN" }), "NO_CHANGE");
});

test("rejects promoting disabled accounts", () => {
  assert.equal(getAdminRoleChangeError({ ...base, targetDisabledAt: new Date() }), "TARGET_NOT_ELIGIBLE");
});

test("rejects promoting accounts without verified email", () => {
  assert.equal(getAdminRoleChangeError({ ...base, targetEmailVerifiedAt: null }), "TARGET_NOT_ELIGIBLE");
});

test("prevents an administrator from demoting their own active account", () => {
  assert.equal(getAdminRoleChangeError({ ...base, actorId: "same", targetId: "same", currentRole: "ADMIN", nextRole: "USER" }), "SELF_DEMOTION");
});

test("prevents demoting the last active administrator", () => {
  assert.equal(getAdminRoleChangeError({ ...base, currentRole: "ADMIN", nextRole: "USER", activeAdminCount: 1 }), "LAST_ACTIVE_ADMIN");
});

test("allows demoting one of multiple active administrators", () => {
  assert.equal(getAdminRoleChangeError({ ...base, currentRole: "ADMIN", nextRole: "USER", activeAdminCount: 2 }), null);
});

test("allows demoting a disabled administrator without reducing active admin count", () => {
  assert.equal(getAdminRoleChangeError({ ...base, currentRole: "ADMIN", nextRole: "USER", targetDisabledAt: new Date(), activeAdminCount: 1 }), null);
});

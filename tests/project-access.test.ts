import { test } from "node:test";
import assert from "node:assert/strict";
import { accessibleProjectWhere, isProjectInvitationUsable, isProjectMemberRole, normalizeInviteEmail, projectCan } from "../lib/project-access";
import { safeNextPath } from "../lib/safe-redirect";

test("role capabilities: owner manages, editor edits, reviewer and viewer only read", () => {
  assert.equal(projectCan("OWNER", "delete"), true);
  assert.equal(projectCan("OWNER", "manage"), true);
  assert.equal(projectCan("EDITOR", "edit"), true);
  assert.equal(projectCan("EDITOR", "manage"), false);
  assert.equal(projectCan("EDITOR", "delete"), false);
  assert.equal(projectCan("REVIEWER", "review"), true);
  assert.equal(projectCan("REVIEWER", "edit"), false);
  assert.equal(projectCan("VIEWER", "read"), true);
  assert.equal(projectCan("VIEWER", "review"), false);
  assert.equal(projectCan(null, "read"), false);
  assert.equal(projectCan(undefined, "read"), false);
});

test("member roles never include OWNER and emails are compared case-insensitively", () => {
  assert.equal(isProjectMemberRole("EDITOR"), true);
  assert.equal(isProjectMemberRole("OWNER"), false);
  assert.equal(isProjectMemberRole("admin"), false);
  assert.equal(normalizeInviteEmail("  Team-Member@Example.COM "), "team-member@example.com");
  assert.deepEqual(accessibleProjectWhere("u1"), { OR: [{ ownerId: "u1" }, { members: { some: { userId: "u1" } } }] });
});

test("invitations are single-use, revocable and expire", () => {
  const now = new Date("2026-12-16T12:00:00Z");
  const future = new Date("2026-12-20T12:00:00Z");
  assert.equal(isProjectInvitationUsable({ expiresAt: future, acceptedAt: null, revokedAt: null }, now), true);
  assert.equal(isProjectInvitationUsable({ expiresAt: future, acceptedAt: now, revokedAt: null }, now), false);
  assert.equal(isProjectInvitationUsable({ expiresAt: future, acceptedAt: null, revokedAt: now }, now), false);
  assert.equal(isProjectInvitationUsable({ expiresAt: now, acceptedAt: null, revokedAt: null }, now), false);
});

test("login can return to an invitation link", () => {
  assert.equal(safeNextPath("/invite?token=abc"), "/invite?token=abc");
  assert.equal(safeNextPath("/invitex"), "/");
});

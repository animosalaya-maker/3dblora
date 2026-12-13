import test from "node:test";
import assert from "node:assert/strict";
import { buildAdminAuditWhere } from "../lib/admin-audit";

test("admin audit search is empty when the query is blank", () => {
  assert.deepEqual(buildAdminAuditWhere("   "), {});
});

test("admin audit search matches action and target fields case-insensitively", () => {
  assert.deepEqual(buildAdminAuditWhere(" USER_DISABLED "), {
    OR: [
      { action: { contains: "USER_DISABLED", mode: "insensitive" } },
      { targetType: { contains: "USER_DISABLED", mode: "insensitive" } },
      { targetId: { contains: "USER_DISABLED", mode: "insensitive" } }
    ]
  });
});

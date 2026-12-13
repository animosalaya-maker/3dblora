import test from "node:test";
import assert from "node:assert/strict";
import { buildAdminAuditWhere } from "../lib/admin-audit";

test("admin audit search is empty when the query is blank", () => {
  assert.deepEqual(buildAdminAuditWhere("   "), {});
});

test("admin audit search matches action, target, and actor email case-insensitively", () => {
  assert.deepEqual(buildAdminAuditWhere(" ADMIN@EXAMPLE.COM "), {
    OR: [
      { action: { contains: "ADMIN@EXAMPLE.COM", mode: "insensitive" } },
      { targetType: { contains: "ADMIN@EXAMPLE.COM", mode: "insensitive" } },
      { targetId: { contains: "ADMIN@EXAMPLE.COM", mode: "insensitive" } },
      { actor: { is: { email: { contains: "ADMIN@EXAMPLE.COM", mode: "insensitive" } } } }
    ]
  });
});

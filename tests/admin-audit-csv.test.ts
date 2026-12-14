import test from "node:test";
import assert from "node:assert/strict";
import { buildAdminAuditCsv } from "../lib/admin-audit-csv";

test("admin audit CSV exports the supplied page with stable headers", () => {
  const csv = buildAdminAuditCsv([{
    action: "USER_DISABLED",
    targetType: "User",
    targetId: "user-1",
    actorEmail: "admin@example.com",
    createdAt: "2026-12-14T03:00:00.000Z"
  }]);
  assert.match(csv, /^"Action","Target type","Target ID","Actor email","Created at"\r\n/);
  assert.match(csv, /"USER_DISABLED","User","user-1","admin@example.com"/);
});

test("admin audit CSV quotes cells and neutralizes spreadsheet formulas", () => {
  const csv = buildAdminAuditCsv([{
    action: "=HYPERLINK(\"https://example.invalid\")",
    targetType: null,
    targetId: "@SUM(A1:A2)",
    actorEmail: "+cmd",
    createdAt: "-1"
  }]);
  assert.match(csv, /"'=HYPERLINK/);
  assert.match(csv, /"'@SUM/);
  assert.match(csv, /"'\+cmd"/);
  assert.match(csv, /"'-1"/);
});

test("admin audit CSV represents an empty page without inventing rows", () => {
  assert.equal(buildAdminAuditCsv([]), '"Action","Target type","Target ID","Actor email","Created at"\r\n');
});

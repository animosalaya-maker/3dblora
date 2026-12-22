import { test } from "node:test";
import assert from "node:assert/strict";
import { SUPPORT_STATUSES, SUPPORT_TOPICS, supportInbox } from "../lib/support";

test("support inbox reads a comma-separated list and drops invalid addresses", () => {
  assert.deepEqual(supportInbox({ SUPPORT_INBOX_EMAIL: " a@b.com, nope ,c@d.org" } as unknown as NodeJS.ProcessEnv), ["a@b.com", "c@d.org"]);
  assert.deepEqual(supportInbox({} as unknown as NodeJS.ProcessEnv), []);
  assert.equal(Object.keys(SUPPORT_STATUSES).length, 3);
  assert.ok(SUPPORT_TOPICS.problem);
});

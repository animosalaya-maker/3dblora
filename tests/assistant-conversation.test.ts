import test from "node:test";
import assert from "node:assert/strict";
import { assistantConversationTargetSchema } from "../lib/assistant-conversation";

test("account assistant conversations cannot be attached to a project", () => {
  assert.equal(assistantConversationTargetSchema.safeParse({ scope: "ACCOUNT" }).success, true);
  assert.equal(assistantConversationTargetSchema.safeParse({ scope: "ACCOUNT", projectId: "00000000-0000-4000-8000-000000000001" }).success, false);
});

test("private project assistant conversations require a valid project id", () => {
  assert.equal(assistantConversationTargetSchema.safeParse({ scope: "PROJECT_PRIVATE" }).success, false);
  assert.equal(assistantConversationTargetSchema.safeParse({ scope: "PROJECT_PRIVATE", projectId: "bad" }).success, false);
  assert.equal(assistantConversationTargetSchema.safeParse({ scope: "PROJECT_PRIVATE", projectId: "00000000-0000-4000-8000-000000000001" }).success, true);
});

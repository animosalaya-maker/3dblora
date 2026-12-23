import { test } from "node:test";
import assert from "node:assert/strict";
import { isSmallTalk } from "../lib/assistant-generation";

test("greetings get the quick answer, design requests do not", () => {
  for (const m of ["كيفك", "كيفك؟", "مرحبا", "السلام عليكم", "شكراً كتير", "merhaba", "Hello there", "مين انت"]) assert.ok(isSmallTalk(m), m);
  for (const m of ["كبّر العرض لـ 500", "ارسم باب ألمنيوم", "كيفك ارسم لي برغي M8", "add a bolt", "هلال للزينة"]) assert.equal(isSmallTalk(m), false, m);
});

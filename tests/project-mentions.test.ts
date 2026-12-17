import test from "node:test";
import assert from "node:assert/strict";
import { findMentions, visibleMessagesWhere } from "../lib/project-collab";

const team = [{ id: "a", name: "Sara" }, { id: "b", name: "Sara Ali" }, { id: "c", name: "محمود" }];

test("findMentions matches whole names, longest first", () => {
  assert.deepEqual(findMentions("@Sara Ali please check", team), ["b"]);
  assert.deepEqual(findMentions("hi @sara, and @محمود؟", team).sort(), ["a", "c"]);
  assert.deepEqual(findMentions("email sara@x.com @Saraх", team), []);
  assert.deepEqual(findMentions("no mentions", team), []);
});

test("visibleMessagesWhere hides other people's private messages", () => {
  assert.deepEqual(visibleMessagesWhere("p", "u").OR, [{ recipientId: null }, { recipientId: "u" }, { authorId: "u" }]);
});

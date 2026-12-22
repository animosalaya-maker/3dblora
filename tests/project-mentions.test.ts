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

import { syncFingerprint } from "../lib/project-collab";

test("syncFingerprint ignores presence order and changes on new version or message", () => {
  const base = { present: [{ userId: "a", name: "A", mode: "draft", you: true }, { userId: "b", name: "B", mode: "studio", you: false }], latestVersion: null, lastMessage: null };
  const swapped = { ...base, present: [...base.present].reverse() };
  assert.equal(syncFingerprint(base), syncFingerprint(swapped));
  assert.notEqual(syncFingerprint(base), syncFingerprint({ ...base, latestVersion: { version: 2 } }));
  assert.notEqual(syncFingerprint(base), syncFingerprint({ ...base, lastMessage: { id: "m" } }));
  assert.notEqual(syncFingerprint(base), syncFingerprint({ ...base, present: [{ ...base.present[0], mode: "studio" }, base.present[1]] }));
});

test("syncFingerprint changes when a section gets a new version", () => {
  const base = { present: [], latestVersion: null, lastMessage: null, sections: [{ id: "s1", latestVersion: 1 }] };
  assert.notEqual(syncFingerprint(base), syncFingerprint({ ...base, sections: [{ id: "s1", latestVersion: 2 }] }));
});

test("syncFingerprint changes when a member focuses another element", () => {
  const base = { present: [{ userId: "a", mode: "studio", focus: "part:PART-001" }], latestVersion: null, lastMessage: null };
  assert.notEqual(syncFingerprint(base), syncFingerprint({ ...base, present: [{ userId: "a", mode: "studio", focus: "part:PART-002" }] }));
});

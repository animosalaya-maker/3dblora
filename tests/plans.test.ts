import { test } from "node:test";
import assert from "node:assert/strict";
import { effectivePlan, isPlanId, planLimitMessage, planLimits, PLANS } from "../lib/plans";

test("plans fall back to FREE when unknown or expired; admins get TEAM", () => {
  const now = Date.parse("2026-12-22T00:00:00Z");
  assert.equal(effectivePlan({}), "FREE");
  assert.equal(effectivePlan({ plan: "GOLD" }), "FREE");
  assert.equal(effectivePlan({ plan: "PRO" }, now), "PRO");
  assert.equal(effectivePlan({ plan: "PRO", planExpiresAt: "2027-01-01T00:00:00Z" }, now), "PRO");
  assert.equal(effectivePlan({ plan: "TEAM", planExpiresAt: "2026-12-01T00:00:00Z" }, now), "FREE");
  assert.equal(effectivePlan({ plan: "FREE", role: "ADMIN" }), "TEAM");
  assert.deepEqual(planLimits({ plan: "PRO" }), PLANS.PRO.limits);
});

test("limits grow with the plan", () => {
  for (const key of ["projects", "aiPerDay", "membersPerProject"] as const) {
    assert.ok(PLANS.FREE.limits[key] < PLANS.PRO.limits[key]);
    assert.ok(PLANS.PRO.limits[key] <= PLANS.TEAM.limits[key]);
  }
  assert.ok(PLANS.TEAM.limits.membersPerProject <= 50);
  assert.equal(isPlanId("PRO"), true);
  assert.match(planLimitMessage("projects", 25), /25/);
});

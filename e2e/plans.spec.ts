import { test, expect } from "@playwright/test";

const ORIGIN = process.env.BELORA_BASE_URL || "http://localhost:3000";

test.use({ extraHTTPHeaders: { "X-Forwarded-For": "10.89.10.1" } });

test("free plan: project limit, plan card on the account page, plan changes are admin-only", async ({ page }) => {
  const headers = { Origin: ORIGIN };
  const register = await page.request.post("/api/auth/register", { headers, data: { email: "plan-user@example.com", password: "Granite-Harbor-Window-64", displayName: "Plan" } });
  expect(register.status(), await register.text()).toBe(201);
  const me = (await (await page.request.get("/api/account")).json()) as { account: { id: string }; plan: { id: string; limits: { projects: number } } };
  expect(me.plan.id).toBe("FREE");
  const limit = me.plan.limits.projects;
  const model = { schemaVersion: 1, domain: "engineering", kind: "custom-product", units: "mm", productName: "P", dimensions: { width: 100, height: 100, depth: 100 }, parameters: {}, customParts: [], notes: "" };
  for (let i = 0; i < limit; i++) {
    const created = await page.request.post("/api/projects", { headers, data: { name: "P" + i, category: "custom-product", model } });
    expect(created.status(), await created.text()).toBe(201);
  }
  const over = await page.request.post("/api/projects", { headers, data: { name: "One too many", category: "custom-product", model } });
  expect(over.status()).toBe(403);
  expect((await over.json()).code).toBe("PLAN_LIMIT");

  await page.goto("/account");
  const card = page.locator(".account-plan");
  await expect(card).toContainText("مجاني");
  await expect(card).toContainText(`${limit} / ${limit}`);

  const self = await page.request.post(`/api/admin/users/${me.account.id}/plan`, { headers, data: { plan: "TEAM" } });
  expect(self.status()).toBe(403);
});

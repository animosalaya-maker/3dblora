import { test, expect } from "@playwright/test";

const ORIGIN = process.env.BELORA_BASE_URL || "http://localhost:3000";
const json = { Origin: ORIGIN, "Content-Type": "application/json" };
const model = (width: number, parts: object[]) => ({
  schemaVersion: 1, domain: "engineering", kind: "custom-product", units: "mm", productName: "Compare",
  dimensions: { width, height: 900, depth: 400 }, parameters: {}, customParts: parts, notes: ""
});
const part = (code: string, width: number) => ({ code, name: code, quantity: 1, shape: "box", dimensions: { width, height: 20, depth: 20 }, specification: "" });

test("history compares two saved versions part by part", async ({ page }) => {
  const register = await page.request.post("/api/auth/register", {
    headers: { ...json, "X-Forwarded-For": "10.89.5.1" },
    data: { email: "compare@example.com", password: "Harbor-Violet-Summit-38", displayName: "Compare" }
  });
  expect(register.status(), await register.text()).toBe(201);
  const created = await page.request.post("/api/projects", { headers: json, data: { name: "Compare", category: "custom-product", model: model(600, [part("PART-001", 100)]) } });
  expect(created.status(), await created.text()).toBe(201);
  const projectId = (await created.json()).project.id as string;
  for (const [index, next] of [model(600, [part("PART-001", 100), part("PART-002", 40)]), model(650, [part("PART-001", 120)])].entries()) {
    const saved = await page.request.post("/api/projects/" + projectId + "/versions", { headers: json, data: { model: next, note: "v" + (index + 1) } });
    expect(saved.status(), await saved.text()).toBe(201);
  }
  await page.goto("/engineering/workspace?project=" + projectId);
  await page.getByRole("tab", { name: "السجل" }).click();
  const compare = page.locator(".version-compare");
  await expect(compare).toBeVisible();
  await compare.getByLabel("النسخة الأقدم للمقارنة").selectOption("1");
  await compare.getByLabel("النسخة الأحدث للمقارنة").selectOption("2");
  const diff = compare.getByRole("list", { name: "الفروق بين النسختين" });
  await expect(diff).toContainText("العرض العام 600 ← 650 mm");
  await expect(diff).toContainText("PART-001: العرض 100 ← 120 mm");
  await expect(diff).toContainText("PART-002");
  await expect(diff.locator(".diff-removed")).toContainText("PART-002");
});

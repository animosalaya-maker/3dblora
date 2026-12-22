import { test, expect } from "@playwright/test";

const ORIGIN = process.env.BELORA_BASE_URL || "http://localhost:3000";

test("engineering workspace shows discipline calculations and flags an impossible cup volume", async ({ page }) => {
  const register = await page.request.post("/api/auth/register", {
    headers: { Origin: ORIGIN, "X-Forwarded-For": "10.92.0.1" },
    data: { email: "calc-e2e@example.com", password: "Prairie-Cobalt-Lantern-58", displayName: "Calc E2E" }
  });
  expect(register.status(), await register.text()).toBe(201);
  const created = await page.request.post("/api/projects", {
    headers: { Origin: ORIGIN, "X-Forwarded-For": "10.92.0.2" },
    data: { name: "Cup calc", category: "cup", model: {
      schemaVersion: 1, domain: "engineering", kind: "cup", units: "mm", productName: "Cup calc",
      dimensions: { width: 80, height: 100, depth: 80 }, parameters: { cupVolume: 600, wallThickness: 2 }, customParts: [], notes: ""
    } }
  });
  expect(created.status(), await created.text()).toBe(201);
  const projectId = (await created.json()).project.id as string;
  await page.goto("/engineering/workspace?project=" + projectId);
  await page.getByText("معاينة المفهوم والحسابات الهندسية").click();
  const panel = page.getByRole("region", { name: "الحسابات الهندسية" });
  await expect(panel).toContainText("445 ml");
  await expect(panel.locator("li.calc-error")).toContainText("السعة المطلوبة أكبر مما تسمح به الأبعاد");
});

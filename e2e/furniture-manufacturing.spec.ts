import { test, expect } from "@playwright/test";

test("furniture manufacturing settings recalculate boards and export the sheet layout DXF", async ({ page }) => {
  const register = await page.request.post("/api/auth/register", {
    headers: {
      Origin: process.env.BELORA_BASE_URL || "http://localhost:3000",
      "X-Forwarded-For": "10.88.10.25"
    },
    data: {
      email: "furniture-manufacturing@example.com",
      password: "Cedar!4829-Window",
      displayName: "Furniture Manufacturing"
    }
  });
  expect(register.status(), await register.text()).toBe(201);

  await page.goto("/editor/furniture");
  await expect(page.getByText("Table top")).toBeVisible();
  const initialCount = Number(await page.getByTestId("sheet-count").textContent());
  await page.getByLabel("سماكة المنشار (mm)").fill("8");
  await page.getByLabel("عرض اللوح (mm)").fill("1000");
  await expect.poll(async () => Number(await page.getByTestId("sheet-count").textContent())).not.toBe(initialCount);
  await expect(page.locator(".furniture-manufacturing-warning")).toContainText("Table top");

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "تصدير DXF لتوزيع الألواح" }).click()
  ]);
  expect(download.suggestedFilename()).toMatch(/sheet-layout\.dxf$/i);
});

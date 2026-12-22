import { test, expect } from "@playwright/test";

const ORIGIN = process.env.BELORA_BASE_URL || "http://localhost:3000";

test("new project picker opens a ready engine in Solid mode, and support accepts a message", async ({ page }) => {
  const register = await page.request.post("/api/auth/register", { headers: { Origin: ORIGIN, "X-Forwarded-For": "10.94.0.1" }, data: { email: "picker-e2e@example.com", password: "Harbor-Willow-Lantern-64", displayName: "Picker" } });
  expect(register.status(), await register.text()).toBe(201);
  await page.goto("/");
  await page.getByRole("button", { name: /مشروع جديد/ }).first().click();
  const picker = page.getByRole("form", { name: "مشروع جديد" });
  await picker.getByLabel("بحث عن نوع المشروع").fill("محرك");
  await picker.locator(".np-tile").first().click();
  await picker.getByLabel("اسم المشروع").fill("محرك تجربة");
  await picker.getByRole("button", { name: "إنشاء وفتح" }).click();
  await expect(page).toHaveURL(/mode=solid/);
  await expect(page.getByRole("button", { name: /حفظ المشروع/ })).toBeEnabled();
  await expect(page.locator(".solid-list li").first()).toBeVisible();

  await page.goto("/support");
  await page.getByLabel("رسالتك").fill("تجربة رسالة دعم من الاختبار");
  await page.getByRole("button", { name: /إرسال/ }).click();
  await expect(page.getByText("وصلت رسالتك")).toBeVisible();
  await expect(page.getByRole("region", { name: "رسائلي" })).toContainText("تجربة رسالة دعم من الاختبار");
});

import { test, expect } from "@playwright/test";

const ORIGIN = process.env.BELORA_BASE_URL || "http://localhost:3000";

test("new project picker has the two areas and opens a blank design, and support accepts a message", async ({ page }) => {
  const register = await page.request.post("/api/auth/register", { headers: { Origin: ORIGIN, "X-Forwarded-For": "10.94.0.1" }, data: { email: "picker-e2e@example.com", password: "Harbor-Willow-Lantern-64", displayName: "Picker" } });
  expect(register.status(), await register.text()).toBe(201);
  await page.goto("/");
  await page.getByRole("button", { name: /مشروع جديد/ }).first().click();
  const picker = page.getByRole("form", { name: "مشروع جديد" });
  // architecture and furniture: rooms, furniture and doors/windows
  await picker.getByRole("tab", { name: "عمارة وموبيليا" }).click();
  await picker.getByLabel("بحث عن نوع المشروع").fill("شباك");
  await expect(picker.locator(".np-tile").first()).toBeVisible();
  // general design: a blank part opens the engineering workspace
  await picker.getByRole("tab", { name: "تصميم عام" }).click();
  await picker.locator(".np-tile").filter({ hasText: "منتج من الصفر" }).click();
  await picker.getByLabel("اسم المشروع").fill("منتج تجربة");
  await picker.getByRole("button", { name: "إنشاء وفتح" }).click();
  await expect(page).toHaveURL(/engineering\/workspace/);
  await expect(page.getByRole("button", { name: /حفظ المشروع/ })).toBeEnabled();

  await page.goto("/support");
  await page.getByLabel("رسالتك").fill("تجربة رسالة دعم من الاختبار");
  await page.getByRole("button", { name: /إرسال/ }).click();
  await expect(page.getByText("وصلت رسالتك")).toBeVisible();
  await expect(page.getByRole("region", { name: "رسائلي" })).toContainText("تجربة رسالة دعم من الاختبار");
});

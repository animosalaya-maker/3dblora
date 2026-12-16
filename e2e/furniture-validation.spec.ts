import { test, expect } from "@playwright/test";

const ORIGIN = process.env.BELORA_BASE_URL || "http://localhost:3000";
const headers = {
  Origin: ORIGIN,
  "X-Forwarded-For": "10.88.10.10"
};

test("cabinet editor blocks fractional door and shelf counts before save", async ({ page }) => {
  const request = page.request;
  const register = await request.post("/api/auth/register", {
    headers,
    data: {
      email: "furniture-validation@example.com",
      password: "Cedar!4829-Window",
      displayName: "Furniture Validation"
    }
  });
  expect(register.status(), await register.text()).toBe(201);

  const created = await request.post("/api/projects", {
    headers,
    data: {
      name: "Furniture validation cabinet",
      category: "wardrobe",
      model: { width: 2400, height: 2200, depth: 600, doors: 4, shelves: 3, thickness: 18, finish: "oak" }
    }
  });
  expect(created.status(), await created.text()).toBe(201);
  const projectId = (await created.json()).project.id as string;

  await page.goto("/editor?project=" + encodeURIComponent(projectId));
  const saveButton = page.getByRole("button", { name: /حفظ المشروع/ });
  await expect(saveButton).toBeEnabled();

  const doors = page.locator(".properties-panel .number-field").filter({ hasText: "عدد الأبواب" }).locator("input");
  await doors.fill("1.5");
  await expect(doors).toHaveValue("1.5");
  await expect(page.getByText(/عدد الأبواب.*عددًا صحيحًا|عدد الأبواب.*عدداً صحيحاً/)).toBeVisible();
  await expect(saveButton).toBeDisabled();

  const shelves = page.locator(".properties-panel .number-field").filter({ hasText: "عدد الرفوف" }).locator("input");
  await shelves.fill("2.25");
  await expect(shelves).toHaveValue("2.25");
  await expect(page.getByText(/عدد الرفوف.*عددًا صحيحًا|عدد الرفوف.*عدداً صحيحاً/)).toBeVisible();
  await expect(saveButton).toBeDisabled();

  // Return to a valid model and verify the manufacturing panel exposes editable prices.
  await doors.fill("4");
  await shelves.fill("3");
  await expect(saveButton).toBeEnabled();
  await page.getByRole("button", { name: "تفاصيل التصنيع" }).click();
  await page.getByLabel("سعر اللوح الخام الواحد").fill("100");
  await page.getByLabel("سعر الوحدة: مفصلة باب").fill("2");
  await expect(page.getByText("المجموع الجزئي للأسعار المدخلة")).toBeVisible();
  await expect(page.getByText("السعر غير مدخل").first()).toBeVisible();
});

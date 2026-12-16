import { test, expect } from "@playwright/test";

const ORIGIN = process.env.BELORA_BASE_URL || "http://localhost:3000";

test("dashboard opens a bed project in the furniture editor", async ({ page }) => {
  const pageErrors: string[] = [];
  page.on("pageerror", error => pageErrors.push(error.message));

  const headers = {
    Origin: ORIGIN,
    "X-Forwarded-For": "10.88.10.14"
  };
  const register = await page.request.post("/api/auth/register", {
    headers,
    data: {
      email: "dashboard-bed-link@example.com",
      password: "Cedar!4829-Window",
      displayName: "Dashboard Bed Link"
    }
  });
  expect(register.status(), await register.text()).toBe(201);

  const created = await page.request.post("/api/projects", {
    headers,
    data: {
      name: "Dashboard bed link",
      category: "bed",
      model: {
        kind: "bed",
        widthMm: 1600,
        lengthMm: 2000,
        headboardHeightMm: 1100,
        platformHeightMm: 350,
        railThicknessMm: 30,
        slatCount: 12,
        finish: "oak"
      }
    }
  });
  expect(created.status(), await created.text()).toBe(201);
  const projectId = (await created.json()).project.id as string;

  await page.goto("/");
  const projectCard = page.locator(".project-card").filter({ hasText: "Dashboard bed link" });
  await expect(projectCard.locator(".project-kind")).toHaveText("سرير");
  await expect(projectCard.locator(".project-info p")).toHaveText("1,600 × 2,000 × 1,450 mm");

  await projectCard.locator(".project-preview").click();
  await expect(page).toHaveURL(new RegExp("/editor/furniture\\?project=" + projectId));
  await expect(page.locator(".furniture-three-viewport canvas")).toBeVisible();
  await expect(page.locator(".furniture-breadcrumb")).toContainText("الأثاث والتصميم");
  expect(pageErrors).toEqual([]);
});

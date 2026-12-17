import { test, expect } from "@playwright/test";

// BLORA CAD Studio: Draft/Studio switch on the same project, parts from the Studio panel and from Draft, save and reload.

const ORIGIN = process.env.BELORA_BASE_URL || "http://localhost:3000";

test("studio mode edits the same project as draft and saves", async ({ page }) => {
  const pageErrors: string[] = [];
  page.on("pageerror", error => pageErrors.push(error.message));
  const register = await page.request.post("/api/auth/register", {
    headers: { Origin: ORIGIN, "X-Forwarded-For": "10.89.1.1" },
    data: { email: "studio-e2e@example.com", password: "Cobalt-Willow-Lantern-39", displayName: "Studio E2E" }
  });
  expect(register.status(), await register.text()).toBe(201);
  const created = await page.request.post("/api/projects", {
    headers: { Origin: ORIGIN, "X-Forwarded-For": "10.89.1.2" },
    data: { name: "Studio project", category: "custom-product", model: {
      schemaVersion: 1, domain: "engineering", kind: "custom-product", units: "mm", productName: "Studio project",
      dimensions: { width: 800, height: 600, depth: 500 }, customParts: [], notes: "",
      cadDrawing: { layers: ["0"], shapes: [{ id: 1, type: "rect", layer: "0", points: [{ x: 600, y: 300 }, { x: 800, y: 420 }] }] }
    } }
  });
  expect(created.status(), await created.text()).toBe(201);
  const projectId = (await created.json()).project.id as string;

  await page.goto("/engineering/workspace?project=" + projectId);
  await expect(page.getByRole("button", { name: /حفظ المشروع/ })).toBeEnabled();
  await expect(page.locator(".belora-cad")).toBeVisible();
  await expect(page.locator(".blora-studio")).toHaveCount(0);

  await page.getByRole("tab", { name: /Studio/ }).click();
  await expect(page.locator(".blora-studio")).toBeVisible();
  await expect(page.locator(".belora-cad")).toHaveCount(0);
  await expect(page).toHaveURL(/mode=studio/);
  await expect(page.locator(".blora-studio-viewport canvas")).toBeVisible();

  const studio = page.locator(".blora-studio");
  await studio.getByRole("button", { name: /من Draft/ }).click();
  await expect(studio.getByRole("status")).toContainText("تم تحويل 1");
  await studio.getByRole("button", { name: /صندوق/ }).first().click();
  await studio.getByLabel("موضع X").fill("-150");
  await studio.getByLabel("موضع X").press("Enter");
  await studio.getByLabel("دوران Y").fill("30");
  await studio.getByLabel("دوران Y").press("Enter");
  await expect(studio.locator(".blora-studio-tree li")).toHaveCount(2);

  await page.getByRole("button", { name: /حفظ المشروع/ }).click();
  await expect(page.getByText(/تم حفظ التصميم/)).toBeVisible();
  const saved = await page.request.get("/api/projects/" + projectId);
  const parts = (await saved.json()).project.model.customParts as Array<{ code: string; shape: string; dimensions: Record<string, number>; position?: Record<string, number>; rotation?: Record<string, number> }>;
  expect(parts).toHaveLength(2);
  const fromDraft = parts.find(part => part.code.startsWith("DRAFT"));
  expect(fromDraft?.dimensions).toEqual({ width: 200, height: 18, depth: 120 });
  expect(fromDraft?.position).toEqual({ x: 200, y: 9, z: 50 });
  const box = parts.find(part => part.code.startsWith("PART"));
  expect(box?.position?.x).toBe(-150);
  expect(box?.rotation).toEqual({ x: 0, y: 30, z: 0 });

  // The chosen mode is remembered; Draft still shows the same drawing.
  await page.reload();
  await expect(page.getByRole("button", { name: /حفظ المشروع/ })).toBeEnabled();
  await expect(page.locator(".blora-studio")).toBeVisible();
  await expect(page.locator(".blora-studio-tree li")).toHaveCount(2);
  await page.getByRole("tab", { name: /Draft/ }).click();
  await expect(page.locator(".belora-cad-status")).toContainText("1 عنصر");
  expect(pageErrors).toEqual([]);
});

test("studio inserts a sourced library washer with its real dimensions", async ({ page }) => {
  const register = await page.request.post("/api/auth/register", {
    headers: { Origin: ORIGIN, "X-Forwarded-For": "10.89.1.9" },
    data: { email: "studio-library@example.com", password: "Walnut-Ember-Signal-27", displayName: "Studio Library" }
  });
  expect(register.status(), await register.text()).toBe(201);
  const created = await page.request.post("/api/projects", {
    headers: { Origin: ORIGIN, "X-Forwarded-For": "10.89.1.10" },
    data: { name: "Library insert", category: "custom-product", model: {
      schemaVersion: 1, domain: "engineering", kind: "custom-product", units: "mm", productName: "Library insert",
      dimensions: { width: 800, height: 600, depth: 500 }, customParts: [], notes: ""
    } }
  });
  const projectId = (await created.json()).project.id as string;
  await page.goto("/engineering/workspace?project=" + projectId + "&mode=studio");
  await expect(page.getByRole("button", { name: /حفظ المشروع/ })).toBeEnabled();
  const studio = page.locator(".blora-studio");
  await studio.getByRole("button", { name: /من المكتبة/ }).click();
  await studio.getByLabel("بحث في المكتبة").fill("ISO7089-M8");
  await studio.getByRole("button", { name: /بحث/ }).click();
  const row = studio.locator(".blora-studio-library li").filter({ hasText: "ISO7089-M8" });
  await row.getByRole("button", { name: "إدراج" }).click();
  await expect(studio.locator(".blora-studio-tree li")).toHaveCount(1);
  await page.getByRole("button", { name: /حفظ المشروع/ }).click();
  await expect(page.getByText(/تم حفظ التصميم/)).toBeVisible();
  const part = (await (await page.request.get("/api/projects/" + projectId)).json()).project.model.customParts[0];
  expect(part.code).toBe("LIB-001");
  expect(part.shape).toBe("ring");
  expect(part.dimensions).toEqual({ width: 16, height: 1.6, depth: 8.4 });
});

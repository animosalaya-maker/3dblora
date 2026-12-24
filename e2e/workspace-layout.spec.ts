import { test, expect } from "@playwright/test";

const ORIGIN = process.env.BELORA_BASE_URL || "http://localhost:3000";

test("workspace is one screen: editor near the top, no page scrolling, side tabs, Latin digits", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  const register = await page.request.post("/api/auth/register", {
    headers: { Origin: ORIGIN, "X-Forwarded-For": "10.93.0.1" },
    data: { email: "layout-e2e@example.com", password: "Harbor-Willow-Lantern-62", displayName: "Layout" }
  });
  expect(register.status(), await register.text()).toBe(201);
  const created = await page.request.post("/api/projects", {
    headers: { Origin: ORIGIN, "X-Forwarded-For": "10.93.0.2" },
    data: { name: "Layout", category: "mechanical", model: { schemaVersion: 1, domain: "engineering", kind: "mechanical", units: "mm", productName: "Layout", dimensions: { width: 100, height: 100, depth: 100 }, customParts: [], notes: "" } }
  });
  expect(created.status(), await created.text()).toBe(201);
  await page.goto("/engineering/workspace?project=" + (await created.json()).project.id);
  await expect(page.getByRole("button", { name: /حفظ المشروع/ })).toBeEnabled();
  const editorTop = await page.locator(".engineering-editor-area").evaluate(el => el.getBoundingClientRect().top);
  expect(editorTop).toBeLessThan(170);
  const scroll = await page.evaluate(() => document.scrollingElement!.scrollHeight - window.innerHeight);
  expect(scroll).toBeLessThanOrEqual(2);
  await expect(page.getByRole("spinbutton", { name: "العرض", exact: true })).toHaveAttribute("lang", "en");
  await page.getByRole("tab", { name: "السجل" }).click();
  await expect(page.locator(".engineering-history")).toBeVisible();
  await page.getByText("تصدير ▾").click();
  await expect(page.getByRole("button", { name: /تصدير رسم DXF/ })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("workspace-1920.png") });
});

test("view switcher shows all dimensions and the all-in-one view", async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  const register = await page.request.post("/api/auth/register", { headers: { Origin: ORIGIN, "X-Forwarded-For": "10.93.0.3" }, data: { email: "views-e2e@example.com", password: "Harbor-Willow-Lantern-63", displayName: "Views" } });
  expect(register.status(), await register.text()).toBe(201);
  const created = await page.request.post("/api/projects", { headers: { Origin: ORIGIN, "X-Forwarded-For": "10.93.0.4" }, data: { name: "Views", category: "custom-product", model: { schemaVersion: 1, domain: "engineering", kind: "custom-product", units: "mm", productName: "Views", dimensions: { width: 600, height: 400, depth: 300 }, customParts: [{ code: "PART-001", name: "Panel", quantity: 2, shape: "box", dimensions: { width: 600, height: 18, depth: 300 }, specification: "" }], notes: "" } } });
  expect(created.status(), await created.text()).toBe(201);
  await page.goto("/engineering/workspace?project=" + (await created.json()).project.id);
  await expect(page.getByRole("button", { name: /حفظ المشروع/ })).toBeEnabled();
  await page.getByRole("tab", { name: /المقاسات/ }).click();
  const table = page.getByRole("region", { name: "جدول المقاسات" });
  await expect(table).toContainText("600 × 18 × 300");
  await page.getByRole("tab", { name: /الكل/ }).click();
  await expect(page.locator(".view-all .belora-cad")).toBeVisible();
  await expect(page.locator(".view-all .blora-studio-viewport")).toBeVisible();
  await expect(page.locator(".view-all .dimensions-view")).toBeVisible();
});

test("workspace fits small and very large screens; wheel over the drawing zooms without scrolling anything", async ({ page }, testInfo) => {
  const register = await page.request.post("/api/auth/register", { headers: { Origin: ORIGIN, "X-Forwarded-For": "10.93.0.7" }, data: { email: "fit-e2e@example.com", password: "Harbor-Willow-Lantern-67", displayName: "Fit" } });
  expect(register.status(), await register.text()).toBe(201);
  const created = await page.request.post("/api/projects", { headers: { Origin: ORIGIN, "X-Forwarded-For": "10.93.0.8" }, data: { name: "Fit", category: "mechanical", model: { schemaVersion: 1, domain: "engineering", kind: "mechanical", units: "mm", productName: "Fit", dimensions: { width: 100, height: 100, depth: 100 }, customParts: [], notes: "" } } });
  expect(created.status(), await created.text()).toBe(201);
  const url = "/engineering/workspace?project=" + (await created.json()).project.id;
  for (const [width, height] of [[1366, 768], [2560, 1271]]) {
    await page.setViewportSize({ width, height });
    await page.goto(url);
    await expect(page.getByRole("button", { name: /حفظ المشروع/ })).toBeEnabled();
    await page.getByRole("tab", { name: /^Draft/ }).click();
    const svg = page.locator(".belora-cad-canvas svg");
    await expect(svg).toBeVisible();
    const measure = () => page.evaluate(() => {
      const area = document.querySelector(".engineering-editor-area")!;
      return { page: document.scrollingElement!.scrollHeight - window.innerHeight, area: area.scrollHeight - area.clientHeight, areaTop: area.scrollTop, bottom: document.querySelector(".belora-cad")!.getBoundingClientRect().bottom };
    });
    const before = await measure();
    expect(before.page, "page must not scroll").toBeLessThanOrEqual(2);
    expect(before.area, "editor must not scroll").toBeLessThanOrEqual(2);
    expect(before.bottom).toBeLessThanOrEqual(height + 1);
    const box = (await svg.boundingBox())!;
    expect(box.height).toBeGreaterThan(height > 1000 ? 500 : 180);
    const viewBox = await svg.getAttribute("viewBox");
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.wheel(0, 400);
    await expect.poll(() => svg.getAttribute("viewBox")).not.toBe(viewBox);
    const after = await measure();
    expect(after.areaTop).toBe(0);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    await page.screenshot({ path: testInfo.outputPath(`workspace-${width}.png`) });
  }
});

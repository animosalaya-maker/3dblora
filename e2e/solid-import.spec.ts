import { test, expect } from "@playwright/test";
import path from "node:path";

const ORIGIN = process.env.BELORA_BASE_URL || "http://localhost:3000";

test.use({ viewport: { width: 1400, height: 1000 } });

test("a STEP file from another CAD program is imported as a real solid and stays private", async ({ page, browser }) => {
  test.setTimeout(120_000);
  const headers = { Origin: ORIGIN, "X-Forwarded-For": "10.89.13.1" };
  const register = await page.request.post("/api/auth/register", { headers, data: { email: "importer@example.com", password: "Granite-Harbor-Window-67", displayName: "Importer" } });
  expect(register.status(), await register.text()).toBe(201);
  const created = await page.request.post("/api/projects", { headers, data: { name: "Import", category: "custom-product", model: {
    schemaVersion: 1, domain: "engineering", kind: "custom-product", units: "mm", productName: "Import",
    dimensions: { width: 600, height: 900, depth: 400 }, parameters: {}, customParts: [], notes: ""
  } } });
  expect(created.status(), await created.text()).toBe(201);
  const projectId = (await created.json()).project.id as string;

  // Not a CAD file → refused.
  const junk = await page.request.post("/api/cad-models?name=x&projectId=" + projectId, { headers: { ...headers, "Content-Type": "application/octet-stream" }, data: Buffer.from("hello") });
  expect(junk.status()).toBe(400);

  await page.goto("/engineering/workspace?project=" + projectId + "&mode=solid");
  const designer = page.locator(".solid-designer");
  await designer.getByLabel("استيراد ملف STEP أو STL").setInputFiles(path.join(__dirname, "fixtures", "bracket.step"));
  // 60×40×8 plate + 60×8×40 upright − overlap − two Ø6 holes ≈ 34.1 cm³
  await expect(designer.locator(".solid-toolbar")).toContainText("34.1 cm³", { timeout: 90_000 });
  await expect(designer.getByRole("button", { name: "bracket", exact: true })).toBeVisible();

  await page.getByRole("button", { name: /حفظ المشروع/ }).click();
  await expect(page.getByText(/تم حفظ التصميم/)).toBeVisible();
  const saved = await (await page.request.get("/api/projects/" + projectId)).json();
  const feature = saved.project.model.solids[0].features[0];
  expect(feature.op).toBe("import");
  expect((await page.request.get("/api/cad-models/" + feature.model)).status()).toBe(200);

  // Another account cannot read the file.
  const other = await browser.newContext({ baseURL: ORIGIN });
  const stranger = await other.request.post("/api/auth/register", { headers: { Origin: ORIGIN, "X-Forwarded-For": "10.89.13.2" }, data: { email: "stranger@example.com", password: "Granite-Harbor-Window-68", displayName: "Stranger" } });
  expect(stranger.status()).toBe(201);
  expect((await other.request.get("/api/cad-models/" + feature.model)).status()).toBe(404);
  await other.close();
});

test("parts library: browse, insert a real part, licences page", async ({ page }) => {
  test.setTimeout(120_000);
  const index = await page.request.get("/parts/index.json");
  test.skip(!index.ok(), "parts library not built into this server");
  const items = (await index.json()).items as { id: string; name: string }[];
  expect(items.length).toBeGreaterThan(1000);
  const headers = { Origin: ORIGIN, "X-Forwarded-For": "10.89.14.1" };
  expect((await page.request.post("/api/auth/register", { headers, data: { email: "library@example.com", password: "Granite-Harbor-Window-69", displayName: "Lib" } })).status()).toBe(201);
  await page.goto("/engineering/workspace?mode=solid");
  const designer = page.locator(".solid-designer");
  await designer.locator(".parts-library summary").click();
  await designer.getByLabel("بحث في المكتبة").fill("608ZZ");
  await designer.locator(".parts-results li").first().getByRole("button").click();
  await expect(designer.locator(".solid-toolbar")).toContainText("cm³", { timeout: 90_000 });
  await expect(designer.locator(".solid-view .solid-error")).toHaveCount(0);
  await page.goto("/licenses");
  await expect(page.getByRole("heading", { name: "التراخيص والمصادر" })).toBeVisible();
});

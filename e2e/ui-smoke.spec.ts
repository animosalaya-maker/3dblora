import { test, expect, type Page, type APIRequestContext } from "@playwright/test";

// One signed-in user walks through the main BELORA flows in a real browser.
// Uncaught page errors fail the test; console errors are attached to the report.

const ORIGIN = process.env.BELORA_BASE_URL || "http://localhost:3000";
let ipCounter = 0;
const headers = () => ({ Origin: ORIGIN, "X-Forwarded-For": "10.88.0." + (++ipCounter) });

const cabinetModel = { width: 2400, height: 2200, depth: 600, doors: 4, shelves: 3, thickness: 18, finish: "oak" };
const wheelchairModel = {
  schemaVersion: 1, domain: "engineering", kind: "wheelchair", units: "mm",
  productName: "UI smoke wheelchair", dimensions: { width: 650, height: 950, depth: 1050 }, customParts: [], notes: ""
};

function watchErrors(page: Page) {
  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];
  page.on("pageerror", error => pageErrors.push(error.message));
  page.on("console", message => { if (message.type() === "error") consoleErrors.push(message.text()); });
  return { pageErrors, consoleErrors };
}

async function createProject(request: APIRequestContext, body: Record<string, unknown>): Promise<string> {
  const response = await request.post("/api/projects", { headers: headers(), data: body });
  expect(response.status(), await response.text()).toBe(201);
  return (await response.json()).project.id as string;
}

test.describe.configure({ mode: "serial" });

test("signed-in user can use dashboard, both editors, saving, conflicts and exports", async ({ page, context }, testInfo) => {
  const errors = watchErrors(page);
  const request = page.request;

  // Register (the session cookie lands in this browser context).
  const register = await request.post("/api/auth/register", {
    headers: headers(),
    data: { email: "ui-smoke@example.com", password: "Copper-Lantern-Harbor-84", displayName: "UI Smoke" }
  });
  expect(register.status(), await register.text()).toBe(201);

  // Dashboard
  const cabinetId = await createProject(request, { name: "UI smoke cabinet", category: "wardrobe", model: cabinetModel });
  await page.goto("/");
  await expect(page.getByText("UI smoke cabinet").first()).toBeVisible();

  // Cabinet editor: loads, renders, saves version 1
  await page.goto("/editor?project=" + cabinetId);
  await expect(page.getByRole("button", { name: /حفظ المشروع/ })).toBeEnabled();
  await page.getByRole("button", { name: /حفظ المشروع/ }).click();
  await expect(page.getByText(/تم حفظ التصميم · النسخة 1/)).toBeVisible();

  // Conflict: a second tab still on version 1 while this tab saves version 2
  const secondTab = await context.newPage();
  const secondErrors = watchErrors(secondTab);
  await secondTab.goto("/editor?project=" + cabinetId);
  await expect(secondTab.getByRole("button", { name: /حفظ المشروع/ })).toBeEnabled();
  await page.getByRole("button", { name: /حفظ المشروع/ }).click();
  await expect(page.getByText(/تم حفظ التصميم · النسخة 2/)).toBeVisible();
  await secondTab.getByRole("button", { name: /حفظ المشروع/ }).click();
  await expect(secondTab.getByText(/حُفظ هذا المشروع من مكان آخر \(النسخة 2\)/)).toBeVisible();
  const versions = await request.get("/api/projects/" + cabinetId + "/versions");
  expect((await versions.json()).versions[0].version).toBe(2);
  await secondTab.close();

  // Cabinet exports
  const pdf = await request.get("/api/projects/" + cabinetId + "/export/pdf");
  expect(pdf.status()).toBe(200);
  expect((await pdf.body()).subarray(0, 4).toString()).toBe("%PDF");
  const dxf = await request.get("/api/projects/" + cabinetId + "/export/dxf");
  expect(dxf.status()).toBe(200);
  expect((await dxf.text())).toContain("SECTION");
  expect((await request.get("/api/projects/" + cabinetId + "/cut-list")).status()).toBe(200);

  // Engineering: section list, workspace loads and saves, engineering exports
  await page.goto("/engineering");
  await expect(page.getByText("كرسي متحرك").first()).toBeVisible();
  const engineeringId = await createProject(request, { name: "UI smoke wheelchair", category: "wheelchair", model: wheelchairModel });
  await page.goto("/engineering/workspace?project=" + engineeringId);
  await expect(page.getByRole("button", { name: /حفظ المشروع/ })).toBeEnabled();
  await page.getByRole("button", { name: /حفظ المشروع/ }).click();
  await expect(page.getByText(/تم حفظ التصميم ونسخة من سجل التعديلات/)).toBeVisible();
  const engineeringPdf = await request.get("/api/projects/" + engineeringId + "/export/engineering-pdf");
  expect(engineeringPdf.status()).toBe(200);
  expect((await engineeringPdf.body()).subarray(0, 4).toString()).toBe("%PDF");
  expect((await request.get("/api/projects/" + engineeringId + "/export/engineering-dxf")).status()).toBe(200);

  // Account page
  await page.goto("/account");
  await expect(page.getByText("ui-smoke@example.com").first()).toBeVisible();

  const allConsoleErrors = [...errors.consoleErrors, ...secondErrors.consoleErrors];
  if (allConsoleErrors.length) await testInfo.attach("console-errors", { body: allConsoleErrors.join("\n"), contentType: "text/plain" });
  expect([...errors.pageErrors, ...secondErrors.pageErrors], "uncaught page errors").toEqual([]);
});

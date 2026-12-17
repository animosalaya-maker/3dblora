import { test, expect } from "@playwright/test";

const ORIGIN = process.env.BELORA_BASE_URL || "http://localhost:3000";
const json = { Origin: ORIGIN, "Content-Type": "application/json" };

test("work done offline is kept on the device and uploaded when the connection returns", async ({ page, context }) => {
  const register = await page.request.post("/api/auth/register", {
    headers: { ...json, "X-Forwarded-For": "10.89.6.1" },
    data: { email: "offline@example.com", password: "Cobalt-Meadow-Lantern-64", displayName: "Offline" }
  });
  expect(register.status(), await register.text()).toBe(201);
  const created = await page.request.post("/api/projects", { headers: json, data: { name: "Offline", category: "custom-product", model: {
    schemaVersion: 1, domain: "engineering", kind: "custom-product", units: "mm", productName: "Offline",
    dimensions: { width: 600, height: 900, depth: 400 }, parameters: {}, customParts: [], notes: ""
  } } });
  expect(created.status(), await created.text()).toBe(201);
  const projectId = (await created.json()).project.id as string;
  await page.goto("/engineering/workspace?project=" + projectId + "&mode=draft");
  await expect(page.getByRole("button", { name: /حفظ المشروع/ })).toBeEnabled();

  await context.setOffline(true);
  await expect(page.locator(".engineering-offline")).toContainText("غير متصل");
  const board = page.locator(".belora-cad");
  await board.locator(".belora-cad-tools").getByRole("button", { name: "خط", exact: true }).click();
  const canvas = board.locator(".belora-cad-canvas svg");
  await canvas.scrollIntoViewIfNeeded();
  const box = await canvas.boundingBox();
  if (!box) throw new Error("canvas not visible");
  await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.4);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.4, { steps: 6 });
  await page.mouse.up();
  await page.getByRole("button", { name: /حفظ المشروع/ }).click();
  await expect(page.getByText(/حُفظ التصميم على هذا الجهاز/)).toBeVisible();
  expect(await page.evaluate(id => localStorage.getItem("blora-offline:" + id) !== null, projectId)).toBe(true);

  await context.setOffline(false);
  await expect(page.getByText("تم حفظ التصميم ونسخة من سجل التعديلات.")).toBeVisible({ timeout: 15_000 });
  expect(await page.evaluate(id => localStorage.getItem("blora-offline:" + id), projectId)).toBeNull();
  const versions = await (await page.request.get("/api/projects/" + projectId + "/versions")).json();
  expect(versions.versions.length).toBe(1);
  expect(versions.versions[0].model.cadDrawing.shapes.length).toBe(1);
});

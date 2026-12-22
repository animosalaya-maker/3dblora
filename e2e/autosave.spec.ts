import { test, expect } from "@playwright/test";

const ORIGIN = process.env.BELORA_BASE_URL || "http://localhost:3000";
const json = { Origin: ORIGIN, "Content-Type": "application/json" };

test("changes are saved automatically a minute after the last edit", async ({ page }) => {
  const register = await page.request.post("/api/auth/register", {
    headers: { ...json, "X-Forwarded-For": "10.89.8.1" },
    data: { email: "autosave@example.com", password: "Willow-Copper-Stream-73", displayName: "Autosave" }
  });
  expect(register.status(), await register.text()).toBe(201);
  const created = await page.request.post("/api/projects", { headers: json, data: { name: "Autosave", category: "custom-product", model: {
    schemaVersion: 1, domain: "engineering", kind: "custom-product", units: "mm", productName: "Autosave",
    dimensions: { width: 600, height: 900, depth: 400 }, parameters: {}, customParts: [], notes: ""
  } } });
  expect(created.status(), await created.text()).toBe(201);
  const projectId = (await created.json()).project.id as string;
  await page.clock.install();
  await page.goto("/engineering/workspace?project=" + projectId + "&mode=draft");
  await expect(page.getByRole("button", { name: /حفظ المشروع/ })).toBeEnabled();
  const autosave = page.locator(".engineering-autosave");
  await expect(autosave.getByRole("checkbox")).toBeChecked();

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
  await expect(autosave).toContainText("سيُحفظ بعد دقيقة");

  await page.clock.fastForward(61_000);
  await expect(autosave).toContainText("حُفظ تلقائياً", { timeout: 15_000 });
  const versions = await (await page.request.get("/api/projects/" + projectId + "/versions")).json();
  expect(versions.versions[0].note).toBe("حفظ تلقائي");
  expect(versions.versions[0].model.cadDrawing.shapes.length).toBe(1);
});

import { test, expect } from "@playwright/test";

const ORIGIN = process.env.BELORA_BASE_URL || "http://localhost:3000";

test.use({ viewport: { width: 1400, height: 1000 } });

test("solid designer builds real B-rep parts, edits a feature and exports STEP and STL", async ({ page }) => {
  test.setTimeout(120_000);
  const register = await page.request.post("/api/auth/register", {
    headers: { Origin: ORIGIN, "X-Forwarded-For": "10.89.12.1" },
    data: { email: "solid@example.com", password: "Granite-Harbor-Window-66", displayName: "Solid" }
  });
  expect(register.status(), await register.text()).toBe(201);
  const created = await page.request.post("/api/projects", {
    headers: { Origin: ORIGIN, "X-Forwarded-For": "10.89.12.2" },
    data: { name: "Plate", category: "custom-product", model: {
      schemaVersion: 1, domain: "engineering", kind: "custom-product", units: "mm", productName: "Plate",
      dimensions: { width: 600, height: 900, depth: 400 }, parameters: {}, customParts: [], notes: "",
      solids: [{ id: "P1", name: "Plate", material: "فولاذ", features: [
        { op: "box", w: 100, d: 60, h: 10, mode: "new" },
        { op: "hole", x: 0, y: 0, r: 10 }
      ] }, { id: "P2", name: "Pin", material: "فولاذ", parent: "P1", quantity: 4, joint: { type: "revolute", axis: "z" }, features: [
        { op: "cylinder", r: 12, h: 30, mode: "new", at: { x: 0, y: 0, z: 0 } }
      ] }]
    } }
  });
  expect(created.status(), await created.text()).toBe(201);
  const projectId = (await created.json()).project.id as string;
  await page.goto("/engineering/workspace?project=" + projectId + "&mode=solid");
  const designer = page.locator(".solid-designer");
  await designer.getByRole("button", { name: /Plate/ }).first().click();
  // 100×60×10 minus a Ø20 hole = 56858.4 mm³ → 56.9 cm³; steel 7850 kg/m³ → 0.446 kg
  await expect(designer.locator(".solid-toolbar")).toContainText("56.9 cm³", { timeout: 90_000 });
  await expect(designer.locator(".solid-toolbar")).toContainText("0.446 kg");
  await expect(designer.locator(".solid-canvas canvas")).toBeVisible();

  // "How it is made": a steel plate is milled out of a stock block, with the steps listed.
  await designer.getByRole("button", { name: /كيف بتنصنع/ }).click();
  await expect(designer.locator(".make-caption")).not.toBeEmpty({ timeout: 30_000 });
  await expect(designer.locator(".make-head")).toContainText("Plate");
  await designer.getByRole("button", { name: "إغلاق" }).click();
  await expect(designer.locator(".make-overlay")).toHaveCount(0);

  // Change the hole radius: the volume follows.
  const hole = designer.locator(".solid-features > li").nth(1);
  await hole.getByLabel("نصف القطر").fill("5");
  await expect(designer.locator(".solid-toolbar")).toContainText("59.2 cm³", { timeout: 30_000 });

  const stepDownload = page.waitForEvent("download");
  await designer.getByRole("button", { name: "STEP", exact: true }).click();
  const step = await stepDownload;
  expect(step.suggestedFilename()).toBe("Plate.step");
  const stepText = await (await step.createReadStream()).toArray();
  expect(Buffer.concat(stepText).toString("utf8", 0, 13)).toBe("ISO-10303-21;");
  const stlDownload = page.waitForEvent("download");
  await designer.getByRole("button", { name: "STL", exact: true }).click();
  expect((await stlDownload).suggestedFilename()).toBe("Plate.stl");

  // The Ø24 pin overlaps the plate around the Ø10 hole radius → interference; then the parts list.
  await designer.getByRole("button", { name: "فحص التداخل" }).click();
  await expect(designer.locator(".solid-view .solid-error")).toContainText("تداخل بين: Plate وPin", { timeout: 60_000 });
  await designer.getByRole("button", { name: /قائمة القطع/ }).click();
  await expect(designer.locator(".solid-bom tbody tr")).toHaveCount(2);
  await expect(designer.locator(".solid-bom tbody tr").nth(1)).toContainText("Pin");
  await designer.getByRole("button", { name: /تشغيل الحركة/ }).click();
  await expect(designer.getByRole("button", { name: /إيقاف الحركة/ })).toBeVisible();

  await page.getByRole("button", { name: /حفظ المشروع/ }).click();
  await expect(page.getByText(/تم حفظ التصميم/)).toBeVisible();
  const saved = await (await page.request.get("/api/projects/" + projectId)).json();
  expect(saved.project.model.solids[0].features[1].r).toBe(5);
  expect(saved.project.model.solids[1].parent).toBe("P1");
});

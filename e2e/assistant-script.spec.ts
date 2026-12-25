import { test, expect } from "@playwright/test";

const ORIGIN = process.env.BELORA_BASE_URL || "http://localhost:3000";

// The assistant can answer a drawing request with an AutoCAD script: the preview shows what it adds and
// offers the script as a .scr file. (The Gemini call itself is replaced by a fixed answer here.)
test("assistant script: preview, download the .scr, apply to the drawing", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  const register = await page.request.post("/api/auth/register", {
    headers: { Origin: ORIGIN, "X-Forwarded-For": "10.91.7.1" },
    data: { email: "assistant-script@example.com", password: "Cedar-Quartz-Harbor-91", displayName: "Assistant Script" }
  });
  expect(register.status(), await register.text()).toBe(201);
  const created = await page.request.post("/api/projects", {
    headers: { Origin: ORIGIN, "X-Forwarded-For": "10.91.7.2" },
    data: { name: "غرفة", category: "custom-product", model: {
      schemaVersion: 1, domain: "engineering", kind: "custom-product", units: "mm", productName: "غرفة",
      dimensions: { width: 800, height: 600, depth: 500 }, customParts: [], notes: "", cadDrawing: { layers: ["0"], shapes: [] }
    } }
  });
  expect(created.status(), await created.text()).toBe(201);
  const projectId = (await created.json()).project.id as string;
  const script = "-LAYER M Walls\n\nRECTANG 0,0 4000,3000\nCIRCLE 2000,1500 300";
  await page.route("**/api/assistant/engineering", async route => {
    const model = structuredClone(route.request().postDataJSON().model) as { cadDrawing: { shapes: unknown[]; layers: string[] } };
    model.cadDrawing = { layers: ["0", "Walls"], shapes: [
      { id: 0, type: "rect", layer: "Walls", points: [{ x: 0, y: 0 }, { x: 4000, y: -3000 }] },
      { id: 1, type: "circle", layer: "Walls", points: [{ x: 2000, y: -1500 }, { x: 2300, y: -1500 }] }] };
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({
      reply: "رسمت الغرفة بسكربت.", model, commands: [{ script }], changes: ["سكربت أوتوكاد: 3 أمر، 2 عنصر"], applied: true, script }) });
  });
  await page.goto("/engineering/workspace?project=" + projectId);
  await expect(page.getByRole("button", { name: /حفظ المشروع/ })).toBeEnabled();
  await page.getByRole("button", { name: "المساعد", exact: true }).click();
  await page.locator(".engineering-assistant form textarea").fill("ارسم غرفة 4×3 متر بسكربت");
  await page.locator(".engineering-assistant form button[type=submit]").click();
  await expect(page.locator(".engineering-assistant-preview")).toContainText("سكربت أوتوكاد");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "تنزيل السكربت .scr" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("غرفة.scr");
  const text = Buffer.concat(await (await file.createReadStream()).toArray()).toString("utf8");
  expect(text).toContain("RECTANG 0,0 4000,3000\r\n");
  await page.getByRole("button", { name: "تطبيق التعديلات" }).click();
  await page.getByRole("button", { name: /حفظ المشروع/ }).click();
  await expect(page.getByText(/تم حفظ التصميم/)).toBeVisible();
  const saved = await (await page.request.get("/api/projects/" + projectId)).json();
  expect(saved.project.model.cadDrawing.shapes.length).toBe(2);
  expect(saved.project.model.cadDrawing.layers).toContain("Walls");
  expect(errors).toEqual([]);
});

import { test, expect, type Page } from "@playwright/test";

// BELORA Draft: draw with the mouse, then Trim, Offset, Mirror and Undo in a real browser.

const ORIGIN = process.env.BELORA_BASE_URL || "http://localhost:3000";

async function shapeCount(page: Page): Promise<number> {
  const text = await page.locator(".belora-cad-status").getByText(/^\d+ عنصر$/).textContent();
  return Number((text ?? "").replace(/\D/g, ""));
}

test("draft modify tools: trim, offset, mirror, undo", async ({ page }) => {
  const pageErrors: string[] = [];
  page.on("pageerror", error => pageErrors.push(error.message));

  const register = await page.request.post("/api/auth/register", {
    headers: { Origin: ORIGIN, "X-Forwarded-For": "10.89.0.1" },
    data: { email: "draft-e2e@example.com", password: "Granite-Meadow-Compass-57", displayName: "Draft E2E" }
  });
  expect(register.status(), await register.text()).toBe(201);
  const created = await page.request.post("/api/projects", {
    headers: { Origin: ORIGIN, "X-Forwarded-For": "10.89.0.2" },
    data: { name: "Draft modify", category: "wheelchair", model: {
      schemaVersion: 1, domain: "engineering", kind: "wheelchair", units: "mm", productName: "Draft modify",
      dimensions: { width: 650, height: 950, depth: 1050 }, customParts: [], notes: ""
    } }
  });
  expect(created.status(), await created.text()).toBe(201);
  const projectId = (await created.json()).project.id as string;

  await page.goto("/engineering/workspace?project=" + projectId);
  // The drawing board remounts once the project has loaded; wait for that before drawing.
  await expect(page.getByRole("button", { name: /حفظ المشروع/ })).toBeEnabled();
  const board = page.locator(".belora-cad");
  const canvas = board.locator(".belora-cad-canvas svg");
  // Clicking toolbar buttons can scroll the page, so the canvas is measured right before every pointer action.
  const at = async (fx: number, fy: number) => {
    await canvas.scrollIntoViewIfNeeded();
    const box = await canvas.boundingBox();
    if (!box) throw new Error("drawing canvas not visible");
    return { x: box.x + box.width * fx, y: box.y + box.height * fy };
  };
  const drag = async (fromF: [number, number], toF: [number, number]) => {
    const from = await at(...fromF), to = await at(...toF);
    await page.mouse.move(from.x, from.y); await page.mouse.down();
    await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 4 });
    await page.mouse.move(to.x, to.y, { steps: 4 }); await page.mouse.up();
  };
  const click = async (fx: number, fy: number) => { const p = await at(fx, fy); await page.mouse.click(p.x, p.y); };
  const centre = await at(0.5, 0.5);
  const target = await page.evaluate(([x, y]) => { const el = document.elementFromPoint(x, y); return el?.closest(".belora-cad-canvas svg") ? "svg" : (el?.tagName ?? "none"); }, [centre.x, centre.y]);
  expect(target, "mouse must land on the drawing canvas").toBe("svg");
  const tool = (name: string) => board.locator(".belora-cad-tools").getByRole("button", { name, exact: true }).click();

  const start = await shapeCount(page);
  await tool("خط");
  await drag([0.2, 0.5], [0.8, 0.5]);           // A: horizontal
  await drag([0.4, 0.3], [0.4, 0.7]);           // B: vertical, crosses A
  await drag([0.6, 0.3], [0.6, 0.7]);           // C: vertical, crosses A
  await expect.poll(() => shapeCount(page)).toBe(start + 3);

  // Trim the middle of A between B and C: A becomes two pieces.
  await tool("قص");
  await click(0.5, 0.5);
  await expect(board.getByText("تم قص الجزء المحدد.")).toBeVisible();
  await expect.poll(() => shapeCount(page)).toBe(start + 4);

  // Offset B by 20 mm to the right.
  await board.getByLabel("مسافة الإزاحة الموازية بالملليمتر").fill("20");
  await tool("إزاحة موازية");
  await click(0.4, 0.35);
  await expect(board.getByText("الآن انقر على الجهة التي تريد الإزاحة نحوها.")).toBeVisible();
  await click(0.47, 0.35);
  await expect(board.getByText(/تمت الإزاحة 20 mm/)).toBeVisible();
  await expect.poll(() => shapeCount(page)).toBe(start + 5);

  // Mirror the new offset line, keeping the original.
  await board.getByRole("button", { name: /عكس أفقي/ }).click();
  await expect(board.getByText("تم إنشاء نسخة معكوسة.")).toBeVisible();
  await expect.poll(() => shapeCount(page)).toBe(start + 6);

  // Undo the mirror.
  await page.keyboard.press("Control+z");
  await expect.poll(() => shapeCount(page)).toBe(start + 5);

  expect(pageErrors, "uncaught page errors").toEqual([]);
});

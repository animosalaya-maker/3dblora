import { test, expect, type Page } from "@playwright/test";

// BLORA CAD Draft ribbon: ellipse, measure area/distance, hatch, chamfer, explode, diameter, scale, array, command search.

const ORIGIN = process.env.BELORA_BASE_URL || "http://localhost:3000";

async function shapeCount(page: Page): Promise<number> {
  const text = await page.locator(".belora-cad-status").getByText(/^\d+ عنصر$/).textContent();
  return Number((text ?? "").replace(/\D/g, ""));
}

test("draft ribbon tools all work", async ({ page }) => {
  const pageErrors: string[] = [];
  page.on("pageerror", error => pageErrors.push(error.message));
  const register = await page.request.post("/api/auth/register", {
    headers: { Origin: ORIGIN, "X-Forwarded-For": "10.89.4.1" },
    data: { email: "draft-tools@example.com", password: "Granite-Meadow-Compass-57", displayName: "Draft Tools" }
  });
  expect(register.status(), await register.text()).toBe(201);
  const created = await page.request.post("/api/projects", {
    headers: { Origin: ORIGIN, "X-Forwarded-For": "10.89.4.2" },
    data: { name: "Draft tools", category: "wheelchair", model: {
      schemaVersion: 1, domain: "engineering", kind: "wheelchair", units: "mm", productName: "Draft tools",
      dimensions: { width: 650, height: 950, depth: 1050 }, customParts: [], notes: ""
    } }
  });
  expect(created.status(), await created.text()).toBe(201);
  const projectId = (await created.json()).project.id as string;
  await page.goto("/engineering/workspace?project=" + projectId);
  await expect(page.getByRole("button", { name: /حفظ المشروع/ })).toBeEnabled();

  const board = page.locator(".belora-cad");
  const canvas = board.locator(".belora-cad-canvas svg");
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
  const tool = (name: string) => board.locator(".belora-cad-tools").getByRole("button", { name, exact: true }).click();
  const notice = board.locator(".cad-modify-notice");

  const start = await shapeCount(page);
  await tool("مستطيل");
  await drag([0.15, 0.2], [0.4, 0.6]);
  await expect.poll(() => shapeCount(page)).toBe(start + 1);

  await tool("مساحة");
  await click(0.27, 0.4);
  await expect(notice).toContainText("المساحة:");

  await tool("تهشير");
  await click(0.27, 0.4);
  await expect(notice).toContainText("تم تهشير الشكل");
  const afterHatch = await shapeCount(page);
  expect(afterHatch).toBeGreaterThan(start + 1);
  await board.getByRole("button", { name: "تراجع سريع" }).click();
  await expect.poll(() => shapeCount(page)).toBe(start + 1);

  await tool("شطف");
  await click(0.15, 0.4);
  await expect(notice).toContainText("تم شطف الزوايا");

  await tool("تفجير");
  await click(0.27, 0.2);
  await expect(notice).toContainText("تم تفجير العنصر إلى 8 خطوط");
  await expect.poll(() => shapeCount(page)).toBe(start + 8);

  await tool("قطع ناقص");
  await drag([0.55, 0.2], [0.8, 0.5]);
  await expect.poll(() => shapeCount(page)).toBe(start + 9);

  await tool("دائرة");
  await drag([0.6, 0.75], [0.65, 0.75]);
  await tool("قطر");
  await click(0.65, 0.75);
  await expect(notice).toContainText("تمت إضافة بُعد القطر");

  await tool("مسافة");
  await click(0.1, 0.9);
  await click(0.3, 0.9);
  await expect(notice).toContainText("المسافة:");

  await tool("تحديد");
  await click(0.55, 0.35);
  await board.getByLabel("عدد صفوف الصفّ").fill("2");
  await board.getByLabel("عدد أعمدة الصفّ").fill("2");
  const beforeArray = await shapeCount(page);
  await tool("صفّ");
  await expect(notice).toContainText("تم إنشاء 3 نسخة");
  await expect.poll(() => shapeCount(page)).toBe(beforeArray + 3);

  await board.getByLabel("ابحث عن أمر").fill("جدول");
  await board.getByLabel("ابحث عن أمر").press("Enter");
  await click(0.85, 0.85);
  await expect(notice).toContainText("تمت إضافة جدول 3 × 4");

  expect(pageErrors).toEqual([]);
});

import { test, expect, type Page } from "@playwright/test";

const ORIGIN = process.env.BELORA_BASE_URL || "http://localhost:3000";

async function shapeCount(page: Page): Promise<number> {
  const text = await page.locator(".belora-cad-status").getByText(/^\d+ عنصر$/).textContent();
  return Number((text ?? "").replace(/\D/g, ""));
}

test.use({ viewport: { width: 1400, height: 1000 } });

test("architecture tools draw rooms, walls, doors, windows, columns and stairs", async ({ page }) => {
  const register = await page.request.post("/api/auth/register", {
    headers: { Origin: ORIGIN, "X-Forwarded-For": "10.89.7.1" },
    data: { email: "draft-arch@example.com", password: "Granite-Harbor-Window-61", displayName: "Arch" }
  });
  expect(register.status(), await register.text()).toBe(201);
  const created = await page.request.post("/api/projects", {
    headers: { Origin: ORIGIN, "X-Forwarded-For": "10.89.7.2" },
    data: { name: "House plan", category: "custom-product", model: {
      schemaVersion: 1, domain: "engineering", kind: "custom-product", units: "mm", productName: "House plan",
      dimensions: { width: 600, height: 900, depth: 400 }, parameters: {}, customParts: [], notes: ""
    } }
  });
  expect(created.status(), await created.text()).toBe(201);
  const projectId = (await created.json()).project.id as string;
  await page.goto("/engineering/workspace?project=" + projectId + "&mode=draft");
  await expect(page.getByRole("button", { name: /حفظ المشروع/ })).toBeEnabled();

  const board = page.locator(".belora-cad");
  // Full-screen board so the whole canvas is inside the browser window.
  await board.locator(".cad-view-toggles").getByRole("button", { name: /ملء الشاشة/ }).click();
  await board.getByRole("tab", { name: "عمارة" }).click();
  await expect(board.getByRole("button", { name: "جدار", exact: true })).toBeVisible();
  const canvas = board.locator(".belora-cad-canvas svg");
  await canvas.scrollIntoViewIfNeeded();
  const first = await canvas.boundingBox();
  if (!first) throw new Error("canvas not visible");
  await page.mouse.move(first.x + first.width / 2, first.y + first.height / 2);
  for (let i = 0; i < 16; i++) await page.mouse.wheel(0, 300);
  // Zooming must not scroll the page; measure the canvas again afterwards anyway.
  await canvas.scrollIntoViewIfNeeded();
  const box = await canvas.boundingBox();
  if (!box) throw new Error("canvas not visible");
  // Work in drawing coordinates (mm): convert with the SVG's own screen matrix.
  const screen = (x: number, y: number) => canvas.evaluate((svg, [px, py]) => {
    const element = svg as SVGSVGElement;
    const point = element.createSVGPoint(); point.x = px; point.y = py;
    const m = element.getScreenCTM()!; const q = point.matrixTransform(m);
    return { x: q.x, y: q.y };
  }, [x, y] as [number, number]);
  const drag = async (from: [number, number], to: [number, number]) => {
    const a = await screen(...from), b = await screen(...to);
    for (const p of [a, b]) expect(p.x > box.x && p.x < box.x + box.width && p.y > box.y && p.y < box.y + box.height).toBe(true);
    await page.mouse.move(a.x, a.y); await page.mouse.down();
    await page.mouse.move(b.x, b.y, { steps: 8 }); await page.mouse.up();
  };
  const click = async (x: number, y: number) => { const p = await screen(x, y); await page.mouse.click(p.x, p.y); };
  const origin = await canvas.evaluate(svg => { const v = (svg as SVGSVGElement).viewBox.baseVal; return { x: v.x, y: v.y, w: v.width, h: v.height }; });
  expect(origin.w).toBeGreaterThan(3000);
  const X = (mm: number) => Math.round(origin.x + origin.w * 0.1 + mm), Y = (mm: number) => Math.round(origin.y + origin.h * 0.15 + mm);
  const tool = (name: string) => board.locator(".belora-cad-tools").getByRole("button", { name, exact: true }).click();
  const notice = board.locator(".cad-modify-notice");

  const start = await shapeCount(page);
  await tool("غرفة");
  await drag([X(0), Y(0)], [X(1500), Y(1200)]);
  await expect(notice).toContainText("تمت إضافة غرفة بأربعة جدران.");
  await expect.poll(() => shapeCount(page)).toBe(start + 5);
  await expect(board.locator(".belora-cad-canvas svg text", { hasText: "m²" })).toBeVisible();

  await tool("باب");
  await click(X(700), Y(1300));
  await expect(notice).toContainText("تمت إضافة باب بعرض 900 mm.");

  await tool("نافذة");
  await click(X(800), Y(-100));
  await expect(notice).toContainText("تمت إضافة نافذة بعرض 1200 mm.");

  await tool("جدار");
  await click(X(2000), Y(0));
  await click(X(3000), Y(0));
  await expect(notice).toContainText("تم رسم جدار بطول");
  await page.keyboard.press("Escape");

  await tool("عمود");
  await click(X(2500), Y(700));
  await expect(notice).toContainText("تمت إضافة عمود 300 × 300 mm.");

  await tool("درج");
  await drag([X(2000), Y(1100)], [X(3200), Y(1700)]);
  await expect(notice).toContainText("تمت إضافة درج من");

  const schedule = board.locator(".cad-arch-schedule");
  await expect(schedule).toContainText("المجموع");
  await expect(schedule).toContainText("أبواب: 1");
  await expect(schedule).toContainText("نوافذ: 1");
  const [csv] = await Promise.all([page.waitForEvent("download"), schedule.getByRole("button", { name: /تصدير CSV/ }).click()]);
  expect(csv.suggestedFilename()).toBe("room-schedule.csv");

  // The new layers exist and walls extrude to full-height parts in Studio.
  await expect(board.getByRole("button", { name: /A-WALL/ }).first()).toBeVisible();
  await board.locator(".cad-view-toggles").getByRole("button", { name: /تصغير/ }).click();
  await page.getByRole("tab", { name: /Studio/ }).click();
  await page.getByRole("button", { name: /من Draft/ }).first().click();
  await expect(page.locator(".blora-studio-tree")).toContainText("جدار من الرسم");
});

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
  for (let i = 0; i < 14; i++) await page.mouse.wheel(0, 300);
  // Zooming must not scroll the page; measure the canvas again afterwards anyway.
  await canvas.scrollIntoViewIfNeeded();
  const box = await canvas.boundingBox();
  if (!box) throw new Error("canvas not visible");
  const at = (fx: number, fy: number) => ({ x: box.x + box.width * fx, y: box.y + box.height * fy });
  const viewBox = await canvas.getAttribute("viewBox");
  const [, , vbWidth, vbHeight] = (viewBox ?? "0 0 1 1").split(" ").map(Number);
  expect(vbWidth).toBeGreaterThan(3000);
  // The room's walls sit outside the dragged inner rectangle: their centre line is half a wall (100 mm) out.
  const wallOut = 100 / vbHeight;
  const drag = async (from: [number, number], to: [number, number]) => {
    const a = at(...from), b = at(...to);
    await page.mouse.move(a.x, a.y); await page.mouse.down();
    await page.mouse.move(b.x, b.y, { steps: 8 }); await page.mouse.up();
  };
  const click = async (fx: number, fy: number) => { const p = at(fx, fy); await page.mouse.click(p.x, p.y); };
  const tool = (name: string) => board.locator(".belora-cad-tools").getByRole("button", { name, exact: true }).click();
  const notice = board.locator(".cad-modify-notice");

  const start = await shapeCount(page);
  await tool("غرفة");
  await drag([0.15, 0.2], [0.5, 0.75]);
  await expect(notice).toContainText("تمت إضافة غرفة بأربعة جدران.");
  await expect.poll(() => shapeCount(page)).toBe(start + 5);
  await expect(board.locator(".belora-cad-canvas svg text", { hasText: "m²" })).toBeVisible();

  await tool("باب");
  await click(0.32, 0.75 + wallOut);
  await expect(notice).toContainText("تمت إضافة باب بعرض 900 mm.");

  await tool("نافذة");
  await click(0.4, 0.2 - wallOut);
  await expect(notice).toContainText("تمت إضافة نافذة بعرض 1200 mm.");

  await tool("جدار");
  await click(0.6, 0.2);
  await click(0.9, 0.2);
  await expect(notice).toContainText("تم رسم جدار بطول");
  await page.keyboard.press("Escape");

  await tool("عمود");
  await click(0.75, 0.45);
  await expect(notice).toContainText("تمت إضافة عمود 300 × 300 mm.");

  await tool("درج");
  await drag([0.55, 0.65], [0.95, 0.95]);
  await expect(notice).toContainText("تمت إضافة درج من");

  // The new layers exist and walls extrude to full-height parts in Studio.
  await expect(board.getByRole("button", { name: /A-WALL/ }).first()).toBeVisible();
  await page.getByRole("tab", { name: /Studio/ }).click();
  await page.getByRole("button", { name: /من Draft/ }).first().click();
  await expect(page.locator(".blora-studio-tree")).toContainText("جدار من الرسم");
});

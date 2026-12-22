import { test, expect } from "@playwright/test";

const ORIGIN = process.env.BELORA_BASE_URL || "http://localhost:3000";

test.use({ viewport: { width: 1400, height: 1000 } });

test("parametric constraints reshape lines and are saved with the project", async ({ page }) => {
  const register = await page.request.post("/api/auth/register", {
    headers: { Origin: ORIGIN, "X-Forwarded-For": "10.89.8.1" },
    data: { email: "draft-constraints@example.com", password: "Granite-Harbor-Window-62", displayName: "Param" }
  });
  expect(register.status(), await register.text()).toBe(201);
  const created = await page.request.post("/api/projects", {
    headers: { Origin: ORIGIN, "X-Forwarded-For": "10.89.8.2" },
    data: { name: "Bracket", category: "custom-product", model: {
      schemaVersion: 1, domain: "engineering", kind: "custom-product", units: "mm", productName: "Bracket",
      dimensions: { width: 600, height: 900, depth: 400 }, parameters: {}, customParts: [], notes: "",
      cadDrawing: { layers: ["0"], shapes: [
        { id: 1, type: "line", points: [{ x: 100, y: 100 }, { x: 400, y: 140 }], layer: "0" },
        { id: 2, type: "line", points: [{ x: 420, y: 160 }, { x: 450, y: 420 }], layer: "0" }
      ] }
    } }
  });
  expect(created.status(), await created.text()).toBe(201);
  const projectId = (await created.json()).project.id as string;
  await page.goto("/engineering/workspace?project=" + projectId + "&mode=draft");
  await expect(page.getByRole("button", { name: /حفظ المشروع/ })).toBeEnabled();

  const board = page.locator(".belora-cad");
  await board.locator(".cad-view-toggles").getByRole("button", { name: /ملء الشاشة/ }).click();
  await board.getByRole("tab", { name: "معلمات" }).click();
  const canvas = board.locator(".belora-cad-canvas svg");
  const click = async (x: number, y: number, shift = false) => {
    const p = await canvas.evaluate((svg, [px, py]) => {
      const element = svg as SVGSVGElement;
      const point = element.createSVGPoint(); point.x = px; point.y = py;
      const q = point.matrixTransform(element.getScreenCTM()!);
      return { x: q.x, y: q.y };
    }, [x, y] as [number, number]);
    if (shift) await page.keyboard.down("Shift");
    await page.mouse.click(p.x, p.y);
    if (shift) await page.keyboard.up("Shift");
  };
  const panel = board.locator(".cad-constraints");

  await click(250, 120);
  await panel.getByRole("button", { name: "أفقي", exact: true }).click();
  await panel.getByLabel("قيمة القيد بالملليمتر").fill("300");
  await panel.getByRole("button", { name: "طول", exact: true }).click();
  await click(250, 120);
  await click(435, 290, true);
  await panel.getByRole("button", { name: "تعامد", exact: true }).click();
  await panel.getByRole("button", { name: "وصل الطرفين", exact: true }).click();
  await expect(panel.getByRole("list", { name: "قائمة القيود" }).locator("li")).toHaveCount(4);
  await expect(panel.locator(".cad-constraint-warning")).toHaveCount(0);

  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: /حفظ المشروع/ }).click();
  await expect(page.getByText(/تم حفظ التصميم/)).toBeVisible();
  const saved = await page.request.get("/api/projects/" + projectId);
  expect(saved.status()).toBe(200);
  const drawing = (await saved.json()).project.model.cadDrawing as { shapes: { id: number; points: { x: number; y: number }[] }[]; constraints: { type: string }[] };
  expect(drawing.constraints.map(constraint => constraint.type).sort()).toEqual(["coincident", "horizontal", "length", "perpendicular"]);
  const [a, b] = [drawing.shapes.find(shape => shape.id === 1)!, drawing.shapes.find(shape => shape.id === 2)!];
  expect(Math.abs(a.points[0].y - a.points[1].y)).toBeLessThan(0.05);
  expect(Math.hypot(a.points[1].x - a.points[0].x, a.points[1].y - a.points[0].y)).toBeCloseTo(300, 1);
  expect(Math.abs(b.points[0].x - b.points[1].x)).toBeLessThan(0.05);
  expect(Math.hypot(a.points[1].x - b.points[0].x, a.points[1].y - b.points[0].y)).toBeLessThan(0.05);
});

import { test, expect } from "@playwright/test";
import { insertOpening, roomFromCorners, wallAxis } from "../lib/cad-architecture";
import { floorHeatingAt, mepPoint, type MepShape } from "../lib/cad-mep";

const ORIGIN = process.env.BELORA_BASE_URL || "http://localhost:3000";

test.use({ viewport: { width: 1400, height: 1000 } });

test("services: route electrical and water inside the walls, quantities, 3D view, saved with the project", async ({ page }) => {
  const register = await page.request.post("/api/auth/register", {
    headers: { Origin: ORIGIN, "X-Forwarded-For": "10.89.11.1" },
    data: { email: "draft-mep@example.com", password: "Granite-Harbor-Window-65", displayName: "Mep" }
  });
  expect(register.status(), await register.text()).toBe(201);
  let id = 1; const next = () => id++;
  let shapes: MepShape[] = roomFromCorners({ x: 0, y: 0 }, { x: 4000, y: 3000 }, 200, "مطبخ", next);
  // a door in the right wall
  const right = shapes[1];
  const opening = insertOpening(right, 1500 - (wallAxis(right)!.a.y), 900, "door", next);
  shapes = [...shapes.filter(shape => shape.id !== opening.remove), ...opening.add as MepShape[]];
  const put = (kind: Parameters<typeof mepPoint>[0], x: number, y: number) => shapes.push(...mepPoint(kind, { x, y }, next, shapes));
  put("panel", 150, 1500); put("light", 2000, 1500); put("switch", 150, 2600); put("socket", 1000, 150);
  put("inlet", 3850, 2850); put("drainOut", 3850, 150); put("heater", 3600, 2600);
  put("sink", 2000, 400); put("washer", 3000, 2650); put("oven", 1200, 400);
  put("manifold", 150, 600); put("boiler", 600, 2800);
  shapes.push(...floorHeatingAt(shapes, { x: 2000, y: 1500 }, next).add);
  const created = await page.request.post("/api/projects", {
    headers: { Origin: ORIGIN, "X-Forwarded-For": "10.89.11.2" },
    data: { name: "Kitchen", category: "custom-product", model: {
      schemaVersion: 1, domain: "engineering", kind: "custom-product", units: "mm", productName: "Kitchen",
      dimensions: { width: 600, height: 900, depth: 400 }, parameters: {}, customParts: [], notes: "",
      cadDrawing: { shapes, layers: [...new Set(["0", ...shapes.map(shape => shape.layer)])] }
    } }
  });
  expect(created.status(), await created.text()).toBe(201);
  const projectId = (await created.json()).project.id as string;
  await page.goto("/engineering/workspace?project=" + projectId + "&mode=draft");
  await expect(page.getByRole("button", { name: /حفظ المشروع/ })).toBeEnabled();

  const board = page.locator(".belora-cad");
  await board.getByRole("tab", { name: "تمديدات" }).click();
  await board.getByRole("button", { name: "مدّ الكل" }).click();
  await expect(board.locator(".cad-modify-notice")).toContainText("تم التمديد داخل الجدران");
  const boq = board.locator(".cad-mep-boq");
  await expect(boq.locator("tbody tr").filter({ hasText: "كابل 3×6 mm²" })).toHaveCount(1);
  await expect(boq.locator("tbody tr").filter({ hasText: "ماسورة PPR 20 mm" })).toHaveCount(1);
  await expect(boq.locator("tbody tr").filter({ hasText: "ماسورة صرف PVC 50 mm" })).toHaveCount(1);
  await boq.getByLabel("سعر قاطع 32 A").fill("150");
  await expect(boq.locator("tfoot")).toContainText("150");

  await board.getByRole("button", { name: "عرض 3D", exact: true }).click();
  const view = page.getByRole("dialog", { name: "عرض التمديدات 3D" });
  await expect(view.locator("canvas")).toBeVisible();
  await view.getByLabel("الكهرباء").uncheck();
  await view.getByRole("button", { name: "إغلاق العرض 3D" }).click();

  await page.getByRole("button", { name: /حفظ المشروع/ }).click();
  await expect(page.getByText(/تم حفظ التصميم/)).toBeVisible();
  const saved = await (await page.request.get("/api/projects/" + projectId)).json();
  const runs = (saved.project.model.cadDrawing.shapes as { layer: string; text?: string }[]).filter(shape => shape.text?.startsWith("mep-run|"));
  await expect(boq.locator("tbody tr").filter({ hasText: "أنبوب تدفئة PEX-AL-PEX 16 mm" })).toHaveCount(1);
  for (const layer of ["E-LIGHT", "E-POWER", "P-COLD", "P-HOT", "P-DRAIN", "H-FLOOR", "H-LEAD"]) expect(runs.some(run => run.layer === layer), layer).toBe(true);
});

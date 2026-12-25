import { test, expect, type Page } from "@playwright/test";
import path from "node:path";
import { PDFDocument } from "pdf-lib";
import * as F from "./cad-flows";

// The full AutoCAD-parity pass, one chapter per test, on the real app: draw with the mouse, save, then
// read the saved project back from the API (and reload the page where it matters).

const ORIGIN = process.env.BELORA_BASE_URL || "http://localhost:3000";
const fixture = (name: string) => path.join(__dirname, "fixtures", name);
test.use({ viewport: { width: 1440, height: 900 } });

type Shape = { id: number; type: string; points: Array<{ x: number; y: number }>; layer?: string; group?: number; linetype?: string; assoc?: unknown; text?: string };
type Drawing = { shapes: Shape[]; layers: string[]; blocks?: Array<{ name: string; stretches?: unknown[] }>; blockInstances?: unknown[]; constraints?: Array<{ type: string }>; linetypes?: unknown[]; hatchPatterns?: unknown[]; sheets?: unknown[]; xrefs?: unknown[] };

let ipBlock = 20;
async function openProject(page: Page, tag: string, extra: { shapes?: Shape[]; name?: string } = {}): Promise<{ id: string; ip: string }> {
  const ip = "10.89." + (ipBlock++) + ".";
  const register = await page.request.post("/api/auth/register", {
    headers: { Origin: ORIGIN, "X-Forwarded-For": ip + "1" },
    data: { email: "acad-" + tag + "@example.com", password: "Granite-Lantern-Orchard-48", displayName: "ACAD " + tag }
  });
  expect(register.status(), await register.text()).toBe(201);
  const id = await createProject(page, ip + "2", extra.name ?? "AutoCAD " + tag, extra.shapes ?? []);
  await page.goto("/engineering/workspace?project=" + id);
  await expect(page.getByRole("button", { name: /حفظ المشروع/ })).toBeEnabled();
  await expect(page.locator(".belora-cad-canvas svg")).toBeVisible();
  return { id, ip };
}
async function createProject(page: Page, ip: string, name: string, shapes: Shape[]): Promise<string> {
  const created = await page.request.post("/api/projects", {
    headers: { Origin: ORIGIN, "X-Forwarded-For": ip },
    data: { name, category: "wheelchair", model: {
      schemaVersion: 1, domain: "engineering", kind: "wheelchair", units: "mm", productName: name,
      dimensions: { width: 650, height: 950, depth: 1050 }, customParts: [], notes: "",
      ...(shapes.length ? { cadDrawing: { shapes, layers: ["0"] } } : {})
    } }
  });
  expect(created.status(), await created.text()).toBe(201);
  return (await created.json()).project.id as string;
}
async function saveAndRead(page: Page, id: string): Promise<Drawing> {
  await page.getByRole("button", { name: /حفظ المشروع/ }).click();
  await expect(page.getByText(/تم حفظ التصميم/)).toBeVisible({ timeout: 30_000 });
  const saved = await (await page.request.get("/api/projects/" + id)).json();
  return saved.project.model.cadDrawing as Drawing;
}
function collectErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  return errors;
}

test("chapter: line styles and blocks persist after save and reload", async ({ page }) => {
  const errors = collectErrors(page);
  const { id } = await openProject(page, "blocks");
  const k = F.cadKit(page);
  await F.flowStylesAndBlocks(k);
  const drawing = await saveAndRead(page, id);
  expect(drawing.blocks?.map(b => b.name)).toEqual(["باب 90"]);
  expect(drawing.blockInstances?.length).toBe(3);
  expect(drawing.shapes.some(s => s.linetype === "dashed")).toBe(true);
  const count = await k.shapeCount();
  await page.reload();
  await expect(page.getByRole("button", { name: /حفظ المشروع/ })).toBeEnabled();
  await expect.poll(k.shapeCount).toBe(count);
  await k.tab("إدراج");
  await expect(k.board.locator(".cad-blocks select").first()).toContainText("باب 90");
  expect(errors).toEqual([]);
});

test("chapter: object snap, polygon, quick select and layer isolate", async ({ page }) => {
  const errors = collectErrors(page);
  await openProject(page, "snap");
  await F.flowSnapAndManage(F.cadKit(page));
  expect(errors).toEqual([]);
});

test("chapter: AutoCAD .lin and .pat files, pattern hatch", async ({ page }) => {
  const errors = collectErrors(page);
  const { id } = await openProject(page, "linpat");
  await F.flowLinetypesAndPatterns(F.cadKit(page), { lin: fixture("sample.lin"), pat: fixture("sample.pat") });
  const drawing = await saveAndRead(page, id);
  expect(drawing.linetypes?.length).toBe(2);
  expect(drawing.hatchPatterns?.length).toBe(2);
  expect(drawing.shapes.some(s => s.linetype === "lt:BORDER")).toBe(true);
  expect(errors).toEqual([]);
});

test("chapter: associative dimension follows the rectangle and is saved tied", async ({ page }) => {
  const errors = collectErrors(page);
  const { id } = await openProject(page, "assoc");
  await F.flowAssociativeDimension(F.cadKit(page));
  const drawing = await saveAndRead(page, id);
  expect(drawing.shapes.some(s => s.type === "dimension" && s.assoc)).toBe(true);
  expect(errors).toEqual([]);
});

test("chapter: concentric constraint is kept after save", async ({ page }) => {
  const errors = collectErrors(page);
  const { id } = await openProject(page, "constraint");
  await F.flowConcentric(F.cadKit(page));
  const drawing = await saveAndRead(page, id);
  expect(drawing.constraints?.map(c => c.type)).toContain("concentric");
  expect(errors).toEqual([]);
});

test("chapter: dynamic block sizes and data extraction", async ({ page }) => {
  const errors = collectErrors(page);
  const { id } = await openProject(page, "dynblock");
  const csv = await F.flowDynamicBlock(F.cadKit(page));
  expect(csv.startsWith("\ufeffالبلوك,العدد,العرض")).toBe(true);
  expect(csv).toContain("خزانة,1,200");
  expect(csv).toContain("خزانة,1,400");
  const drawing = await saveAndRead(page, id);
  expect(drawing.blocks?.[0].stretches?.length).toBe(1);
  expect(drawing.blockInstances?.length).toBe(2);
  expect(errors).toEqual([]);
});

test("chapter: AutoCAD .scr script", async ({ page }) => {
  const errors = collectErrors(page);
  const { id } = await openProject(page, "script");
  await F.flowScript(F.cadKit(page), fixture("sample.scr"));
  const drawing = await saveAndRead(page, id);
  expect(drawing.layers).toContain("Walls");
  expect(drawing.shapes.some(s => s.type === "text" && s.text === "Kitchen plan")).toBe(true);
  expect(errors).toEqual([]);
});

test("chapter: print sheets with viewports make a two-page PDF", async ({ page }) => {
  const errors = collectErrors(page);
  const { id } = await openProject(page, "layout");
  const pdf = await F.flowLayoutPdf(F.cadKit(page));
  expect((await PDFDocument.load(pdf)).getPageCount()).toBe(2);
  const drawing = await saveAndRead(page, id);
  expect(drawing.sheets?.length).toBe(2);
  expect(errors).toEqual([]);
});

test("chapter: external reference to another project", async ({ page }) => {
  const errors = collectErrors(page);
  const { id, ip } = await openProject(page, "xref");
  await createProject(page, ip + "3", "مطبخ", [{ id: 1, type: "rect", points: [{ x: 0, y: 0 }, { x: 200, y: 100 }], layer: "0" }, { id: 2, type: "circle", points: [{ x: 100, y: 50 }, { x: 130, y: 50 }], layer: "0" }]);
  const k = F.cadKit(page);
  await F.flowXref(k, "مطبخ");
  const drawing = await saveAndRead(page, id);
  expect(drawing.xrefs?.length).toBe(1);
  await page.reload();
  await expect(page.getByRole("button", { name: /حفظ المشروع/ })).toBeEnabled();
  await expect.poll(() => k.canvas.locator(".cad-xref > *").count()).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});

test("chapter: DXF export is a complete AutoCAD 2000 file", async ({ page }) => {
  const errors = collectErrors(page);
  await openProject(page, "dxf");
  const dxf = await F.flowExportDxf(F.cadKit(page));
  expect(dxf).toContain("AC1015");
  const entities = F.checkDxf(dxf);
  expect(entities).toEqual(expect.arrayContaining(["LWPOLYLINE", "CIRCLE"]));
  expect(entities.some(e => e === "TEXT" || e === "MTEXT")).toBe(true);
  expect(errors).toEqual([]);
});

test("chapter: a 20,000-object drawing opens, edits and saves", async ({ page }) => {
  test.setTimeout(180_000);
  const errors = collectErrors(page);
  const shapes: Shape[] = Array.from({ length: 20_000 }, (_, i) => ({ id: i + 1, type: "line", layer: "0", points: [{ x: (i % 200) * 30, y: Math.floor(i / 200) * 30 }, { x: (i % 200) * 30 + 20, y: Math.floor(i / 200) * 30 + 20 }] }));
  const { id } = await openProject(page, "big", { shapes });
  const k = F.cadKit(page);
  await expect.poll(k.shapeCount, { timeout: 30_000 }).toBe(20_000);
  // above 3,000 objects the drawing is painted on a canvas layer
  await expect(k.board.locator(".belora-cad-canvas canvas")).toBeVisible();
  await k.tool("خط"); await k.drag([0.3, 0.3], [0.6, 0.6]);
  await expect.poll(k.shapeCount).toBe(20_001);
  const drawing = await saveAndRead(page, id);
  expect(drawing.shapes.length).toBe(20_001);
  expect(errors).toEqual([]);
});

test("chapter: 3D sweep, loft, slice and pattern features", async ({ page }) => {
  test.setTimeout(150_000);
  const ip = "10.89." + (ipBlock++) + ".";
  const register = await page.request.post("/api/auth/register", { headers: { Origin: ORIGIN, "X-Forwarded-For": ip + "1" }, data: { email: "acad-solid@example.com", password: "Granite-Lantern-Orchard-48", displayName: "ACAD solid" } });
  expect(register.status(), await register.text()).toBe(201);
  const created = await page.request.post("/api/projects", {
    headers: { Origin: ORIGIN, "X-Forwarded-For": ip + "2" },
    data: { name: "Features", category: "custom-product", model: {
      schemaVersion: 1, domain: "engineering", kind: "custom-product", units: "mm", productName: "Features",
      dimensions: { width: 600, height: 900, depth: 400 }, parameters: {}, customParts: [], notes: "",
      solids: [
        { id: "P1", name: "LoftRow", features: [{ op: "loft", sections: [{ profile: { kind: "rect", w: 40, h: 40 }, z: 0 }, { profile: { kind: "rect", w: 40, h: 40 }, z: 50 }], ruled: true, mode: "new" }, { op: "pattern", kind: "linear", count: 3, by: { x: 100, y: 0, z: 0 } }] },
        { id: "P2", name: "SlicedBar", features: [{ op: "box", w: 10, d: 10, h: 100, mode: "new" }, { op: "slice", plane: "XY", offset: 30, keep: "negative" }] },
        { id: "P3", name: "SweptRod", features: [{ op: "sweep", profile: { kind: "circle", r: 5 }, path: [{ x: 0, y: 0 }, { x: 0, y: 100 }], plane: "XZ", mode: "new" }] }
      ]
    } }
  });
  expect(created.status(), await created.text()).toBe(201);
  const projectId = (await created.json()).project.id as string;
  const errors = collectErrors(page);
  await page.goto("/engineering/workspace?project=" + projectId + "&mode=solid");
  const designer = page.locator(".solid-designer");
  const volume = async (part: string, text: RegExp) => {
    await designer.getByRole("button", { name: new RegExp(part) }).first().click();
    await expect(designer.locator(".solid-toolbar")).toContainText(text, { timeout: 90_000 });
  };
  await volume("LoftRow", /240(\.0)? cm³/);   // 40×40×50 three times
  await volume("SlicedBar", /3(\.0)? cm³/);   // 10×10 kept up to z = 30
  await volume("SweptRod", /7\.9 cm³/);      // Ø10 × 100
  await expect(designer.locator(".solid-view .solid-error")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("chapter: a big drawing edited offline is kept on the device and restored later", async ({ page, context }) => {
  test.setTimeout(180_000);
  const shapes: Shape[] = Array.from({ length: 20_000 }, (_, i) => ({ id: i + 1, type: "line", layer: "0", points: [{ x: (i % 200) * 30, y: Math.floor(i / 200) * 30 }, { x: (i % 200) * 30 + 20, y: Math.floor(i / 200) * 30 + 20 }] }));
  const { id } = await openProject(page, "bigoffline", { shapes });
  const k = F.cadKit(page);
  await expect.poll(k.shapeCount, { timeout: 30_000 }).toBe(20_000);
  await context.setOffline(true);
  await expect(page.locator(".engineering-offline")).toContainText("غير متصل");
  await k.tool("خط"); await k.drag([0.3, 0.3], [0.6, 0.6]);
  await expect.poll(k.shapeCount).toBe(20_001);
  await page.getByRole("button", { name: /حفظ المشروع/ }).click();
  await expect(page.getByText(/حُفظ التصميم على هذا الجهاز/)).toBeVisible();
  // too big for localStorage: only a marker there, the drawing itself is in IndexedDB
  const marker = await page.evaluate(projectId => localStorage.getItem("blora-offline:" + projectId), id);
  expect(marker).toContain("\"large\":true");
  await page.waitForTimeout(1500);
  await page.close();
  await context.setOffline(false);

  const again = await context.newPage();
  await again.goto("/engineering/workspace?project=" + id);
  await expect(again.getByRole("button", { name: "استرجاع ورفع" })).toBeVisible({ timeout: 30_000 });
  await again.getByRole("button", { name: "استرجاع ورفع" }).click();
  await expect(again.getByText("تم حفظ التصميم ونسخة من سجل التعديلات.")).toBeVisible({ timeout: 30_000 });
  const saved = await (await again.request.get("/api/projects/" + id)).json();
  expect(saved.project.model.cadDrawing.shapes.length).toBe(20_001);
});

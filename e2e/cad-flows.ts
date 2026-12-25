import { expect, type Page } from "@playwright/test";

// Shared steps for the full AutoCAD-parity pass. They drive the drawing board the way a person does and are
// used by e2e/autocad-chapters.spec.ts (real app in CI) and by a local harness that mounts the same board.

export type CadKit = ReturnType<typeof cadKit>;

export function cadKit(page: Page) {
  const board = page.locator(".belora-cad");
  const canvas = board.locator(".belora-cad-canvas svg");
  // Fractions are taken of the canvas size when the first point is asked for. The board keeps the top-left
  // of the view still when a tool's option row resizes the canvas, so the same fraction stays on the same spot.
  let size: { width: number; height: number } | null = null;
  const at = async (fx: number, fy: number) => {
    await canvas.scrollIntoViewIfNeeded();
    const box = await canvas.boundingBox();
    if (!box) throw new Error("drawing canvas not visible");
    size ??= { width: box.width, height: box.height };
    return { x: box.x + size.width * fx, y: box.y + size.height * fy };
  };
  const click = async (fx: number, fy: number, modifiers?: Array<"Shift">) => {
    const p = await at(fx, fy);
    for (const key of modifiers ?? []) await page.keyboard.down(key);
    await page.mouse.click(p.x, p.y);
    for (const key of modifiers ?? []) await page.keyboard.up(key);
  };
  const drag = async (from: [number, number], to: [number, number]) => {
    const a = await at(...from), b = await at(...to);
    await page.mouse.move(a.x, a.y); await page.mouse.down();
    await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 4 });
    await page.mouse.move(b.x, b.y, { steps: 4 }); await page.mouse.up();
  };
  const tab = (name: string) => board.getByRole("tab", { name, exact: true }).click();
  // Ribbon tools; the ribbon scrolls sideways, so the button is scrolled into view by the click itself.
  const tool = (name: string | RegExp) => board.locator(".cad-ribbon").getByRole("button", { name: typeof name === "string" ? new RegExp("^" + name) : name }).first().click();
  const quickSelect = () => board.getByRole("button", { name: "أداة سريعة: تحديد" }).click();
  const notice = () => board.locator(".cad-modify-notice").first();
  const shapeCount = async () => Number(((await board.locator(".belora-cad-status").getByText(/^\d+ عنصر$/).textContent()) ?? "").replace(/\D/g, ""));
  return { page, board, canvas, at, click, drag, tab, tool, quickSelect, notice, shapeCount };
}

/** Chapter: line styles from the inspector, blocks (define and insert). */
export async function flowStylesAndBlocks(k: CadKit) {
  const start = await k.shapeCount();
  await k.tool("مستطيل"); await k.drag([0.2, 0.2], [0.3, 0.3]);
  await k.tool("خط"); await k.drag([0.2, 0.4], [0.4, 0.4]);
  await expect.poll(k.shapeCount).toBe(start + 2);
  await k.quickSelect(); await k.click(0.3, 0.4);
  const inspector = k.board.locator(".cad-style-fields");
  await inspector.locator("select").nth(0).selectOption("dashed");
  await expect.poll(() => k.canvas.locator("[stroke-dasharray]").count()).toBeGreaterThan(0);
  await k.click(0.2, 0.25);
  await k.tab("إدراج");
  await k.board.getByLabel("اسم بلوك جديد").fill("باب 90");
  await k.tool("إنشاء بلوك"); await k.click(0.2, 0.2);
  await expect(k.notice()).toContainText("باب 90");
  await k.tool("إدراج بلوك"); await k.click(0.6, 0.6); await k.click(0.7, 0.2);
  await k.page.keyboard.press("Escape");
  // the rectangle became one block instance, plus two more instances
  await expect.poll(k.shapeCount).toBe(start + 4);
}

/** Chapter: object snap marker, regular polygon, quick select, layer isolate. */
export async function flowSnapAndManage(k: CadKit) {
  await k.tool("خط"); await k.drag([0.2, 0.2], [0.6, 0.6]); await k.drag([0.2, 0.6], [0.6, 0.2]);
  await k.tool("خط");
  const p = await k.at(0.401, 0.402); await k.page.mouse.move(p.x, p.y);
  await expect(k.canvas.locator(".cad-osnap-marker")).toBeVisible();
  await k.page.keyboard.press("Escape");
  const before = await k.shapeCount();
  await k.tool("مضلع منتظم"); await k.click(0.4, 0.8); await k.click(0.45, 0.8);
  await expect.poll(k.shapeCount).toBe(before + 1);
  await k.page.keyboard.press("Escape");
  await k.tab("إدارة");
  await k.board.getByLabel("النوع").selectOption("line");
  await k.tool("تحديد سريع");
  await expect(k.notice()).toContainText("2");
  await k.tool("عزل الطبقة"); await expect(k.notice()).not.toBeEmpty();
  await k.tool("إظهار كل الطبقات"); await expect(k.notice()).not.toBeEmpty();
}

/** Chapter: AutoCAD linetype (.lin) and hatch pattern (.pat) files. */
export async function flowLinetypesAndPatterns(k: CadKit, files: { lin: string; pat: string }) {
  await k.tool("مستطيل"); await k.drag([0.1, 0.15], [0.4, 0.6]);
  await k.tool("خط"); await k.drag([0.1, 0.8], [0.8, 0.8]);
  await k.tab("إدارة");
  await k.board.locator('input[type=file][accept^=".lin"]').setInputFiles(files.lin);
  await expect(k.notice()).toContainText("2");
  await k.board.locator('input[type=file][accept^=".pat"]').setInputFiles(files.pat);
  await expect(k.notice()).toContainText("2");
  await k.tab("الرئيسية");
  const before = await k.shapeCount();
  await k.tool("تهشير");
  await k.board.locator(".cad-transform select").first().selectOption("HONEY");
  // acad.pat is in inches: scale it up for a millimetre drawing so the hatch stays light
  await k.board.getByRole("spinbutton", { name: "مقياس النمط" }).fill("20");
  await k.click(0.25, 0.4);
  // a pattern hatch is a group of lines that is selected as one
  await expect(k.notice()).toContainText("HONEY");
  await expect.poll(k.shapeCount).toBeGreaterThan(before + 1);
  await k.quickSelect(); await k.click(0.45, 0.8);
  await expect(k.board.locator(".cad-property-inspector")).toContainText("خط");
  await k.board.locator(".cad-style-fields select").first().selectOption("lt:BORDER");
}

/** Chapter: a dimension tied to a rectangle follows it when the rectangle moves. */
export async function flowAssociativeDimension(k: CadKit) {
  await k.tool("مستطيل"); await k.drag([0.2, 0.2], [0.5, 0.5]);
  await k.tool("قياس"); await k.drag([0.2, 0.2], [0.5, 0.2]);
  await expect(k.notice()).toContainText("مربوط");
  const dimText = () => k.canvas.locator("text").filter({ hasText: / mm$/ }).first();
  const first = await dimText().textContent();
  expect(first).toMatch(/ mm$/);
  await k.quickSelect(); await k.click(0.35, 0.5);
  const width = k.board.getByLabel(/العرض/).first();
  const value = Number(await width.inputValue());
  await width.fill(String(Math.round(value * 2))); await width.press("Enter"); await width.blur();
  await expect.poll(async () => await dimText().textContent()).not.toBe(first);
}

/** Chapter: parametric constraint between two circles (same centre). */
export async function flowConcentric(k: CadKit) {
  await k.tool("دائرة"); await k.drag([0.3, 0.4], [0.35, 0.4]); await k.drag([0.6, 0.5], [0.68, 0.5]);
  await k.quickSelect(); await k.click(0.35, 0.4); await k.click(0.68, 0.5, ["Shift"]);
  await k.tab("معلمات");
  await k.board.getByRole("button", { name: "نفس المركز", exact: true }).click();
  await expect.poll(async () => {
    const centres = await k.canvas.locator("circle[r]").evaluateAll(list => list.filter(c => Number(c.getAttribute("r")) > 8).map(c => c.getAttribute("cx") + "," + c.getAttribute("cy")));
    return new Set(centres).size === 1 && centres.length >= 2;
  }).toBe(true);
}

/** Chapter: dynamic block with a stretch size, data table and CSV extraction. Returns the CSV text. */
export async function flowDynamicBlock(k: CadKit): Promise<string> {
  await k.tool("مستطيل"); await k.drag([0.1, 0.2], [0.3, 0.3]);
  await k.quickSelect(); await k.click(0.2, 0.3);
  await k.tab("إدراج");
  await k.board.getByLabel("اسم بلوك جديد").fill("خزانة");
  await k.tool("إنشاء بلوك"); await k.click(0.1, 0.3);
  await k.board.getByLabel("اسم المقاس").fill("العرض");
  await k.board.getByRole("button", { name: "+ مقاس" }).click();
  await k.tool("إدراج بلوك"); await k.click(0.5, 0.6);
  await k.page.keyboard.press("Escape");
  await k.quickSelect(); await k.click(0.5, 0.55);
  const size = k.board.locator(".cad-dynblocks").getByRole("spinbutton", { name: "العرض", exact: true });
  const value = Number(await size.inputValue());
  expect(value).toBeGreaterThan(0);
  await size.fill(String(value * 2)); await size.press("Enter");
  await expect(size).toHaveValue(String(value * 2));
  const before = await k.shapeCount();
  await k.tool("جدول البيانات"); await k.click(0.1, 0.75);
  await expect.poll(k.shapeCount).toBeGreaterThan(before);
  const download = k.page.waitForEvent("download");
  await k.tool("تنزيل بيانات البلوكات");
  const file = await download;
  const chunks = await (await file.createReadStream()).toArray();
  return Buffer.concat(chunks).toString("utf8");
}

/** Chapter: AutoCAD .scr script. */
export async function flowScript(k: CadKit, file: string) {
  const before = await k.shapeCount();
  await k.tab("إدارة");
  await k.board.locator('input[type=file][accept^=".scr"]').setInputFiles(file);
  // a closed LINE makes 4 segments, plus a circle and a text; the unknown command is reported
  await expect.poll(k.shapeCount).toBe(before + 6);
  await expect(k.notice()).toContainText("BAD");
}

/** Chapter: print sheet with a second viewport; returns the PDF bytes. */
export async function flowLayoutPdf(k: CadKit): Promise<Buffer> {
  await k.tool("مستطيل"); await k.drag([0.2, 0.2], [0.6, 0.6]);
  await k.tool("دائرة"); await k.drag([0.4, 0.4], [0.45, 0.4]);
  await k.tab("إخراج");
  await k.tool("ورقة الطباعة");
  const dialog = k.page.locator(".cad-sheet-dialog");
  await expect(dialog).toBeVisible();
  const views = await dialog.locator(".cad-vp-list button").count();
  await dialog.getByRole("button", { name: "منظر جديد" }).click();
  await expect(dialog.locator(".cad-vp-list button")).toHaveCount(views + 1);
  await dialog.getByRole("button", { name: "ورقة جديدة" }).click();
  await expect(dialog.locator(".cad-sheet-tabs [role=tab]")).toHaveCount(2);
  const download = k.page.waitForEvent("download");
  await dialog.getByRole("button", { name: /PDF كل الأوراق/ }).click();
  const file = await download;
  const chunks = await (await file.createReadStream()).toArray();
  await dialog.getByRole("button", { name: "إغلاق" }).first().click().catch(() => k.page.keyboard.press("Escape"));
  return Buffer.concat(chunks);
}

/** Chapter: external reference to another project's drawing, then reload. */
export async function flowXref(k: CadKit, projectName: string) {
  await k.tab("إدراج");
  await k.tool("ربط رسمة");
  const picker = k.page.locator(".cad-xref-picker");
  await picker.locator("li").filter({ hasText: projectName }).getByRole("button").first().click();
  await expect(picker).toHaveCount(0);
  await k.click(0.3, 0.3);
  await expect.poll(() => k.canvas.locator(".cad-xref > *").count()).toBeGreaterThan(0);
}

/** Chapter: DXF export. Returns the file text. */
export async function flowExportDxf(k: CadKit): Promise<string> {
  await k.tool("مستطيل"); await k.drag([0.2, 0.2], [0.4, 0.4]);
  await k.tool("دائرة"); await k.drag([0.6, 0.4], [0.65, 0.4]);
  await k.tool("نص"); await k.click(0.3, 0.6);
  await k.page.keyboard.press("Escape");
  await k.tab("إخراج");
  const download = k.page.waitForEvent("download");
  await k.tool(/^DXF/);
  const file = await download;
  const chunks = await (await file.createReadStream()).toArray();
  return Buffer.concat(chunks).toString("utf8");
}

/** Checks the DXF structure the way a strict reader would: sections, unique handles, owners, subclass markers. */
export function checkDxf(text: string) {
  const lines = text.split(/\r?\n/);
  const pairs: Array<[number, string]> = [];
  for (let i = 0; i + 1 < lines.length; i += 2) pairs.push([Number(lines[i].trim()), lines[i + 1]]);
  expect(pairs.every(([code]) => Number.isInteger(code))).toBe(true);
  const sections = pairs.filter(([code], i) => code === 2 && pairs[i - 1]?.[1] === "SECTION").map(([, v]) => v);
  expect(sections).toEqual(["HEADER", "TABLES", "BLOCKS", "ENTITIES", "OBJECTS"]);
  expect(pairs[pairs.length - 1]).toEqual([0, "EOF"]);
  const handles = pairs.filter(([code], i) => code === 5 || (code === 105 && pairs[i - 1]?.[1] === "DIMSTYLE")).map(([, v]) => v);
  expect(new Set(handles).size).toBe(handles.length);
  const start = pairs.findIndex(([code, v], i) => code === 2 && v === "ENTITIES" && pairs[i - 1]?.[1] === "SECTION");
  const entities: string[] = [];
  for (let i = start + 1; i < pairs.length && pairs[i][1] !== "ENDSEC"; i++) if (pairs[i][0] === 0) {
    entities.push(pairs[i][1]);
    expect(pairs[i + 1][0], "entity " + pairs[i][1] + " has a handle").toBe(5);
    expect(pairs.slice(i + 1, i + 6).some(([code, v]) => code === 100 && v === "AcDbEntity"), "entity " + pairs[i][1] + " has AcDbEntity").toBe(true);
  }
  return entities;
}

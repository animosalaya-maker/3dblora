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

  // Full-screen workspace: the canvas takes most of the window; the properties panel can be closed; Escape exits.
  await board.getByRole("button", { name: /ملء الشاشة/ }).click();
  await expect(page.locator(".belora-cad.is-fullscreen")).toHaveCount(1);
  const viewport = page.viewportSize()!;
  const fullBox = await canvas.boundingBox();
  expect(fullBox!.width).toBeGreaterThan(viewport.width * 0.75);
  await board.getByRole("button", { name: /^الخصائص$/ }).click();
  await expect.poll(async () => (await canvas.boundingBox())!.width).toBeGreaterThan(viewport.width * 0.95);
  await expect.poll(() => shapeCount(page)).toBe(start + 5);
  await board.locator(".belora-cad-tools").getByRole("button", { name: "تحديد", exact: true }).click();
  await page.keyboard.press("Escape");
  await expect(page.locator(".belora-cad.is-fullscreen")).toHaveCount(0);

  expect(pageErrors, "uncaught page errors").toEqual([]);
});

test("draft command line, layer colour and lock persist after save", async ({ page }) => {
  const pageErrors: string[] = [];
  page.on("pageerror", error => pageErrors.push(error.message));
  const register = await page.request.post("/api/auth/register", {
    headers: { Origin: ORIGIN, "X-Forwarded-For": "10.89.0.3" },
    data: { email: "draft-cmd-e2e@example.com", password: "Orchid-Bastion-Lattice-63", displayName: "Draft Cmd" }
  });
  expect(register.status(), await register.text()).toBe(201);
  const created = await page.request.post("/api/projects", {
    headers: { Origin: ORIGIN, "X-Forwarded-For": "10.89.0.4" },
    data: { name: "Draft commands", category: "wheelchair", model: {
      schemaVersion: 1, domain: "engineering", kind: "wheelchair", units: "mm", productName: "Draft commands",
      dimensions: { width: 650, height: 950, depth: 1050 }, customParts: [], notes: ""
    } }
  });
  expect(created.status(), await created.text()).toBe(201);
  const projectId = (await created.json()).project.id as string;

  await page.goto("/engineering/workspace?project=" + projectId);
  await expect(page.getByRole("button", { name: /حفظ المشروع/ })).toBeEnabled();
  const board = page.locator(".belora-cad");
  const command = board.getByLabel("سطر أوامر الرسم");
  const run = async (text: string) => { await command.fill(text); await command.press("Enter"); };
  const start = await shapeCount(page);

  await run("L"); await run("0,0"); await run("@100,0"); await run("@0,100"); await run("");
  await run("C"); await run("200,200"); await run("50");
  await run("REC"); await run("300,0"); await run("@60,40");
  await expect.poll(() => shapeCount(page)).toBe(start + 4);
  await run("nonsense");
  await expect(board.getByText(/أمر غير معروف/)).toBeVisible();

  await board.getByLabel("لون الطبقة 0").fill("#ff8800");
  await board.getByRole("button", { name: "قفل الطبقة Construction" }).click();
  await page.getByRole("button", { name: /حفظ المشروع/ }).click();
  await expect(page.getByText(/تم حفظ التصميم/)).toBeVisible();

  const saved = await page.request.get("/api/projects/" + projectId);
  const drawing = (await saved.json()).project.model.cadDrawing;
  expect(drawing.layerStyles).toEqual({ "0": { color: "#ff8800" }, Construction: { locked: true } });
  expect(drawing.shapes.length).toBe(start + 4);

  await page.reload();
  await expect(page.getByRole("button", { name: /حفظ المشروع/ })).toBeEnabled();
  await expect(board.getByLabel("لون الطبقة 0")).toHaveValue("#ff8800");
  await expect(board.getByRole("button", { name: "فتح قفل الطبقة Construction" })).toHaveAttribute("aria-pressed", "true");
  expect(pageErrors, "uncaught page errors").toEqual([]);
});

test("draft imports a DXF with blocks, splines and dimensions and saves it", async ({ page }) => {
  const pageErrors: string[] = [];
  page.on("pageerror", error => pageErrors.push(error.message));
  const register = await page.request.post("/api/auth/register", {
    headers: { Origin: ORIGIN, "X-Forwarded-For": "10.89.0.5" },
    data: { email: "draft-dxf-e2e@example.com", password: "Juniper-Anvil-Harbor-48", displayName: "Draft DXF" }
  });
  expect(register.status(), await register.text()).toBe(201);
  const created = await page.request.post("/api/projects", {
    headers: { Origin: ORIGIN, "X-Forwarded-For": "10.89.0.6" },
    data: { name: "Draft DXF import", category: "wheelchair", model: {
      schemaVersion: 1, domain: "engineering", kind: "wheelchair", units: "mm", productName: "Draft DXF import",
      dimensions: { width: 650, height: 950, depth: 1050 }, customParts: [], notes: ""
    } }
  });
  expect(created.status(), await created.text()).toBe(201);
  const projectId = (await created.json()).project.id as string;

  const dxf = [
    "0","SECTION","2","HEADER","9","$INSUNITS","70","4","0","ENDSEC",
    "0","SECTION","2","BLOCKS",
    "0","BLOCK","2","Leg","10","0","20","0","0","LINE","8","Frame","10","0","20","0","11","0","21","400","0","ENDBLK",
    "0","ENDSEC",
    "0","SECTION","2","ENTITIES",
    "0","INSERT","2","Leg","10","0","20","0","70","2","44","600",
    "0","SPLINE","8","Curves","70","8","71","2","72","6","73","3",
    "40","0","40","0","40","0","40","1","40","1","40","1",
    "10","0","20","400","10","300","20","600","10","600","20","400",
    "0","DIMENSION","8","Dims","70","32","50","0","10","0","20","-80","13","0","23","0","14","600","24","0",
    "0","TEXT","1","ignored",
    "0","ENDSEC","0","EOF",""
  ].join("\n");

  await page.goto("/engineering/workspace?project=" + projectId);
  await expect(page.getByRole("button", { name: /حفظ المشروع/ })).toBeEnabled();
  const dialogs: string[] = [];
  page.on("dialog", dialog => { dialogs.push(dialog.message()); void dialog.accept(); });
  await page.locator('.belora-cad input[type="file"]').setInputFiles({ name: "table.dxf", mimeType: "text/plain", buffer: Buffer.from(dxf) });
  // 2 legs + spline + dimension + 2 extension lines.
  await expect.poll(() => shapeCount(page)).toBe(6);
  await expect.poll(() => dialogs.join("\n")).toContain("TEXT");
  await expect(page.locator(".belora-cad-canvas text").filter({ hasText: "600.0 mm" })).toHaveCount(1);

  await page.getByRole("button", { name: /حفظ المشروع/ }).click();
  await expect(page.getByText(/تم حفظ التصميم/)).toBeVisible();
  const saved = await page.request.get("/api/projects/" + projectId);
  const drawing = (await saved.json()).project.model.cadDrawing;
  expect(drawing.shapes).toHaveLength(6);
  expect(drawing.layers).toEqual(expect.arrayContaining(["Frame", "Curves", "Dims"]));
  expect(drawing.shapes.filter((shape: { type: string }) => shape.type === "dimension")).toHaveLength(1);
  expect(pageErrors).toEqual([]);
});

test("draft text tool places, edits and saves Arabic text", async ({ page }) => {
  const pageErrors: string[] = [];
  page.on("pageerror", error => pageErrors.push(error.message));
  const register = await page.request.post("/api/auth/register", {
    headers: { Origin: ORIGIN, "X-Forwarded-For": "10.89.0.7" },
    data: { email: "draft-text-e2e@example.com", password: "Saffron-Quarry-Beacon-72", displayName: "Draft Text" }
  });
  expect(register.status(), await register.text()).toBe(201);
  const created = await page.request.post("/api/projects", {
    headers: { Origin: ORIGIN, "X-Forwarded-For": "10.89.0.8" },
    data: { name: "Draft text", category: "wheelchair", model: {
      schemaVersion: 1, domain: "engineering", kind: "wheelchair", units: "mm", productName: "Draft text",
      dimensions: { width: 650, height: 950, depth: 1050 }, customParts: [], notes: ""
    } }
  });
  expect(created.status(), await created.text()).toBe(201);
  const projectId = (await created.json()).project.id as string;

  await page.goto("/engineering/workspace?project=" + projectId);
  await expect(page.getByRole("button", { name: /حفظ المشروع/ })).toBeEnabled();
  const board = page.locator(".belora-cad");
  const command = board.getByLabel("سطر أوامر الرسم");
  const start = await shapeCount(page);
  await command.fill("TEXT"); await command.press("Enter");
  await board.getByLabel("نص الكتابة").fill("خزانة 600");
  await board.getByLabel("ارتفاع النص بالملليمتر").fill("30");
  await command.fill("100,100"); await command.press("Enter");
  await expect.poll(() => shapeCount(page)).toBe(start + 1);
  await expect(board.locator(".cad-text-shape")).toHaveText("خزانة 600");
  await board.getByLabel("تعديل نص العنصر المحدد").fill("خزانة علوية");
  await board.getByLabel("تعديل نص العنصر المحدد").press("Enter");
  await expect(board.locator(".cad-text-shape")).toHaveText("خزانة علوية");

  await page.getByRole("button", { name: /حفظ المشروع/ }).click();
  await expect(page.getByText(/تم حفظ التصميم/)).toBeVisible();
  const saved = await page.request.get("/api/projects/" + projectId);
  const shapes = (await saved.json()).project.model.cadDrawing.shapes as Array<{ type: string; text?: string; points: { x: number; y: number }[] }>;
  const text = shapes.find(shape => shape.type === "text");
  expect(text?.text).toBe("خزانة علوية");
  expect(text?.points[0]).toEqual({ x: 100, y: 100 });
  expect(Math.abs((text?.points[1].y ?? 0) - 70)).toBeLessThan(1e-6);

  await page.reload();
  await expect(page.getByRole("button", { name: /حفظ المشروع/ })).toBeEnabled();
  await expect(board.locator(".cad-text-shape")).toHaveText("خزانة علوية");
  expect(pageErrors).toEqual([]);
});

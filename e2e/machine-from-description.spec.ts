import { test, expect, type Page } from "@playwright/test";
import { applyAssistantSolidCommands, type AssistantSolidCommand } from "../lib/assistant-solids";
import { COMPOSED_MACHINE_ID } from "../lib/machine-generator";
import type { Solid } from "../lib/solid-model";

// General design from a description: the assistant only turns words into commands; the site builds the machine.
// The Gemini step is replaced here by the commands it is asked to produce; everything after it runs as in production
// (the same command engine the server uses, then the real editor, preview, 3D worker, checks and production file).

const ORIGIN = process.env.BELORA_BASE_URL || "http://localhost:3000";
test.use({ viewport: { width: 1600, height: 1000 } });
test.describe.configure({ timeout: 240_000 });

const BRAKE = "بدي مكبس حراري لفحمات فرامل السيارة، مقاس الفحمة 13×5 سم، والقالب بيتبدل";
const SEALER = "بدي آلة ختم حراري لعلب بلاستيك على سير نقل، العلبة 12×9 سم، علبتين بكل ضربة";

function commandsFor(message: string, solids: Solid[]): AssistantSolidCommand[] {
  const root = solids.find(s => s.template?.id === COMPOSED_MACHINE_ID);
  if (message.includes("كيمنك")) return [{ type: "add_template", template: "gamingChair", replace: true, params: { stroke: 120, recline: 155, arms: 1 } }];
  if (message.includes("فرامل")) return [{ type: "add_template", template: COMPOSED_MACHINE_ID, replace: true, params: { kind: 0, shape: 2, partL: 130, partW: 50, partT: 12, cavities: 4, backing: 1, backingT: 5, pressure: 25, heatTop: 1, heatBottom: 1, tempC: 160, table: 1, clamp: 1, tons: 0, bed: 0 } }];
  if (message.includes("ختم")) return [{ type: "add_template", template: COMPOSED_MACHINE_ID, replace: true, params: { kind: 1, shape: 0, partL: 120, partW: 90, partT: 2, cavities: 2, pressure: 0.3, heatTop: 1, heatBottom: 0, stroke: 120, length: 3000, width: 600, height: 850 } }];
  if (message.includes("15×6")) return [{ type: "update_template", solid: root!.id, params: { partL: 150, partW: 60 } }];
  if (message.includes("12 قطعة")) return [{ type: "update_template", solid: root!.id, params: { cavities: 12, partL: 200, partW: 90 } }];
  return [];
}

async function fakeGemini(page: Page, seen: string[]) {
  await page.route("**/api/assistant/engineering", async route => {
    const body = route.request().postDataJSON() as { message: string; model: { solids?: Solid[] } };
    seen.push(body.message);
    const result = applyAssistantSolidCommands(body.model.solids ?? [], commandsFor(body.message, body.model.solids ?? []), "e2e" + seen.length);
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({
      reply: ["تمام.", ...result.notes].join("\n"), model: { ...body.model, solids: result.solids }, commands: [], changes: result.labels, applied: result.labels.length > 0 }) });
  });
}

async function startFromDescription(page: Page, text: string) {
  await page.goto("/");
  await page.getByRole("button", { name: /مشروع جديد/ }).first().click();
  const picker = page.getByRole("form", { name: "مشروع جديد" });
  await expect(picker.getByRole("tab", { name: "تصميم عام" })).toHaveAttribute("aria-selected", "true");
  await picker.getByLabel("وصف التصميم").fill(text);
  await picker.getByRole("button", { name: "صمّم من الوصف" }).click();
  await expect(page).toHaveURL(/mode=solid/);
  await expect(page.locator(".engineering-assistant-preview")).toBeVisible({ timeout: 30_000 });
  await page.getByRole("button", { name: "تطبيق التعديلات" }).click();
}

const partNames = (page: Page) => page.locator(".solid-list .solid-pick").allTextContents();
const pick = (page: Page, name: string) => page.locator(".solid-list .solid-pick").filter({ hasText: name }).first().click();

test("brake-pad heat press from a description: full moving machine, checks, mould-only change, warnings, production file", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  const seen: string[] = [];
  await fakeGemini(page, seen);
  const register = await page.request.post("/api/auth/register", { headers: { Origin: ORIGIN, "X-Forwarded-For": "10.95.1.1" }, data: { email: "machine-brake@example.com", password: "Granite-Lantern-Orchard-48", displayName: "Machine" } });
  expect(register.status(), await register.text()).toBe(201);
  await startFromDescription(page, BRAKE);
  expect(seen[0]).toBe(BRAKE);

  const names = (await partNames(page)).join(" | ");
  for (const part of ["المنزلقة (Slide)", "الطاولة المنزلقة", "لوح تسخين علوي", "لوح تسخين سفلي", "سخان خرطوشة", "حساس حرارة", "القالب السفلي", "القالب الأوسط", "القالب العلوي (130×50)", "الصفيحة المعدنية 130×50×5", "مثبّت قالب منزلق هيدروليكي", "سكة خطية HIWIN", "أسطوانة رئيسية"]) expect(names, part).toContain(part);
  // every part builds in the 3D engine
  await expect(page.locator(".solid-list em")).toHaveCount(0, { timeout: 120_000 });
  await expect(page.locator(".solid-toolbar")).toContainText("cm³", { timeout: 120_000 });

  // engineering checks with the design
  await pick(page, "القالب الأوسط");
  const checks = page.getByLabel("حسابات الآلة");
  await expect(checks).toContainText("القوة المطلوبة");
  await expect(checks).toContainText("قدرة المكبس");
  await expect(checks).toContainText("مراجعة مهندس");
  await expect(checks.locator(".warn")).toHaveCount(0);

  // the machine moves: the table runs out and back, the press goes down and up
  const play = page.getByRole("button", { name: /تشغيل الحركة/ });
  await expect(play).toBeEnabled();
  await play.click();
  await expect(page.getByRole("button", { name: /إيقاف/ }).first()).toBeVisible();

  // save, then change the pad: only the mould changes, the press stays the same
  await page.getByRole("button", { name: /حفظ المشروع/ }).click();
  await expect(page.getByText(/تم حفظ التصميم/)).toBeVisible({ timeout: 30_000 });
  const projectId = new URL(page.url()).searchParams.get("project")!;
  const before = (await (await page.request.get("/api/projects/" + projectId)).json()).project.model.solids as Solid[];
  await page.locator(".engineering-assistant form textarea").fill("غيّر مقاس الفحمة لـ 15×6 سم");
  await page.locator(".engineering-assistant form button[type=submit]").click();
  await expect(page.locator(".engineering-assistant-preview")).toContainText("تعديل مقاسات");
  await page.getByRole("button", { name: "تطبيق التعديلات" }).click();
  await page.getByRole("button", { name: /حفظ المشروع/ }).click();
  await expect(page.getByText(/تم حفظ التصميم/).last()).toBeVisible({ timeout: 30_000 });
  const after = (await (await page.request.get("/api/projects/" + projectId)).json()).project.model.solids as Solid[];
  expect(after.length).toBe(before.length);
  const same = (s: Solid) => JSON.stringify({ ...s, template: undefined });
  const changed = after.filter(s => same(s) !== same(before.find(b => b.id === s.id)!)).map(s => s.name);
  expect(changed.length).toBeGreaterThan(0);
  for (const name of changed) expect(name).toMatch(/القالب|الصفيحة|مثبّت/);
  expect(after.some(s => s.name === "القالب العلوي (150×60)")).toBe(true);

  // a mould too big for the press is flagged
  await page.locator(".engineering-assistant form textarea").fill("خلي القالب 12 قطعة مقاس 20×9");
  await page.locator(".engineering-assistant form button[type=submit]").click();
  await expect(page.locator(".engineering-assistant").getByText(/أكبر من قدرة المكبس/).first()).toBeVisible({ timeout: 30_000 });
  await page.getByRole("button", { name: "تطبيق التعديلات" }).click();
  await pick(page, "القالب الأوسط");
  await expect(page.getByLabel("حسابات الآلة").locator(".warn").first()).toContainText("أكبر من قدرة المكبس");

  // production file: a plan per part, bought parts marked, and the engineer-review note
  await page.getByRole("button", { name: /ملف الإنتاج/ }).click();
  const production = page.getByLabel("ملف الإنتاج");
  await expect(production.locator(".production-parts > li").first()).toBeVisible({ timeout: 120_000 });
  await expect(production).toContainText("القالب الأوسط");
  await expect(production).toContainText("راجعه مع مهندس");
  expect(errors).toEqual([]);
});

test("a different machine from a description: heat-sealing station on a conveyor", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  const seen: string[] = [];
  await fakeGemini(page, seen);
  const register = await page.request.post("/api/auth/register", { headers: { Origin: ORIGIN, "X-Forwarded-For": "10.95.2.1" }, data: { email: "machine-sealer@example.com", password: "Granite-Lantern-Orchard-48", displayName: "Sealer" } });
  expect(register.status(), await register.text()).toBe(201);
  await startFromDescription(page, SEALER);
  const names = (await partNames(page)).join(" | ");
  for (const part of ["سير PVC", "بكرة القيادة", "أسطوانة هوائية ISO 15552", "رأس الختم", "لوح تسخين للختم", "قالب الختم"]) expect(names, part).toContain(part);
  expect(names).not.toContain("الطاولة المنزلقة");
  await expect(page.locator(".solid-list em")).toHaveCount(0, { timeout: 120_000 });
  await pick(page, "رأس الختم");
  await expect(page.getByLabel("حسابات الآلة")).toContainText("أسطوانة هوائية");
  expect(errors).toEqual([]);
});

test("projects page: two areas, old projects still listed in their area", async ({ page }) => {
  const register = await page.request.post("/api/auth/register", { headers: { Origin: ORIGIN, "X-Forwarded-For": "10.95.3.1" }, data: { email: "areas@example.com", password: "Granite-Lantern-Orchard-48", displayName: "Areas" } });
  expect(register.status(), await register.text()).toBe(201);
  const make = async (data: Record<string, unknown>, ip: string) => { const r = await page.request.post("/api/projects", { headers: { Origin: ORIGIN, "X-Forwarded-For": ip }, data }); expect(r.status(), await r.text()).toBe(201); };
  await make({ name: "مطبخ قديم", category: "kitchen" }, "10.95.3.2");
  await make({ name: "دراجة قديمة", category: "bicycle", model: { schemaVersion: 1, domain: "engineering", kind: "bicycle", units: "mm", productName: "دراجة", dimensions: { width: 600, height: 1050, depth: 1700 }, customParts: [], notes: "" } }, "10.95.3.3");
  await page.goto("/");
  const grid = page.locator(".project-grid");
  await expect(page.getByRole("tab", { name: /تصميم عام \(1\)/ })).toHaveAttribute("aria-selected", "true");
  await expect(grid).toContainText("دراجة قديمة");
  await expect(grid).not.toContainText("مطبخ قديم");
  await page.getByRole("tab", { name: /عمارة وموبيليا \(1\)/ }).click();
  await expect(grid).toContainText("مطبخ قديم");
  await grid.locator("a.project-preview").first().click();
  await expect(page).toHaveURL(/editor/);
});

test("a gaming chair with a gas lift from a description", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await fakeGemini(page, []);
  const register = await page.request.post("/api/auth/register", { headers: { Origin: ORIGIN, "X-Forwarded-For": "10.95.4.11" }, data: { email: "gaming-chair@example.com", password: "Granite-Lantern-Orchard-48", displayName: "Chair" } });
  expect(register.status(), await register.text()).toBe(201);
  await startFromDescription(page, "صمم كرسي كيمنك هيدروليك");
  const names = (await partNames(page)).join(" | ");
  for (const part of ["قاعدة خماسية ألمنيوم Ø711", "عجلة Ø60 بساق 11×22", "مكبس غاز Class 4", "آلية إمالة", "مسند يد 4D"]) expect(names, part).toContain(part);
  await expect(page.locator(".solid-list em")).toHaveCount(0, { timeout: 120_000 });
  await pick(page, "المقعد");
  await expect(page.getByLabel("حسابات الآلة")).toContainText("ارتفاع المقعد");
  expect(errors).toEqual([]);
});

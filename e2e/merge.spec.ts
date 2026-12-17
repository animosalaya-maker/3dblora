import { test, expect, type Browser } from "@playwright/test";

// Concurrent editing: another member saves while I edit a different part; my edit and theirs are both kept.

const ORIGIN = process.env.BELORA_BASE_URL || "http://localhost:3000";
const json = { Origin: ORIGIN };

async function signUp(browser: Browser, email: string, ip: string) {
  const context = await browser.newContext();
  const response = await context.request.post("/api/auth/register", { headers: { ...json, "X-Forwarded-For": ip }, data: { email, password: "Juniper-Copper-Vista-73", displayName: email.split("@")[0] } });
  expect(response.status(), await response.text()).toBe(201);
  return context;
}
const part = (code: string, width: number) => ({ code, name: code, quantity: 1, shape: "box", dimensions: { width, height: 50, depth: 30 }, position: { x: 0, y: 25, z: 0 }, specification: "" });
const modelWith = (parts: unknown[]) => ({ schemaVersion: 1, domain: "engineering", kind: "custom-product", units: "mm", productName: "Merge", dimensions: { width: 800, height: 600, depth: 500 }, parameters: {}, customParts: parts, notes: "" });

test("two editors change different parts at the same time and both changes are saved", async ({ browser }) => {
  const owner = await signUp(browser, "merge-owner@example.com", "10.93.0.1");
  const editor = await signUp(browser, "merge-editor@example.com", "10.93.0.2");
  const created = await owner.request.post("/api/projects", { headers: json, data: { name: "Merge project", category: "custom-product", model: modelWith([part("PART-001", 100), part("PART-002", 100)]) } });
  const projectId = (await created.json()).project.id as string;
  const invite = await owner.request.post("/api/projects/" + projectId + "/invitations", { headers: json, data: { email: "merge-editor@example.com", role: "EDITOR" } });
  const token = new URL((await invite.json()).link).searchParams.get("token");
  expect((await editor.request.post("/api/invitations/accept", { headers: json, data: { token } })).status()).toBe(200);

  const pageErrors: string[] = [];
  const page = await owner.newPage();
  page.on("pageerror", error => pageErrors.push(error.message));
  await page.goto("/engineering/workspace?project=" + projectId + "&mode=studio");
  await expect(page.getByRole("button", { name: /حفظ المشروع/ })).toBeEnabled();
  const studio = page.locator(".blora-studio");
  await studio.locator(".blora-studio-tree li button").filter({ hasText: "PART-001" }).first().click();
  await studio.getByLabel("عرض المكوّن").fill("600");
  await studio.getByLabel("عرض المكوّن").press("Enter");

  // Meanwhile the editor saves a change to the other part.
  const saved = await editor.request.post("/api/projects/" + projectId + "/versions", { headers: json, data: { model: modelWith([part("PART-001", 100), part("PART-002", 250)]), note: "editor", baseVersion: 0 } });
  expect(saved.status(), await saved.text()).toBe(201);

  await expect(page.locator(".project-collab-newer")).toBeVisible({ timeout: 15_000 });
  await page.getByRole("button", { name: "دمج تعديلاتي مع أحدث نسخة" }).click();
  await expect(page.getByText(/بدون تعارض/)).toBeVisible();
  await page.getByRole("button", { name: /حفظ المشروع/ }).click();
  await expect(page.getByText(/تم حفظ التصميم/)).toBeVisible();
  const parts = (await (await owner.request.get("/api/projects/" + projectId)).json()).project.model.customParts as Array<{ code: string; dimensions: { width: number } }>;
  expect(parts.map(item => item.code + ":" + item.dimensions.width)).toEqual(["PART-001:600", "PART-002:250"]);

  // An idle member's open workspace follows new versions automatically.
  const idle = await editor.newPage();
  idle.on("pageerror", error => pageErrors.push(error.message));
  await idle.goto("/engineering/workspace?project=" + projectId + "&mode=studio");
  await expect(idle.getByRole("button", { name: /حفظ المشروع/ })).toBeEnabled();
  const latest = (await (await owner.request.get("/api/projects/" + projectId)).json()).project.latestVersion as number;
  expect((await owner.request.post("/api/projects/" + projectId + "/versions", { headers: json, data: { model: modelWith([part("PART-001", 600), part("PART-002", 250), part("PART-003", 70)]), note: "owner", baseVersion: latest } })).status()).toBe(201);
  await expect(idle.locator(".blora-studio-tree li")).toHaveCount(3, { timeout: 15_000 });
  await expect(idle.getByText(/تم تحديث مساحة العمل إلى أحدث نسخة/)).toBeVisible();

  expect(pageErrors).toEqual([]);
  await Promise.all([owner.close(), editor.close()]);
});

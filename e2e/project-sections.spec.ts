import { test, expect, type Browser, type BrowserContext } from "@playwright/test";

const ORIGIN = process.env.BELORA_BASE_URL || "http://localhost:3000";
const headers = { Origin: ORIGIN, "Content-Type": "application/json" };

async function register(browser: Browser, email: string, password: string, ip: string): Promise<BrowserContext> {
  const context = await browser.newContext();
  const response = await context.request.post("/api/auth/register", {
    headers: { ...headers, "X-Forwarded-For": ip },
    data: { email, password, displayName: email.split("@")[0] }
  });
  expect(response.status(), await response.text()).toBe(201);
  return context;
}

const electrical = (width: number) => ({ schemaVersion: 1, domain: "engineering", kind: "custom-product", units: "mm", productName: "Electrical", dimensions: { width, height: 100, depth: 100 }, parameters: {}, customParts: [], notes: "" });

test("project sections are isolated, versioned and protected by project roles", async ({ browser }) => {
  const contexts: BrowserContext[] = [];
  try {
    const owner = await register(browser, "sections-owner@example.com", "Amber-Field-Cedar-91", "10.96.4.1");
    const viewer = await register(browser, "sections-viewer@example.com", "Silver-Bridge-Pine-92", "10.96.4.2");
    contexts.push(owner, viewer);

    const projectResponse = await owner.request.post("/api/projects", {
      headers,
      data: { name: "Multi discipline project", category: "custom-product", model: { schemaVersion: 1, domain: "engineering", kind: "custom-product", units: "mm", dimensions: { width: 100, height: 100, depth: 100 }, parameters: {}, customParts: [], notes: "" } }
    });
    expect(projectResponse.status(), await projectResponse.text()).toBe(201);
    const projectId = (await projectResponse.json()).project.id as string;

    const initial = await owner.request.get("/api/projects/" + projectId + "/sections");
    expect(initial.status()).toBe(200);
    const initialSections = (await initial.json()).sections as Array<{ id: string; discipline: string; model: Record<string, unknown> }>;
    expect(initialSections).toHaveLength(1);
    expect(initialSections[0].discipline).toBe("CUSTOM");
    expect(initialSections[0].model).toMatchObject({ schemaVersion: 1, domain: "engineering", kind: "custom-product" });

    const invitation = await owner.request.post("/api/projects/" + projectId + "/invitations", {
      headers,
      data: { email: "sections-viewer@example.com", role: "VIEWER" }
    });
    expect(invitation.status()).toBe(201);
    const token = new URL((await invitation.json()).link).searchParams.get("token");
    const accepted = await viewer.request.post("/api/invitations/accept", { headers, data: { token } });
    expect(accepted.status()).toBe(200);

    const created = await owner.request.post("/api/projects/" + projectId + "/sections", {
      headers,
      data: { name: "Electrical", discipline: "ELECTRICAL", model: electrical(300) }
    });
    expect(created.status(), await created.text()).toBe(201);
    const sectionId = (await created.json()).section.id as string;

    const saved = await owner.request.post("/api/projects/" + projectId + "/sections/" + sectionId + "/versions", {
      headers,
      data: { model: electrical(320), note: "First electrical draft", baseVersion: 0 }
    });
    expect(saved.status(), await saved.text()).toBe(201);
    expect((await saved.json()).version.version).toBe(1);

    // A non-default discipline save must not replace the legacy project model.
    const legacyProject = await owner.request.get("/api/projects/" + projectId);
    expect(legacyProject.status()).toBe(200);
    expect((await legacyProject.json()).project.model).toMatchObject({
      schemaVersion: 1, domain: "engineering", kind: "custom-product"
    });

    const conflict = await owner.request.post("/api/projects/" + projectId + "/sections/" + sectionId + "/versions", {
      headers,
      data: { model: electrical(330), baseVersion: 0 }
    });
    expect(conflict.status()).toBe(409);

    // Section models are validated like project models: arbitrary JSON is rejected.
    const junk = await owner.request.post("/api/projects/" + projectId + "/sections/" + sectionId + "/versions", {
      headers,
      data: { model: { schemaVersion: 1, circuits: [{ id: "C1" }] }, baseVersion: 1 }
    });
    expect(junk.status()).toBe(400);
    // The main (first) section mirrors the project model and cannot be deleted.
    const deleteMain = await owner.request.delete("/api/projects/" + projectId + "/sections/" + initialSections[0].id, { headers });
    expect(deleteMain.status()).toBe(409);

    const viewerCreate = await viewer.request.post("/api/projects/" + projectId + "/sections", {
      headers,
      data: { name: "Unauthorized", discipline: "HVAC", model: {} }
    });
    expect(viewerCreate.status()).toBe(403);
    const viewerSave = await viewer.request.post("/api/projects/" + projectId + "/sections/" + sectionId + "/versions", {
      headers,
      data: { model: electrical(340), baseVersion: 1 }
    });
    expect(viewerSave.status()).toBe(403);

    const listed = await owner.request.get("/api/projects/" + projectId + "/sections");
    const sections = (await listed.json()).sections as Array<{ id: string; latestVersion: number }>;
    expect(sections).toHaveLength(2);
    expect(sections.find(section => section.id === sectionId)?.latestVersion).toBe(1);
    expect(sections.find(section => section.id === initialSections[0].id)?.latestVersion).toBe(0);
  } finally {
    await Promise.all(contexts.map(context => context.close()));
  }
});

test("engineering workspace switches sections and saves each model independently", async ({ browser }) => {
  const context = await register(browser, "sections-ui-owner@example.com", "Amber-Field-Cedar-93", "10.96.4.3");
  const page = await context.newPage();
  try {
    const projectResponse = await context.request.post("/api/projects", {
      headers,
      data: { name: "Section workspace isolation", category: "custom-product", model: { schemaVersion: 1, domain: "engineering", kind: "custom-product", units: "mm", dimensions: { width: 100, height: 120, depth: 140 }, parameters: {}, customParts: [], notes: "" } }
    });
    expect(projectResponse.status(), await projectResponse.text()).toBe(201);
    const projectId = (await projectResponse.json()).project.id as string;
    const initialResponse = await context.request.get("/api/projects/" + projectId + "/sections");
    const initial = (await initialResponse.json()).sections as Array<{ id: string }>;
    expect(initial).toHaveLength(1);

    const secondResponse = await context.request.post("/api/projects/" + projectId + "/sections", {
      headers,
      data: { name: "Second custom section", discipline: "CUSTOM", model: { schemaVersion: 1, domain: "engineering", kind: "custom-product", units: "mm", dimensions: { width: 222, height: 230, depth: 240 }, parameters: {}, customParts: [], notes: "" } }
    });
    expect(secondResponse.status(), await secondResponse.text()).toBe(201);
    const secondId = (await secondResponse.json()).section.id as string;

    await page.goto("/engineering/workspace?project=" + projectId);
    const sectionPicker = page.getByLabel("القسم الهندسي الحالي");
    await expect(sectionPicker).toBeVisible();
    await expect(sectionPicker).toHaveValue(initial[0].id);

    await sectionPicker.selectOption(secondId);
    await expect(page.getByRole("spinbutton", { name: "العرض", exact: true })).toHaveValue("222");
    await page.getByRole("spinbutton", { name: "العرض", exact: true }).fill("333");
    await page.getByRole("button", { name: "حفظ المشروع" }).click();
    await expect(page.getByText("تم حفظ التصميم ونسخة من سجل التعديلات.")).toBeVisible();

    let listed = (await (await context.request.get("/api/projects/" + projectId + "/sections")).json()).sections as Array<{ id: string; model: { dimensions: { width: number } } }>;
    expect(listed.find(section => section.id === secondId)?.model.dimensions.width).toBe(333);
    expect(listed.find(section => section.id === initial[0].id)?.model.dimensions.width).toBe(100);

    await sectionPicker.selectOption(initial[0].id);
    await expect(page.getByRole("spinbutton", { name: "العرض", exact: true })).toHaveValue("100");
    await page.getByRole("spinbutton", { name: "العرض", exact: true }).fill("111");
    await page.getByRole("button", { name: "حفظ المشروع" }).click();
    await expect(page.getByText("تم حفظ التصميم ونسخة من سجل التعديلات.")).toBeVisible();

    listed = (await (await context.request.get("/api/projects/" + projectId + "/sections")).json()).sections as Array<{ id: string; model: { dimensions: { width: number } } }>;
    expect(listed.find(section => section.id === initial[0].id)?.model.dimensions.width).toBe(111);
    expect(listed.find(section => section.id === secondId)?.model.dimensions.width).toBe(333);
  } finally {
    await context.close();
  }
});

test("a teammate's save to the open section arrives live", async ({ browser }) => {
  const owner = await register(browser, "sections-live-owner@example.com", "Amber-Field-Cedar-94", "10.96.4.4");
  const editor = await register(browser, "sections-live-editor@example.com", "Silver-Bridge-Pine-95", "10.96.4.5");
  const page = await owner.newPage();
  try {
    const projectResponse = await owner.request.post("/api/projects", {
      headers,
      data: { name: "Live sections", category: "custom-product", model: electrical(100) }
    });
    expect(projectResponse.status(), await projectResponse.text()).toBe(201);
    const projectId = (await projectResponse.json()).project.id as string;
    const second = await owner.request.post("/api/projects/" + projectId + "/sections", { headers, data: { name: "Electrical live", discipline: "CUSTOM", model: electrical(200) } });
    expect(second.status(), await second.text()).toBe(201);
    const secondId = (await second.json()).section.id as string;
    const invitation = await owner.request.post("/api/projects/" + projectId + "/invitations", { headers, data: { email: "sections-live-editor@example.com", role: "EDITOR" } });
    expect(invitation.status()).toBe(201);
    const token = new URL((await invitation.json()).link).searchParams.get("token");
    expect((await editor.request.post("/api/invitations/accept", { headers, data: { token } })).status()).toBe(200);

    await page.goto("/engineering/workspace?project=" + projectId);
    const picker = page.getByLabel("القسم الهندسي الحالي");
    await picker.selectOption(secondId);
    const width = page.getByRole("spinbutton", { name: "العرض", exact: true });
    await expect(width).toHaveValue("200");

    // The editor saves only the second section; the owner (no local edits) is updated automatically.
    const saved = await editor.request.post("/api/projects/" + projectId + "/sections/" + secondId + "/versions", { headers, data: { model: electrical(444), baseVersion: 0 } });
    expect(saved.status(), await saved.text()).toBe(201);
    await expect(width).toHaveValue("444", { timeout: 20_000 });
    const main = (await (await owner.request.get("/api/projects/" + projectId)).json()).project.model;
    expect(main.dimensions.width).toBe(100);
  } finally {
    await owner.close();
    await editor.close();
  }
});

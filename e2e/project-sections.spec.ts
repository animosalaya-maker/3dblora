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
      data: { name: "Electrical", discipline: "ELECTRICAL", model: { schemaVersion: 1, circuits: [] } }
    });
    expect(created.status(), await created.text()).toBe(201);
    const sectionId = (await created.json()).section.id as string;

    const saved = await owner.request.post("/api/projects/" + projectId + "/sections/" + sectionId + "/versions", {
      headers,
      data: { model: { schemaVersion: 1, circuits: [{ id: "C1" }] }, note: "First electrical draft", baseVersion: 0 }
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
      data: { model: { schemaVersion: 1, circuits: [] }, baseVersion: 0 }
    });
    expect(conflict.status()).toBe(409);

    const viewerCreate = await viewer.request.post("/api/projects/" + projectId + "/sections", {
      headers,
      data: { name: "Unauthorized", discipline: "HVAC", model: {} }
    });
    expect(viewerCreate.status()).toBe(403);
    const viewerSave = await viewer.request.post("/api/projects/" + projectId + "/sections/" + sectionId + "/versions", {
      headers,
      data: { model: { schemaVersion: 1 }, baseVersion: 1 }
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

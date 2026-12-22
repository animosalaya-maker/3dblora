import { test, expect, type Browser, type BrowserContext } from "@playwright/test";

const ORIGIN = process.env.BELORA_BASE_URL || "http://localhost:3000";
const headers = { Origin: ORIGIN, "Content-Type": "application/json" };

async function register(browser: Browser, email: string, password: string, ip: string): Promise<BrowserContext> {
  const context = await browser.newContext();
  const response = await context.request.post("/api/auth/register", { headers: { ...headers, "X-Forwarded-For": ip }, data: { email, password, displayName: email.split("@")[0] } });
  expect(response.status(), await response.text()).toBe(201);
  return context;
}

const part = (code: string, width: number, locked?: boolean) => ({ code, name: code, quantity: 1, shape: "box", dimensions: { width, height: 20, depth: 20 }, specification: "", ...(locked ? { locked: true } : {}) });
const model = (...parts: object[]) => ({ schemaVersion: 1, domain: "engineering", kind: "custom-product", units: "mm", productName: "Locks", dimensions: { width: 600, height: 900, depth: 400 }, parameters: {}, customParts: parts, notes: "" });

test("only the owner can change locked parts", async ({ browser }) => {
  const owner = await register(browser, "locks-owner@example.com", "Marble-Falcon-Orbit-52", "10.96.6.1");
  const editor = await register(browser, "locks-editor@example.com", "Copper-Lantern-Delta-53", "10.96.6.2");
  try {
    const created = await owner.request.post("/api/projects", { headers, data: { name: "Locks", category: "custom-product", model: model(part("PART-001", 100), part("PART-002", 50)) } });
    expect(created.status(), await created.text()).toBe(201);
    const projectId = (await created.json()).project.id as string;
    const invitation = await owner.request.post("/api/projects/" + projectId + "/invitations", { headers, data: { email: "locks-editor@example.com", role: "EDITOR" } });
    const token = new URL((await invitation.json()).link).searchParams.get("token");
    expect((await editor.request.post("/api/invitations/accept", { headers, data: { token } })).status()).toBe(200);

    // The owner locks PART-001.
    const locked = await owner.request.post("/api/projects/" + projectId + "/versions", { headers, data: { model: model(part("PART-001", 100, true), part("PART-002", 50)), baseVersion: 0 } });
    expect(locked.status(), await locked.text()).toBe(201);
    // The editor may change unlocked parts…
    const ok = await editor.request.post("/api/projects/" + projectId + "/versions", { headers, data: { model: model(part("PART-001", 100, true), part("PART-002", 60)), baseVersion: 1 } });
    expect(ok.status(), await ok.text()).toBe(201);
    // …but not the locked one, not delete it, and not unlock it.
    for (const attempt of [model(part("PART-001", 120, true), part("PART-002", 60)), model(part("PART-002", 60)), model(part("PART-001", 100), part("PART-002", 60))]) {
      const denied = await editor.request.post("/api/projects/" + projectId + "/versions", { headers, data: { model: attempt, baseVersion: 2 } });
      expect(denied.status()).toBe(403);
      expect((await denied.json()).code).toBe("ELEMENT_LOCKED");
    }
    // The section route enforces the same rule.
    const sections = (await (await editor.request.get("/api/projects/" + projectId + "/sections")).json()).sections as { id: string }[];
    const viaSection = await editor.request.post("/api/projects/" + projectId + "/sections/" + sections[0].id + "/versions", { headers, data: { model: model(part("PART-002", 60)) } });
    expect(viaSection.status()).toBe(403);
    // The owner can unlock and change it.
    const unlocked = await owner.request.post("/api/projects/" + projectId + "/versions", { headers, data: { model: model(part("PART-001", 130), part("PART-002", 60)), baseVersion: 2 } });
    expect(unlocked.status(), await unlocked.text()).toBe(201);
  } finally {
    await owner.close();
    await editor.close();
  }
});

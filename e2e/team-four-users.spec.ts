import { test, expect, type Browser, type APIRequestContext, type BrowserContext } from "@playwright/test";

// Four independent accounts exercise server-side roles and per-member Draft/Studio presence.
const ORIGIN = process.env.BELORA_BASE_URL || "http://localhost:3000";
const json = { Origin: ORIGIN, "Content-Type": "application/json" };

async function signUp(browser: Browser, email: string, password: string, ip: string): Promise<BrowserContext> {
  const context = await browser.newContext();
  const response = await context.request.post("/api/auth/register", {
    headers: { ...json, "X-Forwarded-For": ip },
    data: { email, password, displayName: email.split("@")[0] }
  });
  expect(response.status(), await response.text()).toBe(201);
  return context;
}

const model = {
  schemaVersion: 1,
  domain: "engineering",
  kind: "custom-product",
  units: "mm",
  productName: "Four member acceptance",
  dimensions: { width: 800, height: 600, depth: 500 },
  parameters: {},
  customParts: [],
  notes: ""
};

async function invite(
  owner: APIRequestContext,
  member: APIRequestContext,
  projectId: string,
  email: string,
  role: "EDITOR" | "REVIEWER" | "VIEWER"
) {
  const created = await owner.post("/api/projects/" + projectId + "/invitations", {
    headers: json,
    data: { email, role }
  });
  expect(created.status(), await created.text()).toBe(201);
  const token = new URL((await created.json()).link).searchParams.get("token");
  expect(token).toBeTruthy();
  const accepted = await member.post("/api/invitations/accept", {
    headers: json,
    data: { token }
  });
  expect(accepted.status(), await accepted.text()).toBe(200);
}

async function saveLatest(request: APIRequestContext, projectId: string, note: string) {
  const current = await request.get("/api/projects/" + projectId);
  expect(current.status(), await current.text()).toBe(200);
  const latestVersion = (await current.json()).project.latestVersion as number;
  return request.post("/api/projects/" + projectId + "/versions", {
    headers: json,
    data: { model: { ...model, productName: note }, note, baseVersion: latestVersion }
  });
}

test("four independent project members keep roles and Draft/Studio presence isolated", async ({ browser }) => {
  const accounts: BrowserContext[] = [];
  try {
    const owner = await signUp(browser, "four-owner@example.com", "Amber-Field-Cedar-81", "10.95.4.1");
    const editor = await signUp(browser, "four-editor@example.com", "Silver-Bridge-Pine-82", "10.95.4.2");
    const reviewer = await signUp(browser, "four-reviewer@example.com", "Quiet-River-Maple-83", "10.95.4.3");
    const viewer = await signUp(browser, "four-viewer@example.com", "Bright-Stone-Oak-84", "10.95.4.4");
    accounts.push(owner, editor, reviewer, viewer);

    const created = await owner.request.post("/api/projects", {
      headers: json,
      data: { name: "Four member project", category: "custom-product", model }
    });
    expect(created.status(), await created.text()).toBe(201);
    const projectId = (await created.json()).project.id as string;

    await invite(owner.request, editor.request, projectId, "four-editor@example.com", "EDITOR");
    await invite(owner.request, reviewer.request, projectId, "four-reviewer@example.com", "REVIEWER");
    await invite(owner.request, viewer.request, projectId, "four-viewer@example.com", "VIEWER");

    const members = [
      { request: owner.request, expectedRole: "OWNER", mode: "draft" },
      { request: editor.request, expectedRole: "EDITOR", mode: "studio" },
      { request: reviewer.request, expectedRole: "REVIEWER", mode: "draft" },
      { request: viewer.request, expectedRole: "VIEWER", mode: "studio" }
    ] as const;

    // Register every member's heartbeat before asserting the complete presence list.
    for (const member of members) {
      const sync = await member.request.post("/api/projects/" + projectId + "/sync", {
        headers: json,
        data: { mode: member.mode }
      });
      expect(sync.status(), await sync.text()).toBe(200);
    }

    for (const member of members) {
      const project = await member.request.get("/api/projects/" + projectId);
      expect(project.status(), await project.text()).toBe(200);
      expect((await project.json()).project.role).toBe(member.expectedRole);
      const sync = await member.request.post("/api/projects/" + projectId + "/sync", {
        headers: json,
        data: { mode: member.mode }
      });
      expect(sync.status(), await sync.text()).toBe(200);
      const state = await sync.json();
      expect(state.present).toHaveLength(4);
      expect(state.present.find((person: { userId: string; you: boolean }) => person.you)?.mode).toBe(member.mode);
    }

    const finalSync = await owner.request.post("/api/projects/" + projectId + "/sync", {
      headers: json,
      data: { mode: "draft" }
    });
    expect(finalSync.status(), await finalSync.text()).toBe(200);
    const presence = (await finalSync.json()).present as Array<{ mode: string; you: boolean }>;
    expect(presence).toHaveLength(4);
    expect(presence.filter(person => person.mode === "draft")).toHaveLength(2);
    expect(presence.filter(person => person.mode === "studio")).toHaveLength(2);

    expect((await saveLatest(editor.request, projectId, "editor can save")).status()).toBe(201);
    expect((await saveLatest(reviewer.request, projectId, "reviewer cannot save")).status()).toBe(403);
    expect((await saveLatest(viewer.request, projectId, "viewer cannot save")).status()).toBe(403);

    const visible = await owner.request.get("/api/projects/" + projectId + "/members");
    expect(visible.status()).toBe(200);
    const listed = (await visible.json()).members as Array<{ role: string }>;
    expect(listed.map(member => member.role).sort()).toEqual(["EDITOR", "OWNER", "REVIEWER", "VIEWER"]);
  } finally {
    await Promise.all(accounts.map(account => account.close()));
  }
});

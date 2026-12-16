import { test, expect, type APIRequestContext, type Browser } from "@playwright/test";

// Project teams: invitations, roles enforced by the server, removal. Runs against the production container.

const ORIGIN = process.env.BELORA_BASE_URL || "http://localhost:3000";
const json = { Origin: ORIGIN };

async function signUp(browser: Browser, email: string, password: string, ip: string) {
  const context = await browser.newContext();
  const response = await context.request.post("/api/auth/register", {
    headers: { ...json, "X-Forwarded-For": ip },
    data: { email, password, displayName: email.split("@")[0] }
  });
  expect(response.status(), await response.text()).toBe(201);
  return context;
}

const engineeringModel = (name: string) => ({
  schemaVersion: 1, domain: "engineering", kind: "custom-product", units: "mm", productName: name,
  dimensions: { width: 600, height: 400, depth: 300 }, customParts: [], notes: ""
});

async function saveVersion(request: APIRequestContext, projectId: string, note: string) {
  const latest = (await (await request.get("/api/projects/" + projectId)).json()).project?.latestVersion ?? 0;
  return request.post("/api/projects/" + projectId + "/versions", {
    headers: json, data: { model: engineeringModel(note), note, baseVersion: latest }
  });
}

test("owner invites a member; roles are enforced by the server", async ({ browser }) => {
  const owner = await signUp(browser, "team-owner@example.com", "Harbor-Quill-Meadow-61", "10.89.2.1");
  const member = await signUp(browser, "team-member@example.com", "Ember-Cradle-Orbit-47", "10.89.2.2");
  const stranger = await signUp(browser, "team-stranger@example.com", "Velvet-Summit-Raven-53", "10.89.2.3");

  const created = await owner.request.post("/api/projects", { headers: json, data: { name: "Team project", category: "custom-product", model: engineeringModel("Team project") } });
  expect(created.status(), await created.text()).toBe(201);
  const projectId = (await created.json()).project.id as string;
  const pageErrors: string[] = [];

  // Owner invites through the members dialog and copies the link.
  const ownerPage = await owner.newPage();
  ownerPage.on("pageerror", error => pageErrors.push(error.message));
  await ownerPage.goto("/engineering/workspace?project=" + projectId);
  await expect(ownerPage.getByRole("button", { name: /حفظ المشروع/ })).toBeEnabled();
  await ownerPage.getByRole("button", { name: /الأعضاء/ }).click();
  const dialog = ownerPage.getByRole("dialog", { name: "أعضاء المشروع" });
  await dialog.getByPlaceholder("name@example.com").fill("Team-Member@Example.com");
  await dialog.locator("form select").selectOption("VIEWER");
  await dialog.getByRole("button", { name: "إرسال الدعوة" }).click();
  const linkInput = dialog.getByLabel("رابط الدعوة");
  await expect(linkInput).toHaveValue(/\/invite\?token=/);
  const link = await linkInput.inputValue();
  await expect(dialog.getByText("team-member@example.com")).toBeVisible();
  const token = new URL(link).searchParams.get("token")!;

  // Before accepting, the member cannot see the project.
  expect((await member.request.get("/api/projects/" + projectId)).status()).toBe(404);
  // Someone else signed in cannot use the link.
  const wrong = await stranger.request.post("/api/invitations/accept", { headers: json, data: { token } });
  expect(wrong.status()).toBe(403);

  // The invited member accepts from the invite page.
  const memberPage = await member.newPage();
  memberPage.on("pageerror", error => pageErrors.push(error.message));
  await memberPage.goto(new URL(link).pathname + new URL(link).search);
  await expect(memberPage.getByText(/Team project/)).toBeVisible();
  await memberPage.getByRole("button", { name: /قبول الدعوة/ }).click();
  await expect(memberPage).toHaveURL(/\?shared=/);
  expect((await member.request.post("/api/invitations/accept", { headers: json, data: { token } })).status()).toBe(404);

  const list = await (await member.request.get("/api/projects")).json();
  const shared = list.projects.find((project: { id: string }) => project.id === projectId);
  expect(shared?.role).toBe("VIEWER");

  // Viewer: can read and export, cannot save, rename, change category or delete.
  const read = await member.request.get("/api/projects/" + projectId);
  expect(read.status()).toBe(200);
  expect((await read.json()).project.role).toBe("VIEWER");
  expect((await member.request.get("/api/projects/" + projectId + "/versions")).status()).toBe(200);
  expect((await member.request.get("/api/projects/" + projectId + "/export/engineering-pdf")).status()).toBe(200);
  expect((await saveVersion(member.request, projectId, "viewer save")).status()).toBe(403);
  expect((await member.request.patch("/api/projects/" + projectId, { headers: json, data: { name: "Hijacked" } })).status()).toBe(403);
  expect((await member.request.patch("/api/projects/" + projectId, { headers: json, data: { status: "ARCHIVED" } })).status()).toBe(403);
  expect((await member.request.delete("/api/projects/" + projectId, { headers: json })).status()).toBe(404);
  expect((await member.request.post("/api/projects/" + projectId + "/invitations", { headers: json, data: { email: "x@example.com", role: "EDITOR" } })).status()).toBe(403);

  await memberPage.goto("/engineering/workspace?project=" + projectId);
  await expect(memberPage.getByText(/لا يمكن حفظ التعديلات/)).toBeVisible();
  await expect(memberPage.getByRole("button", { name: /حفظ المشروع/ })).toBeDisabled();

  // Stranger still has no access.
  expect((await stranger.request.get("/api/projects/" + projectId)).status()).toBe(404);
  expect((await stranger.request.get("/api/projects/" + projectId + "/export/engineering-pdf")).status()).toBe(404);
  expect((await stranger.request.get("/api/projects/" + projectId + "/members")).status()).toBe(404);

  // Owner promotes the member to editor: saving works, managing does not.
  const members = await (await owner.request.get("/api/projects/" + projectId + "/members")).json();
  const memberId = members.members.find((item: { email?: string }) => item.email === "team-member@example.com").id as string;
  expect((await owner.request.patch("/api/projects/" + projectId + "/members/" + memberId, { headers: json, data: { role: "EDITOR" } })).status()).toBe(200);
  expect((await saveVersion(member.request, projectId, "editor save")).status()).toBe(201);
  expect((await member.request.patch("/api/projects/" + projectId, { headers: json, data: { name: "Renamed by editor" } })).status()).toBe(200);
  expect((await member.request.patch("/api/projects/" + projectId, { headers: json, data: { status: "ARCHIVED" } })).status()).toBe(403);
  const memberView = await (await member.request.get("/api/projects/" + projectId + "/members")).json();
  expect(memberView.members.find((item: { role: string }) => item.role === "OWNER").email).toBeUndefined();

  // Owner removes the member; access ends immediately.
  expect((await owner.request.delete("/api/projects/" + projectId + "/members/" + memberId, { headers: json })).status()).toBe(200);
  expect((await member.request.get("/api/projects/" + projectId)).status()).toBe(404);
  expect((await saveVersion(member.request, projectId, "after removal")).status()).toBe(404);

  // Revoked invitations stop working.
  const second = await owner.request.post("/api/projects/" + projectId + "/invitations", { headers: json, data: { email: "team-stranger@example.com", role: "EDITOR" } });
  expect(second.status()).toBe(201);
  const secondData = await second.json();
  expect((await owner.request.delete("/api/projects/" + projectId + "/invitations/" + secondData.invitation.id, { headers: json })).status()).toBe(200);
  const revokedToken = new URL(secondData.link).searchParams.get("token");
  expect((await stranger.request.post("/api/invitations/accept", { headers: json, data: { token: revokedToken } })).status()).toBe(404);

  expect(pageErrors).toEqual([]);
  await Promise.all([owner.close(), member.close(), stranger.close()]);
});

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

test("members see each other, get notified of newer versions and chat", async ({ browser }) => {
  const owner = await signUp(browser, "sync-owner@example.com", "Granite-Willow-Compass-82", "10.89.3.1");
  const editor = await signUp(browser, "sync-editor@example.com", "Lantern-Coral-Summit-26", "10.89.3.2");
  const viewer = await signUp(browser, "sync-viewer@example.com", "Meadow-Anchor-Quartz-91", "10.89.3.3");
  const created = await owner.request.post("/api/projects", { headers: json, data: { name: "Sync project", category: "custom-product", model: engineeringModel("Sync project") } });
  const projectId = (await created.json()).project.id as string;
  for (const [context, email, role] of [[editor, "sync-editor@example.com", "EDITOR"], [viewer, "sync-viewer@example.com", "VIEWER"]] as const) {
    const invite = await owner.request.post("/api/projects/" + projectId + "/invitations", { headers: json, data: { email, role } });
    expect(invite.status(), await invite.text()).toBe(201);
    const token = new URL((await invite.json()).link).searchParams.get("token");
    expect((await context.request.post("/api/invitations/accept", { headers: json, data: { token } })).status()).toBe(200);
  }
  const pageErrors: string[] = [];
  const ownerPage = await owner.newPage();
  ownerPage.on("pageerror", error => pageErrors.push(error.message));
  await ownerPage.goto("/engineering/workspace?project=" + projectId + "&mode=draft");
  await expect(ownerPage.getByRole("button", { name: /حفظ المشروع/ })).toBeEnabled();

  // The editor opens the project in Studio; the owner sees them online with their mode.
  const editorPage = await editor.newPage();
  editorPage.on("pageerror", error => pageErrors.push(error.message));
  await editorPage.goto("/engineering/workspace?project=" + projectId + "&mode=studio");
  await expect(editorPage.locator(".blora-studio")).toBeVisible();
  await expect(ownerPage.locator(".project-collab-avatar")).toContainText("Studio", { timeout: 15_000 });
  // Live feed (Server-Sent Events) is connected, so a new chat message shows up in seconds, not on the 10 s poll.
  await expect(ownerPage.locator(".project-collab-live.on")).toBeVisible({ timeout: 10_000 });

  // The editor saves; the owner's idle workspace follows the newer version automatically.
  expect((await saveVersion(editor.request, projectId, "editor change")).status()).toBe(201);
  await expect(ownerPage.getByText(/تم تحديث مساحة العمل إلى أحدث نسخة \(1\)/)).toBeVisible({ timeout: 15_000 });

  // Chat: editor writes, owner reads, viewer can read but not write.
  const post = await editor.request.post("/api/projects/" + projectId + "/messages", { headers: json, data: { body: "غيّرت عرض اللوح إلى 600", elementRef: "part:PART-001" } });
  expect(post.status(), await post.text()).toBe(201);
  await expect(ownerPage.locator(".project-collab-dot")).toBeVisible({ timeout: 6_000 });
  await ownerPage.getByRole("button", { name: /المحادثة/ }).first().click();
  const panel = ownerPage.getByRole("complementary", { name: "محادثة المشروع" });
  await expect(panel).toContainText("غيّرت عرض اللوح إلى 600");
  await panel.getByLabel("رسالة إلى فريق المشروع").fill("تمام، شكراً");
  const ownerPosted = ownerPage.waitForResponse(response => response.url().endsWith("/messages") && response.request().method() === "POST");
  await panel.getByRole("button", { name: "إرسال", exact: true }).click();
  const ownerPost = await ownerPosted;
  expect(ownerPost.status(), (await ownerPost.text()) + " · sent " + ownerPost.request().postData()).toBe(201);
  await expect(panel.locator(".project-collab-message", { hasText: "تمام، شكراً" })).toBeVisible();
  const viewerRead = await (await viewer.request.get("/api/projects/" + projectId + "/messages")).json();
  expect(viewerRead.messages.map((item: { body: string }) => item.body)).toEqual(["غيّرت عرض اللوح إلى 600", "تمام، شكراً"]);
  expect(viewerRead.canPost).toBe(false);
  expect((await viewer.request.post("/api/projects/" + projectId + "/messages", { headers: json, data: { body: "hi" } })).status()).toBe(403);
  expect((await editor.request.post("/api/projects/" + projectId + "/messages", { headers: json, data: { body: "x", elementRef: "javascript:alert(1)" } })).status()).toBe(400);
  // Only the author or the owner can delete; the activity log names who saved.
  const ownerMessageId = viewerRead.messages[1].id ?? (await (await owner.request.get("/api/projects/" + projectId + "/messages")).json()).messages[1].id;
  expect((await editor.request.delete("/api/projects/" + projectId + "/messages/" + ownerMessageId, { headers: json })).status()).toBe(403);
  // Private message with a mention: only the author and the recipient can read it; the owner cannot moderate it away.
  const editorView = await (await editor.request.get("/api/projects/" + projectId + "/messages")).json();
  const ownerId = editorView.team.find((item: { name: string }) => item.name === "sync-owner").id as string;
  const privatePost = await editor.request.post("/api/projects/" + projectId + "/messages", { headers: json, data: { body: "@sync-owner راجع القياس @sync-viewer", recipientId: ownerId } });
  expect(privatePost.status(), await privatePost.text()).toBe(201);
  const privateId = (await privatePost.json()).message.id as string;
  const viewerAfter = await (await viewer.request.get("/api/projects/" + projectId + "/messages")).json();
  expect(viewerAfter.messages.some((item: { id: string }) => item.id === privateId)).toBe(false);
  const viewerSync = await (await viewer.request.post("/api/projects/" + projectId + "/sync", { headers: json, data: { mode: "viewer" } })).json();
  expect(viewerSync.lastMessage?.id).not.toBe(privateId);
  const ownerAfter = await (await owner.request.get("/api/projects/" + projectId + "/messages")).json();
  const received = ownerAfter.messages.find((item: { id: string }) => item.id === privateId);
  expect(received).toMatchObject({ private: true, to: "أنت", mentionsYou: true });
  const ownerSync = await (await owner.request.post("/api/projects/" + projectId + "/sync", { headers: json, data: { mode: "draft" } })).json();
  expect(ownerSync.lastMessage).toMatchObject({ id: privateId, forYou: true });
  expect((await owner.request.delete("/api/projects/" + projectId + "/messages/" + privateId, { headers: json })).status()).toBe(403);
  expect((await viewer.request.patch("/api/projects/" + projectId + "/messages/" + privateId, { headers: json, data: { resolved: true } })).status()).toBe(403);
  expect((await editor.request.post("/api/projects/" + projectId + "/messages", { headers: json, data: { body: "x", recipientId: "00000000-0000-4000-8000-000000000000" } })).status()).toBe(400);
  await panel.getByRole("button", { name: "الخاصة" }).click();
  await expect(panel.locator(".project-collab-message.private")).toContainText("راجع القياس", { timeout: 15_000 });
  const activity = await (await viewer.request.get("/api/projects/" + projectId + "/activity")).json();
  expect(activity.activity.some((item: { who: string; text: string }) => item.who === "sync-editor" && item.text.includes("حفظ النسخة 1"))).toBe(true);

  expect(pageErrors).toEqual([]);
  await Promise.all([owner.close(), editor.close(), viewer.close()]);
});

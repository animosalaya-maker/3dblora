import { test, expect } from "@playwright/test";

const ORIGIN = process.env.BELORA_BASE_URL || "http://localhost:3000";

test("assistant previews a first-part width change before apply, saves it, and rejects scene edits", async ({ page, browser }) => {
  const pageErrors: string[] = [];
  page.on("pageerror", error => pageErrors.push(error.message));

  const register = await page.request.post("/api/auth/register", {
    headers: { Origin: ORIGIN, "X-Forwarded-For": "10.91.0.1" },
    data: { email: "assistant-preview@example.com", password: "Cedar-Quartz-Harbor-84", displayName: "Assistant Preview" }
  });
  expect(register.status(), await register.text()).toBe(201);

  const created = await page.request.post("/api/projects", {
    headers: { Origin: ORIGIN, "X-Forwarded-For": "10.91.0.2" },
    data: { name: "Assistant preview project", category: "custom-product", model: {
      schemaVersion: 1, domain: "engineering", kind: "custom-product", units: "mm", productName: "Assistant preview project",
      dimensions: { width: 800, height: 600, depth: 500 },
      customParts: [{ code: "PART-001", name: "First panel", quantity: 1, shape: "box", dimensions: { width: 100, height: 50, depth: 30 }, position: { x: 0, y: 25, z: 0 }, specification: "" }],
      notes: "", cadDrawing: { layers: ["0"], shapes: [] }
    } }
  });
  expect(created.status(), await created.text()).toBe(201);
  const projectId = (await created.json()).project.id as string;

  await page.route("**/api/assistant/engineering", async route => {
    const request = route.request().postDataJSON() as { message?: string; model?: Record<string, unknown> };
    if ((request.message ?? "").includes("المشهد")) {
      await route.fulfill({ status: 400, contentType: "application/json", body: JSON.stringify({ error: "تعديل المشهد أو الكاميرا غير مدعوم." }) });
      return;
    }
    const model = request.model as {
      schemaVersion: 1; domain: "engineering"; kind: string; units: "mm";
      dimensions: { width: number; height: number; depth: number };
      parameters: Record<string, number>; customParts: Array<Record<string, unknown>>;
      cadDrawing?: { shapes: unknown[]; layers: string[] }; notes: string;
    };
    const nextModel = structuredClone(model);
    nextModel.customParts[0] = {
      ...nextModel.customParts[0],
      dimensions: { ...(nextModel.customParts[0].dimensions as Record<string, number>), width: 600 }
    };
    await route.fulfill({
      status: 200, contentType: "application/json",
      body: JSON.stringify({
        reply: "سأزيد عرض القطعة الأولى إلى 600 mm.",
        model: nextModel,
        commands: [{ parts: [{ type: "update", code: "PART-001", dimensions: { width: 600 } }] }],
        changes: ["تعديل المكوّن: First panel · الأبعاد"],
        applied: true
      })
    });
  });

  const conversationCreated = page.waitForResponse(response => response.url().includes("/api/assistant/conversations") && response.request().method() === "POST");
  await page.goto("/engineering/workspace?project=" + projectId);
  await expect(page.getByRole("button", { name: /حفظ المشروع/ })).toBeEnabled();
  // The assistant lives in a drawer on the right, opened from the top bar.
  await expect(page.locator(".blora-assistant-drawer")).not.toBeVisible();
  await page.getByRole("button", { name: "المساعد", exact: true }).click();
  await expect(page.locator(".assistant-chat-panel")).toBeVisible();
  const conversationResponse = await conversationCreated;
  expect(conversationResponse.status()).toBe(201);
  const conversationId = (await conversationResponse.json()).conversation.id as string;
  await expect(page.locator(".assistant-chat-empty")).toContainText("اكتب سؤالك");
  // Voice controls: the reply-speech toggle is remembered per browser (Chromium has speechSynthesis).
  const speechToggle = page.locator(".assistant-chat-voice").getByRole("button", { name: /الردود/ });
  await expect(speechToggle).toHaveAttribute("aria-pressed", "false");
  await speechToggle.click();
  await expect(speechToggle).toHaveAttribute("aria-pressed", "true");
  expect(await page.evaluate(() => localStorage.getItem("blora-speak-replies"))).toBe("1");
  await speechToggle.click();
  await expect(speechToggle).toHaveAttribute("aria-pressed", "false");

  const secondPage = await browser.newPage();
  const secondRegister = await secondPage.request.post("/api/auth/register", {
    headers: { Origin: ORIGIN, "X-Forwarded-For": "10.91.0.3" },
    data: { email: "assistant-preview-second@example.com", password: "Cedar-Quartz-Harbor-85", displayName: "Second Assistant User" }
  });
  expect(secondRegister.status(), await secondRegister.text()).toBe(201);
  const privateHistory = await secondPage.request.get("/api/assistant/conversations/" + conversationId + "/messages");
  expect(privateHistory.status()).toBe(404);
  await secondPage.close();

  const input = page.locator(".engineering-assistant form textarea");
  await input.fill("كبّر القطعة الأولى لعرض 600");
  const recordResponse = page.waitForResponse(response => response.url().includes("/record") && response.request().method() === "POST");
  await page.locator(".engineering-assistant form button[type=submit]").click();
  await expect(page.getByText("معاينة التعديلات قبل التطبيق")).toBeVisible();
  await expect(page.locator(".engineering-assistant-preview")).toContainText("First panel");
  expect((await recordResponse).status()).toBe(201);

  const statusResponse = page.waitForResponse(response => response.url().includes("/record") && response.request().method() === "PATCH");
  await page.getByRole("button", { name: "تطبيق التعديلات" }).click();
  expect((await statusResponse).status()).toBe(200);
  await expect(page.getByText(/تم تطبيق المعاينة على مساحة العمل/)).toBeVisible();

  await page.getByRole("button", { name: /حفظ المشروع/ }).click();
  await expect(page.getByText(/تم حفظ التصميم/)).toBeVisible();
  const saved = await page.request.get("/api/projects/" + projectId);
  expect((await saved.json()).project.model.customParts[0].dimensions.width).toBe(600);

  await page.reload();
  await expect(page.getByRole("button", { name: /حفظ المشروع/ })).toBeEnabled();
  await page.getByRole("button", { name: "المساعد", exact: true }).click();
  const reopened = await page.request.get("/api/projects/" + projectId);
  expect((await reopened.json()).project.model.customParts[0].dimensions.width).toBe(600);

  await input.fill("عدّل المشهد والكاميرا");
  await page.locator(".engineering-assistant form button[type=submit]").click();
  await expect(page.getByText("تعديل المشهد أو الكاميرا غير مدعوم.")).toBeVisible();
  const unchanged = await page.request.get("/api/projects/" + projectId);
  expect((await unchanged.json()).project.model.customParts[0].dimensions.width).toBe(600);

  // A viewer of the same project cannot ask the assistant to edit it.
  const invite = await page.request.post("/api/projects/" + projectId + "/invitations", {
    headers: { Origin: ORIGIN }, data: { email: "assistant-viewer@example.com", role: "VIEWER" }
  });
  expect(invite.status(), await invite.text()).toBe(201);
  const token = new URL((await invite.json()).link).searchParams.get("token");
  const viewerContext = await browser.newContext();
  const viewerRegister = await viewerContext.request.post("/api/auth/register", {
    headers: { Origin: ORIGIN, "X-Forwarded-For": "10.91.0.4" },
    data: { email: "assistant-viewer@example.com", password: "Cedar-Quartz-Harbor-86", displayName: "Assistant Viewer" }
  });
  expect(viewerRegister.status(), await viewerRegister.text()).toBe(201);
  expect((await viewerContext.request.post("/api/invitations/accept", { headers: { Origin: ORIGIN }, data: { token } })).status()).toBe(200);
  const viewerRecord = await viewerContext.request.post("/api/assistant/conversations", {
    headers: { Origin: ORIGIN }, data: { scope: "PROJECT_PRIVATE", projectId }
  });
  expect(viewerRecord.status()).toBe(201);
  const viewerConversation = (await viewerRecord.json()).conversation.id as string;
  expect(viewerConversation).not.toBe(conversationId);
  const viewerPage = await viewerContext.newPage();
  await viewerPage.goto("/engineering/workspace?project=" + projectId);
  await expect(viewerPage.getByText(/لا يمكن حفظ التعديلات/)).toBeVisible();
  await expect(viewerPage.locator(".engineering-assistant form textarea")).toBeDisabled();
  await viewerContext.close();

  expect(pageErrors).toEqual([]);
});

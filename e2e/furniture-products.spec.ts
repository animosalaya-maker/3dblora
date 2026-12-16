import { test, expect } from "@playwright/test";

const headers = {
  Origin: process.env.BELORA_BASE_URL || "http://localhost:3000",
  "X-Forwarded-For": "10.88.10.11"
};

test("table and chair workspace validates, saves and preserves furniture as a project section", async ({ page }) => {
  const register = await page.request.post("/api/auth/register", {
    headers,
    data: {
      email: "furniture-products@example.com",
      password: "Cedar!4829-Window",
      displayName: "Furniture Products"
    }
  });
  expect(register.status(), await register.text()).toBe(201);

  await page.goto("/editor/furniture");
  await expect(page.locator(".furniture-three-viewport canvas")).toBeVisible();
  await page.getByRole("button", { name: "مخطط 2D" }).click();
  await expect(page.locator(".furniture-preview svg")).toBeVisible();
  await page.getByRole("button", { name: "منظور 3D" }).click();
  await expect(page.getByText("Table top")).toBeVisible();
  await page.getByRole("button", { name: "كرسي" }).click();
  await expect(page.getByText("Chair seat")).toBeVisible();
  await page.getByLabel("رمز العملة").fill("USD");
  await page.getByLabel("سعر المتر المربع للألواح").fill("50");
  await expect(page.getByText("المجموع الجزئي للأسعار المدخلة")).toBeVisible();
  await page.getByLabel("سعر المتر المكعب للخشب المصمت").fill("1000");
  await page.getByLabel("مخصص الإكسسوارات والتجميع").fill("30");
  await expect(page.getByText("المجموع التقديري")).toBeVisible();

  await page.getByLabel("ارتفاع المقعد").fill("550");
  await page.getByLabel("الارتفاع الكلي").fill("650");
  await expect(page.getByText(/ارتفاع مسند الظهر فوق المقعد/)).toBeVisible();
  const save = page.getByRole("button", { name: /حفظ/ });
  await expect(save).toBeDisabled();

  await page.getByLabel("الارتفاع الكلي").fill("900");
  await expect(save).toBeEnabled();
  await save.click();
  await expect(page.getByText(/تم حفظ التصميم/)).toBeVisible();

  const projectId = new URL(page.url()).searchParams.get("project");
  expect(projectId).toBeTruthy();
  const saved = await page.request.get("/api/projects/" + encodeURIComponent(projectId!));
  expect(saved.status()).toBe(200);
  const savedProject = await saved.json();
  expect(savedProject.project.model.kind).toBe("chair");
  expect(savedProject.project.model.widthMm).toBe(460);
  expect(savedProject.project.model.costing.currency).toBe("USD");

  await page.reload();
  await expect(page.getByLabel("رمز العملة")).toHaveValue("USD");
  await expect(page.getByLabel("سعر المتر المربع للألواح")).toHaveValue("50");
  const [pdfDownload] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "PDF" }).click()
  ]);
  expect(pdfDownload.suggestedFilename()).toContain("blora-furniture-technical-sheet.pdf");
  const [dxfDownload] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "DXF", exact: true }).click()
  ]);
  expect(dxfDownload.suggestedFilename()).toMatch(/\.dxf$/i);

  // Opening the cabinet editor and saving must not erase the furniture section.
  await page.goto("/editor?project=" + encodeURIComponent(projectId!));
  const cabinetSave = page.getByRole("button", { name: /حفظ المشروع/ });
  await expect(cabinetSave).toBeEnabled();
  await cabinetSave.click();
  await expect.poll(async () => {
    const response = await page.request.get("/api/projects/" + encodeURIComponent(projectId!));
    if (!response.ok()) return null;
    const payload = await response.json();
    return payload.project.model.furniture?.kind ?? null;
  }).toBe("chair");
  const afterCabinetSave = await page.request.get("/api/projects/" + encodeURIComponent(projectId!));
  const preserved = await afterCabinetSave.json();
  expect(preserved.project.model.furniture.kind).toBe("chair");
  expect(preserved.project.model.furniture.widthMm).toBe(460);
  expect(preserved.project.model.furniture.costing.currency).toBe("USD");
  const cabinetCsv = await page.request.get("/api/projects/" + encodeURIComponent(projectId!) + "/cut-list?format=csv");
  expect(cabinetCsv.status()).toBe(200);
  expect(await cabinetCsv.text()).toContain("Side panel");
});


test("bed and shelf designs save and reopen with their product data intact", async ({ page }) => {
  const register = await page.request.post("/api/auth/register", {
    headers: { ...headers, "X-Forwarded-For": "10.88.10.12" },
    data: {
      email: "furniture-bed-shelf@example.com",
      password: "Cedar!4829-Window",
      displayName: "Furniture Bed Shelf"
    }
  });
  expect(register.status(), await register.text()).toBe(201);

  for (const product of [
    { kind: "bed", button: "سرير", dimensionLabel: "طول السرير", dimensionValue: "2000", expectedCategory: "bed", expectedPart: "Bed side rail" },
    { kind: "shelf", button: "رفوف", dimensionLabel: "ارتفاع وحدة الرفوف", dimensionValue: "1800", expectedCategory: "shelf", expectedPart: "Shelf side panel" }
  ]) {
    await page.goto("/editor/furniture");
    await page.getByRole("button", { name: product.button }).click();
    await expect(page.getByText(product.expectedPart)).toBeVisible();
    await page.getByRole("button", { name: "حفظ" }).click();
    await expect(page.getByText(/تم حفظ التصميم/)).toBeVisible();

    const projectId = new URL(page.url()).searchParams.get("project");
    expect(projectId).toBeTruthy();
    const saved = await page.request.get("/api/projects/" + encodeURIComponent(projectId!));
    expect(saved.status()).toBe(200);
    const savedProject = await saved.json();
    expect(savedProject.project.category).toBe(product.expectedCategory);
    expect(savedProject.project.model.kind).toBe(product.kind);

    await page.reload();
    await expect(page.getByRole("button", { name: product.button })).toHaveClass(/active/);
    await expect(page.getByLabel(product.dimensionLabel)).toHaveValue(product.dimensionValue);
    await expect(page.getByText(product.expectedPart)).toBeVisible();
  }
});

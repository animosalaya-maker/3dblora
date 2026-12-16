import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";

const ORIGIN = process.env.BELORA_BASE_URL || "http://localhost:3000";

test("furniture CSV download contains one line per part plus the header", async ({ page }) => {
  const register = await page.request.post("/api/auth/register", {
    headers: { Origin: ORIGIN, "X-Forwarded-For": "10.88.10.13" },
    data: {
      email: "furniture-csv@example.com",
      password: "Cedar!4829-Window",
      displayName: "Furniture CSV"
    }
  });
  expect(register.status(), await register.text()).toBe(201);

  await page.goto("/editor/furniture");
  const partRows = page.locator(".furniture-cutlist-row:not(.header)");
  await expect(partRows.first()).toBeVisible();
  const expectedLineCount = (await partRows.count()) + 1;

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: /قائمة القص CSV/ }).click()
  ]);
  expect(download.suggestedFilename()).toMatch(/\.csv$/i);

  const filePath = await download.path();
  expect(filePath).toBeTruthy();
  const csv = (await readFile(filePath!, "utf8")).replace(/^\uFEFF/, "");
  expect(csv.split("\r\n")).toHaveLength(expectedLineCount);
});

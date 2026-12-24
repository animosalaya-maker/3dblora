import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import path from "node:path";

const ORIGIN = process.env.BELORA_BASE_URL || "http://localhost:3000";

test("DWG files are converted to DXF on the server", async ({ page }) => {
  const register = await page.request.post("/api/auth/register", {
    headers: { Origin: ORIGIN, "Content-Type": "application/json", "X-Forwarded-For": "10.89.9.1" },
    data: { email: "dwg-import@example.com", password: "Willow-Copper-Stream-73", displayName: "DWG" }
  });
  expect(register.status(), await register.text()).toBe(201);
  // a small AutoCAD 2000 DWG made from one of our own drawings
  const dwg = readFileSync(path.join(__dirname, "fixtures", "sample.dwg"));
  const converted = await page.request.post("/api/cad/dwg?to=dxf", { headers: { Origin: ORIGIN, "Content-Type": "application/octet-stream" }, data: dwg });
  expect(converted.status(), await converted.text()).toBe(200);
  const dxf = await converted.text();
  expect(dxf).toContain("SECTION");
  expect(dxf.trimEnd().endsWith("EOF")).toBe(true);
  const wrong = await page.request.post("/api/cad/dwg?to=dxf", { headers: { Origin: ORIGIN, "Content-Type": "application/octet-stream" }, data: Buffer.from("not a dwg") });
  expect(wrong.status()).toBe(422);
});

import { test, expect } from "@playwright/test";
import { totp } from "../lib/mfa";

const ORIGIN = process.env.BELORA_BASE_URL || "http://localhost:3000";
const EMAIL = "mfa-user@example.com";
const PASSWORD = "Granite-Harbor-Window-63";

// Browser requests share one test IP so the auth limits do not mix with other tests.
test.use({ extraHTTPHeaders: { "X-Forwarded-For": "10.89.9.1" } });

test("two-step sign-in: set up, sign in with app code and recovery code, turn off", async ({ page }) => {
  const headers = { Origin: ORIGIN, "X-Forwarded-For": "10.89.9.1" };
  const register = await page.request.post("/api/auth/register", { headers, data: { email: EMAIL, password: PASSWORD, displayName: "Mfa" } });
  expect(register.status(), await register.text()).toBe(201);

  // Set up from the account page.
  await page.goto("/account");
  const card = page.locator(".account-mfa");
  await card.getByRole("button", { name: "إعداد التحقق بخطوتين" }).click();
  await expect(card.locator(".account-mfa-qr svg")).toBeVisible();
  const secret = ((await card.locator("code").first().textContent()) ?? "").replace(/\s/g, "");
  expect(secret).toMatch(/^[A-Z2-7]{32}$/);
  await card.getByLabel(/اكتب الرمز الظاهر/).fill(totp(secret));
  await card.getByRole("button", { name: "تفعيل" }).click();
  await expect(card.locator(".account-mfa-codes li")).toHaveCount(10);
  const recovery = (await card.locator(".account-mfa-codes code").allTextContents()).map(item => item.trim());
  await card.getByRole("button", { name: "حفظتها" }).click();
  await expect(card.getByText("مفعّل")).toBeVisible();

  // The password alone no longer opens a session.
  await page.request.post("/api/auth/logout", { headers });
  const passwordOnly = await page.request.post("/api/auth/login", { headers, data: { email: EMAIL, password: PASSWORD } });
  expect(await passwordOnly.json()).toEqual({ mfaRequired: true });
  expect((await page.request.get("/api/account")).status()).toBe(401);

  // Sign in through the page with the next app code (the setup code cannot be reused).
  await page.goto("/login");
  await page.locator('input[type="email"]').fill(EMAIL);
  await page.locator('input[type="password"]').fill(PASSWORD);
  await page.getByRole("button", { name: /تسجيل الدخول/ }).click();
  await expect(page.getByRole("heading", { name: "التحقق بخطوتين" })).toBeVisible();
  await page.getByLabel("رمز التحقق").fill("000000");
  await page.getByRole("button", { name: /تأكيد/ }).click();
  await expect(page.locator(".auth-error")).toContainText("غير صحيح");
  await page.getByLabel("رمز التحقق").fill(totp(secret, Date.now() + 30_000));
  await page.getByRole("button", { name: /تأكيد/ }).click();
  await expect(page).not.toHaveURL(/\/login/);
  expect((await page.request.get("/api/account")).status()).toBe(200);

  // A recovery code works once.
  await page.request.post("/api/auth/logout", { headers });
  await page.request.post("/api/auth/login", { headers, data: { email: EMAIL, password: PASSWORD } });
  const first = await page.request.post("/api/auth/mfa", { headers, data: { code: recovery[0] } });
  expect(first.status(), await first.text()).toBe(200);
  expect((await first.json()).recoveryLeft).toBe(9);
  await page.request.post("/api/auth/logout", { headers });
  await page.request.post("/api/auth/login", { headers, data: { email: EMAIL, password: PASSWORD } });
  const again = await page.request.post("/api/auth/mfa", { headers, data: { code: recovery[0] } });
  expect(again.status()).toBe(400);
  const second = await page.request.post("/api/auth/mfa", { headers, data: { code: recovery[1] } });
  expect(second.status()).toBe(200);

  // Turn it off with a recovery code; the password alone works again.
  const off = await page.request.post("/api/account/mfa", { headers, data: { action: "disable", code: recovery[2] } });
  expect(off.status(), await off.text()).toBe(200);
  await page.request.post("/api/auth/logout", { headers });
  const plain = await page.request.post("/api/auth/login", { headers, data: { email: EMAIL, password: PASSWORD } });
  expect((await plain.json()).user.email).toBe(EMAIL);
});

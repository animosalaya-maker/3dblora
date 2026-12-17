import { test, expect, type Page } from "@playwright/test";
const ORIGIN=process.env.BELORA_BASE_URL||"http://localhost:3000";
const headers={Origin:ORIGIN,"X-Forwarded-For":"10.88.10.24"};
async function register(page:Page,email:string){
 const response=await page.request.post("/api/auth/register",{headers,data:{email,password:"Cedar!4829-Window",displayName:"Library Test"}});
 expect(response.status(),await response.text()).toBe(201);
}
test("regular user searches, filters and opens a sourced library item",async({page})=>{
 await register(page,"library-reader@example.com");
 const response=await page.request.get("/api/library?q=ISO4017");
 expect(response.status()).toBe(200);
 const payload=await response.json();
 expect(payload.total).toBeGreaterThanOrEqual(12);
 expect(payload.items[0].source.url).toMatch(/^https:\/\//);
 await page.goto("/library");
 await expect(page.getByRole("heading",{name:"المكتبة الهندسية"})).toBeVisible();
 const specialty=page.locator(".library-filter select").nth(0);
 await specialty.selectOption("mechanical");
 await expect(page.locator(".library-card").first()).toContainText("ميكانيكا");
 await expect(page.locator(".library-card").first()).toContainText("المصدر:");
 await page.locator(".library-card").first().getByRole("link",{name:/عرض التفاصيل/}).click();
 await expect(page).toHaveURL(/\/library\/[0-9a-f-]+$/);
 await expect(page.locator(".library-detail")).toContainText("المصدر والترخيص");
 await expect(page.locator(".library-detail")).toContainText("ISO");
 // The ISO 7089 M8 washer has full published dimensions, so it gets a generated CAD drawing.
 const washers=await (await page.request.get("/api/library?q=ISO7089-M8")).json();
 const washer=washers.items.find((item:{code:string})=>item.code==="ISO7089-M8");
 expect(washer).toBeTruthy();
 await page.goto("/library/"+washer.id);
 const cad=page.locator(".library-cad-panel");
 await expect(cad.locator(".library-cad-preview svg")).toBeVisible();
 const [download]=await Promise.all([page.waitForEvent("download"),cad.getByRole("button",{name:/تنزيل DXF/}).click()]);
 expect(download.suggestedFilename()).toBe("ISO7089-M8.dxf");
 const path=await download.path();
 const {readFileSync}=await import("node:fs");
 const dxf=readFileSync(path!,"utf8");
 expect(dxf).toContain("ENTITIES");
 expect(dxf).toContain("CIRCLE");
});
test("regular user is denied when attempting to add a library item",async({page})=>{
 await register(page,"library-no-write@example.com");
 const response=await page.request.post("/api/library",{headers,data:{
  code:"USER-MUST-NOT-ADD",name:"Unauthorized item",description:"test",
  specialtyCode:"mechanical",typeCode:"bolt",sourceCode:"ISO-CATALOG",
  licenseCode:"reference-only",accuracyCode:"standard-reference",unitCode:"mm",
  measurements:[]
 }});
 expect(response.status()).toBe(403);
});

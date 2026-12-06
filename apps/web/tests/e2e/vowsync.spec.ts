import { test, expect } from "@playwright/test";

test("VowSync E2E: WCC studio creates project, uploads clips, client unlocks gallery & downloads ZIP", async ({
  page,
}) => {
  const uniqueSuffix = Date.now().toString();
  const email = `e2e-${uniqueSuffix}@vowsync.test`;
  const slug = `e2e-couple-${uniqueSuffix}`;

  // 1. Register WCC
  await page.goto("/login");
  await page.getByRole("button", { name: "Register Studio" }).click();
  await page.getByPlaceholder("Atelier Lumiere WCC").fill("E2E Studio");
  await page.getByPlaceholder("creator@studio.com").fill(email);
  await page.getByPlaceholder("Minimum 6 characters").fill("secret123");
  await page.getByRole("button", { name: "Create Studio Account" }).click();

  await expect(page).toHaveURL(/\/dashboard/);

  // 2. Create Wedding Project
  await page.getByPlaceholder("Andi & Sinta").fill("Bima & Tara");
  await page.getByPlaceholder("andi-sinta-wedding").fill(slug);
  await page.getByPlaceholder("2412").fill("2412");
  await page.getByRole("button", { name: "Create Project" }).click();

  await expect(page.getByText("Bima & Tara")).toBeVisible();
  await page.getByRole("link", { name: "Manage & Upload" }).first().click();
  await expect(page).toHaveURL(/\/dashboard\/projects\//);

  // 3. Add Vendor
  await page.getByPlaceholder("Vendor Name").fill("Rani Makeup");
  await page.getByPlaceholder("@instagram").fill("@mua_e2e");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByText("@mua_e2e")).toBeVisible();

  // 4. Upload synthetic MP4 buffer as Raw Moment
  const fileInput = page.locator('input[type="file"]');
  await fileInput.setInputFiles({
    name: "ceremony-moment.mp4",
    mimeType: "video/mp4",
    buffer: Buffer.from("00000020667479706d703432", "hex"),
  });
  await expect(page.getByText("100%")).toBeVisible({ timeout: 15_000 });

  // Upload edited clip
  await page.getByRole("button", { name: "Ready-to-Post (Edited)" }).click();
  await page.getByPlaceholder(/Optional Reel\/TikTok caption/).fill("Wedding highlights");
  await fileInput.setInputFiles({
    name: "highlight-reel.mp4",
    mimeType: "video/mp4",
    buffer: Buffer.from("00000020667479706d703432", "hex"),
  });
  await expect(page.getByText("Uploaded Clips (2)")).toBeVisible({ timeout: 15_000 });

  // 5. Open Client Gallery in Guest Mode first
  await page.goto(`/${slug}`);
  await expect(page.getByText("Bima & Tara")).toBeVisible();
  await page.getByRole("button", { name: /Watch as Guest/i }).click();
  await expect(page.getByText("Guest Preview Mode")).toBeVisible();

  // Guest clicking Favorite opens PIN modal
  await page.getByRole("button", { name: "Favorite clip" }).first().click();
  await expect(page.getByText("Enter Couple PIN")).toBeVisible();

  // 6. Unlock with PIN
  await page.getByPlaceholder("4-6 digit PIN").fill("2412");
  await page.getByRole("button", { name: "Unlock Gallery" }).click();
  await expect(page.getByText("Full Access")).toBeVisible();

  // Copy Caption & Vendor Tags
  await page.getByRole("button", { name: /Copy Caption & Vendor Tags/i }).click();
  await expect(page.getByText(/@mua_e2e/)).toBeVisible();
  await page.getByRole("button", { name: "Close caption sheet" }).click();

  // Favorite clip works now
  await page.getByRole("button", { name: "Favorite clip" }).first().click();

  // Switch to Raw Moments and request ZIP download token + verify Go worker responds 200 ZIP
  await page.getByRole("button", { name: "Raw Moments" }).click();
  await expect(page.getByText("ceremony-moment.mp4")).toBeVisible();

  const tokenRes = await page.request.post(`/api/gallery/${slug}/download-token`, {
    data: { scope: "raw" },
  });
  expect(tokenRes.status()).toBe(200);
  const { streamUrl } = (await tokenRes.json()) as { streamUrl: string };
  const zipRes = await page.request.get(streamUrl);
  expect(zipRes.status()).toBe(200);
  expect(zipRes.headers()["content-type"]).toContain("application/zip");
});

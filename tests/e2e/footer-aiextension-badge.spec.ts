import { expect, test } from "@playwright/test";

test("footer AIExtension badge links to the listing and stays 15px high", async ({ page }) => {
  await page.route("https://aiextension.ai/badges/aiextension-light.svg", r => r.fulfill({
    contentType: "image/svg+xml",
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="54"><rect width="200" height="54" fill="white"/></svg>',
  }));
  await page.addInitScript(() => {
    sessionStorage.setItem("seedimagine_anonymous_onboarding_v1_seen", "1");
    sessionStorage.setItem("seedimagine_new_user_gift_dismissed_session", "1");
  });
  await page.goto("/pricing/", { waitUntil: "domcontentloaded" });
  const link = page.locator('footer a[href="https://aiextension.ai/seed-imagine"]');
  await expect(link).toHaveCount(1);
  await expect(link).toHaveAttribute("target", "_blank");
  await expect(link).toHaveAttribute("rel", "noopener");
  const badge = link.getByAltText("Featured on AIExtension.ai");
  await badge.scrollIntoViewIfNeeded();
  await expect(badge).toBeVisible();
  await expect.poll(() => badge.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true);
  const box = await badge.boundingBox();
  expect(box!.height).toBe(15);
  expect(box!.width).toBeCloseTo(200 / 54 * 15, 0);
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(page.viewportSize()!.width + 1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
});

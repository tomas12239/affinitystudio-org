import { expect, test } from "@playwright/test";

test("footer carries Dola AI image and text partner badges without viewport overflow", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.route("https://assets.dang.ai/badges/dang-verified-dark.png", route => route.fulfill({
    contentType: "image/svg+xml",
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="550" height="198"><rect width="550" height="198" fill="white"/></svg>',
  }));
  await page.addInitScript(() => {
    sessionStorage.setItem("seedimagine_anonymous_onboarding_v1_seen", "1");
    sessionStorage.setItem("seedimagine_new_user_gift_dismissed_session", "1");
  });

  await page.goto("/pricing/", { waitUntil: "domcontentloaded" });

  const partners = page.getByRole("region", { name: "Directory partners" });
  await partners.scrollIntoViewIfNeeded();
  await expect(partners).toBeVisible();
  await expect(partners.getByRole("link", { name: "Dang.ai", exact: true }).first()).toBeVisible();
  await expect(partners.getByRole("link", { name: "发现AI", exact: true }).first()).toBeVisible();
  await expect(partners.getByRole("link", { name: "AI Dirs", exact: true }).first()).toBeVisible();

  await expect(partners.getByRole("button", { name: "Pause partner links scrolling" })).toBeHidden();
  await expect(page.getByRole("link", { name: "Featured on Stremit" })).toBeVisible();

  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
});

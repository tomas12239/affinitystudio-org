import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    sessionStorage.setItem("seedimagine_anonymous_onboarding_v1_seen", "1");
    sessionStorage.setItem("seedimagine_new_user_gift_dismissed_session", "1");
    localStorage.setItem("nbp_pricing_modal_last_shown", String(Date.now()));
    localStorage.setItem(
      "cookie-consent",
      JSON.stringify({ necessary: true, analytics: false, marketing: false }),
    );
  });
});

test("pricing presents image-only paid benefits responsively", async ({
  page,
}) => {
  await page.goto("/pricing/", { waitUntil: "domcontentloaded" });

  const pricing = page.locator("section#pricing");
  await expect(pricing).toBeVisible();
  await expect(pricing.getByText("No watermarks on downloads")).toHaveCount(3);
  await expect(pricing.getByText("Commercial use allowed")).toHaveCount(3);
  await expect(pricing.getByText("Credits valid for 1 year")).toHaveCount(3);
  await expect(pricing.getByText(/image generations/)).toHaveCount(3);
  await expect(pricing).not.toContainText(/video|Seedance|Veo|Kling|Hailuo/i);

  const buyButton = pricing.getByRole("button", { name: "Buy Now", exact: true }).first();
  await buyButton.scrollIntoViewIfNeeded();
  const box = await buyButton.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(page.viewportSize()!.width + 1);

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);
  expect(await page.evaluate(() => document.activeElement?.tagName)).not.toMatch(
    /INPUT|TEXTAREA/,
  );
});

test("homepage reuses the pricing page plans and copy", async ({ page }) => {
  await page.goto("/", { waitUntil: "domcontentloaded" });

  const pricing = page.locator("section#pricing");
  await expect(pricing).toBeVisible();
  await expect(
    pricing.getByRole("heading", { name: "Simple, Transparent Pricing" }),
  ).toBeVisible();
  await expect(pricing.getByText("No watermarks on downloads")).toHaveCount(3);
  await expect(pricing.getByText("Commercial use allowed")).toHaveCount(3);
  await expect(pricing.getByText("Credits valid for 1 year")).toHaveCount(3);
  await expect(pricing.getByText(/image generations/)).toHaveCount(3);
  await expect(pricing).not.toContainText(/video|Seedance|Veo|Kling|Hailuo/i);

  const buyButton = pricing
    .getByRole("button", { name: "Buy Now", exact: true })
    .first();
  await buyButton.scrollIntoViewIfNeeded();
  const box = await buyButton.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(
    page.viewportSize()!.width + 1,
  );

  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBeLessThanOrEqual(1);
  expect(await page.evaluate(() => document.activeElement?.tagName)).not.toMatch(
    /INPUT|TEXTAREA/,
  );
});

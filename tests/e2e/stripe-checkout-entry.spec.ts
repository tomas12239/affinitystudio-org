import { expect, test } from "@playwright/test";

test("pricing keeps the Stripe entry hidden", async ({ page }) => {
  const response = await page.goto("/pricing/", {
    waitUntil: "domcontentloaded",
  });

  expect(response?.status()).toBeLessThan(400);
  await expect(
    page.getByRole("button", { name: "Buy Now", exact: true }),
  ).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Pay by Card/ })).toHaveCount(0);

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);
});

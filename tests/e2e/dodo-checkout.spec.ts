import { expect, test } from "@playwright/test";

test("Dodo entry is hidden while its checkout implementation remains available", async ({
  page,
  request,
}) => {
  await page.goto("/pricing/", { waitUntil: "domcontentloaded" });

  await expect(page.getByRole("button", { name: "Pay with Dodo" })).toHaveCount(0);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBeLessThanOrEqual(1);
  expect(await page.evaluate(() => document.activeElement?.tagName)).not.toMatch(
    /INPUT|TEXTAREA/,
  );

  const response = await request.post("/api/dodo/checkout/", {
    data: { product_id: "starter_monthly" },
  });
  expect(response.status()).not.toBe(404);
  await expect(response.json()).resolves.not.toEqual({ error: "Not Found" });
});

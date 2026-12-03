import { expect, test } from "@playwright/test";

test("Clink remains hidden and its checkout route stays closed before rollout", async ({
  page,
  request,
}) => {
  await page.goto("/pricing/", { waitUntil: "domcontentloaded" });

  await expect(page.getByRole("button", { name: "Pay with Clink" })).toHaveCount(0);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBeLessThanOrEqual(1);
  expect(await page.evaluate(() => document.activeElement?.tagName)).not.toMatch(
    /INPUT|TEXTAREA/,
  );

  const response = await request.post("/api/clink/checkout/", {
    data: { product_id: "starter_monthly" },
  });
  expect(response.ok()).toBeTruthy();
  await expect(response.json()).resolves.toMatchObject({
    code: -1,
    message: "Clink checkout is unavailable",
  });
});

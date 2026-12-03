import { expect, test } from "@playwright/test";

test("Seed Fast shows the temporary 8 second default without mobile overflow", async ({
  page,
}) => {
  await page.goto("/");

  const videoTab = page.getByRole("button", { name: /AI Video/i });
  if (await videoTab.isVisible()) await videoTab.click();

  await expect(page.getByText("Seed Fast Video", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("button", { name: "16:9, 480p, 8s" }),
  ).toBeVisible();

  const layout = await page.evaluate(() => ({
    viewportWidth: document.documentElement.clientWidth,
    pageWidth: document.documentElement.scrollWidth,
  }));
  expect(layout.pageWidth).toBeLessThanOrEqual(layout.viewportWidth + 1);
});

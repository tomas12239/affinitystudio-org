import { expect, test, type Page } from "@playwright/test";

const publicRoutes = [
  "/",
  "/pricing/",
  "/create/",
  "/tools/free-image-generator/",
  "/gpt-image-2/",
] as const;

function collectPageErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  return errors;
}

for (const route of publicRoutes) {
  test(`${route} renders without browser crashes or horizontal overflow`, async ({
    page,
  }) => {
    const pageErrors = collectPageErrors(page);
    const response = await page.goto(route, { waitUntil: "domcontentloaded" });

    expect(response, `No document response for ${route}`).not.toBeNull();
    expect(response?.status(), `${route} returned an error status`).toBeLessThan(400);
    await expect(page.locator("body")).toBeVisible();
    await expect(page.locator("body")).not.toBeEmpty();

    const overflow = await page.evaluate(() => ({
      viewport: document.documentElement.clientWidth,
      content: document.documentElement.scrollWidth,
    }));
    expect(
      overflow.content,
      `${route} horizontally overflows (${overflow.content}px > ${overflow.viewport}px)`,
    ).toBeLessThanOrEqual(overflow.viewport + 1);
    expect(pageErrors, `${route} emitted uncaught browser errors`).toEqual([]);
  });
}

test("public pages retain indexable SEO metadata", async ({ page }) => {
  for (const route of ["/", "/pricing/", "/gpt-image-2/"] as const) {
    const response = await page.goto(route, { waitUntil: "domcontentloaded" });
    expect(response?.status()).toBeLessThan(400);

    await expect(page).toHaveTitle(/\S+/);
    await expect(page.locator('meta[name="description"]')).toHaveAttribute(
      "content",
      /\S+/,
    );
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      "href",
      /^https:\/\/(www\.)?seedimagine\.com\//,
    );

    const robotsMeta = page.locator('meta[name="robots"]');
    const robots = (await robotsMeta.count())
      ? await robotsMeta.first().getAttribute("content")
      : null;
    expect(robots?.toLowerCase() || "").not.toContain("noindex");
  }
});

test("browser compatibility assets are served", async ({ request }) => {
  for (const asset of [
    "/favicon.ico",
    "/apple-touch-icon.png",
    "/site.webmanifest",
  ] as const) {
    const response = await request.get(asset);
    expect(response.ok(), `${asset} returned ${response.status()}`).toBeTruthy();
  }
});

test("mobile pricing remains responsive after deferred UI loads", async ({
  page,
}, testInfo) => {
  test.skip(!testInfo.project.name.startsWith("mobile"), "mobile regression only");
  const pageErrors = collectPageErrors(page);
  await page.goto("/pricing/", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(9_000);

  expect(pageErrors).toEqual([]);
  await expect(page.locator("body")).toBeVisible();

  const overflow = await page.evaluate(() =>
    document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);
});

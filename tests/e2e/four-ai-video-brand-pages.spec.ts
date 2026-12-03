import { expect, test } from "@playwright/test";

const pages = [
  { path: "/pippit-ai", name: /Pippit AI Video Generator/i },
  { path: "/digen-ai", name: /Digen AI Video Generator/i },
  { path: "/snapgen-ai", name: /SnapGen AI Video Generator/i },
  { path: "/higgsfield-ai", name: /Higgsfield AI Video Generator/i },
];

for (const page of pages) {
  test(`${page.path} renders SEO content without horizontal overflow`, async ({ page: browserPage }) => {
    await browserPage.goto(page.path, { waitUntil: "domcontentloaded" });

    await expect(browserPage.getByRole("heading", { level: 1, name: page.name })).toBeVisible();
    expect(await browserPage.locator("h2").count()).toBeGreaterThanOrEqual(8);
    expect(await browserPage.locator('script[type="application/ld+json"]').count()).toBeGreaterThanOrEqual(1);

    const hasOverflow = await browserPage.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
    expect(hasOverflow).toBe(false);
  });
}

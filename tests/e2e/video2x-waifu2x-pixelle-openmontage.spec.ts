import { expect, test } from "@playwright/test";

const pages = [
  { path: "/video2x", name: /Video2X ：AI Video Upscaler/i },
  { path: "/waifu2x", name: /Waifu2x Anime Image Upscaler/i },
  { path: "/pixelle-video", name: /Pixelle Video AI Generator/i },
  { path: "/openmontage", name: /OpenMontage AI Video Generator/i },
];

for (const target of pages) {
  test(`${target.path} renders complete SEO content without overflow`, async ({ page }) => {
    await page.goto(target.path, { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("heading", { level: 1, name: target.name })).toBeVisible();
    const titleMetrics = await page.locator("h1").evaluate((heading) => {
      const style = getComputedStyle(heading);
      return { size: parseFloat(style.fontSize), lineHeight: parseFloat(style.lineHeight), spacing: parseFloat(style.letterSpacing), width: window.innerWidth };
    });
    // Match the established inner-page heading scale without changing shared styles.
    const expectedSize = Math.min(52, Math.max(32, titleMetrics.width * 0.03));
    expect(titleMetrics.size).toBeCloseTo(expectedSize, 1);
    expect(titleMetrics.lineHeight).toBeCloseTo(expectedSize * 1.02, 1);
    expect(titleMetrics.spacing).toBeCloseTo(expectedSize * -0.035, 1);
    expect(await page.locator("h2").count()).toBeGreaterThanOrEqual(8);
    if (target.path === "/video2x") {
      for (const heading of await page.locator("h2").allTextContents()) {
        expect(heading).toContain("Video2X");
      }
    }
    expect(await page.locator('script[type="application/ld+json"]').count()).toBeGreaterThanOrEqual(1);
    expect(await page.locator("main, body").first().innerText()).toContain("Why");
    const metrics = await page.evaluate(() => ({ overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1, h2ThreeLines: [...document.querySelectorAll("h2")].some((heading) => { const style = getComputedStyle(heading); const lineHeight = Number.parseFloat(style.lineHeight); return lineHeight > 0 && heading.getBoundingClientRect().height > lineHeight * 2.45; }) }));
    expect(metrics.overflow).toBe(false);
    expect(metrics.h2ThreeLines).toBe(false);
    await page.screenshot({ path: test.info().outputPath("heading.png") });
  });
}

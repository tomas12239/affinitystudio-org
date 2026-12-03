import { expect, test, type Page } from "@playwright/test";

// These scenarios exercise the default gallery group and its Free AI Image entry.
test.use({ timezoneId: "Asia/Tokyo" });

const routes = [
  { path: "/toonbee-ai/", h1: /ToonBee AI Cartoon Video Generator/i },
  { path: "/kira-ai/", h1: /Kira AI Video Generator/i },
] as const;

function collectPageErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  return errors;
}

for (const route of routes) {
  test(`${route.path} renders responsive SEO content`, async ({ page }) => {
    const pageErrors = collectPageErrors(page);
    const response = await page.goto(route.path, { waitUntil: "domcontentloaded" });
    expect(response?.status()).toBeLessThan(400);
    await expect(page.getByRole("heading", { level: 1, name: route.h1 })).toBeVisible();
    expect(await page.locator("h2").count()).toBeGreaterThanOrEqual(6);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", new RegExp(`${route.path.replaceAll("/", "\\/")}$`));
    expect(await page.locator('script[type="application/ld+json"]').count()).toBeGreaterThanOrEqual(1);
    expect(await page.locator("video[playsinline]").count()).toBeGreaterThanOrEqual(1);
    await page.locator("span").evaluateAll((nodes) => {
      for (const node of nodes) {
        if (node.childNodes.length !== 1 || node.firstChild?.nodeType !== Node.TEXT_NODE) continue;
        const font = document.createElement("font");
        const translated = document.createElement("span");
        translated.textContent = node.textContent;
        font.append(translated);
        node.replaceChildren(font);
      }
    });
    await page.getByRole("tab", { name: "Free AI Image" }).click();
    await page.getByRole("tab", { name: "AI Video", exact: true }).click();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(1);
    expect(pageErrors).toEqual([]);
  });
}

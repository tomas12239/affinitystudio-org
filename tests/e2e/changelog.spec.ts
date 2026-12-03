import { expect, test } from "@playwright/test";

const canonical = "https://www.phototea.art/changelog/";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("cookie-consent", JSON.stringify({ necessary: true, analytics: false, marketing: false }));
    sessionStorage.setItem("seedimagine_anonymous_onboarding_v1_seen", "1");
    sessionStorage.setItem("seedimagine_new_user_gift_dismissed_session", "1");
  });
});

test("English changelog contains crawlable history and one canonical sitemap entry", async ({ page, request }) => {
  const response = await page.goto("/changelog/", { waitUntil: "domcontentloaded" });
  expect(response?.status()).toBe(200);
  // Raw response verifies that history is server-rendered, not just hydrated later.
  const html = await response!.text();
  expect(html).toContain('id="update-2026-07-18"');
  expect(html).toContain("More resilient Seed Fast Video generation");
  await expect(page).toHaveTitle("Seed Imagine Changelog | Product Updates");
  await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", /product updates.*historical archive/);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", canonical);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "index, follow");
  expect(response?.headers()["x-robots-tag"] || "").not.toContain("noindex");
  await expect(page.locator("#changelog")).toHaveAttribute("lang", "en");
  await expect(page.getByLabel("About this archive")).toContainText("may differ from their live release dates");
  const dates = await page.locator("#changelog article time").evaluateAll(nodes => nodes.map(node => node.getAttribute("datetime")!));
  expect(dates.length).toBeGreaterThanOrEqual(36);
  expect(dates).toEqual([...dates].sort().reverse());
  expect(new Set(dates).size).toBe(dates.length);
  expect(dates).toContain("2026-07-18");
  expect(dates).toContain("2026-09-15");
  const graph = await page.locator('#changelog script[type="application/ld+json"]').evaluate(node => JSON.parse(node.textContent!)["@graph"]);
  const collection = graph.find((node: { "@type": string }) => node["@type"] === "CollectionPage");
  expect(collection.inLanguage).toBe("en");
  expect(collection.mainEntity.numberOfItems).toBe(dates.length);
  expect(collection.mainEntity.itemListElement.at(-1).url).toBe(`${canonical}#update-2026-07-18`);
  expect(graph.find((node: { "@type": string }) => node["@type"] === "BreadcrumbList").itemListElement[1].item).toBe(canonical);
  const sitemap = await request.get("/sitemap.xml");
  expect(sitemap.ok()).toBe(true);
  const xml = await sitemap.text();
  expect(xml.match(/<loc>[^<]*\/changelog\/<\/loc>/g)).toEqual([`<loc>${canonical}</loc>`]);
  const prefixed = await request.get("/en/changelog/", { headers: { "Accept-Language": "zh-CN,zh;q=0.9" } });
  expect(prefixed.ok()).toBe(true);
  expect(new URL(prefixed.url()).pathname).toBe("/changelog/");
  await page.screenshot({ path: test.info().outputPath("changelog.png"), fullPage: false });
});

test("footer reaches the English archive and translated links work without mobile overflow", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto("/about/", { waitUntil: "domcontentloaded" });
  const footerLink = page.locator('footer a[href="/changelog/"]');
  await expect(footerLink).toHaveCount(1);
  await expect(footerLink).toHaveAttribute("hreflang", "en");
  await footerLink.scrollIntoViewIfNeeded();
  await footerLink.click();
  await expect(page).toHaveURL(/\/changelog\/$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Seed Imagine Changelog");
  await page.locator("#changelog a > span").evaluateAll(nodes => {
    for (const node of nodes) {
      const font = document.createElement("font");
      const span = document.createElement("span");
      span.textContent = node.textContent;
      font.append(span);
      node.replaceChildren(font);
    }
  });
  const entry = page.locator("#update-2026-09-15");
  const permalink = entry.locator("h2 a");
  await permalink.click();
  await expect(page).toHaveURL(/#update-2026-09-15$/);
  const action = entry.getByRole("link", { name: "Open free video generator" });
  await action.scrollIntoViewIfNeeded();
  await expect(action).toBeInViewport();
  const box = await action.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(page.viewportSize()!.width + 1);
  expect(await action.evaluate(node => {
    const rect = node.getBoundingClientRect();
    return node.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
  })).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  expect(await page.evaluate(() => document.activeElement?.matches("input,textarea,[contenteditable=true]"))).toBe(false);
  await action.click();
  await expect(page).toHaveURL(/\/tools\/free-video-generator\/$/);
  expect(errors).toEqual([]);
});

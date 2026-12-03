import { expect, test, type Page } from "@playwright/test";

const pages = [
  { slug: "seedance-3-0", name: "Seedance 3.0", media: "Video", destination: "/tools/free-video-generator" },
  { slug: "kling-4-0", name: "Kling 4.0", media: "Video", destination: "/tools/free-video-generator" },
  { slug: "gpt-image-3", name: "GPT Image 3", media: "Image", destination: "/tools/free-image-generator" },
  { slug: "seedream-5-5", name: "Seedream 5.5", media: "Image", destination: "/tools/free-image-generator" },
] as const;

async function translateTextWrappers(page: Page) {
  await page.getByTestId("model-version-page").locator("span").evaluateAll(nodes => {
    for (const node of nodes) {
      if (node.childNodes.length !== 1 || node.firstChild?.nodeType !== Node.TEXT_NODE) continue;
      const font = document.createElement("font");
      const span = document.createElement("span");
      span.textContent = node.textContent;
      font.append(span);
      node.replaceChildren(font);
    }
  });
}

for (const item of pages) {
  test(`${item.name} has complete responsive content and translation-safe actions`, async ({ page, isMobile }) => {
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.addInitScript(() => {
      localStorage.setItem("cookie-consent", JSON.stringify({ necessary: true, analytics: false, marketing: false }));
      sessionStorage.setItem("seedimagine_anonymous_onboarding_v1_seen", "1");
      sessionStorage.setItem("seedimagine_new_user_gift_dismissed_session", "1");
    });
    const response = await page.goto(`/${item.slug}/`, { waitUntil: "domcontentloaded" });
    expect(response?.status()).toBe(200);
    const root = page.getByTestId("model-version-page");
    await expect(root.getByRole("heading", { level: 1, name: `${item.name} AI ${item.media} Generator` })).toBeVisible();
    await expect(root.locator("h2")).toHaveCount(7);
    for (const [id, count] of [["what", 4], ["why", 4], ["how", 3], ["who", 4]] as const) {
      await expect(root.locator(`#${id} ${id === "how" ? "li" : "article"}`)).toHaveCount(count);
    }
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", new RegExp(`/${item.slug}/$`));
    await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", new RegExp(item.name.replace(".", "\\.")));
    const schema = JSON.parse((await root.locator('script[type="application/ld+json"]').textContent())!);
    expect(schema.map((entry: { "@type": string }) => entry["@type"])).toEqual(["WebPage", "BreadcrumbList", "FAQPage"]);
    expect(await page.locator('meta[name="robots"]').getAttribute("content")).not.toContain("noindex");
    await translateTextWrappers(page);
    const firstQuestion = root.locator("#faq details").first();
    await firstQuestion.locator("summary").click();
    await expect(firstQuestion).toHaveAttribute("open", "");
    const cta = root.getByRole("link", { name: `Open ${item.media.toLowerCase()} generator` }).last();
    await expect(cta).toHaveAttribute("href", `${item.destination}/`);
    expect(await cta.evaluate(element => getComputedStyle(element).backgroundColor)).toBe("rgb(250, 204, 21)");
    await cta.scrollIntoViewIfNeeded();
    const box = await cta.boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(page.viewportSize()!.width);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    if (isMobile) {
      expect(await page.evaluate(() => ["INPUT", "TEXTAREA"].includes(document.activeElement?.tagName || ""))).toBe(false);
      expect(await page.locator("[role=dialog]:visible").count()).toBe(0);
    }
    await page.screenshot({ path: test.info().outputPath(`${item.slug}.png`), fullPage: true });
    expect(errors).toEqual([]);
  });
}

import fs from "node:fs";
import { expect, test } from "@playwright/test";

const folders = ["Digen-AI", "Higgsfield-AI", "Kira-AI", "Pippit-AI", "SnapGen-AI", "ToonBee-AI"];
for (const folder of folders) {
  const slug = folder.toLowerCase();
  const copy = JSON.parse(fs.readFileSync(`i18n/messages/AI-Platforms/${folder}/en.json`, "utf8"));
  test(`${slug} FAQ and CTA stay readable and match SEO data`, async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("cookie-consent", JSON.stringify({ necessary: true, analytics: false, marketing: false })));
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    const response = await page.goto(`/${slug}/`, { waitUntil: "domcontentloaded" });
    expect(response?.status()).toBe(200);
    await expect(page).toHaveTitle(copy.metadata.title);
    await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", copy.metadata.description);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", `https://www.phototea.art/${slug}/`);
    expect(await page.locator('meta[name="robots"]').getAttribute("content")).not.toContain("noindex");
    const schemas = await page.locator('script[type="application/ld+json"]').evaluateAll(nodes => nodes.flatMap(node => JSON.parse(node.textContent || "[]")));
    expect(schemas.find(schema => schema["@type"] === "FAQPage")?.mainEntity).toEqual(copy.faq.items.map((item: {question: string; answer: string}) => ({"@type":"Question", name:item.question, acceptedAnswer:{"@type":"Answer", text:item.answer}})));
    await expect(page.getByRole("heading", { name: copy.faq.title, exact: true })).toBeVisible();
    // Simulate browser translation wrapping the changed text before interacting.
    await page.locator("section span").evaluateAll(nodes => {
      for (const node of nodes) {
        if (node.childNodes.length !== 1 || node.firstChild?.nodeType !== Node.TEXT_NODE) continue;
        const font = document.createElement("font");
        const span = document.createElement("span");
        span.textContent = node.textContent;
        font.append(span);
        node.replaceChildren(font);
      }
    });
    for (const item of copy.faq.items) {
      const detail = page.locator("details").filter({ hasText: item.question });
      await detail.locator("summary").click();
      await expect(detail.locator("p")).toHaveText(item.answer);
      await expect(detail.locator("p")).toBeVisible();
    }
    const cta = page.getByRole("link", { name: copy.cta.button_label, exact: true });
    await cta.scrollIntoViewIfNeeded();
    await expect(cta).toBeInViewport();
    const bounds = await cta.boundingBox();
    expect(bounds).not.toBeNull();
    expect(bounds!.x).toBeGreaterThanOrEqual(0);
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(page.viewportSize()!.width + 1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    await cta.click();
    await expect(page).toHaveURL(new RegExp(`#${slug}-video-generator$`));
    expect(await page.evaluate(() => document.activeElement?.matches("input, textarea, [contenteditable=true]"))).toBe(false);
    expect(errors).toEqual([]);
  });
}

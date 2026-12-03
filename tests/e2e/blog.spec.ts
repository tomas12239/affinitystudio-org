import { expect, test } from "@playwright/test";
import { blogPosts, blogPath, blogUrl } from "../../lib/blog";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      "cookie-consent",
      JSON.stringify({ necessary: true, analytics: false, marketing: false }),
    );
  });
});

test("unpublished blog routes stay unavailable and send noindex headers", async ({
  page,
  request,
}) => {
  for (const path of [blogPath(), ...blogPosts.map((post) => blogPath(post.slug))]) {
    const response = await request.get(path);
    expect(response.status(), `${path} must remain unpublished`).toBe(404);
    expect(response.headers()["x-robots-tag"]).toBe("noindex, follow");

    await page.goto(path, { waitUntil: "domcontentloaded" });
    await expect(page).toHaveURL(new RegExp(`${path.replaceAll("/", "\\/")}$`));
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
      "content",
      "noindex",
    );
    await expect(page.locator("#blog-index, #blog-article")).toHaveCount(0);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      ),
    ).toBeLessThanOrEqual(1);
  }
});

test("unpublished blog has no public navigation, sitemap entry, or localized escape", async ({
  page,
  request,
}) => {
  await page.goto("/");

  const footer = page.locator("[data-phase-one-footer]");
  await expect(footer.locator('a[href="/blog/"]')).toHaveCount(0);
  await expect(
    page.locator('[data-sidebar-root-nav] a[href="/blog/"]'),
  ).toHaveCount(0);

  const sitemap = await (await request.get("/sitemap.xml")).text();
  for (const url of [blogUrl(), ...blogPosts.map((post) => blogUrl(post.slug))]) {
    expect(sitemap).not.toContain(`<loc>${url}</loc>`);
  }

  for (const path of [
    `/en${blogPath()}`,
    `/zh${blogPath()}`,
    `/en${blogPath(blogPosts[0].slug)}`,
    `/zh${blogPath(blogPosts[0].slug)}`,
  ]) {
    const response = await request.get(path);
    expect(response.status(), `${path} must not expose unpublished content`).toBe(404);
    expect(response.headers()["x-robots-tag"]).toBe("noindex, follow");
  }
});

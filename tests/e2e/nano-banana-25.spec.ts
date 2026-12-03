import { expect, test } from "@playwright/test";

test("Nano Banana 2.5 has complete responsive content and translation-safe controls", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.addInitScript(() => {
    sessionStorage.setItem("seedimagine_anonymous_onboarding_v1_seen", "1");
    sessionStorage.setItem("seedimagine_new_user_gift_dismissed_session", "1");
    localStorage.setItem("nbp_pricing_modal_last_shown", String(Date.now()));
    localStorage.setItem("cookie-consent", JSON.stringify({ necessary: true, analytics: false, marketing: false }));
  });
  await page.route("**/api/auth/session", route => route.fulfill({ json: {} }));
  const response = await page.goto("/nano-banana-2-5/", { waitUntil: "domcontentloaded" });
  expect(response?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1, name: "Nano Banana 2.5 AI Image Generator" })).toBeVisible();
  await expect(page).toHaveTitle(/Nano Banana 2.5 AI Image Generator/);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /\/nano-banana-2-5\/$/);
  await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", /Nano Banana 2\.5/);
  const root = page.getByTestId("nano-banana-25-page");
  await expect(root.locator("h2")).toHaveCount(6);
  for (const heading of await root.locator("h2").allTextContents()) {
    expect(heading).toContain("Nano Banana 2.5");
  }
  for (const [id, count] of [["what", 6], ["why", 4], ["how", 3], ["who", 4]] as const) {
    await expect(root.locator(`#${id} article`)).toHaveCount(count);
  }
  const schema = await root.locator('script[type="application/ld+json"]').textContent();
  expect(JSON.parse(schema!).some((item: { "@type": string }) => item["@type"] === "FAQPage")).toBe(true);
  expect(await page.evaluate(() => ["INPUT", "TEXTAREA"].includes(document.activeElement?.tagName || ""))).toBe(false);
  const prompt = root.locator("textarea").first();
  await expect(async () => {
    await prompt.fill("");
    await prompt.fill("A green ceramic cup");
    await expect(root.getByText("19/1000", { exact: true })).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 30000 });
  await root.locator("span").evaluateAll(nodes => {
    for (const node of nodes) {
      if (node.childNodes.length !== 1 || node.firstChild?.nodeType !== Node.TEXT_NODE) continue;
      const font = document.createElement("font");
      const span = document.createElement("span");
      span.textContent = node.textContent;
      font.append(span);
      node.replaceChildren(font);
    }
  });
  await prompt.fill("A blue ceramic cup");
  await expect(root.getByText("18/1000", { exact: true })).toBeVisible();
  const question = root.getByText("Can I use a reference photo?", { exact: true });
  await question.click();
  await expect(root.locator("details[open]")).toContainText("Upload a reference image");
  await question.click();
  const cta = root.getByRole("link", { name: "Create an image", exact: true });
  await cta.scrollIntoViewIfNeeded();
  const rect = await cta.boundingBox();
  expect(rect!.x).toBeGreaterThanOrEqual(0);
  expect(rect!.x + rect!.width).toBeLessThanOrEqual(page.viewportSize()!.width);
  expect(["rgb(52, 211, 153)", "rgb(110, 231, 183)"]).toContain(await cta.evaluate(el => getComputedStyle(el).backgroundColor));
  await cta.click();
  await expect(page).toHaveURL(/#model-generator$/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  await expect(root.getByRole("heading", { level: 1 })).toBeInViewport();
  await page.screenshot({ path: test.info().outputPath("nano-banana-25.png"), fullPage: true });
  expect(errors).toEqual([]);
});


test("Nano Banana 2.5 shares a dedicated full-size image", async ({ request }) => {
  const response = await request.get("/nano-banana-2-5/");
  expect(response.status()).toBe(200);
  const html = await response.text();
  expect(html).toContain('property="og:image" content="https://www.phototea.art/og/nano-banana-2-5.png"');
  expect(html).toContain('property="og:image:width" content="1200"');
  expect(html).toContain('property="og:image:height" content="630"');
  expect(html).toContain('name="twitter:card" content="summary_large_image"');
  expect(html).toContain('name="twitter:image" content="https://www.phototea.art/og/nano-banana-2-5.png"');
  const image = await request.get("/og/nano-banana-2-5.png");
  expect(image.status()).toBe(200);
  expect(image.headers()["content-type"]).toContain("image/png");
  const png = await image.body();
  expect(png.subarray(1, 4).toString()).toBe("PNG");
  expect(png.readUInt32BE(16)).toBe(1200);
  expect(png.readUInt32BE(20)).toBe(630);
});

import { expect, test, type Page } from "@playwright/test";

async function openGenerator(page: Page) {
  // The site-wide promotion can mount after the generator hydrates. Dismiss
  // it through its real close action whenever it would intercept a test click.
  await page.addLocatorHandler(
    page.getByRole("dialog").filter({ hasText: "Enterprise members" }),
    async dialog => { await dialog.getByRole("button", { name: "Close", exact: true }).click(); },
  );
  await page.addInitScript(() => {
    sessionStorage.setItem("seedimagine_anonymous_onboarding_v1_seen", "1");
    sessionStorage.setItem("seedimagine_new_user_gift_dismissed_session", "1");
    localStorage.setItem("nbp_pricing_modal_last_shown", String(Date.now()));
    localStorage.setItem("cookie-consent", JSON.stringify({ necessary: true, analytics: false, marketing: false }));
  });
  await page.route("**/api/auth/session", r => r.fulfill({ json: { user: { id: "qa-image", email: "qa@example.com", name: "QA" }, expires: "2099-01-01T00:00:00Z" } }));
  await page.route("**/api/get-user-info", r => r.fulfill({ json: { code: 0, data: { uuid: "qa-image", email: "qa@example.com", nickname: "QA", credits: { left_credits: 100, is_recharged: true } } } }));
  await page.route("**/api/get-user-credits", r => r.fulfill({ json: { code: 0, data: { left_credits: 100, is_recharged: true } } }));
  await page.route("**/api/update-user-source", r => r.fulfill({ json: { code: 0 } }));
  await page.route("**/api/stock-image-match", r => r.fulfill({ json: { success: true, matched: false } }));
  // The model landing pages are intentionally hidden during phase one. The
  // same shared UploadSection is mounted on the public homepage.
  await page.goto("/");
  for (let i = 0; i < 4; i++) {
    const close = page.locator('[role="dialog"]:visible').getByRole("button", { name: /close/i }).last();
    if (await close.isVisible()) await close.click();
    else break;
  }
  await expect(page.locator(".home-image-creator__prompt")).toBeVisible();
  return page.locator(".home-image-creator__prompt");
}

test("official provider logos load in the model menu and selected trigger", async ({ page }) => {
  await openGenerator(page);
  const trigger = page.locator(".home-image-model-trigger");
  for (const [label, src] of [
    ["Qwen Image", "/imgs/logos/qwen.png"],
    ["Seedream 5.0 Flash", "/imgs/logos/bytedance-seed.ico"],
  ]) {
    await trigger.click();
    const option = page.getByRole("menuitem").filter({ hasText: label }).first();
    const logo = option.locator(".home-image-model-logo img");
    await expect(logo).toBeVisible();
    await expect(logo).toHaveAttribute("src", src);
    await expect.poll(() => logo.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
    const bounds = await logo.boundingBox();
    expect(bounds!.width).toBeGreaterThan(0);
    expect(bounds!.x).toBeGreaterThanOrEqual(0);
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(page.viewportSize()!.width);
    await page.screenshot({ path: test.info().outputPath(`${label}-menu.png`) });
    // Simulate translation wrappers before selecting the model.
    await option.locator(".home-image-model-option__description").evaluate(el => {
      const font = document.createElement("font");
      font.textContent = el.textContent;
      el.replaceChildren(font);
    });
    await option.click();
    await expect(trigger).toContainText(label);
    await expect(trigger.locator("img")).toHaveAttribute("src", src);
    await expect.poll(() => trigger.locator("img").evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
    expect(await page.evaluate(() => document.activeElement?.tagName)).not.toBe("TEXTAREA");
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  }
});

for (const [model, label] of [["qwen-image", "Qwen Image"], ["seedream-5-flash", "Seedream 5.0 Flash"]]) {
  for (const mode of ["t2i", "edit"]) {
    test(`${model} ${mode}: isolated submit/status, refund, retry and duplicate protection`, async ({ page }) => {
      await page.route("**/__qa__/selected-output.png", route => route.fulfill({
        contentType: "image/png",
        body: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNwWNAAAAKEAWEzH/5eAAAAAElFTkSuQmCC", "base64"),
      }));
      let submissions = 0;
      const bodies: any[] = [];
      const unexpected: string[] = [];
      await page.route("**/api/generate-image", r => { unexpected.push(r.request().url()); return r.fulfill({ status: 500, json: {} }); });
      await page.route("**/api/image-generation-status?**", r => { unexpected.push(r.request().url()); return r.fulfill({ status: 500, json: {} }); });
      await page.route(`**/api/${model}/generate`, async r => {
        submissions++;
        bodies.push(r.request().postDataJSON());
        await new Promise(resolve => setTimeout(resolve, 400));
        await r.fulfill({ json: { success: true, generation_id: `qa-${model}-${submissions}` } });
      });
      await page.route(`**/api/${model}/status?**`, r => r.fulfill({ json: {
        success: true, data: submissions === 1
          ? { status: "failed", error_code: "generation_failed_refunded", refund_status: "succeeded" }
          : { status: "completed", generated_image_url: "/__qa__/selected-output.png", model },
      } }));
      const prompt = await openGenerator(page);
      await page.route("**/api/stock-image-match", r => { unexpected.push(r.request().url()); return r.fulfill({ json: { success: true, matched: false } }); });
      await page.locator(".home-image-model-trigger").click();
      const option = page.getByRole("menuitem").filter({ hasText: label }).first();
      await expect(option).toBeVisible();
      await option.evaluate(el => { for (const span of el.querySelectorAll("span")) {
        if (span.children.length) continue;
        const font = document.createElement("font"); font.textContent = span.textContent; span.replaceChildren(font);
      } });
      await option.click();
      await expect(page.locator(".home-image-model-trigger")).toContainText(label);
      await expect(page.locator(".home-image-creator__generate")).toContainText(`Credit cost: ${model === "seedream-5-flash" ? 15 : 10} credits`);
      if (mode === "edit") await page.locator('input[type="file"]').first().setInputFiles("public/imgs/showcases/1.webp");
      await prompt.fill("A small cabin in the snow");
      const generate = page.getByRole("button", { name: /generate image/i }).first();
      await expect(generate).toBeEnabled();
      await generate.evaluate((el: HTMLButtonElement) => { el.click(); el.click(); });
      await expect(page.getByText("Credits for this attempt have been returned automatically.", { exact: true })).toBeVisible();
      expect(submissions).toBe(1);
      expect(bodies[0].model).toBe(model);
      expect(bodies[0].mode).toBe(mode);
      if (mode === "edit") expect(bodies[0].imageUrls).toHaveLength(1);
      else expect(bodies[0].imageUrls).toBeUndefined();
      await page.getByRole("button", { name: "Try generating again" }).click();
      await expect(page.locator('.home-image-creator__generated > img[src="/__qa__/selected-output.png"]')).toBeVisible();
      expect(submissions).toBe(2);
      expect(bodies[1].client_request_id).not.toBe(bodies[0].client_request_id);
      expect(bodies[1].model).toBe(model);
      expect(unexpected).toEqual([]);
      await expect(page.getByText("Credits for this attempt have been returned automatically.", { exact: true })).toHaveCount(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
      expect(await page.evaluate(() => document.activeElement?.tagName)).not.toBe("TEXTAREA");
      await expect(page.locator('head title')).not.toBeEmpty();
      await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", /.+/);
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /phototea/);
      expect(await page.locator('script[type="application/ld+json"]').count()).toBeGreaterThan(0);
      expect(await page.locator('meta[name="robots"]').getAttribute("content")).not.toContain("noindex");
      await page.screenshot({ path: test.info().outputPath(`${model}-${mode}.png`), fullPage: false });
    });
  }
}

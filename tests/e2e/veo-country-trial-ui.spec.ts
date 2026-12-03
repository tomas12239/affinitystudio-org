import { expect, test, type Page } from "@playwright/test";

async function setup(page: Page, country: string, paid = false) {
  // The global announcement mounts lazily after account loading.
  await page.addLocatorHandler(page.getByRole("dialog").filter({ hasText: "Enterprise members" }), async dialog => {
    await dialog.getByRole("button", { name: "Close", exact: true }).click();
  });
  await page.addInitScript(() => {
    sessionStorage.setItem("seedimagine_anonymous_onboarding_v1_seen", "1");
    sessionStorage.setItem("seedimagine_new_user_gift_dismissed_session", "1");
    localStorage.setItem("nbp_pricing_modal_last_shown", String(Date.now()));
    localStorage.setItem("cookie-consent", JSON.stringify({ necessary: true, analytics: false, marketing: false }));
  });
  await page.route("**/api/auth/session**", r => r.fulfill({ json: { user: { id: "trial-qa", email: "qa@example.com", name: "QA" }, expires: "2099-01-01" } }));
  await page.route("**/api/get-user-info**", r => r.fulfill({ json: { code: 0, data: { uuid: "trial-qa", country_code: country, credits: { left_credits: paid ? 1000 : 30, is_recharged: paid } } } }));
  await page.route("**/api/credit-rules**", r => r.fulfill({ json: [{ credits_consumed: 40 }] }));
  // All media generation/status requests are intercepted: no real providers or credits.
  const submissions: Record<string, unknown>[] = [];
  await page.route(/\/api\/(agnes-video\/(generate|status)\/?|generate-video\/?)(\?.*)?$/, async r => {
    if (r.request().method() === "POST") {
      submissions.push(r.request().postDataJSON());
      await r.fulfill({ json: { success: true, task_id: "mock-task" } });
    } else await r.fulfill({ json: { success: true, data: { status: "processing" } } });
  });
  const userLoaded = page.waitForResponse(response => response.url().includes("/api/get-user-info") && response.status() === 200);
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await userLoaded;
  await page.getByRole("tab", { name: "AI Video", exact: true }).click();
  const generator = page.locator(".home-seedream-video-generator");
  await expect(generator).toBeVisible();
  for (let i = 0; i < 3; i++) {
    const close = page.getByRole("dialog").getByRole("button", { name: "Close", exact: true });
    if (await close.first().isVisible()) await close.first().click();
  }
  return { generator, submissions };
}

test("US starter balance uses Seed Fast and repeated clicks do not submit twice", async ({ page }) => {
  const { generator, submissions } = await setup(page, "US");
  await expect(generator.getByText("Seed Fast Video", { exact: true })).toBeVisible();
  const settings = generator.getByRole("button", { name: "16:9, 720p, 8s" });
  await expect(settings).toBeVisible();
  await settings.click();
  expect(await page.evaluate(() => ["INPUT", "TEXTAREA"].includes(document.activeElement?.tagName || ""))).toBe(false);
  await page.keyboard.press("Escape");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  await generator.locator("textarea").fill("A calm ocean with waves at sunrise");
  const button = generator.getByRole("button", { name: /generate video/i });
  await button.locator("span").evaluateAll(nodes => {
    for (const node of nodes) {
      if (node.childNodes.length !== 1 || node.firstChild?.nodeType !== Node.TEXT_NODE) continue;
      const font = document.createElement("font"); font.textContent = node.textContent; node.replaceChildren(font);
    }
  });
  await button.evaluate((el: HTMLButtonElement) => { el.click(); el.click(); });
  await expect.poll(() => submissions.length).toBe(1);
  expect(submissions[0]).toMatchObject({ modelId: "seed-fast-video-1-0", modelType: "bytedance/seedance-1.5-pro", resolution: "720p", duration: "8s", generateAudio: false });
  await expect(page.getByTestId("video-generation-loading")).toBeVisible();
  await expect(button).toBeDisabled();
  expect(submissions).toHaveLength(1);
});

test("Pakistan submits Seed Fast at the Flash 720p tier", async ({ page }) => {
  const { generator, submissions } = await setup(page, "PK");
  await expect(generator.getByText("Seed Fast Video", { exact: true })).toBeVisible();
  await expect(generator.getByRole("button", { name: "16:9, 720p, 8s" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  await generator.locator("textarea").fill("Ocean waves at sunrise");
  await generator.getByRole("button", { name: /generate video/i }).click();
  await expect.poll(() => submissions.length).toBe(1);
  expect(submissions[0]).toMatchObject({ modelId: "seed-fast-video-1-0", resolution: "720p", duration: "8s" });
});

test("paid users keep their existing default model", async ({ page }) => {
  const { generator } = await setup(page, "US", true);
  // UploadSection already promotes the paid homepage default to Seedance 2.5.
  await expect(generator.getByText("Seedance 2.5", { exact: true })).toBeVisible();
  await generator.locator('button[aria-haspopup="listbox"]').click();
  await generator.getByRole("option", { name: /Veo 3.1 Fast/ }).click();
  await expect(generator.getByText("Veo 3.1 Fast", { exact: true })).toBeVisible();
});

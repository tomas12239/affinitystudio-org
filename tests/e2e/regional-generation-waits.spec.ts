import { expect, test } from "@playwright/test";

for (const scenario of [
  { country: "IN", paid: false, duration: 50_000 },
  { country: "US", paid: false, duration: 50_000 },
  { country: "US", paid: true, duration: 0 },
]) {
  test(`insufficient credits: ${scenario.country}, paid=${scenario.paid}, waits ${scenario.duration}ms`, async ({ page }) => {
    await page.route(/\/api\/auth\/session\/?(?:\?.*)?$/, route => route.fulfill({ json: {
      user: { id: "qa-user", email: "qa@example.com", name: "QA User" },
      expires: "2099-01-01T00:00:00.000Z",
    } }));
    await page.route(/\/api\/get-user-info\/?$/, route => route.fulfill({ json: { code: 0, data: {
      uuid: "qa-user", email: "qa@example.com", nickname: "QA User", avatar_url: "",
      country_code: scenario.country, generation_country_code: scenario.country,
      credits: { left_credits: 0, is_recharged: scenario.paid },
    } } }));
    await page.route(/\/api\/credit-rules\/?\?.*/, route => route.fulfill({ json: [{ credits_consumed: 15 }] }));
    let providerSubmissions = 0;
    for (const endpoint of ["**/api/generate-video", "**/api/agnes-video/generate/**"]) {
      await page.route(endpoint, route => {
        providerSubmissions++;
        return route.fulfill({ status: 402, json: { success: false, error: "insufficient_credits" } });
      });
    }
    await page.addInitScript(() => {
      localStorage.setItem("nbp_pricing_modal_last_shown", String(Date.now()));
      sessionStorage.setItem("seedimagine_new_user_gift_dismissed_session", "1");
    });
    await page.addLocatorHandler(
      page.getByRole("dialog").filter({ hasText: "Enterprise members" }),
      async dialog => { await dialog.getByRole("button", { name: "Close", exact: true }).click(); },
    );
    await page.route(/\/api\/get-user-credits\/?$/, route => route.fulfill({ json: { code: 0, data: { left_credits: 0, is_recharged: scenario.paid } } }));
    await page.route("**/api/update-user-source", route => route.fulfill({ json: { code: 0 } }));
    const userReady = page.waitForResponse(response => /\/api\/get-user-info\/?$/.test(response.url()));
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await userReady;
    await page.getByRole("tab", { name: "AI Video", exact: true }).click();
    const displayedCredits = 15;
    await expect(page.getByRole("button", { name: new RegExp(`generate video.*${displayedCredits}`, "i") })).toBeVisible();
    await page.getByRole("textbox", { name: /describe what you want to create/i }).fill("Sunrise above a calm sea");
    await page.clock.install();
    await page.getByRole("button", { name: /generate video/i }).click();
    const loading = page.getByTestId("video-generation-loading");
    if (scenario.duration > 0) {
      await expect(loading).toBeVisible();
      await page.clock.fastForward(scenario.duration - 1000);
      await expect(loading).toBeVisible();
      await page.clock.fastForward(1000);
    }
    await expect(loading).toBeHidden();
    expect(providerSubmissions).toBe(0);
    const layout = await page.evaluate(() => ({
      width: document.documentElement.clientWidth,
      scroll: document.documentElement.scrollWidth,
      active: document.activeElement?.tagName,
    }));
    expect(layout.scroll).toBeLessThanOrEqual(layout.width + 1);
    expect(layout.active).not.toBe("INPUT");
    expect(layout.active).not.toBe("TEXTAREA");
  });
}

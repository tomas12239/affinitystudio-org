import { expect, test } from "@playwright/test";

for (const scenario of [
  ...["zh-CN", "zh-TW", "zh-Hans", "zh-Hant", "hi", "ta", "en-IN"].map(language => ({ name: `Secondary browser language ${language}`, locale: "fr-FR", timezoneId: "Europe/Paris", languages: ["fr-FR", "en-CA", language] })),
  { name: "Indian timezone with a French browser language", locale: "fr-FR", timezoneId: "Asia/Kolkata" },
  { name: "British browser language with a French timezone", locale: "en-GB", timezoneId: "Europe/Paris" },
  { name: "Brazilian timezone with a French browser language", locale: "fr-FR", timezoneId: "America/Manaus" },
]) {
  test.describe(scenario.name, () => {
    test.use({ locale: scenario.locale, timezoneId: scenario.timezoneId });
    test("resolved presentation keeps the default tool and gallery", async ({ page }) => {
      await page.route("**/api/auth/session**", route => route.fulfill({ json: {} }));
      await page.addInitScript(() => {
        sessionStorage.setItem("seedimagine_anonymous_onboarding_v1_seen", "1");
        sessionStorage.setItem("seedimagine_new_user_gift_dismissed_session", "1");
        localStorage.setItem("nbp_pricing_modal_last_shown", String(Date.now()));
        localStorage.setItem("cookie-consent", JSON.stringify({ necessary: true, analytics: false, marketing: false }));
      });
      if ("languages" in scenario) {
        await page.addInitScript(languages => {
          Object.defineProperty(navigator, "languages", { get: () => languages });
        }, scenario.languages);
      }
      // Await the browser-hint server action, not only the default SSR fallback.
      const resolved = page.waitForResponse(response => response.request().method() === "POST" && !!response.request().headers()["next-action"]);
      await page.goto("/", { waitUntil: "domcontentloaded" });
      expect((await resolved).status()).toBe(200);
      await expect(page.locator("[data-home-generator-tabs]").getByRole("tab").first()).toContainText("Free AI Image");
      await expect(page.getByRole("tab", { name: "Face Swap", exact: true })).toHaveCount(0);
      await expect(page.locator('img[src*="/imgs/portraits/"]')).toHaveCount(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    });
  });
}

import { expect, test, type Page } from "@playwright/test";

async function setup(page: Page) {
  const checkouts: Record<string, unknown>[] = [];
  await page.addInitScript(() => {
    sessionStorage.setItem("seedimagine_anonymous_onboarding_v1_seen", "1");
    sessionStorage.setItem("seedimagine_new_user_gift_dismissed_session", "1");
    localStorage.setItem("nbp_pricing_modal_last_shown", String(Date.now()));
    localStorage.setItem(
      "cookie-consent",
      JSON.stringify({ necessary: true, analytics: false, marketing: false }),
    );
  });
  await page.addLocatorHandler(
    page.getByRole("dialog").filter({ hasText: "Enterprise members" }),
    async (dialog) => {
      await dialog.getByRole("button", { name: "Close", exact: true }).click();
    },
  );
  await page.route("**/api/auth/session", (route) =>
    route.fulfill({
      json: {
        user: { id: "qa-anyway", email: "qa@example.com", name: "QA" },
        expires: "2099-01-01T00:00:00Z",
      },
    }),
  );
  await page.route("**/api/get-user-info", (route) =>
    route.fulfill({
      json: {
        code: 0,
        data: {
          uuid: "qa-anyway",
          email: "qa@example.com",
          nickname: "QA",
          credits: { left_credits: 100, is_recharged: true },
        },
      },
    }),
  );
  await page.route("**/api/get-user-credits", (route) =>
    route.fulfill({
      json: { code: 0, data: { left_credits: 100, is_recharged: true } },
    }),
  );
  await page.route("**/api/payment-options", (route) =>
    route.fulfill({ json: { code: 0, data: { anyway: true } } }),
  );
  await page.route("**/api/anyway/checkout", async (route) => {
    checkouts.push(route.request().postDataJSON());
    await route.fulfill({
      json: { code: 0, data: { checkout_url: "/qa-anyway-checkout" } },
    });
  });
  await page.route("**/qa-anyway-checkout", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: "<h1>Mock Anyway checkout</h1>",
    }),
  );
  return { checkouts };
}

for (const surface of ["page", "modal"] as const) {
  test(`${surface} includes model and tool access for every subscription plan`, async ({ page, isMobile }, testInfo) => {
    await setup(page);
    await page.goto("/pricing/");
    let scope = page.locator("body");
    if (surface === "modal") {
      if (isMobile) {
        await page.getByRole("button", { name: "Open navigation", exact: true }).first().click();
      }
      await page.getByRole("button", { name: /Unlock more creations/ }).click();
      scope = page.getByRole("dialog").last();
    }
    for (const billing of ["Annual Save 50%", "Monthly"]) {
      await scope.getByRole("radio", { name: billing, exact: true }).click();
      await expect(scope.getByText("Image models & tools", { exact: true })).toHaveCount(3);
      for (const model of ["Nano Banana", "GPT Image 2", "Image Upscaler", "Watermark Remover", "Background Remover"]) {
        await expect(scope.getByText(model, { exact: true })).toHaveCount(3);
      }
      await expect(scope.getByText("Full access", { exact: true })).toHaveCount(15);
      const enterpriseTools = scope.getByText("Image models & tools", { exact: true }).last();
      await enterpriseTools.scrollIntoViewIfNeeded();
      await expect(enterpriseTools).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
      expect(await page.evaluate(() => document.activeElement?.tagName)).not.toMatch(/INPUT|TEXTAREA/);
    }
    await page.screenshot({ path: testInfo.outputPath("enterprise-tools.png") });
  });

  test(`${surface} exposes only Anyway and opens checkout after browser translation`, async ({
    page,
    isMobile,
  }) => {
    const { checkouts } = await setup(page);
    await page.goto("/pricing/");

    let scope = page.locator("body");
    if (surface === "modal") {
      if (isMobile) {
        await page
          .getByRole("button", { name: "Open navigation", exact: true })
          .first()
          .click();
      }
      await page.getByRole("button", { name: /Unlock more creations/ }).click();
      scope = page.getByRole("dialog").last();
      await expect(scope).toBeVisible();
    }

    if (surface === "page") {
      for (const credits of ["6,000", "18,000", "60,000"]) {
        await expect(scope.getByText(`${credits} credits/year`, { exact: true })).toBeVisible();
      }
    }

    await expect(scope.getByText("Unlimited Creative Suite", { exact: true })).toHaveCount(0);
    await expect(scope.getByText("4 unlimited tools", { exact: true })).toHaveCount(0);

    await expect(scope.getByRole("button", { name: /Pay with Anyway/ }).first()).toBeVisible();
    await expect(scope.getByRole("button", { name: "Buy Now", exact: true })).toHaveCount(0);
    await expect(scope.getByRole("button", { name: /Pay by Card/ })).toHaveCount(0);
    await expect(scope.getByRole("button", { name: /Pay with Dodo/ })).toHaveCount(0);
    await expect(scope.getByRole("button", { name: /Pay with Clink/ })).toHaveCount(0);
    await expect(scope.getByText(/PayPal/i)).toHaveCount(0);

    const anyway = scope.getByRole("button", { name: /Pay with Anyway/ }).first();
    await anyway.scrollIntoViewIfNeeded();
    const box = await anyway.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(page.viewportSize()!.width + 1);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      ),
    ).toBeLessThanOrEqual(1);
    expect(await page.evaluate(() => document.activeElement?.tagName)).not.toMatch(
      /INPUT|TEXTAREA/,
    );

    await anyway.evaluate((element) => {
      for (const span of element.querySelectorAll("span")) {
        const font = document.createElement("font");
        font.textContent = span.textContent;
        span.replaceChildren(font);
      }
    });
    await anyway.click();
    await expect(page).toHaveURL(/\/qa-anyway-checkout$/);
    expect(checkouts).toHaveLength(1);
    expect(checkouts[0].product_id).toBeTruthy();
  });
}

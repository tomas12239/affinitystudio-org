import { expect, test, type Page } from "@playwright/test";

// Keep these generator tests independent of live auth, announcement timing and analytics scripts.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    sessionStorage.setItem("seedimagine_anonymous_onboarding_v1_seen", "1");
    sessionStorage.setItem("seedimagine_new_user_gift_dismissed_session", "1");
    localStorage.setItem("nbp_pricing_modal_last_shown", String(Date.now()));
    localStorage.setItem("cookie-consent", JSON.stringify({ necessary: true, analytics: false, marketing: false }));
  });
  await page.route("**/api/auth/session**", r => r.fulfill({ json: {} }));
  await page.route("https://plausible-production-dc2b.up.railway.app/js/**", r => r.fulfill({ contentType: "application/javascript", body: "" }));
  await page.addLocatorHandler(page.getByRole("dialog").filter({ hasText: "Enterprise members" }), async dialog => {
    await dialog.getByRole("button", { name: "Close", exact: true }).click();
  });
});


async function mockDisconnectedHuggingFace(page: Page) {
  await page.route("**/api/huggingface/oauth/status**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ connected: false, configured: true }),
    });
  });
}

async function expectFailureConnectionEntry(page: Page) {
  const entry = page.getByTestId("hf-failure-connection");
  await expect(entry).toBeVisible();
  await expect(entry).toContainText(
    "Connect Hugging Face to continue generating",
  );
  await expect(entry.getByTestId("hf-failure-connect-button")).toBeVisible();

  const overflow = await entry.evaluate(
    (element) => element.scrollWidth - element.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);

  const activeTag = await page.evaluate(() => document.activeElement?.tagName);
  expect(["INPUT", "TEXTAREA"]).not.toContain(activeTag);
}

async function waitForGeneratorHydration(page: Page, connectionId: string) {
  const connectButton = page.locator(`#${connectionId} [data-hf-connect-button]`);
  await connectButton.scrollIntoViewIfNeeded();
  // Cold development bundles may still be hydrating after the server-rendered control appears.
  await expect(connectButton).toBeEnabled({ timeout: 30_000 });
}

test("free image failures show the Hugging Face connection entry", async ({
  page,
}) => {
  await mockDisconnectedHuggingFace(page);
  await page.route("**/api/free-image-limit", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1_500));
    await route.fulfill({
      status: 503,
      contentType: "application/json",
      body: JSON.stringify({ error: "limit_check_failed" }),
    });
  });

  await page.goto("/tools/free-image-generator/", {
    waitUntil: "domcontentloaded",
  });
  await waitForGeneratorHydration(page, "free-image-hf-connection");
  const prompt = page.getByPlaceholder(
    "Describe the image you want to generate...",
  );
  await prompt.fill("A calm mountain lake");
  await expect(prompt).toHaveValue("A calm mountain lake");
  await page.getByRole("button", { name: "Generate Image" }).click();
  await expect(page.getByTestId("hf-loading-connect-button")).toBeVisible();

  await expectFailureConnectionEntry(page);
});

test("free video failures show the Hugging Face connection entry", async ({
  page,
}) => {
  await mockDisconnectedHuggingFace(page);
  await page.route("**/api/free-video-limit", async (route) => {
    await route.fulfill({
      status: 503,
      contentType: "application/json",
      body: JSON.stringify({ error: "limit_check_failed" }),
    });
  });

  await page.goto("/tools/free-video-generator/", {
    waitUntil: "domcontentloaded",
  });
  await waitForGeneratorHydration(page, "free-video-hf-connection");
  const prompt = page.getByPlaceholder(
    "Describe the short video you want to generate...",
  );
  await prompt.fill("A paper boat moving across a pond");
  await expect(prompt).toHaveValue("A paper boat moving across a pond");
  await page.getByRole("button", { name: "Generate Video" }).click();

  await expectFailureConnectionEntry(page);
});

test("free music validation failures show the Hugging Face connection entry", async ({
  page,
}) => {
  await mockDisconnectedHuggingFace(page);
  await page.goto("/tools/free-music-generator/", { waitUntil: "domcontentloaded" });
  await waitForGeneratorHydration(page, "free-music-hf-connection");
  await page.getByRole("button", { name: "Generate Music" }).click();

  await expectFailureConnectionEntry(page);
});

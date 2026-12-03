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


type CapturedEvent = {
  name: string;
  props?: Record<string, unknown>;
};

async function capturePlausibleEvents(page: Page) {
  await page.addInitScript(() => {
    const analyticsWindow = window as typeof window & {
      __capturedPlausibleEvents?: Array<{
        name: string;
        props?: Record<string, unknown>;
      }>;
      plausible?: (
        name: string,
        options?: { props?: Record<string, unknown> },
      ) => void;
    };
    analyticsWindow.__capturedPlausibleEvents = [];
    analyticsWindow.plausible = (name, options) => {
      analyticsWindow.__capturedPlausibleEvents?.push({
        name,
        props: options?.props,
      });
    };
  });
}

async function getEvents(page: Page, name: string): Promise<CapturedEvent[]> {
  return page.evaluate((eventName) => {
    const analyticsWindow = window as typeof window & {
      __capturedPlausibleEvents?: CapturedEvent[];
    };
    return (analyticsWindow.__capturedPlausibleEvents || []).filter(
      (event) => event.name === eventName,
    );
  }, name);
}

test("homepage hides free video and music entry tabs without emitting a selection event", async ({ page }) => {
  await capturePlausibleEvents(page);
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await expect(page.locator("[data-home-generator-tabs]").getByRole("tab")).toHaveCount(6);
  await expect(page.getByRole("tab", { name: "Free AI Video", exact: true })).toHaveCount(0);
  await expect(page.getByRole("tab", { name: "Free AI Music", exact: true })).toHaveCount(0);
  expect(await getEvents(page, "free_video_tab_selected")).toHaveLength(0);
});

test("tracks a free-video attempt and its daily-limit failure once", async ({
  page,
}) => {
  await capturePlausibleEvents(page);
  await page.route("**/api/huggingface/oauth/status**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ connected: false, configured: true }),
    }),
  );
  await page.route("**/api/free-video-limit", (route) =>
    route.fulfill({
      status: 429,
      contentType: "application/json",
      body: JSON.stringify({ error: "daily_limit_exceeded" }),
    }),
  );

  await page.goto("/tools/free-video-generator/", {
    waitUntil: "domcontentloaded",
  });
  await expect(
    page.locator("#free-video-hf-connection [data-hf-connect-button]"),
  ).toBeEnabled();
  await page
    .getByPlaceholder("Describe the short video you want to generate...")
    .fill("A paper boat moving across a pond");
  await page.getByRole("button", { name: "Generate Video" }).click();

  await expect
    .poll(async () => getEvents(page, "free_video_generation_failed"))
    .toHaveLength(1);
  expect(await getEvents(page, "free_video_generation_started")).toHaveLength(
    1,
  );
  const [failure] = await getEvents(page, "free_video_generation_failed");
  expect(failure.props).toMatchObject({
    entryPoint: "dedicated_page",
    errorCode: "daily_limit_exceeded",
    stage: "daily_limit",
    hfConnected: false,
  });
});

test("tracks an existing usable Hugging Face connection", async ({ page }) => {
  await capturePlausibleEvents(page);
  await page.route("**/api/huggingface/oauth/status**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        connected: true,
        configured: true,
        username: "analytics-test",
      }),
    }),
  );

  await page.goto("/tools/free-video-generator/", {
    waitUntil: "domcontentloaded",
  });

  await expect
    .poll(async () => getEvents(page, "hf_connection_available"), {
      timeout: 30_000,
    })
    .toHaveLength(1);
  const [event] = await getEvents(page, "hf_connection_available");
  expect(event.props).toMatchObject({
    surface: "free_video",
    configured: true,
  });
});

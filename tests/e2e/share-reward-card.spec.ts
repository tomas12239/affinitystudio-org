import { expect, test, type Page } from "@playwright/test";

import {
  normalizeCreationShareUrl,
  normalizeRedditPostUrl,
} from "../../lib/reddit-reward-review";

async function mockShareableImage(page: Page) {
  await page.route("**/api/auth/session", async (route) => {
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        user: { id: "qa-user", email: "qa@example.com", name: "QA Creator" },
        expires: "2099-01-01T00:00:00.000Z",
      }),
    });
  });
  await page.route("**/api/get-user-info", async (route) => {
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        code: 0,
        data: {
          uuid: "qa-user",
          email: "qa@example.com",
          nickname: "QA Creator",
          avatar_url: "",
          country_code: "US",
          credits: { left_credits: 100, is_recharged: true },
        },
      }),
    });
  });
  await page.route("**/api/huggingface/oauth/status**", async (route) => {
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        connected: true,
        configured: true,
        username: "QA Creator",
      }),
    });
  });
  await page.route("**/api/free-image-limit", async (route) => {
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({ success: true }),
    });
  });
  await page.route("**/api/huggingface/free-image/generate", async (route) => {
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        success: true,
        imageUrl: "/imgs/showcases/1.webp",
        modelId: "zimage",
        labelKey: "zimage",
      }),
    });
  });
  await page.route("**/api/shares", async (route) => {
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        success: true,
        data: { shareUrl: "https://www.phototea.art/s/qa-share" },
      }),
    });
  });
  await page.route("**/api/reddit-reward-review", async (route) => {
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        success: true,
        data: { reviewId: "qa-review", status: "pending" },
      }),
    });
  });
}

async function dismissEntryDialogs(page: Page) {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const dialog = page.locator('[role="dialog"]:visible').last();
    const opened = await dialog
      .waitFor({ state: "visible", timeout: 2_000 })
      .then(() => true)
      .catch(() => false);
    if (!opened) return;

    const closeButton = dialog.getByRole("button", { name: /close/i }).last();
    if (await closeButton.isVisible()) {
      await closeButton.click();
    } else {
      await page.keyboard.press("Escape");
    }
    await dialog.waitFor({ state: "hidden" });
  }
}

test("share reward uses a distinct gold hierarchy without responsive overflow", async ({
  page,
}) => {
  await page.addInitScript(() => {
    window.sessionStorage.setItem(
      "seedimagine_anonymous_onboarding_v1_seen",
      "1",
    );
    window.sessionStorage.setItem(
      "seedimagine_new_user_gift_dismissed_session",
      "1",
    );
    window.localStorage.setItem(
      "nbp_pricing_modal_last_shown",
      String(Date.now()),
    );
    window.localStorage.setItem(
      "cookie-consent",
      JSON.stringify({ necessary: true, analytics: false, marketing: false }),
    );
  });
  await mockShareableImage(page);
  await page.goto("/tools/free-image-generator/", {
    waitUntil: "domcontentloaded",
  });

  await dismissEntryDialogs(page);
  await expect(page.locator("#free-image-hf-connection")).toContainText(
    "HF connected",
    { timeout: 30_000 },
  );

  const prompt = page.getByPlaceholder(
    "Describe the image you want to generate...",
  );
  await prompt.fill("A cinematic portrait in warm evening light");
  await expect(prompt).toHaveValue(
    "A cinematic portrait in warm evening light",
  );
  const generateButton = page.getByRole("button", { name: "Generate Image" });
  await expect(generateButton).toBeEnabled();
  await generateButton.click();
  await dismissEntryDialogs(page);

  const shareButton = page.getByRole("button", { name: /^Share/ }).first();
  await expect(shareButton).toBeVisible();
  await shareButton.click();

  const reward = page.getByTestId("share-reward-card");
  const dialog = page.locator(
    '[role="dialog"]:has([data-testid="share-reward-card"])',
  );
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAttribute("data-state", "open");
  await page.waitForTimeout(350);
  await expect(reward).toHaveAttribute("data-reward-tone", "gold");
  await expect(reward).toContainText("One-time reward");
  await expect(reward).toContainText("Get 1 image free");
  await expect(reward).toContainText("Share your creation to unlock it");
  await expect(dialog.getByText("Ready to share")).toBeVisible();

  await reward.evaluate((element) => {
    for (const textNode of Array.from(element.querySelectorAll("span"))) {
      if (!textNode.textContent?.trim() || textNode.children.length > 0) continue;
      const font = document.createElement("font");
      const span = document.createElement("span");
      span.textContent = textNode.textContent;
      font.append(span);
      textNode.replaceChildren(font);
    }
  });

  const layout = await dialog.evaluate((element) => {
    const box = element.getBoundingClientRect();
    const rewardBox = element
      .querySelector('[data-testid="share-reward-card"]')
      ?.getBoundingClientRect();
    return {
      dialog: {
        top: box.top,
        right: box.right,
        bottom: box.bottom,
        left: box.left,
      },
      reward: rewardBox
        ? {
            top: rewardBox.top,
            right: rewardBox.right,
            bottom: rewardBox.bottom,
            left: rewardBox.left,
          }
        : null,
      viewport: { width: window.innerWidth, height: window.innerHeight },
      horizontalOverflow:
        document.documentElement.scrollWidth - document.documentElement.clientWidth,
      activeTag: document.activeElement?.tagName || "",
    };
  });

  expect(layout.dialog.left).toBeGreaterThanOrEqual(0);
  expect(layout.dialog.right).toBeLessThanOrEqual(layout.viewport.width + 1);
  expect(layout.dialog.top).toBeGreaterThanOrEqual(0);
  expect(layout.dialog.bottom).toBeLessThanOrEqual(layout.viewport.height + 1);
  expect(layout.reward).not.toBeNull();
  expect(layout.reward!.left).toBeGreaterThanOrEqual(layout.dialog.left);
  expect(layout.reward!.right).toBeLessThanOrEqual(layout.dialog.right);
  expect(layout.horizontalOverflow).toBeLessThanOrEqual(1);
  expect(["INPUT", "TEXTAREA"]).not.toContain(layout.activeTag);
});

test("reddit review keeps its entry and submit actions visible on small screens", async ({
  page,
}, testInfo) => {
  if (testInfo.project.name === "mobile-chromium") {
    await page.setViewportSize({ width: 320, height: 568 });
  }

  await page.addInitScript(() => {
    window.sessionStorage.setItem(
      "seedimagine_anonymous_onboarding_v1_seen",
      "1",
    );
    window.sessionStorage.setItem(
      "seedimagine_new_user_gift_dismissed_session",
      "1",
    );
    window.localStorage.setItem(
      "nbp_pricing_modal_last_shown",
      String(Date.now()),
    );
    window.localStorage.setItem(
      "cookie-consent",
      JSON.stringify({ necessary: true, analytics: false, marketing: false }),
    );
  });
  await mockShareableImage(page);
  await page.goto("/tools/free-image-generator/", {
    waitUntil: "domcontentloaded",
  });
  await dismissEntryDialogs(page);
  await expect(page.locator("#free-image-hf-connection")).toContainText(
    "HF connected",
    { timeout: 30_000 },
  );

  const prompt = page.getByPlaceholder(
    "Describe the image you want to generate...",
  );
  await prompt.fill("A cinematic portrait in warm evening light");
  await page.getByRole("button", { name: "Generate Image" }).click();
  await dismissEntryDialogs(page);
  await page.getByRole("button", { name: /^Share/ }).first().click();

  const shareDialog = page.locator(
    '[role="dialog"]:has([data-testid="reddit-reward-entry"])',
  );
  const redditEntry = page.getByTestId("reddit-reward-entry");
  const stickyEntryFooter = page.getByTestId("reddit-reward-sticky-footer");
  await expect(shareDialog).toBeVisible();
  await expect(redditEntry).toBeVisible();
  await expect(redditEntry).toContainText("Share on Reddit · +20 credits");

  await redditEntry.evaluate((element) => {
    for (const textNode of Array.from(element.querySelectorAll("span"))) {
      if (!textNode.textContent?.trim() || textNode.children.length > 0) continue;
      const font = document.createElement("font");
      const span = document.createElement("span");
      span.textContent = textNode.textContent;
      font.append(span);
      textNode.replaceChildren(font);
    }
  });

  const shareLayout = await shareDialog.evaluate((element) => {
    const dialog = element.getBoundingClientRect();
    const footer = element
      .querySelector('[data-testid="reddit-reward-sticky-footer"]')!
      .getBoundingClientRect();
    return {
      dialog: { top: dialog.top, bottom: dialog.bottom, left: dialog.left, right: dialog.right },
      footer: { top: footer.top, bottom: footer.bottom, left: footer.left, right: footer.right },
      viewport: { width: window.innerWidth, height: window.innerHeight },
      horizontalOverflow:
        document.documentElement.scrollWidth - document.documentElement.clientWidth,
      activeTag: document.activeElement?.tagName || "",
    };
  });
  expect(shareLayout.footer.bottom).toBeLessThanOrEqual(shareLayout.viewport.height + 1);
  expect(shareLayout.footer.bottom).toBeLessThanOrEqual(shareLayout.dialog.bottom + 1);
  expect(shareLayout.footer.left).toBeGreaterThanOrEqual(shareLayout.dialog.left);
  expect(shareLayout.footer.right).toBeLessThanOrEqual(shareLayout.dialog.right + 1);
  expect(shareLayout.horizontalOverflow).toBeLessThanOrEqual(1);
  expect(["INPUT", "TEXTAREA"]).not.toContain(shareLayout.activeTag);
  await expect(stickyEntryFooter).toBeVisible();

  await redditEntry.click();
  const redditDialog = page.getByTestId("reddit-reward-dialog");
  const submitFooter = page.getByTestId("reddit-submit-sticky-footer");
  const submitButton = page.getByTestId("reddit-submit-button");
  await expect(redditDialog).toBeVisible();
  await expect(submitFooter).toBeVisible();
  await expect(submitButton).toBeVisible();

  const taskLayout = await redditDialog.evaluate((element) => {
    const dialog = element.getBoundingClientRect();
    const footer = element
      .querySelector('[data-testid="reddit-submit-sticky-footer"]')!
      .getBoundingClientRect();
    return {
      dialog: { top: dialog.top, bottom: dialog.bottom, left: dialog.left, right: dialog.right },
      footer: { top: footer.top, bottom: footer.bottom, left: footer.left, right: footer.right },
      viewport: { width: window.innerWidth, height: window.innerHeight },
      horizontalOverflow:
        document.documentElement.scrollWidth - document.documentElement.clientWidth,
      activeTag: document.activeElement?.tagName || "",
    };
  });
  expect(taskLayout.dialog.top).toBeGreaterThanOrEqual(0);
  expect(taskLayout.dialog.bottom).toBeLessThanOrEqual(taskLayout.viewport.height + 1);
  expect(taskLayout.footer.bottom).toBeLessThanOrEqual(taskLayout.viewport.height + 1);
  expect(taskLayout.footer.bottom).toBeLessThanOrEqual(taskLayout.dialog.bottom + 1);
  expect(taskLayout.horizontalOverflow).toBeLessThanOrEqual(1);
  expect(["INPUT", "TEXTAREA"]).not.toContain(taskLayout.activeTag);

  const redditUrlInput = page.getByTestId("reddit-post-url-input");
  await redditUrlInput.fill("https://www.reddit.com/r/aiArt/");
  await submitButton.click();
  await expect(redditDialog.getByRole("alert")).toContainText(
    "Paste a valid public Reddit post link.",
  );

  await redditUrlInput.fill(
    "https://www.reddit.com/r/aiArt/comments/abc123/my_creation/",
  );
  await expect(redditDialog.getByText("Reddit post link looks good")).toBeVisible();
  await submitButton.click();
  await expect(redditDialog.getByText("Submitted for review", { exact: true }).first()).toBeVisible();
  await expect(redditDialog.getByText("Pending review")).toBeVisible();
  await expect(redditDialog.getByRole("button", { name: "Done" })).toBeVisible();
});

test("reddit post URL validation accepts posts and rejects non-post pages", () => {
  expect(
    normalizeRedditPostUrl(
      "https://www.reddit.com/r/aiArt/comments/abc123/my_creation/",
    ),
  ).toBeTruthy();
  expect(normalizeRedditPostUrl("https://redd.it/abc123")).toBeTruthy();
  expect(normalizeRedditPostUrl("https://www.reddit.com/r/aiArt/")).toBeNull();
  expect(normalizeRedditPostUrl("https://example.com/r/aiArt/comments/abc123")).toBeNull();
  expect(
    normalizeCreationShareUrl(
      "https://www.phototea.art/s/qa-share?utm_source=user_share",
      "https://www.phototea.art",
    ),
  ).toBeTruthy();
  expect(
    normalizeCreationShareUrl(
      "https://evil.example/s/qa-share",
      "https://www.phototea.art",
    ),
  ).toBeNull();
});

test("reddit review endpoint requires an authenticated user", async ({ request }) => {
  const response = await request.post("/api/reddit-reward-review", {
    data: {
      redditUrl:
        "https://www.reddit.com/r/aiArt/comments/abc123/my_creation/",
      shareUrl: "https://www.phototea.art/s/qa-share",
      mediaType: "image",
      source: "qa",
    },
  });
  expect(response.status()).toBe(401);
  await expect(response.json()).resolves.toMatchObject({
    success: false,
    error: "authentication_required",
  });
});

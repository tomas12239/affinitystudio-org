import { expect, test } from "@playwright/test";

test("recoverable auth errors start one automatic Google retry", async ({ page }) => {
  await page.route("**/api/auth/csrf", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ csrfToken: "test-csrf-token" }),
    });
  });
  await page.route("**/api/auth/signin/google", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 3_000));
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ url: "/auth/error?error=Configuration" }),
    });
  });

  await page.goto("/auth/error?error=Configuration");
  const retryButton = page.getByRole("button", { name: "Opening Google..." });
  await expect(retryButton).toBeVisible();
  await expect(retryButton).toBeDisabled();

  const viewport = page.viewportSize();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    viewport?.width || 0,
  );
});

test("sign-in button locks after the first Google click", async ({ page }) => {
  await page.route("**/api/auth/csrf", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ csrfToken: "test-csrf-token" }),
    });
  });
  await page.route("**/api/auth/signin/google", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 3_000));
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ url: "https://accounts.google.com/" }),
    });
  });

  await page.goto("/auth/signin");
  const button = page.getByRole("button", { name: "Sign in with Google" });
  await button.click();
  await expect(page.getByRole("button", { name: "Signing in..." })).toBeDisabled();
});

test("sign-in modal highlights downloadable watermark-free images", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Sign In", exact: true }).click();

  const dialog = page.getByRole("dialog");
  await expect(
    dialog.getByRole("heading", { name: "Welcome to Photo Tea" }).first(),
  ).toBeVisible();
  await expect(
    dialog.getByText("Download watermark-free images in full quality", {
      exact: true,
    }),
  ).toBeVisible();

  const viewport = page.viewportSize();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    viewport?.width || 0,
  );
});

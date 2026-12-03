import { expect, test } from "@playwright/test";

test("Photo Tea exposes only phase-one navigation", async ({ page }, testInfo) => {
  await page.goto("/");

  await expect(page).toHaveTitle(/Photo Tea/);
  await expect(page.getByRole("heading", {
    level: 1,
    name: "AI Photo Editor Online: Edit Pictures with a Prompt",
  })).toBeVisible();
  await expect(
    page.getByText("Enhance photos, remove objects, replace backgrounds, and upscale images—all in one AI picture editor.", {
      exact: true,
    }),
  ).toBeVisible();
  await expect(page.locator("#ai-image-showcase")).toHaveCount(0);
  await expect(page.getByRole("heading", {
    level: 2,
    name: "Free AI Photo Editor and AI Image Generator Online",
  })).toHaveCount(0);

  const entryCampaign = page.locator('[data-entry-campaign="true"]');
  if (await entryCampaign.isVisible()) {
    await page.keyboard.press("Escape");
  }
  await page.waitForTimeout(3_500);
  await expect(
    page.locator('[role="dialog"]:visible').filter({ hasText: /Seedance\s*2\.5/i }),
  ).toHaveCount(0);
  await expect(page.getByRole("heading", {
    level: 2,
    name: /AI Image Inspiration/i,
  })).toBeVisible();
  await expect(page.getByRole("heading", {
    level: 2,
    name: /What Can You Do with an AI Image Editor Online\?/i,
  })).toBeVisible();
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    "href",
    "https://www.phototea.art/",
  );
  const metaDescription = await page.locator('meta[name="description"]').getAttribute("content");
  expect(metaDescription?.length).toBeLessThanOrEqual(160);
  await expect(page.locator('meta[name="keywords"]')).toHaveCount(0);

  if (testInfo.project.name === "mobile-chromium") {
    await page.getByRole("button", { name: "Open navigation" }).click();
  }

  const sidebar = page.locator("[data-sidebar-root-nav]");
  await expect(sidebar.getByRole("link", { name: "Home" })).toHaveCount(1);
  await expect(sidebar.getByRole("link", { name: "My Creations" })).toHaveCount(1);
  await expect(sidebar.getByRole("link", { name: "My Creations" })).toHaveAttribute(
    "href",
    "/my-images/",
  );
  await expect(sidebar.getByRole("link", { name: /Create|Blog/ })).toHaveCount(0);

  if (testInfo.project.name === "mobile-chromium") {
    await page.keyboard.press("Escape");
  }

  const footer = page.locator("[data-phase-one-footer]");
  await expect(footer.getByText("Photo Tea", { exact: true })).toBeVisible();
  await expect(footer.getByRole("link", { name: "About", exact: true })).toBeVisible();
  await expect(footer.getByRole("link", { name: "Privacy Policy" })).toBeVisible();
  await expect(footer.getByRole("link", { name: "Terms of Service" })).toBeVisible();
  await expect(footer.getByRole("link", { name: "Refund Policy" })).toBeVisible();
  await expect(footer.locator('a[href="/blog/"]')).toHaveCount(0);

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);

  if (testInfo.project.name === "mobile-chromium") {
    await page.getByRole("button", { name: "Open navigation" }).click();
  }
  await sidebar.getByRole("link", { name: "My Creations" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator('[role="dialog"]:visible')).toHaveCount(1);
});

test("hidden marketing pages stay unavailable and return noindex", async ({ page }) => {
  const hiddenResponse = await page.request.get("/blog/");
  expect(hiddenResponse.status()).toBe(404);
  expect(hiddenResponse.headers()["x-robots-tag"]).toBe("noindex, follow");

  await page.goto("/blog/");
  await expect(page).toHaveURL(/\/blog\/$/);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
    "content",
    "noindex",
  );
});

test("required about and legal pages remain public", async ({ page }) => {
  for (const path of [
    "/about/",
    "/pricing/",
    "/privacy-policy/",
    "/terms-of-service/",
    "/refund-policy/",
  ]) {
    const response = await page.goto(path);
    expect(response?.ok(), `${path} should load`).toBeTruthy();
    await expect(page).toHaveURL(new RegExp(`${path.replaceAll("/", "\\/")}$`));
  }
});

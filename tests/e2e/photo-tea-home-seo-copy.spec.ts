import { expect, test } from "@playwright/test";

test("homepage copy covers photo editor intent with crawlable headings", async ({ page }) => {
  await page.goto("/", { waitUntil: "domcontentloaded" });

  await expect(page).toHaveTitle("Photo Tea: AI Photo Editor Online | Edit Images with Prompts");
  await expect(page.locator('meta[name="description"]')).toHaveAttribute(
    "content",
    /AI photo editor.*AI image generator.*Free to start/i,
  );
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    "href",
    "https://www.phototea.art/",
  );
  await expect(page.locator('meta[name="robots"]')).not.toHaveAttribute("content", /noindex/i);

  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "AI Photo Editor Online: Edit Pictures with a Prompt",
  );
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  await expect(page.getByRole("heading", { level: 2, name: "AI Image Inspiration" })).toBeVisible();
  await expect(page.getByRole("img", { name: "Sunlit summer portrait framed by pink bougainvillea flowers" })).toHaveCount(1);
  await expect(page.getByRole("heading", { level: 2, name: "What Can You Do with an AI Image Editor Online?" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "Why Use an AI Photo Editor for Everyday Edits?" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "How to Use the AI Picture Editor in 3 Steps" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: /AI Photo Editing for Products/ })).toBeVisible();
  const headings = (await page.locator("h1, h2, h3").allTextContents()).join(" ").toLowerCase();
  for (const phrase of [
    "photo editor",
    "image editor",
    "picture editor",
    "editor online",
    "photo editing",
    "ai photo editor",
    "ai image editor",
    "ai picture editor",
    "free picture editor",
    "image editor online",
    "ai photo editing",
  ]) {
    expect(headings, `headings should include ${phrase}`).toContain(phrase);
  }
  await expect(page.getByRole("heading", { level: 3, name: /Remove Unwanted Objects with an AI Photo Editor/ })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: /Free Picture Editor Trial/ })).toBeVisible();
  await expect(page.getByText(/A clear product photo, portrait, or room shot gives the editor more visible detail/i)).toBeVisible();
  await expect(page.getByText(/If something looks wrong, revise the prompt and try another version/i)).toBeVisible();
  await expect(page.getByText(/free picture editor using starter credits/i)).toHaveCount(1);
  await expect(page.locator('script[type="application/ld+json"]')).not.toHaveCount(0);

  const viewport = page.viewportSize();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport?.width || 0);
  expect(await page.evaluate(() => ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName || ""))).toBe(false);
});

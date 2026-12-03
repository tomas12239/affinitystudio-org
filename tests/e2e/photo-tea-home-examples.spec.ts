import { expect, test } from "@playwright/test";

test("homepage shows five loaded AI photo editing examples without overflow", async ({
  page,
}) => {
  await page.goto("/", { waitUntil: "domcontentloaded" });

  const section = page
    .getByRole("heading", {
      level: 2,
      name: "Photo Editing Examples for Products, Portraits, and More",
    })
    .locator("xpath=ancestor::section");

  await expect(section).toBeVisible();
  await expect(section.locator("article")).toHaveCount(5);
  await expect(
    section.getByRole("heading", {
      level: 3,
      name: "Enhance Food Photos for Social Media",
    }),
  ).toBeVisible();
  await expect(
    section.getByRole("heading", {
      level: 3,
      name: "Brighten and Declutter Real Estate Photos",
    }),
  ).toBeVisible();

  for (let index = 0; index < 5; index += 1) {
    const article = section.locator("article").nth(index);
    await article.scrollIntoViewIfNeeded();
    await expect
      .poll(async () => {
        const states = await article.locator("img").evaluateAll((images) =>
          images.map((image) => ({
            complete: image instanceof HTMLImageElement && image.complete,
            naturalWidth:
              image instanceof HTMLImageElement ? image.naturalWidth : 0,
            src: image instanceof HTMLImageElement ? image.currentSrc : "",
          })),
        );
        return states.every((image) => image.complete && image.naturalWidth > 0)
          ? "loaded"
          : JSON.stringify(states);
      })
      .toBe("loaded");
  }

  const finalCta = section.getByRole("link", { name: "Start editing" }).last();
  await finalCta.scrollIntoViewIfNeeded();
  await expect(finalCta).toBeVisible();

  const viewport = page.viewportSize();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(viewport?.width || 0);
  expect(
    await page.evaluate(() =>
      ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName || ""),
    ),
  ).toBe(false);
});

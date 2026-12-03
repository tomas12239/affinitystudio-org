import { expect, test } from "@playwright/test";

test("retention highlights the 10% discount and keeps translated mobile actions visible", async ({ page }, testInfo) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async (value: string) => { (window as any).__copiedCoupon = value; } } });
    sessionStorage.setItem("seedimagine_checkout_return_v1", JSON.stringify({ sessionId: "cs_test_presentation", source: "/pricing/", createdAt: Date.now() }));
    sessionStorage.setItem("seedimagine_anonymous_onboarding_v1_seen", "1");
    sessionStorage.setItem("seedimagine_new_user_gift_dismissed_session", "1");
    localStorage.setItem("nbp_pricing_modal_last_shown", String(Date.now()));
    localStorage.setItem("cookie-consent", JSON.stringify({ necessary: true, analytics: false, marketing: false }));
  });
  await page.route("**/api/checkout/return-status", r => r.fulfill({ json: { resumable: true, checkout_url: "/qa-checkout" } }));
  await page.goto("/pricing/", { waitUntil: "domcontentloaded" });
  const dialog = page.getByTestId("checkout-return-prompt");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("heading", { name: "Special Offer Just for You!" })).toBeVisible();
  await expect(dialog.getByText("10% OFF", { exact: true })).toBeVisible();
  await expect(dialog.getByText("SEED10", { exact: true })).toBeVisible();

  const gradient = await dialog.getByRole("button", { name: "Use Discount and Pay Now" }).evaluate(el => getComputedStyle(el).backgroundImage);
  expect(gradient).toContain("52, 211, 153"); // Emerald brand color, including in the mobile presentation.
  await page.screenshot({ path: testInfo.outputPath("retention-redesign.png") });
  await page.setViewportSize({ width: 320, height: 568 });
  await dialog.evaluate(el => {
    for (const span of el.querySelectorAll("span:not(.sr-only)")) {
      const font = document.createElement("font");
      const wrapper = document.createElement("span");
      wrapper.textContent = span.textContent;
      font.append(wrapper);
      span.replaceChildren(font);
    }
  });
  await dialog.getByRole("button", { name: "Copy Coupon Code" }).click();
  await expect(dialog.getByText("Coupon code copied", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => (window as any).__copiedCoupon)).toBe("SEED10");
  const action = dialog.getByRole("button", { name: "Use Discount and Pay Now" });
  const box = await action.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.y).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(320);
  expect(box!.y + box!.height).toBeLessThanOrEqual(568);
  // The footer must stay visible as long translated content scrolls above it.
  const body = dialog.locator(":scope > div").first();
  await body.evaluate(el => {
    const description = el.querySelector("p[id]");
    const translatedText = description?.querySelector("font > span");
    if (translatedText) translatedText.textContent = translatedText.textContent!.repeat(8);
  });
  // Measure after the dialog entrance animation has settled.
  await dialog.evaluate(async el => { await Promise.all(el.getAnimations({ subtree: true }).map(animation => animation.finished.catch(() => {}))); });
  const pinned = await action.boundingBox();
  for (const position of [0, 0.5, 1]) {
    await body.evaluate((el, fraction) => { el.scrollTop = (el.scrollHeight - el.clientHeight) * fraction; }, position);
    expect(await body.evaluate(el => el.scrollHeight > el.clientHeight)).toBe(true);
    const current = await action.boundingBox();
    expect(Math.abs(current!.y - pinned!.y)).toBeLessThanOrEqual(1);
    expect(current!.y + current!.height).toBeLessThanOrEqual(568);
    expect(await action.evaluate(el => {
      const r = el.getBoundingClientRect();
      return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
    })).toBe(true);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  expect(await page.evaluate(() => document.activeElement?.tagName)).not.toMatch(/INPUT|TEXTAREA/);
  await page.screenshot({ path: testInfo.outputPath("retention-redesign-320px.png") });
  await dialog.getByRole("button", { name: "Maybe later" }).click();
  await expect(dialog).toHaveCount(0);
  expect(errors.filter(error => /removeChild|insertBefore|NotFoundError/.test(error))).toEqual([]);
});

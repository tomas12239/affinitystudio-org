import { expect, test, type Page } from "@playwright/test";

async function openGenerator(page: Page) {
  await page.addInitScript(() => {
    sessionStorage.setItem("seedimagine_anonymous_onboarding_v1_seen", "1");
    sessionStorage.setItem("seedimagine_new_user_gift_dismissed_session", "1");
    localStorage.setItem("nbp_pricing_modal_last_shown", String(Date.now()));
    localStorage.setItem("cookie-consent", JSON.stringify({ necessary: true, analytics: false, marketing: false }));
  });
  await page.route("**/api/auth/session**", route => route.fulfill({ json: {} }));
  await page.route("**/api/get-user-info**", route => route.fulfill({ json: { code: 0, data: null } }));
  await page.route("**/api/credit-rules**", route => route.fulfill({ json: [{ credits_consumed: 10 }] }));
  await page.route("**/api/generate-video**", route => route.abort());
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const entryOffer = page.getByRole("dialog").filter({ hasText: "Unlimited." });

  const prompt = page.locator(".home-seedream-video-generator textarea").first();
  // A DOM input value alone can change before React hydrates. Wait for the
  // React-owned character counter to respond before testing pointer handlers.
  await expect(async () => {
    if (await entryOffer.isVisible()) await entryOffer.getByRole("button", { name: "Close", exact: true }).click();
    await prompt.fill("");
    await prompt.fill("hydration check");
    await expect(page.locator(".home-seedream-video-generator").getByText("15/900", { exact: true })).toHaveText("15/900", { timeout: 1_000 });
  }).toPass({ timeout: 30_000 });
  await prompt.fill("");
  await prompt.blur();
  return prompt;
}

test("video settings leave the page scrollable and dismiss without stealing the next tap", async ({ page }, testInfo) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  const prompt = await openGenerator(page);
  const trigger = page.locator(".home-video-settings-trigger");
  await trigger.click();
  const menu = page.locator(".home-video-settings-menu");
  await expect(menu).toBeVisible();
  // A settings disclosure must not apply Radix modal scroll/pointer locks.
  expect(await page.evaluate(() => getComputedStyle(document.body).pointerEvents)).not.toBe("none");
  expect(await page.evaluate(() => getComputedStyle(document.body).overflow)).not.toBe("hidden");
  expect(await page.evaluate(() => ["INPUT", "TEXTAREA"].includes(document.activeElement?.tagName || ""))).toBe(false);
  const initialScroll = await page.evaluate(() => window.scrollY);
  if (testInfo.project.use.isMobile) {
    const cdp = await page.context().newCDPSession(page);
    const startY = Math.floor(page.viewportSize()!.height * 0.7);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: 2, y: startY }] });
    for (let delta = 20; delta <= 160; delta += 20) {
      await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: 2, y: startY - delta }] });
    }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await cdp.detach();
  } else {
    await page.mouse.move(2, page.viewportSize()!.height * 0.7);
    await page.mouse.wheel(0, 160);
  }
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(initialScroll + 20);
  if (!(await menu.isVisible())) await trigger.click();
  await expect(menu).toBeVisible();
  await menu.locator("span").evaluateAll(nodes => {
    for (const node of nodes) {
      if (node.childNodes.length !== 1 || node.firstChild?.nodeType !== Node.TEXT_NODE) continue;
      const font = document.createElement("font");
      const span = document.createElement("span");
      span.textContent = node.textContent;
      font.append(span);
      node.replaceChildren(font);
    }
  });
  await menu.getByRole("button", { name: "9:16", exact: true }).click();
  await expect(trigger).toHaveAttribute("aria-label", /^9:16,/);
  const close = menu.getByRole("button", { name: "Close", exact: true });
  await close.scrollIntoViewIfNeeded();
  expect(await close.evaluate(el => { const box = el.getBoundingClientRect(); return el.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)); })).toBe(true);
  await close.click();
  await expect(menu).not.toBeVisible();
  await trigger.click();
  await expect(menu).toBeVisible();
  // Clicking another visible control should dismiss the menu and act on that control.
  // The popup covers part of the prompt on a phone. Use the visible sticky
  // home link for the outside click, rather than clicking through the popup.
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.locator('a[href="/"]:visible').first().click();
  await expect(menu).not.toBeVisible();
  await prompt.click();
  await expect(prompt).toBeFocused();
  await prompt.fill("A calm ocean at sunrise");
  await expect(prompt).toHaveValue("A calm ocean at sunrise");
  await prompt.blur();
  await trigger.click();
  await page.keyboard.press("Escape");
  await expect(menu).not.toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  await page.screenshot({ path: testInfo.outputPath("video-settings-after.png"), fullPage: false });
  expect(errors).toEqual([]);
});

test("touch devices show a complete stable prompt instead of continuously animating the generator", async ({ page }) => {
  // Also exercise this preference in the desktop project without requiring touch hardware.
  await page.addInitScript(() => {
    const matchMedia = window.matchMedia.bind(window);
    window.matchMedia = query => {
      const result = matchMedia(query);
      if (query.includes("pointer: coarse") || query.includes("hover: none")) {
        Object.defineProperty(result, "matches", { value: true });
      }
      return result;
    };
  });
  const prompt = await openGenerator(page);
  const fullPlaceholder = await prompt.getAttribute("aria-label");
  await expect(prompt).toHaveAttribute("placeholder", fullPlaceholder!);
  const changes = await prompt.evaluate(async element => {
    let mutations = 0;
    const observer = new MutationObserver(records => { mutations += records.length; });
    observer.observe(element, { attributes: true, attributeFilter: ["placeholder"] });
    await new Promise(resolve => setTimeout(resolve, 1_500));
    observer.disconnect();
    return mutations;
  });
  expect(changes).toBe(0);
});

test("image settings also leave the page interactive", async ({ page }) => {
  await openGenerator(page);
  await page.getByRole("tab", { name: "AI Image", exact: true }).first().click();
  const trigger = page.locator(".home-image-creator__settings-trigger:not(.home-video-settings-trigger)").first();
  await trigger.click();
  const menu = page.locator(".home-image-settings-menu").first();
  await expect(menu).toBeVisible();
  expect(await page.evaluate(() => getComputedStyle(document.body).pointerEvents)).not.toBe("none");
  expect(await page.evaluate(() => getComputedStyle(document.body).overflow)).not.toBe("hidden");
  await page.keyboard.press("Escape");
  await expect(menu).not.toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
});

test("the entry offer waits for idle time and never covers typing or video settings", async ({ page }) => {
  await page.clock.install();
  const prompt = await openGenerator(page);
  const offer = page.getByRole("dialog").filter({ hasText: "Unlimited." });
  await prompt.click();
  await prompt.fill("Do not interrupt this draft");
  await page.clock.fastForward(9_000);
  await expect(offer).not.toBeVisible();
  await expect(prompt).toBeFocused();
  const trigger = page.locator(".home-video-settings-trigger");
  await trigger.click();
  const menu = page.locator(".home-video-settings-menu");
  await expect(menu).toBeVisible();
  await page.clock.fastForward(9_000);
  await expect(offer).not.toBeVisible();
  await expect(menu).toBeVisible();
  await menu.getByRole("button", { name: "Close", exact: true }).click();
  await expect(menu).not.toBeVisible();
  await page.clock.fastForward(9_000);
  await expect(offer).not.toBeVisible();
  await expect(prompt).toHaveValue("Do not interrupt this draft");
});


test("an idle visitor can still see and dismiss the entry offer", async ({ page }) => {
  await page.route("**/api/auth/session**", route => route.fulfill({ json: {} }));
  await page.goto("/", { waitUntil: "domcontentloaded" });
  // Leave the page untouched through hydration and the real idle timer.
  const offer = page.getByRole("dialog").filter({ hasText: "Unlimited." });
  await expect(offer).toBeVisible({ timeout: 30_000 });
  await offer.getByRole("button", { name: "Close", exact: true }).click();
  await expect(offer).not.toBeVisible();
});

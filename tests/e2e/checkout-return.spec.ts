import { expect, test, type Page } from "@playwright/test";

const storageKey = "seedimagine_checkout_return_v1";
const sessionId = "cs_test_return_qa";

async function setup(page: Page, state = "open") {
  const checkouts: Record<string, any>[] = [];
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.addInitScript(() => {
    sessionStorage.setItem("seedimagine_anonymous_onboarding_v1_seen", "1");
    sessionStorage.setItem("seedimagine_new_user_gift_dismissed_session", "1");
    localStorage.setItem("nbp_pricing_modal_last_shown", String(Date.now()));
    localStorage.setItem("cookie-consent", JSON.stringify({ necessary: true, analytics: false, marketing: false }));
  });
  await page.route("**/api/auth/session", r => r.fulfill({ json: { user: { id: "qa-return", email: "qa@example.com", name: "QA" }, expires: "2099-01-01T00:00:00Z" } }));
  await page.route("**/api/get-user-info", r => r.fulfill({ json: { code: 0, data: { uuid: "qa-return", email: "qa@example.com", nickname: "QA", credits: { left_credits: 100, is_recharged: true } } } }));
  await page.route("**/api/get-user-credits", r => r.fulfill({ json: { code: 0, data: { left_credits: 100, is_recharged: true } } }));
  await page.route("**/api/checkout", async r => {
    checkouts.push(r.request().postDataJSON());
    await r.fulfill({ json: { code: 0, data: { checkout_url: "/qa-checkout", session_id: sessionId } } });
  });
  await page.route("**/qa-checkout", r => r.fulfill({ contentType: "text/html", body: "<h1>Mock checkout</h1>" }));
  await page.route("**/api/checkout/return-status", r => r.fulfill({ json: { resumable: state === "open", checkout_url: state === "open" ? "/qa-checkout" : undefined } }));
  return { checkouts, errors };
}

async function seedReturn(page: Page, source: string, age = 0) {
  await expect(page.getByText("QA", { exact: true }).first()).toBeVisible();
  await page.evaluate(({ storageKey, sessionId, source, age }) => {
    sessionStorage.setItem(storageKey, JSON.stringify({ sessionId, source, createdAt: Date.now() - age }));
  }, { storageKey, sessionId, source, age });
}

const prompt = (page: Page) => page.getByTestId("checkout-return-prompt");

for (const source of ["/pricing/?ref=return-test#plans", "/?ref=return-test"]) {
  test(`checkout returns to its original page: ${source}`, async ({ page, isMobile }, testInfo) => {
    const { checkouts, errors } = await setup(page);
    await page.goto(source, { waitUntil: "domcontentloaded" });
    await expect(page.getByText("QA", { exact: true }).first()).toBeVisible();
    await expect(prompt(page)).toHaveCount(0);
    if (source.startsWith("/?")) {
      if (isMobile) await page.getByRole("button", { name: "Open navigation", exact: true }).first().click();
      await page.getByRole("button", { name: /Unlock more creations/ }).click();
      const modal = page.getByRole("dialog").filter({ hasText: isMobile ? "Complete your payment" : "Buy Now" });
      await modal.getByRole("button", { name: isMobile ? /^Pay by Card · / : "Buy Now", exact: true }).first().click();
    } else {
      await page.getByRole("button", { name: "Buy Now", exact: true }).first().click();
    }
    await expect(page).toHaveURL(/\/qa-checkout$/);
    expect(checkouts).toHaveLength(1);
    const cancel = new URL(checkouts[0].cancel_url);
    const original = new URL(cancel);
    expect(original.searchParams.get("checkout_return")).toBe("cancel");
    original.searchParams.delete("checkout_return");
    expect(original.pathname + original.search + original.hash).toBe(source);
    if (source.startsWith("/?")) await page.goBack({ waitUntil: "domcontentloaded" });
    else await page.goto(cancel.toString(), { waitUntil: "domcontentloaded" });
    await expect(prompt(page)).toBeVisible();
    await expect(prompt(page).getByRole("heading", { name: "Special Offer Just for You!" })).toBeVisible();
    await expect(prompt(page).getByText("10% OFF", { exact: true })).toBeVisible();
    await expect(prompt(page).getByText("SEED10", { exact: true })).toBeVisible();
    expect(new URL(page.url()).pathname + new URL(page.url()).search + new URL(page.url()).hash).toBe(source);
    expect(await page.evaluate(() => document.activeElement?.tagName)).not.toMatch(/INPUT|TEXTAREA/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    const box = await prompt(page).boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.y).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(page.viewportSize()!.width);
    expect(box!.y + box!.height).toBeLessThanOrEqual(page.viewportSize()!.height);
    await page.screenshot({ path: testInfo.outputPath("checkout-return.png") });
    await prompt(page).getByRole("button", { name: "Maybe later" }).click();
    await expect(prompt(page)).toHaveCount(0);
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.getByText("QA", { exact: true }).first()).toBeVisible();
    await expect(prompt(page)).toHaveCount(0);
    expect(errors.filter(e => /removeChild|insertBefore|NotFoundError/.test(e))).toEqual([]);
  });
}

test("translation wrappers, retry, and double click keep checkout usable", async ({ page }, testInfo) => {
  const { errors, checkouts } = await setup(page);
  await page.goto("/pricing/", { waitUntil: "domcontentloaded" });
  await seedReturn(page, "/pricing/");
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(prompt(page)).toBeVisible();
  await page.setViewportSize({ width: 320, height: 568 });
  await prompt(page).evaluate(el => {
    for (const span of el.querySelectorAll("span:not(.sr-only)")) {
      const font = document.createElement("font");
      const wrapper = document.createElement("span");
      wrapper.textContent = span.textContent;
      font.append(wrapper);
      span.replaceChildren(font);
    }
  });
  let requests = 0;
  await page.route("**/api/checkout/return-status", async r => {
    requests++;
    await new Promise(resolve => setTimeout(resolve, 200));
    await r.fulfill({ status: 503, json: {} });
  });
  const resume = prompt(page).getByRole("button", { name: "Use Discount and Pay Now" });
  await resume.evaluate(el => { (el as HTMLButtonElement).click(); (el as HTMLButtonElement).click(); });
  await expect(prompt(page).getByText("We couldn’t reopen checkout. Please try again.", { exact: true })).toBeVisible();
  expect(requests).toBe(1);
  await expect(resume).toBeEnabled();
  await resume.scrollIntoViewIfNeeded();
  const box = await resume.boundingBox();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(320);
  await page.screenshot({ path: testInfo.outputPath("translated-small-mobile.png") });
  await page.route("**/api/checkout/return-status", r => r.fulfill({ json: { resumable: true, checkout_url: "/qa-checkout" } }));
  await resume.click();
  await expect(page).toHaveURL(/\/qa-checkout$/);
  expect(checkouts).toHaveLength(0); // Resume the same session, never create a duplicate order.
  expect(errors.filter(e => /removeChild|insertBefore|NotFoundError/.test(e))).toEqual([]);
});

for (const state of ["complete", "expired", "old", "missing", "unavailable"]) {
  test(`${state} checkout does not trigger retention`, async ({ page }) => {
    await setup(page, state);
    await page.goto("/pricing/", { waitUntil: "domcontentloaded" });
    if (state !== "missing") await seedReturn(page, "/pricing/", state === "old" ? 25 * 60 * 60 * 1000 : 0);
    if (state === "unavailable") await page.route("**/api/checkout/return-status", r => r.fulfill({ status: 503, json: {} }));
    await page.goto("/pricing/?from=checkout&status=cancel", { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("button", { name: "Buy Now", exact: true }).first()).toBeVisible();
    await expect(page).toHaveURL(/\/pricing\/$/);
    await expect(prompt(page)).toHaveCount(0);
  });
}

test("BFCache return shows once and closing survives translated DOM", async ({ page }) => {
  const { errors } = await setup(page);
  await page.goto("/pricing/", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("button", { name: "Buy Now", exact: true }).first()).toBeVisible();
  await seedReturn(page, "/pricing/");
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })));
  await expect(prompt(page)).toBeVisible();
  await prompt(page).evaluate(el => {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const nodes: Text[] = [];
    while (walker.nextNode()) if (walker.currentNode.textContent?.trim()) nodes.push(walker.currentNode as Text);
    for (const node of nodes) {
      const font = document.createElement("font");
      const span = document.createElement("span");
      span.textContent = node.textContent;
      font.append(span);
      node.replaceWith(font);
    }
  });
  await prompt(page).getByRole("button", { name: "Close", exact: true }).click();
  await expect(prompt(page)).toHaveCount(0);
  await seedReturn(page, "/pricing/");
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })));
  await expect.poll(() => page.evaluate(key => sessionStorage.getItem(key), storageKey)).toBeNull();
  await expect(prompt(page)).toHaveCount(0);
  expect(errors.filter(e => /removeChild|insertBefore|NotFoundError/.test(e))).toEqual([]);
});

test("payment completed in another tab is checked again before resume", async ({ page }) => {
  await setup(page);
  await page.goto("/pricing/", { waitUntil: "domcontentloaded" });
  await seedReturn(page, "/pricing/");
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(prompt(page)).toBeVisible();
  await page.route("**/api/checkout/return-status", r => r.fulfill({ json: { resumable: false } }));
  await prompt(page).getByRole("button", { name: "Use Discount and Pay Now" }).click();
  await expect(prompt(page)).toHaveCount(0);
  await expect(page).toHaveURL(/\/pricing\/$/);
});

test("dismissing while resume is being verified cancels navigation", async ({ page }) => {
  await setup(page);
  await page.goto("/pricing/", { waitUntil: "domcontentloaded" });
  await seedReturn(page, "/pricing/");
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(prompt(page)).toBeVisible();
  let release!: () => void;
  const delayed = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/api/checkout/return-status", async r => {
    await delayed;
    await r.fulfill({ json: { resumable: true, checkout_url: "/qa-checkout" } }).catch(() => {});
  });
  const requestStarted = page.waitForRequest("**/api/checkout/return-status");
  await prompt(page).getByRole("button", { name: "Use Discount and Pay Now" }).click();
  await requestStarted;
  const requestAborted = page.waitForEvent("requestfailed", r => r.url().includes("/api/checkout/return-status"));
  await prompt(page).getByRole("button", { name: "Maybe later" }).click();
  release();
  await requestAborted;
  await expect(prompt(page)).toHaveCount(0);
  await expect(page).toHaveURL(/\/pricing\/$/);
});

import { expect, test } from "@playwright/test";

test("login upgrade offer covers the desktop sidebar and stays usable on mobile", async ({
  page,
  isMobile,
}) => {
  await page.addInitScript(() => {
    sessionStorage.setItem("seedimagine_anonymous_onboarding_v1_seen", "1");
    sessionStorage.setItem("seedimagine_new_user_gift_dismissed_session", "1");
    localStorage.removeItem("nbp_pricing_modal_last_shown");
    localStorage.setItem(
      "cookie-consent",
      JSON.stringify({ necessary: true, analytics: false, marketing: false }),
    );
  });
  await page.route("**/api/auth/session", (route) =>
    route.fulfill({
      json: {
        user: { id: "qa-offer", email: "qa@example.com", name: "QA" },
        expires: "2099-01-01T00:00:00Z",
      },
    }),
  );
  await page.route("**/api/get-user-info", (route) =>
    route.fulfill({
      json: {
        code: 0,
        data: {
          uuid: "qa-offer",
          email: "qa@example.com",
          nickname: "QA",
          credits: { left_credits: 100, is_recharged: false },
        },
      },
    }),
  );

  await page.goto("/", { waitUntil: "domcontentloaded" });
  const dialog = page.getByRole("dialog").filter({ hasText: /unlock your/i });
  await expect(dialog).toBeVisible({ timeout: 20_000 });
  const cta = dialog.getByRole("button", { name: /see plans/i });
  const close = dialog.getByRole("button", { name: "Close", exact: true });
  await expect(cta).toBeVisible();
  await expect(close).toBeVisible();

  const layout = await dialog.evaluate((element, mobile) => {
    const rect = element.getBoundingClientRect();
    const sidebar = document.querySelector('[data-sidebar="sidebar"]');
    const sidebarRect = sidebar?.getBoundingClientRect();
    const testX = sidebarRect ? Math.min(sidebarRect.right - 10, rect.right - 10) : 0;
    const testY = Math.max(rect.top + 50, sidebarRect?.top || 0) + 10;
    const topElement = document.elementFromPoint(testX, testY);
    return {
      left: rect.left,
      right: rect.right,
      bottom: rect.bottom,
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
      horizontalOverflow:
        document.documentElement.scrollWidth - document.documentElement.clientWidth,
      activeTag: document.activeElement?.tagName || "",
      modalStacking: Number(getComputedStyle(element).zIndex),
      sidebarStacking: Number(getComputedStyle(sidebar?.parentElement || element).zIndex),
      sidebarCovered: mobile || Boolean(topElement && !sidebar?.contains(topElement)),
    };
  }, isMobile);

  expect(layout.left).toBeGreaterThanOrEqual(-1);
  expect(layout.right).toBeLessThanOrEqual(layout.viewportWidth + 1);
  expect(layout.bottom).toBeLessThanOrEqual(layout.viewportHeight + 1);
  expect(layout.horizontalOverflow).toBeLessThanOrEqual(1);
  expect(layout.activeTag).not.toMatch(/INPUT|TEXTAREA/);
  expect(layout.sidebarCovered).toBe(true);
  if (!isMobile) {
    expect(layout.modalStacking).toBeGreaterThan(layout.sidebarStacking);
  }

  await close.click();
  await expect(dialog).not.toBeVisible();
});

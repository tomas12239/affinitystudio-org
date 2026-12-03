import { expect, test, type Page } from "@playwright/test";

async function mockSeedFastVideoGeneration(page: Page) {
  await page.route("**/api/auth/session", async (route) => {
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        user: { id: "qa-user", email: "qa@example.com", name: "QA User" },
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
          nickname: "QA User",
          avatar_url: "",
          country_code: "PK",
          credits: { left_credits: 10_000, is_recharged: false },
        },
      }),
    });
  });
  await page.route("**/api/agnes-video/generate/**", async (route) => {
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({ success: true, task_id: "qa-video-task" }),
    });
  });
  await page.route("**/api/agnes-video/status/**", async (route) => {
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({ data: { status: "processing" } }),
    });
  });
}

test("video generation loading content remains fully visible and translation-safe", async ({
  page,
}) => {
  await page.addInitScript(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
  });
  for (const text of ["Enterprise members", "Unlock your creative potential"]) {
    await page.addLocatorHandler(page.getByRole("dialog").filter({ hasText: text }), async dialog => {
      await dialog.getByRole("button", { name: "Close", exact: true }).click();
    });
  }
  await mockSeedFastVideoGeneration(page);
  await page.goto("/", { waitUntil: "domcontentloaded" });

  const prompt = page.getByRole("textbox", {
    name: /describe what you want to create/i,
  });
  await expect(prompt).toBeVisible();
  await prompt.fill("Sunrise above a calm sea");
  await page.getByRole("button", { name: /generate video/i }).click();

  const loading = page.getByTestId("video-generation-loading");
  const spinner = page.getByTestId("video-generation-spinner");
  await expect(loading).toBeVisible();
  await expect(spinner).toBeVisible();

  await loading.evaluate((element) => {
    for (const textNode of Array.from(element.querySelectorAll("b span, p span"))) {
      const font = document.createElement("font");
      const span = document.createElement("span");
      span.textContent = textNode.textContent;
      font.append(span);
      textNode.replaceChildren(font);
    }
  });

  const containment = await loading.evaluate((element) => {
    const parent = element.parentElement;
    if (!parent) return null;
    const outer = parent.getBoundingClientRect();
    const descendants = Array.from(element.children).map((child) =>
      child.getBoundingClientRect(),
    );
    return {
      outer: { top: outer.top, right: outer.right, bottom: outer.bottom, left: outer.left },
      descendants: descendants.map(({ top, right, bottom, left }) => ({
        top,
        right,
        bottom,
        left,
      })),
      horizontalOverflow:
        document.documentElement.scrollWidth - document.documentElement.clientWidth,
      activeTag: document.activeElement?.tagName || "",
    };
  });

  expect(containment).not.toBeNull();
  for (const child of containment!.descendants) {
    expect(child.top).toBeGreaterThanOrEqual(containment!.outer.top - 1);
    expect(child.bottom).toBeLessThanOrEqual(containment!.outer.bottom + 1);
    expect(child.left).toBeGreaterThanOrEqual(containment!.outer.left - 1);
    expect(child.right).toBeLessThanOrEqual(containment!.outer.right + 1);
  }
  expect(containment!.horizontalOverflow).toBeLessThanOrEqual(1);
  expect(containment!.activeTag).not.toBe("INPUT");
  expect(containment!.activeTag).not.toBe("TEXTAREA");
});

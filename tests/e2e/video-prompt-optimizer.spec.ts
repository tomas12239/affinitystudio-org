import { expect, test } from "@playwright/test";

const overloadedPrompt = [
  "Scene 1: A detective walks through a crowded neon market while the camera circles her and rain reflects every sign.",
  "Scene 2: She enters a train, questions a witness, and says, 'Tell me where the device is hidden.'",
  "Scene 3: The train stops, three masked figures arrive, and a handheld camera follows a long fight through two carriages.",
  "Scene 4: She jumps onto a rooftop, calls her partner, and says, 'Meet me at the tower before midnight.'",
  "Scene 5: A drone chase crosses the city before sunrise, ending with an explosion behind the tower.",
].join(" ");

test("overloaded video prompts show a responsive translation-safe preflight", async ({
  page,
}, testInfo) => {
  // The optimizer now requires a signed-in account with at least 20 credits.
  await page.addInitScript(() => {
    sessionStorage.setItem("seedimagine_anonymous_onboarding_v1_seen", "1");
    sessionStorage.setItem("seedimagine_new_user_gift_dismissed_session", "1");
    localStorage.setItem("nbp_pricing_modal_last_shown", String(Date.now()));
  });
  await page.addLocatorHandler(page.getByRole("dialog").filter({ hasText: "Enterprise members" }), async dialog => {
    await dialog.getByRole("button", { name: "Close", exact: true }).click();
  });
  await page.route("**/api/auth/session**", r => r.fulfill({ json: { user: { id: "optimizer-qa", email: "qa@example.com" }, expires: "2099-01-01" } }));
  await page.route("**/api/get-user-info**", r => r.fulfill({ json: { code: 0, data: { uuid: "optimizer-qa", country_code: "US", credits: { left_credits: 1000, is_recharged: true } } } }));
  await page.route("**/api/credit-rules**", r => r.fulfill({ json: [{ credits_consumed: 40 }] }));
  await page.route("**/api/generate-video**", r => r.fulfill({ json: { success: true, task_id: "optimizer-mock-task" } }));
  const userLoaded = page.waitForResponse(r => r.url().includes("/api/get-user-info") && r.status() === 200);
  await page.goto("/");
  await userLoaded;

  const videoTab = page.getByRole("button", { name: /AI Video/i });
  if (await videoTab.isVisible()) await videoTab.click();

  const composer = page.locator(".home-seedream-video-generator");
  await expect(composer).toBeVisible();

  const prompt = composer.locator("textarea").first();
  await prompt.fill(overloadedPrompt);

  await expect(page.getByTestId("prompt-optimizer-button")).toBeVisible();
  await expect(page.getByTestId("prompt-optimizer-hint")).toBeVisible();

  await composer.getByRole("button", { name: /Generate/i }).click();

  const preflight = page.getByTestId("prompt-optimizer-preflight");
  await expect(preflight).toBeVisible();
  await expect(
    preflight.getByRole("button", { name: "AI Optimize" }),
  ).toBeVisible();
  const generateOriginal = preflight.getByRole("button", {
    name: "Generate original",
  });
  await expect(generateOriginal).toBeVisible();

  const layout = await page.evaluate(() => ({
    viewportWidth: document.documentElement.clientWidth,
    pageWidth: document.documentElement.scrollWidth,
    activeTag: document.activeElement?.tagName,
  }));
  expect(layout.pageWidth).toBeLessThanOrEqual(layout.viewportWidth + 1);
  expect(layout.activeTag).not.toBe("TEXTAREA");

  if (testInfo.project.name === "mobile-chromium") {
    const box = await preflight.boundingBox();
    const positioning = await preflight.evaluate((element) => {
      const style = window.getComputedStyle(element);
      return {
        position: style.position,
        bottom: style.bottom,
        zIndex: Number(style.zIndex),
      };
    });
    expect(box).not.toBeNull();
    expect(positioning.position).toBe("fixed");
    expect(positioning.bottom).toBe("0px");
    expect(positioning.zIndex).toBeGreaterThanOrEqual(10001);
  }

  await generateOriginal.evaluate((button) => {
    const textNode = button.querySelector("span");
    if (!textNode) return;
    const font = document.createElement("font");
    const span = document.createElement("span");
    span.textContent = textNode.textContent;
    font.append(span);
    textNode.replaceChildren(font);
  });
  await generateOriginal.click();
  await expect(preflight).toBeHidden();
});

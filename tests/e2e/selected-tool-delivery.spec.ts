import fs from "node:fs";
import { expect, test } from "@playwright/test";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const asset = () => JSON.parse(fs.readFileSync(".generated/selected-tool.json", "utf8")).src as string;

test("public runtime discovery cannot reach the selected implementation", async ({ baseURL }) => {
  const { stdout } = await promisify(execFile)(process.execPath, ["scripts/audit-public-tool-boundary.mjs", `${baseURL}/`, asset()]);
  const result = JSON.parse(stdout);
  expect(result.scripts.length).toBeGreaterThan(0);
  expect(result.failures).toEqual([]);
  expect(result.passed).toBe(true);
});

test.describe("ordinary visitor asset boundary", () => {
  test.use({ timezoneId: "Asia/Tokyo" });
  test("no selected module URL in HTML, action response or loaded scripts", async ({ page }) => {
    await page.route("**/api/auth/session**", route => route.fulfill({ json: {} }));
    const scripts = new Set<string>();
    const actions: string[] = [];
    page.on("response", response => {
      if (response.url().includes("/_tools/")) scripts.add(response.url());
    });
    // Capture the actual streamed response before Chromium evicts its body.
    await page.route(url => url.pathname === "/", async route => {
      if (route.request().method() !== "POST" || !route.request().headers()["next-action"]) return route.fallback();
      const response = await route.fetch();
      expect(response.status()).toBe(200);
      const body = await response.text();
      actions.push(body);
      await route.fulfill({ response, body });
    });
    const response = await page.goto("/", { waitUntil: "load" });
    await expect(page.locator("[data-home-generator-tabs]").getByRole("tab").first()).toHaveText(/Free AI Image/);
    await expect.poll(() => actions.length).toBeGreaterThan(0);
    const bodies = [await response!.text(), ...actions];
    for (const body of bodies) {
      expect(body).not.toContain(asset());
      expect(body).not.toMatch(/face[-_ ]?swap|开始换脸/i);
    }
    expect(scripts.size).toBe(0);
  });
});

test.describe("selected visitor asset delivery", () => {
  test.use({ timezoneId: "Europe/Paris", locale: "fr-FR" });
  test("server-selected module uses the host login and recovers a failed module load", async ({ page }, testInfo) => {
    await page.addInitScript(() => {
      sessionStorage.setItem("seedimagine_anonymous_onboarding_v1_seen", "1");
      sessionStorage.setItem("seedimagine_new_user_gift_dismissed_session", "1");
      localStorage.setItem("nbp_pricing_modal_last_shown", String(Date.now()));
      localStorage.setItem("cookie-consent", JSON.stringify({ necessary: true, analytics: false, marketing: false }));
    });
    await page.route("**/api/auth/session**", route => route.fulfill({ json: {} }));
    await page.addLocatorHandler(page.getByRole("dialog").filter({ hasText: "Enterprise members" }), async dialog => {
      await dialog.getByRole("button", { name: "Close", exact: true }).click();
    });
    let requests = 0;
    await page.route("**/_tools/*.js*", route => ++requests === 1 ? route.abort() : route.continue());
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto("/");
    await page.getByRole("tab", { name: "Face Swap", exact: true }).click();
    await expect(page.getByRole("alert").filter({ hasText: "The tool could not load" })).toBeVisible();
    await page.getByRole("button", { name: "Try again", exact: true }).locator("span").evaluate(node => {
      const font = document.createElement("font");
      font.textContent = node.textContent;
      node.replaceChildren(font);
    });
    await page.getByRole("button", { name: "Try again", exact: true }).click();
    const panel = page.locator("[data-face-swap]");
    await expect(panel).toBeVisible();
    await expect(panel.getByLabel("Original photo", { exact: true })).toBeAttached();
    await expect(panel.getByLabel("Face reference", { exact: true })).toBeAttached();
    await panel.getByRole("radio", { name: "4", exact: true }).check();
    await expect(panel.getByText("80 credits total · 20 per image")).toBeVisible();
    await panel.screenshot({ path: testInfo.outputPath("selected-tool.png") });
    expect(requests).toBe(2);
    const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNwWNAAAAKEAWEzH/5eAAAAAElFTkSuQmCC", "base64");
    await panel.getByLabel("Original photo", { exact: true }).setInputFiles({ name: "original.png", mimeType: "image/png", buffer: png });
    await expect(panel.getByLabel("Face reference", { exact: true })).toBeEnabled();
    await panel.getByLabel("Face reference", { exact: true }).setInputFiles({ name: "reference.png", mimeType: "image/png", buffer: png });
    await panel.getByRole("button", { name: "Swap face", exact: true }).click();
    await expect(page.getByRole("dialog").filter({ has: page.getByRole("button", { name: /Google/i }) })).toBeVisible();
    expect(errors).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  });
});

import { expect, test } from "@playwright/test";

// These scenarios exercise the default gallery group and its Free AI Image entry.
test.use({ timezoneId: "Asia/Tokyo" });

const pixel = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=", "base64");

async function selectBrowserTool(page: import("@playwright/test").Page, name: string) {
  const button = page.locator("[data-home-generator-tabs]").getByRole("tab", { name, exact: true });
  await expect.poll(async () => {
    await button.click();
    return button.getAttribute("aria-selected");
  }, { timeout: 30_000 }).toBe("true");
}

test("homepage free tools remain anonymous, mobile-safe and translation-safe", async ({ page }, testInfo) => {
  const events: Array<Record<string, unknown>> = [];
  const paidRequests: string[] = [];
  const exceptions: string[] = [];
  page.on("pageerror", error => exceptions.push(error.message));
  page.on("request", request => {
    if (/\/api\/(generate|upload-generation|background-remover\/generate|watermark-remover\/generate)/.test(new URL(request.url()).pathname)) paidRequests.push(request.url());
  });
  await page.route("**/api/browser-image-tools/events", async route => {
    events.push(JSON.parse(route.request().postData() || "{}"));
    await route.fulfill({ status: 204 });
  });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("load");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /phototea/);
  await expect(page.locator('script[type="application/ld+json"]').first()).toBeAttached();
  const controls = page.locator("[data-home-generator-tabs]");
  await expect(controls.getByRole("tab")).toHaveText([
    "Free AI Image", "AI Image", "AI Video", "Image Upscaler", "Remove Background", "Remove Watermark",
  ]);
  await expect(page.getByRole("tab", { name: "Free AI Video", exact: true })).toHaveCount(0);
  await expect(page.getByRole("tab", { name: "Free AI Music", exact: true })).toHaveCount(0);
  await expect(page.locator("[data-browser-tool-tabs]")).toHaveCount(0);
  await expect(page).toHaveTitle(/AI Photo Editor/);
  await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", /.+/);
  await expect(page.locator('meta[name="robots"]')).not.toHaveAttribute("content", /noindex/);
  await controls.screenshot({ path: testInfo.outputPath("homepage-tabs.png") });
  // Simulate Google Translate wrapping text before React changes tab/status.
  await controls.locator("button > span").evaluateAll(spans => {
    for (const span of spans) {
      const font = document.createElement("font");
      font.textContent = span.textContent;
      span.replaceChildren(font);
    }
  });
  await selectBrowserTool(page, "Image Upscaler");
  await page.getByTestId("browser-tool-file-input").setInputFiles([
    { name: "one.png", mimeType: "image/png", buffer: pixel },
    { name: "two.png", mimeType: "image/png", buffer: pixel },
  ]);
  await expect(page.getByText("2 images selected", { exact: true })).toBeVisible();
  const process = page.getByRole("button", { name: "Process images", exact: true });
  await process.locator("span").evaluate(span => {
    const font = document.createElement("font"); font.textContent = span.textContent; span.replaceChildren(font);
  });
  await process.click();
  await expect(page.getByText("2 of 2 completed", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Download all", exact: true })).toBeVisible();
  await expect.poll(() => events.filter(event => event.event_type === "processing_completed").length).toBe(2);
  expect(events.every(event => event.operation === "upscale")).toBeTruthy();
  const started = new Set(events.filter(event => event.event_type === "processing_started").map(event => event.request_id));
  expect(events.filter(event => event.event_type === "processing_completed").every(event => started.has(event.request_id))).toBeTruthy();
  for (const name of ["Remove Background", "Remove Watermark", "Image Upscaler"]) {
    await selectBrowserTool(page, name);
    await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1)).toBeTruthy();
    expect(await page.evaluate(() => ["INPUT", "TEXTAREA"].includes(document.activeElement?.tagName || ""))).toBe(false);
    await expect(controls.getByRole("tab", { selected: true })).toHaveText(name);
    for (const tab of await controls.getByRole("tab").all()) {
      const box = await tab.boundingBox();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(page.viewportSize()!.width);
    }
  }
  expect(paidRequests).toEqual([]);
  expect(exceptions.filter(message => /removeChild|insertBefore|NotFoundError/.test(message))).toEqual([]);
});

test("oversized upscale displays bounded dimensions and completes alongside a small image", async ({ page }) => {
  const completed: Array<Record<string, unknown>> = [];
  await page.route("**/api/browser-image-tools/events", async route => {
    const event = JSON.parse(route.request().postData() || "{}");
    if (event.event_type === "processing_completed") completed.push(event);
    await route.fulfill({ status: 204 });
  });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("load");
  await selectBrowserTool(page, "Image Upscaler");
  const large = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 4096; canvas.height = 5120;
    canvas.getContext("2d")!.fillRect(0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/png").split(",")[1];
  });
  await page.getByTestId("browser-tool-file-input").setInputFiles([
    { name: "large.png", mimeType: "image/png", buffer: Buffer.from(large, "base64") },
    { name: "small.png", mimeType: "image/png", buffer: pixel },
  ]);
  await expect(page.getByText(/Output adjusted to 5366/)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1)).toBeTruthy();
  await page.getByRole("button", { name: "Process images", exact: true }).click();
  await expect(page.getByText("2 of 2 completed", { exact: true })).toBeVisible({ timeout: 30000 });
  await expect.poll(() => completed.length).toBe(2);
  expect(completed.some(event => event.model_tier === "canvas-upscale-v2-adaptive")).toBeTruthy();
});

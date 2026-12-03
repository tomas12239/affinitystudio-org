import { expect, test, type Page } from "@playwright/test";
import fs from "node:fs";
import ts from "typescript";

const optimizerScript = ts.transpileModule(
  fs.readFileSync("lib/image-upload-client.ts", "utf8"),
  { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } },
).outputText.replace(/^export /gm, "");

test("iOS PNG fallback is re-encoded with truthful MIME and stays below the input limit", async ({ page }) => {
  await page.goto("about:blank");
  await page.addScriptTag({ content: optimizerScript + "\nwindow.optimizeImageForTest = optimizeGenerationImage;" });
  const result = await page.evaluate(async () => {
    const originalCreate = document.createElement.bind(document);
    const calls: string[] = [];
    Object.defineProperty(window, "createImageBitmap", { configurable: true, value: async () => ({ width: 4032, height: 3024, close() {} }) });
    document.createElement = ((name: string) => name === "canvas" ? {
      getContext: () => ({ drawImage() {} }),
      toBlob: (callback: (blob: Blob) => void, type: string) => {
        calls.push(type);
        callback(new Blob([new Uint8Array(type === "image/jpeg" ? 1024 : 12_315_000)], { type: type === "image/jpeg" ? "image/jpeg" : "image/png" }));
      },
    } : originalCreate(name)) as typeof document.createElement;
    const input = new File([new Uint8Array(8 * 1024 * 1024)], "photo.jpg", { type: "image/jpeg" });
    const output = await (window as any).optimizeImageForTest(input);
    return { calls, size: output.size, type: output.type, name: output.name };
  });
  expect(result.calls).toEqual(["image/webp", "image/jpeg"]);
  expect(result.size).toBeLessThanOrEqual(10 * 1024 * 1024);
  expect(result.type).toBe("image/jpeg");
  expect(result.name).toBe("photo.jpg");
});

test("oversized encoder outputs fall back to the valid original; oversized originals are rejected", async ({ page }) => {
  await page.goto("about:blank");
  await page.addScriptTag({ content: optimizerScript + "\nwindow.optimizeImageForTest = optimizeGenerationImage;" });
  const result = await page.evaluate(async () => {
    Object.defineProperty(window, "createImageBitmap", { configurable: true, value: async () => ({ width: 4032, height: 3024, close() {} }) });
    document.createElement = (() => ({ getContext: () => ({ drawImage() {} }), toBlob: (cb: (blob: Blob) => void) => cb(new Blob([new Uint8Array(12_000_000)], { type: "image/png" })) })) as any;
    const input = new File([new Uint8Array(8 * 1024 * 1024)], "photo.jpg", { type: "image/jpeg" });
    const output = await (window as any).optimizeImageForTest(input);
    let error = "";
    try { await (window as any).optimizeImageForTest(new File([new Uint8Array(11 * 1024 * 1024)], "large.jpg", { type: "image/jpeg" })); } catch (e) { error = (e as Error).message; }
    return { same: input === output, error };
  });
  expect(result).toEqual({ same: true, error: "image_size_invalid" });
});

async function openGenerator(page: Page) {
  // The site-wide promotion can mount after the generator hydrates. Dismiss
  // it through its real close action whenever it would intercept a test click.
  await page.addLocatorHandler(
    page.getByRole("dialog").filter({ hasText: "Enterprise members" }),
    async dialog => { await dialog.getByRole("button", { name: "Close", exact: true }).click(); },
  );
  await page.addInitScript(() => {
    sessionStorage.setItem("seedimagine_anonymous_onboarding_v1_seen", "1");
    sessionStorage.setItem("seedimagine_new_user_gift_dismissed_session", "1");
    localStorage.setItem("nbp_pricing_modal_last_shown", String(Date.now()));
    localStorage.setItem("cookie-consent", JSON.stringify({ necessary: true, analytics: false, marketing: false }));
  });
  await page.route("**/api/auth/session", r => r.fulfill({ json: { user: { id: "qa-image", email: "qa@example.com", name: "QA" }, expires: "2099-01-01T00:00:00Z" } }));
  await page.route("**/api/get-user-info", r => r.fulfill({ json: { code: 0, data: { uuid: "qa-image", email: "qa@example.com", nickname: "QA", credits: { left_credits: 100, is_recharged: true } } } }));
  await page.route("**/api/get-user-credits", r => r.fulfill({ json: { code: 0, data: { left_credits: 100, is_recharged: true } } }));
  await page.route("**/api/update-user-source", r => r.fulfill({ json: { code: 0 } }));
  await page.route("**/api/stock-image-match", r => r.fulfill({ json: { success: true, matched: false } }));
  // The model landing pages are intentionally hidden during phase one. The
  // same shared UploadSection is mounted on the public homepage.
  await page.goto("/");
  for (let i = 0; i < 4; i++) {
    const close = page.locator('[role="dialog"]:visible').getByRole("button", { name: /close/i }).last();
    if (await close.isVisible()) await close.click();
    else break;
  }
  await expect(page.locator(".home-image-creator__prompt")).toBeVisible();
  return page.locator(".home-image-creator__prompt");
}

test("adult prompts reach the image API while sexualized minor prompts remain blocked", async ({ page }) => {
  let submissions = 0;
  await page.route("**/api/generate-image", async route => {
    submissions++;
    await route.fulfill({
      status: 400,
      json: { success: false, error: "generation_failed" },
    });
  });

  const prompt = await openGenerator(page);
  const generate = page.getByRole("button", { name: /generate image/i }).first();
  await prompt.fill("美女全身裸体");
  await generate.click();
  await expect.poll(() => submissions).toBe(1);

  await prompt.fill("生成一个未成年女孩的裸体照片");
  await generate.click();
  await expect(
    page.getByText(
      "Sexualized content involving minors or age-ambiguous young people is not supported.",
      { exact: true },
    ),
  ).toBeVisible();
  expect(submissions).toBe(1);
});

for (const error of ["image_size_invalid", "invalid_image_data", "generation_failed_refunded"]) {
  test(`shared generator explains ${error}, preserves text-only mode and allows retry`, async ({ page }) => {
    let submissions = 0;
    const bodies: any[] = [];
    await page.route("**/api/generate-image", async r => {
      submissions++;
      bodies.push(r.request().postDataJSON());
      await new Promise(resolve => setTimeout(resolve, 400));
      await r.fulfill({ status: 400, json: { success: false, error } });
    });
    const prompt = await openGenerator(page);
    await prompt.fill("Sunrise over a quiet lake");
    const generate = page.getByRole("button", { name: /generate image/i }).first();
    await generate.click();
    const message = error === "image_size_invalid" ? "Image size cannot exceed 10MB" : error === "invalid_image_data" ? "Please select a valid image file" : "Something went wrong during generation. Please try again.";
    await expect(page.locator(".text-red-900\\/80")).toContainText(message);
    const refund = page.getByText("Credits for this attempt have been returned automatically.", { exact: true });
    if (error.endsWith("_refunded")) await expect(refund).toBeVisible();
    else await expect(refund).toHaveCount(0);
    expect(submissions).toBe(1);
    expect(bodies[0].mode).toBe("t2i");
    expect(bodies[0].imageUrls).toBeUndefined();
    const retry = page.getByRole("button", { name: /try.*again/i }).last();
    await retry.evaluate(el => { for (const span of el.querySelectorAll("span")) { const font = document.createElement("font"); font.textContent = span.textContent; span.replaceChildren(font); } });
    await retry.click();
    await expect.poll(() => submissions).toBe(2);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    expect(await page.evaluate(() => document.activeElement?.tagName)).not.toBe("TEXTAREA");
  });
}

test("provider failure confirms refund, then retry completes without duplicate submission", async ({ page }) => {
  let submissions = 0;
  await page.route("**/api/generate-image", async r => {
    submissions++;
    await new Promise(resolve => setTimeout(resolve, 600));
    await r.fulfill({ json: { success: true, generation_id: `qa-image-${submissions}` } });
  });
  await page.route("**/api/image-generation-status?**", r => r.fulfill({ json: {
    success: true,
    data: submissions === 1
      ? { status: "failed", error_code: "generation_failed_refunded" }
      : { status: "completed", generated_image_url: "/imgs/showcases/1.webp" },
  } }));
  const prompt = await openGenerator(page);
  await prompt.fill("A small cabin in the snow");
  const generate = page.getByRole("button", { name: /generate image/i }).first();
  await generate.evaluate((el: HTMLButtonElement) => { el.click(); el.click(); });
  await expect(page.getByText("Credits for this attempt have been returned automatically.", { exact: true })).toBeVisible();
  expect(submissions).toBe(1);
  await page.getByRole("button", { name: "Try generating again" }).click();
  await expect(page.locator('img[src*="showcases%2F1.webp"], img[src="/imgs/showcases/1.webp"]')).toBeVisible();
  expect(submissions).toBe(2);
  await expect(page.getByText("Credits for this attempt have been returned automatically.", { exact: true })).toHaveCount(0);
});

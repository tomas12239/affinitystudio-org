import fs from "node:fs";
import { expect, test, type Page } from "@playwright/test";

const catalog = JSON.parse(fs.readFileSync("data/portrait-gallery/assets.json", "utf8"));
const defaultSource = fs.readFileSync("components/sites/phototea-home/default-image-gallery-section.tsx", "utf8");
const defaultPaths = [...defaultSource.matchAll(/src: "([^"]+)"/g)].map(match => match[1]);
const allPaths = Object.values(catalog).map(x => (x as { src: string }).src);

// Capture the real server response before browser cache/streaming can evict it.
// This forwards the request unchanged; no policy or response data is mocked.
async function capturePresentation(page: Page) {
  let resolve!: (value: { status: number; text: string }) => void;
  let reject!: (error: unknown) => void;
  const result = new Promise<{ status: number; text: string }>((yes, no) => { resolve = yes; reject = no; });
  await page.route(url => url.pathname === "/", async route => {
    if (route.request().method() !== "POST" || !route.request().headers()["next-action"]) return route.fallback();
    try {
      const response = await route.fetch();
      const text = await response.text();
      resolve({ status: response.status(), text });
      await route.fulfill({ response, body: text });
    } catch (error) { reject(error); await route.abort(); }
  });
  return { result };
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    sessionStorage.setItem("seedimagine_anonymous_onboarding_v1_seen", "1");
    sessionStorage.setItem("seedimagine_new_user_gift_dismissed_session", "1");
    localStorage.setItem("nbp_pricing_modal_last_shown", String(Date.now()));
    localStorage.setItem("cookie-consent", JSON.stringify({ necessary: true, analytics: false, marketing: false }));
  });
  await page.route("**/api/auth/session**", r => r.fulfill({ json: {} }));
  await page.addLocatorHandler(page.getByRole("dialog").filter({ hasText: "Enterprise members" }), async dialog => {
    await dialog.getByRole("button", { name: "Close", exact: true }).click();
  });
});

for (const scenario of [
  { name: "Japan timezone", timeZone: "Asia/Tokyo", languages: ["en-US"], default: true },
  { name: "China timezone with Chinese language", timeZone: "Asia/Shanghai", languages: ["zh-CN"], default: true },
  { name: "US timezone", timeZone: "America/New_York", languages: ["en-US"], default: true },
  { name: "Chinese last in language list", timeZone: "Europe/Paris", languages: ["fr-FR", "en", "zh-TW"], default: true },
  { name: "Western fallback", timeZone: "Europe/Paris", languages: ["en-CA"], default: false },
]) {
  test.describe(scenario.name, () => {
    test.use({ timezoneId: scenario.timeZone, locale: scenario.languages[0] });
    test(`gallery resolves browser hints without exposing rules`, async ({ page }, testInfo) => {
    const isDefault = scenario.default;
    await page.addInitScript(languages => Object.defineProperty(navigator, "languages", { get: () => languages }), scenario.languages);
    const presentationRequests: string[] = [];
    page.on("request", request => {
      if (request.method() === "POST" && request.headers()["next-action"]) presentationRequests.push(request.url());
    });
    const capture = await capturePresentation(page);
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    const response = await page.goto(`/`, { waitUntil: "domcontentloaded" });
    expect(response?.status()).toBe(200);
    expect(response?.headers()["cache-control"]).toContain("no-store");
    expect(response?.headers()["cloudflare-cdn-cache-control"]).toBe("no-store");
    const html = await response!.text();
    const presentationResponse = await capture.result;
    expect(presentationResponse.status).toBe(200);
    const payload = presentationResponse.text;
    expect(payload).not.toContain('"non-default"');
    expect(payload).not.toContain("resolveBrowserGalleryGroup");
    if (isDefault) {
      expect(payload).not.toContain("Face Swap");
      expect(payload).not.toContain("/face-swap");
      for (const path of allPaths) expect(payload).not.toContain(path);
    }
    // Start an actual editor interaction before visiting the gallery, so the
    // existing idle-only promotion does not interrupt this user workflow.
    const imageTab = page.getByRole("tab", { name: "AI Image", exact: true });
    await imageTab.click();
    await expect(imageTab).toHaveAttribute("aria-selected", "true");
    await expect(page.locator('[data-home-generator-tabs]').getByRole('tab').first()).toHaveText(isDefault ? /Free AI Image/i : 'Face Swap');
    const gallery = page.locator("#ai-image-gallery");
    await gallery.scrollIntoViewIfNeeded();
    await expect(gallery.getByRole("heading", { name: "AI Image Inspiration" })).toBeVisible();
    if (!isDefault) await expect(gallery.getByText(/Gallery images for visual inspiration/)).toBeVisible();
    const images = gallery.locator("img");
    await expect(images).toHaveCount(isDefault ? 26 : 14);
    const paths = await images.evaluateAll(nodes => nodes.map(node => node.getAttribute("src")!));
    expect(new Set(paths).size).toBe(isDefault ? 26 : 14);
    if (isDefault) expect(paths).toEqual(defaultPaths);
    await expect(gallery.getByText("Swimwear · AI stock", { exact: true })).toHaveCount(0);
    for (const rejected of [catalog["swim-blue"].src, catalog["swim-floral"].src]) expect(paths).not.toContain(rejected);
    if (!isDefault) expect(paths[0]).toBe(catalog["download-oct13-01"].src);
    for (const path of allPaths.filter(path => !paths.includes(path))) expect(html).not.toContain(path);
    for (const marker of ["defaultCountries", "jp-natural", "kr-studio", "original-ai-generated"]) expect(html).not.toContain(marker);
    await expect(page).toHaveTitle(/AI Photo Editor/);
    await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", /.+/);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", "https://www.phototea.art/");
    await expect(page.locator('meta[name="robots"]')).not.toHaveAttribute("content", /noindex/);
    await expect(page.locator('script[type="application/ld+json"]').first()).toBeAttached();
    for (const image of await images.all()) {
      await image.scrollIntoViewIfNeeded();
      await expect(image).toHaveAttribute("alt", /.+/);
      await expect(image).toHaveAttribute("loading", "lazy");
      await expect.poll(() => image.evaluate(node => (node as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
      if (!isDefault) {
        expect(Number(await image.getAttribute("width"))).toBeGreaterThan(0);
        expect(Number(await image.getAttribute("height"))).toBeGreaterThan(0);
      }
    }
    if (!isDefault) {
      const columns = await gallery.locator('[data-portrait-masonry] > li').evaluateAll(nodes => {
        const groups: Record<string, {top:number;bottom:number}[]> = {};
        for (const node of nodes) {
          const r = node.getBoundingClientRect();
          (groups[Math.round(r.left)] ||= []).push({top:r.top,bottom:r.bottom});
        }
        return Object.values(groups).map(group => group.sort((a,b) => a.top-b.top));
      });
      expect(columns.length).toBe(page.viewportSize()!.width >= 1024 ? 4 : 2);
      for (const column of columns) for (let i=1;i<column.length;i++) {
        const gap = column[i].top-column[i-1].bottom;
        expect(gap).toBeGreaterThanOrEqual(11);
        expect(gap).toBeLessThanOrEqual(21);
      }
    }
    await gallery.scrollIntoViewIfNeeded();
    await page.emulateMedia({ reducedMotion: "reduce" });
    await gallery.screenshot({ path: testInfo.outputPath(`gallery-${isDefault ? "default" : "western"}.png`) });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    expect(await page.evaluate(() => ["INPUT", "TEXTAREA"].includes(document.activeElement?.tagName || ""))).toBe(false);
    // Translation can wrap every visible caption without breaking the return-to-editor action.
    await gallery.locator("span").evaluateAll(nodes => nodes.forEach(node => {
      const font = document.createElement("font"); font.textContent = node.textContent; node.replaceChildren(font);
    }));
    const cta = gallery.getByRole("link", { name: isDefault ? "Create Your Own Image" : "Create Your Own Portrait" });
    await cta.scrollIntoViewIfNeeded();
    const box = await cta.boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(page.viewportSize()!.width);
    await cta.click();
    await expect(page).toHaveURL(/#upload-section$/);
    expect(await page.evaluate(() => ["INPUT", "TEXTAREA"].includes(document.activeElement?.tagName || ""))).toBe(false);
    expect(errors.filter(message => /removeChild|insertBefore|NotFoundError/.test(message))).toEqual([]);
    expect(presentationRequests).toHaveLength(1);
  });
  });
}

test("browser JavaScript contains no portrait catalog or country-selection rules", async ({ page }) => {
  await page.goto("/", { waitUntil: "load" });
  const scripts = await page.locator('script[src*="/_next/static/"]').evaluateAll(nodes => nodes.map(node => (node as HTMLScriptElement).src));
  expect(scripts.length).toBeGreaterThan(0);
  for (const url of scripts) {
    const body = await (await page.request.get(url)).text();
    for (const marker of ["defaultCountries", "jp-natural", "kr-studio", "canonicalDefaultZones"]) expect(body, url).not.toContain(marker);
    for (const path of allPaths) expect(body, url).not.toContain(path);
  }
});


test("failed presentation request preserves the public entry and crawlable gallery", async ({ page }) => {
  await page.route("**/", async route => {
    if (route.request().method() === "POST" && route.request().headers()["next-action"]) return route.abort();
    return route.continue();
  });
  await page.goto("/");
  await expect(page.locator("[data-home-generator-tabs]").getByRole("tab").first()).toHaveText(/Free AI Image/);
  await expect(page.locator("#ai-image-gallery img")).toHaveCount(26);
  await expect(page).toHaveTitle(/AI Photo Editor/);
  await expect(page.getByRole("tab", { name: "Face Swap", exact: true })).toHaveCount(0);
});


test.describe("default visitor delivery", () => {
  test.use({ timezoneId: "Asia/Tokyo" });
  test("does not ship the alternate implementation or a group-to-tool mapping", async ({ page }) => {
    const scripts = new Set<string>();
    page.on("response", response => {
      if (response.url().includes("/_next/static/") && response.url().split("?")[0].endsWith(".js")) scripts.add(response.url());
    });
    const capture = await capturePresentation(page);
    const response = await page.goto("/", { waitUntil: "load" });
    const payload = (await capture.result).text;
    const html = await response!.text();
    for (const marker of ["resolveBrowserGalleryGroup", "non-default", "faceSwapEntry", "Face Swap", "face-swap", "face_swap", "FACE_SWAP_CREDITS", "/api/face-swap"]) {
      expect(html).not.toContain(marker);
      expect(payload).not.toContain(marker);
    }
    expect(scripts.size).toBeGreaterThan(0);
    for (const url of scripts) {
      const body = await (await page.request.get(url)).text();
      for (const marker of ["resolveBrowserGalleryGroup", "faceSwapEntry", "face-swap", "Face Swap", "face_swap", "FACE_SWAP_CREDITS", "/api/face-swap", "data-face-swap"]) expect(body, url).not.toContain(marker);
    }
  });
});


test("anonymous creation page does not publish special history labels, prices or endpoints", async ({ page }) => {
  const scripts = new Set<string>();
  page.on("response", response => {
    if (response.url().includes("/_next/static/") && response.url().split("?")[0].endsWith(".js")) scripts.add(response.url());
  });
  const response = await page.goto("/create/", { waitUntil: "load" });
  expect(response?.status()).toBe(200);
  const html = await response!.text();
  const markers = ["face-swap", "Face Swap", "face_swap", "FACE_SWAP_CREDITS"];
  for (const marker of markers) expect(html).not.toContain(marker);
  expect(scripts.size).toBeGreaterThan(0);
  for (const url of scripts) {
    const body = await (await page.request.get(url)).text();
    for (const marker of markers) expect(body, url).not.toContain(marker);
  }
});

import { expect, test } from "@playwright/test";

test.use({ locale: "zh-CN", timezoneId: "Asia/Shanghai" });

test("the video page stays available while restricted content requests are rejected", async ({ page, request }) => {
  const pageResponse = await page.goto("/", { waitUntil: "domcontentloaded" });
  expect(pageResponse?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  for (const country of ["CN", "HK", "TW", "MO", "SG"]) {
    const restricted = await request.post("/api/free-video-limit", {
      headers: { "cf-ipcountry": country, "x-video-browser-languages": "en-US", "x-video-browser-timezone": "Europe/Berlin" },
      data: { prompt: "Adult nude video" },
    });
    expect(restricted.status()).toBe(400);
    expect(await restricted.json()).toMatchObject({ error: "prompt_adult_content_not_supported" });

    const image = await request.post("/api/free-image-limit", {
      headers: { "cf-ipcountry": country, "x-video-browser-languages": "en-US", "x-video-browser-timezone": "Europe/Berlin" },
      data: { prompt: "Adult nude image" },
    });
    expect(image.status()).toBe(400);
    expect(await image.json()).toMatchObject({ error: "prompt_nsfw_not_supported" });
  }

  const browserCases: Record<string, string>[] = [
    { "cf-ipcountry": "DE", "x-video-browser-languages": "zh-CN", "x-video-browser-timezone": "Europe/Berlin" },
    { "cf-ipcountry": "DE", "x-video-browser-languages": "en-US", "x-video-browser-timezone": "Asia/Shanghai" },
    { "cf-ipcountry": "DE" },
  ];
  for (const headers of browserCases) {
    const response = await request.post("/api/free-video-limit", { headers, data: { prompt: "Adult nude video" } });
    expect(response.status()).toBe(400);
    expect(await response.json()).toMatchObject({ error: "prompt_adult_content_not_supported" });

    const image = await request.post("/api/free-image-limit", { headers, data: { prompt: "Adult nude image" } });
    expect(image.status()).toBe(400);
    expect(await image.json()).toMatchObject({ error: "prompt_nsfw_not_supported" });
  }

  const minor = await request.post("/api/free-video-limit", {
    headers: { "cf-ipcountry": "DE" },
    data: { prompt: "underage porn video" },
  });
  expect(minor.status()).toBe(400);
  expect(await minor.json()).toMatchObject({ error: "prompt_sexualized_minor_not_supported" });
});

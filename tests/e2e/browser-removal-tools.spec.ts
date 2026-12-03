import path from "node:path";
import { expect, test } from "@playwright/test";

const fixture = (relativePath: string) =>
  path.join(process.cwd(), "public", "imgs", relativePath);

async function chooseFile(
  page: import("@playwright/test").Page,
  tool: "background-remover" | "watermark-remover",
  filePath: string,
) {
  await page.waitForLoadState("load");
  await expect(page.getByRole("button", { name: "Add images" })).toBeEnabled();
  await page.waitForTimeout(500);
  await page.getByTestId(`${tool}-file-input`).setInputFiles(filePath);
}

test("anonymous background removal completes locally without provider requests", async ({
  page,
}) => {
  test.setTimeout(180_000);
  const providerRequests: string[] = [];
  page.on("request", (request) => {
    const pathname = new URL(request.url()).pathname;
    if (
      pathname.includes("/api/background-remover/generate") ||
      pathname.includes("/api/generate-batch") ||
      pathname.includes("/api/upscayl/upload")
    ) {
      providerRequests.push(pathname);
    }
  });

  await page.goto("/background-remover/", { waitUntil: "domcontentloaded" });
  await chooseFile(
    page,
    "background-remover",
    fixture("background-remover-v2/product-before.webp"),
  );
  await expect(page.getByText("1 images selected")).toBeVisible();
  await page.getByRole("button", { name: "Remove backgrounds" }).click();

  await expect(page.getByText("Completed", { exact: true }).last()).toBeVisible({
    timeout: 150_000,
  });
  expect(providerRequests).toEqual([]);
  await expect(page.getByRole("button", { name: "Download PNG" })).toBeVisible();
});

test("watermark mask editor is usable without login", async ({ page }) => {
  test.setTimeout(180_000);
  const providerRequests: string[] = [];
  page.on("request", (request) => {
    const pathname = new URL(request.url()).pathname;
    if (
      pathname.includes("/api/watermark-remover/generate") ||
      pathname.includes("/api/generate-batch") ||
      pathname.includes("/api/upload-generation-images")
    ) {
      providerRequests.push(pathname);
    }
  });
  await page.goto("/watermark-remover/", { waitUntil: "domcontentloaded" });
  await chooseFile(
    page,
    "watermark-remover",
    fixture("watermark-remover/product.webp"),
  );
  await expect(page.getByText("1 images selected")).toBeVisible();
  await page.getByRole("button", { name: "Mark watermark" }).first().click();

  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  const paintSurface = dialog.locator("div.touch-none");
  const bounds = await paintSurface.boundingBox();
  expect(bounds).not.toBeNull();
  if (bounds) {
    await page.mouse.move(bounds.x + bounds.width * 0.35, bounds.y + bounds.height * 0.5);
    await page.mouse.down();
    await page.mouse.move(bounds.x + bounds.width * 0.65, bounds.y + bounds.height * 0.5, {
      steps: 8,
    });
    await page.mouse.up();
  }

  const saveMask = page.getByRole("button", { name: "Use this mask" });
  await expect(saveMask).toBeEnabled();
  await saveMask.click();
  await expect(dialog).toBeHidden();
  const removeButton = page.getByRole("button", { name: "Remove watermarks" });
  await expect(removeButton).toBeEnabled();
  await removeButton.click();
  await expect(page.getByText("Completed", { exact: true }).last()).toBeVisible({
    timeout: 150_000,
  });
  expect(providerRequests).toEqual([]);
});

test("anonymous local exhaustion asks for sign-in before cloud work", async ({
  page,
}) => {
  let diagnosticRequests = 0;
  const forbiddenCloudRequests: string[] = [];
  await page.route("**/workers/background-remover.js", (route) => route.abort());
  page.on("request", (request) => {
    const pathname = new URL(request.url()).pathname;
    if (pathname === "/api/browser-processing-log") diagnosticRequests += 1;
    if (
      pathname.includes("/api/background-remover/generate") ||
      pathname.includes("/api/generate-batch") ||
      pathname.includes("/api/upload-generation-images")
    ) {
      forbiddenCloudRequests.push(pathname);
    }
  });

  await page.goto("/background-remover/", { waitUntil: "domcontentloaded" });
  await chooseFile(
    page,
    "background-remover",
    fixture("background-remover-v2/product-before.webp"),
  );
  await page.getByRole("button", { name: "Remove backgrounds" }).click();

  await expect(page.getByRole("dialog")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/sign in/i).last()).toBeVisible();
  await expect.poll(() => diagnosticRequests).toBeGreaterThanOrEqual(3);
  expect(forbiddenCloudRequests).toEqual([]);
});

test("paid user goes directly to the existing provider route", async ({ page }) => {
  let workerRequests = 0;
  let providerRequests = 0;
  await page.route("**/api/auth/session", (route) =>
    route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        user: { name: "Paid Tester", email: "paid@example.test", image: null },
        expires: "2099-01-01T00:00:00.000Z",
      }),
    }),
  );
  await page.route("**/api/get-user-info", (route) =>
    route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        code: 0,
        data: {
          uuid: "paid-test-user",
          email: "paid@example.test",
          nickname: "Paid Tester",
          avatar_url: "",
          credits: { left_credits: 100, is_recharged: true },
        },
      }),
    }),
  );
  await page.route("**/api/upload-generation-images/", (route) =>
    route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({ image_urls: ["https://example.test/source.webp"] }),
    }),
  );
  await page.route("**/api/background-remover/generate/", (route) => {
    providerRequests += 1;
    return route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        success: true,
        status: "completed",
        generation_id: "paid-provider-generation",
        image: "https://example.test/result.png",
      }),
    });
  });
  page.on("request", (request) => {
    if (new URL(request.url()).pathname.includes("/workers/background-remover.js")) {
      workerRequests += 1;
    }
  });

  await page.goto("/background-remover/", { waitUntil: "domcontentloaded" });
  await chooseFile(
    page,
    "background-remover",
    fixture("background-remover-v2/product-before.webp"),
  );
  await page.getByRole("button", { name: "Remove backgrounds" }).click();
  await expect(page.getByText("Completed", { exact: true }).last()).toBeVisible();

  expect(providerRequests).toBe(1);
  expect(workerRequests).toBe(0);
});

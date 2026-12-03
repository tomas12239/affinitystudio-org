import { expect, test } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

// Raw text directly under these controls can be reparented by browser translation.
// Button itself wraps text; Slot/asChild links and native controls need explicit spans.
test("public native controls keep text inside stable elements", () => {
  const failures: string[] = [];
  function containsJsx(node: ts.Node): boolean {
    if (ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node) || ts.isJsxFragment(node)) return true;
    return Boolean(ts.forEachChild(node, containsJsx));
  }
  function scan(dir: string) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name.startsWith("._")) continue;
      const file = path.join(dir, entry.name);
      // Admin controls and third-party tweet/Markdown renderers have separate contracts.
      if (file.includes("(admin)") || file.includes("components/dashboard") || file.includes("components/magicui") || file.includes("components/markdown")) continue;
      if (entry.isDirectory()) { scan(file); continue; }
      if (!file.endsWith(".tsx")) continue;
      const source = ts.createSourceFile(file, fs.readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
      function visit(node: ts.Node) {
        if (ts.isJsxElement(node) && ["button", "a", "Link", "TabsTrigger"].includes(node.openingElement.tagName.getText(source))) {
          for (const child of node.children) {
            if ((ts.isJsxText(child) && child.text.trim()) || (ts.isJsxExpression(child) && child.expression && !containsJsx(child.expression))) {
              failures.push(`${file}:${source.getLineAndCharacterOfPosition(child.pos).line + 1} ${child.getText(source)}`);
            }
          }
        }
        ts.forEachChild(node, visit);
      }
      visit(source);
    }
  }
  scan("app");
  scan("components");
  expect(failures).toEqual([]);
});

for (const route of ["/tools/free-video-generator/"]) {
  test(`${route} free video retains shared translations after generation and browser translation`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async () => {} } });
      sessionStorage.setItem("seedimagine_anonymous_onboarding_v1_seen", "1");
      sessionStorage.setItem("seedimagine_new_user_gift_dismissed_session", "1");
      localStorage.setItem("nbp_pricing_modal_last_shown", String(Date.now()));
      localStorage.setItem("cookie-consent", JSON.stringify({ necessary: true, analytics: false, marketing: false }));
    });
    await page.addLocatorHandler(page.getByRole("dialog").filter({ hasText: "Enterprise members" }), async dialog => {
      await dialog.getByRole("button", { name: "Close", exact: true }).click();
    });
    await page.route("**/api/auth/session", r => r.fulfill({ json: {} }));
    await page.route("**/api/huggingface/oauth/status**", r => r.fulfill({ json: { connected: true, configured: true, username: "QA" } }));
    await page.route("**/api/free-video-limit", r => r.fulfill({ json: { success: true } }));
    await page.route("**/api/huggingface/free-video/generate", r => r.fulfill({ json: { success: true, videoUrl: "/qa-translation-video.mp4", modelId: "ltx-turbo" } }));
    await page.route("**/qa-translation-video.mp4", r => r.fulfill({ contentType: "video/mp4", body: "" }));
    await page.route("**/api/shares", r => r.fulfill({ json: { success: true, data: { shareUrl: "https://www.phototea.art/s/qa-translation" } } }));
    await page.goto(route, { waitUntil: "domcontentloaded" });
    await expect(page.locator("#free-video-hf-connection")).toContainText("HF connected", { timeout: 30_000 });
    await page.getByPlaceholder("Describe the short video you want to generate...").fill("Clouds above a mountain");
    await page.getByRole("button", { name: "Generate Video", exact: true }).click();
    const share = page.getByRole("button", { name: /^Share/ }).first();
    await expect(share).toBeVisible();
    await expect(page.locator("body")).not.toContainText("share_creation.");
    await share.click();
    const dialog = page.getByRole("dialog").filter({ has: page.getByTestId("share-reward-card") });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText("Ready to share");
    await expect(dialog).not.toContainText("share_creation.");
    expect(await page.evaluate(() => ["INPUT", "TEXTAREA"].includes(document.activeElement?.tagName || ""))).toBe(false);
    await dialog.locator("span").evaluateAll(nodes => {
      for (const node of nodes) {
        if (node.childNodes.length !== 1 || node.firstChild?.nodeType !== Node.TEXT_NODE) continue;
        const font = document.createElement("font");
        const span = document.createElement("span");
        span.textContent = node.textContent;
        font.append(span);
        node.replaceChildren(font);
      }
    });
    const copy = dialog.getByRole("button", { name: "Copy share link" });
    await copy.scrollIntoViewIfNeeded();
    const bounds = await copy.boundingBox();
    expect(bounds).not.toBeNull();
    expect(bounds!.x).toBeGreaterThanOrEqual(0);
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(page.viewportSize()!.width);
    expect(await copy.evaluate(el => { const r = el.getBoundingClientRect(); return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); })).toBe(true);
    await copy.click();
    await expect(copy).toContainText("Copied");
    await page.keyboard.press("Escape");
    await expect(dialog).not.toBeVisible();
    await page.getByRole("button", { name: "Try Again", exact: true }).click();
    await expect(share).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    expect(errors).toEqual([]);
  });
}

test("literal translation references have an English message", () => {
  function files(dir: string, suffix: string): string[] {
    return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
      if (entry.name.startsWith("._")) return [];
      const file = path.join(dir, entry.name);
      return entry.isDirectory() ? files(file, suffix) : file.endsWith(suffix) ? [file] : [];
    });
  }
  const keys = new Set<string>();
  function flatten(value: Record<string, unknown>, prefix = "") {
    for (const [key, item] of Object.entries(value)) {
      const full = prefix ? `${prefix}.${key}` : key;
      keys.add(full);
      if (item && typeof item === "object") flatten(item as Record<string, unknown>, full);
    }
  }
  for (const file of files("i18n", "en.json")) flatten(JSON.parse(fs.readFileSync(file, "utf8")));
  const missing: string[] = [];
  for (const file of [...files("app", ".tsx"), ...files("components", ".tsx")]) {
    const source = ts.createSourceFile(file, fs.readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const bindings = new Map<string, Set<string>>();
    const calls: ts.CallExpression[] = [];
    function visit(node: ts.Node) {
      if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
        const init = ts.isAwaitExpression(node.initializer) ? node.initializer.expression : node.initializer;
        if (ts.isCallExpression(init) && ["useTranslations", "getTranslations"].includes(init.expression.getText(source))) {
          const namespace = init.arguments[0];
          if (!namespace || ts.isStringLiteral(namespace)) {
            const namespaces = bindings.get(node.name.text) || new Set<string>();
            namespaces.add(namespace ? namespace.text : "");
            bindings.set(node.name.text, namespaces);
          }
        }
      }
      if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.arguments[0] && ts.isStringLiteral(node.arguments[0])) calls.push(node);
      ts.forEachChild(node, visit);
    }
    visit(source);
    for (const call of calls) {
      const namespaces = bindings.get(call.expression.getText(source));
      // Ambiguous reused bindings and dynamic keys need runtime coverage.
      if (!namespaces || namespaces.size !== 1) continue;
      const namespace = [...namespaces][0];
      const key = `${namespace ? `${namespace}.` : ""}${(call.arguments[0] as ts.StringLiteral).text}`;
      if (!keys.has(key)) missing.push(`${file}: ${key}`);
    }
  }
  expect(missing).toEqual([]);
});

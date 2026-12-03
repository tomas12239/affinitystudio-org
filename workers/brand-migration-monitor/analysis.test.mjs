import test from "node:test";
import assert from "node:assert/strict";
import {
  buildFeishuPayloads, detectInventoryRenames, detectMigration, mergeSourceInventories,
  parseHomepage, parseNavtools, parseToolify,
} from "./analysis.mjs";

test("parses NavTools brands and official domains", () => {
  const html = `<table><tr><td><a href="/tool/demo"><span>Demo AI</span></a></td><td><a href="https://demo.ai/?utm_source=navtools" aria-label="Open Demo AI website">go</a></td></tr></table>`;
  const items = parseNavtools(html, "https://navtools.ai/best-ai-tools");
  assert.equal(items.length, 1);
  assert.equal(items[0].name, "Demo AI");
  assert.equal(items[0].domain, "demo.ai");
  assert.equal(items[0].url, "https://demo.ai/");
});

test("parses Toolify markdown rows", () => {
  const text = `4\nMagnific\n90.0M\n-7.1M\n-7.29%\nAI creative suite.\n5\nPixelcut\n10.5M\n+1.0M\n+9.0%\nProduct photos.`;
  const items = parseToolify(text, "https://www.toolify.ai/category");
  assert.deepEqual(items.map((item) => item.name), ["Magnific", "Pixelcut"]);
  assert.equal(items[0].traffic, "90.0M");
});

test("deduplicates Toolify name against a NavTools official domain", () => {
  const merged = mergeSourceInventories([
    [{ name: "Pixelcut", url: "https://pixelcut.ai/", domain: "pixelcut.ai", source: "nav", sources: ["nav"] }],
    [{ name: "Pixelcut AI", url: "", domain: "", source: "toolify", sources: ["toolify"] }],
  ]);
  assert.equal(merged.length, 1);
  assert.deepEqual(merged[0].sources.sort(), ["nav", "toolify"]);
});

test("detects a cross-domain redirect and explicit rename claim", () => {
  const snapshot = parseHomepage(`<html><head><title>Newly</title><meta property="og:site_name" content="Newly"></head><body>Oldly is now Newly, with the same team.</body></html>`, { requestedUrl: "https://oldly.ai", finalUrl: "https://newly.ai/home", observedAt: 10 });
  const events = detectMigration(null, snapshot, { name: "Oldly", url: "https://oldly.ai" });
  assert.ok(events.some((event) => event.type === "页面明确宣布改名" && event.oldValue === "Oldly"));
  assert.equal(events.length, 1, "the same migration should not be repeated as redirect and rename rows");
});

test("detects a cross-domain redirect without an explicit announcement", () => {
  const snapshot = parseHomepage(`<html><head><title>Newly</title></head><body>Welcome.</body></html>`, { requestedUrl: "https://oldly.ai", finalUrl: "https://different.com/home", observedAt: 10 });
  const events = detectMigration(null, snapshot, { name: "Oldly", url: "https://oldly.ai" });
  assert.ok(events.some((event) => event.type === "跨域跳转"));
});

test("ignores unrelated social-network rename text in a footer", () => {
  const snapshot = parseHomepage(`<html><head><meta property="og:site_name" content="ColorMagic"></head><body><footer>X (formerly Twitter)</footer></body></html>`, { requestedUrl: "https://colormagic.app", finalUrl: "https://colormagic.app", observedAt: 10 });
  const events = detectMigration(null, snapshot, { name: "ColorMagic", url: "https://colormagic.app" });
  assert.equal(events.length, 0);
});

test("detects directory rename on the same official domain", () => {
  const events = detectInventoryRenames([{ name: "Old Name", domain: "same.ai" }], [{ name: "New Name", domain: "same.ai", url: "https://same.ai" }], 10);
  assert.equal(events.length, 1);
});

test("always builds a Feishu heartbeat when no events exist", () => {
  const payloads = buildFeishuPayloads([], { generatedAt: new Date("2026-08-29T00:00:00Z"), sourceCount: 5, rawCount: 100, inventoryCount: 80, resolvedCount: 60, snapshotCount: 35, scanned: 35, failed: 0 });
  const text = JSON.stringify(payloads);
  assert.equal(payloads.length, 1);
  assert.match(text, /机器人运行正常/);
  assert.match(text, /去重后 80/);
});

import test from "node:test";
import assert from "node:assert/strict";
import { buildFeishuPayloads, extractTargetLinks, isAiRelated, mergeDiscoveries, parseIndex } from "./analysis.mjs";

test("parses only newsroom article links", () => {
  const source = { name: "ABNewswire", indexUrl: "https://www.abnewswire.com/pressreleases/", articlePattern: /abnewswire\.com\/pressreleases\/.+_\d+\.html$/i };
  const html = '<a href="/pressreleases/new-ai-video-tool_123.html">New AI Video Tool</a><a href="/pricing">Pricing</a>';
  const parsed = parseIndex(html, source);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].url, "https://www.abnewswire.com/pressreleases/new-ai-video-tool_123.html");
  assert.equal(parsed[0].title, "New AI Video Tool");
  assert.equal(parsed[0].source, "ABNewswire");
});

test("requires a meaningful AI signal instead of a navigation mention", () => {
  assert.equal(isAiRelated({ title: "Restaurant opens", description: "Local news", text: "Navigation: AI press release generator" }), false);
  assert.equal(isAiRelated({ title: "Docsie launches AI content comparison", description: "AI-powered document analysis", text: "" }), true);
});

test("extracts the promoted external website and ignores the publisher", () => {
  const article = { url: "https://www.abnewswire.com/pressreleases/tool_1.html", html: '<p>For more information, visit <a href="https://example-ai.com/product?utm_source=pr">Example AI website</a>.</p><a href="https://www.abnewswire.com/contact">Contact</a>' };
  const links = extractTargetLinks(article);
  assert.equal(links[0].domain, "example-ai.com");
  assert.equal(links[0].url, "https://example-ai.com/product");
});

test("deduplicates syndication while retaining source articles", () => {
  const merged = mergeDiscoveries([
    { domain: "tool.ai", url: "https://tool.ai", name: "Tool", article: { url: "https://one.test/a", source: "One" } },
    { domain: "tool.ai", url: "https://tool.ai", name: "Tool", article: { url: "https://two.test/b", source: "Two" } },
  ]);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].articles.length, 2);
});

test("builds a heartbeat when no AI site is new", () => {
  const payloads = buildFeishuPayloads([], { articleCount: 100, sourceCount: 3, generatedAt: new Date("2026-08-31T00:00:00Z") });
  assert.equal(payloads.length, 1);
  assert.match(payloads[0].card.elements[0].text.content, /机器人运行正常/);
});

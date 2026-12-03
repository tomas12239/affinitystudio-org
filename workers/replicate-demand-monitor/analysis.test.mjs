import assert from "node:assert/strict";
import test from "node:test";
import {
  buildFeishuPayloads,
  buildOpportunity,
  calculateGrowth,
  classifyModel,
  isBreakout,
  parseModelPage,
  parseSitemap,
  selectDigestOpportunities,
} from "./analysis.mjs";
import { scanBatch, sendDailyReport, sendToFeishu } from "./worker.mjs";

const sitemapFixture = `<?xml version="1.0"?><urlset>
  <url><loc>https://replicate.com/prunaai/p-image-edit</loc><lastmod>2026-08-06</lastmod></url>
  <url><loc>https://replicate.com/demo/video-maker</loc><lastmod>2026-08-07</lastmod></url>
  <url><loc>https://replicate.com/about</loc></url>
</urlset>`;

function modelHtml({ count = 100, description = "A fast product image editing model", official = true } = {}) {
  return `<html><head>
    <meta content="${description}" name="description">
    <meta name="replicate:run_count" content="${count}">
    <meta name="replicate:is_official" content="${official}">
    <meta name="replicate:latest_version_created_at" content="2026-08-01T00:00:00Z">
  </head></html>`;
}

class MemoryKv {
  constructor() { this.values = new Map(); }
  async get(key, type) {
    const value = this.values.get(key);
    return type === "json" && value ? JSON.parse(value) : value ?? null;
  }
  async put(key, value) { this.values.set(key, value); }
}

test("parses Replicate sitemap and ignores non-model URLs", () => {
  assert.deepEqual(parseSitemap(sitemapFixture), [
    { url: "https://replicate.com/prunaai/p-image-edit", lastmod: "2026-08-06" },
    { url: "https://replicate.com/demo/video-maker", lastmod: "2026-08-07" },
  ]);
});

test("parses run count and model metadata regardless of meta attribute order", () => {
  const model = parseModelPage(modelHtml({ count: 38_056_258 }), "https://replicate.com/prunaai/p-image-edit");
  assert.equal(model.slug, "prunaai/p-image-edit");
  assert.equal(model.runCount, 38_056_258);
  assert.equal(model.official, true);
  assert.match(model.description, /product image/);
});

test("detects a small breakout using absolute and relative growth", () => {
  const now = Date.parse("2026-08-07T00:00:00Z");
  const growth = calculateGrowth({ runCount: 200, seenAt: now - 24 * 3_600_000, rate24h: 20, streak: 1 }, { runCount: 320 }, now);
  assert.equal(growth.delta24h, 120);
  assert.equal(growth.relativeGrowth, 0.6);
  assert.equal(growth.acceleration, 6);
  assert.equal(isBreakout({ runCount: 320 }, growth), true);
});

test("does not call +100 on a mature model a breakout", () => {
  const now = Date.parse("2026-08-07T00:00:00Z");
  const growth = calculateGrowth({ runCount: 38_000_000, seenAt: now - 24 * 3_600_000, rate24h: 1_000 }, { runCount: 38_000_100 }, now);
  assert.equal(isBreakout({ runCount: 38_000_100 }, growth), false);
});

test("maps model capability into commercial demand and bilingual keywords", () => {
  const model = { slug: "demo/product-image-edit", name: "product-image-edit", url: "https://replicate.com/demo/product-image-edit", runCount: 1_500, description: "Edit ecommerce product and fashion images" };
  assert.equal(classifyModel(model).name, "电商图片");
  const item = buildOpportunity(model, { delta24h: 600, relativeGrowth: 0.5, acceleration: 3 }, Date.now());
  const serialized = JSON.stringify(buildFeishuPayloads([item]));
  assert.match(serialized, /AI product photo generator/);
  assert.match(serialized, /AI 商品图生成器/);
  assert.match(serialized, /怎么上站/);
  assert.match(serialized, /累计/);
});

test("classifies ecommerce video as video instead of product image", () => {
  const category = classifyModel({ slug: "demo/product-video", description: "Generate ecommerce product videos from an image" });
  assert.equal(category.name, "视频生成");
});

test("selects a ranked fifty-model digest and produces six readable cards", () => {
  const items = Array.from({ length: 70 }, (_, index) => buildOpportunity({
    slug: `demo/${index % 3 === 0 ? "video" : "image-edit"}-${index}`,
    name: `model-${index}`,
    url: `https://replicate.com/demo/model-${index}`,
    runCount: 1_000 + index,
    description: index % 3 === 0 ? "image to video" : "image edit",
    latestVersionAt: "2026-08-01T00:00:00Z",
  }, { elapsedHours: 12, rawDelta: 100 + index, delta24h: 500 + index, relativeGrowth: 0.1 + index / 1000, acceleration: 3 }, Date.now()));
  const selected = selectDigestOpportunities(items, { maxItems: 50 });
  const payloads = buildFeishuPayloads(selected, { sampledCount: 6098, totalBreakouts: items.length, totalRising: 800 });
  assert.equal(selected.length, 50);
  assert.equal(payloads.length, 6);
  assert.ok(selected[0].growth.delta24h > selected[1].growth.delta24h);
  assert.match(JSON.stringify(payloads), /最终精选/);
  assert.match(JSON.stringify(payloads), /真实变化/);
  assert.doesNotMatch(JSON.stringify(payloads), /model-0/);
});

test("daily digest uses positive-growth models to fill slots beyond strict breakouts", async () => {
  const kv = new MemoryKv();
  const detectedAt = Date.parse("2026-08-08T00:00:00Z");
  const rising = {
    slug: "demo/rising-image-tool",
    name: "rising-image-tool",
    url: "https://replicate.com/demo/rising-image-tool",
    runCount: 50_000,
    description: "AI image editing tool",
    detectedAt,
    growth: { elapsedHours: 12, rawDelta: 40, delta24h: 80, relativeGrowth: 0.001, acceleration: 1.2 },
  };
  await kv.put("replicate-demand-monitor-state-v1", JSON.stringify({
    inventory: [], inventoryUpdatedAt: detectedAt, cursor: 0, models: {}, opportunities: {}, growths: { [rising.slug]: rising }, lastReportedAt: 0,
  }));
  const report = await sendDailyReport({ MONITOR_STATE: kv }, { now: new Date("2026-08-08T01:00:00Z"), push: false });
  assert.equal(report.opportunityCount, 0);
  assert.equal(report.risingCount, 1);
  assert.equal(report.selectedCount, 1);
});

test("first scan creates a baseline and second scan detects a breakout", async () => {
  const kv = new MemoryKv();
  let count = 200;
  const fetchMock = async (url) => {
    if (String(url).includes("sitemap-models")) return new Response(sitemapFixture, { status: 200 });
    return new Response(modelHtml({ count: count += 10, description: "product image editing" }), { status: 200 });
  };
  const env = { MONITOR_STATE: kv };
  const first = await scanBatch(env, { fetchImpl: fetchMock, now: new Date("2026-08-06T00:00:00Z"), batchSize: 2 });
  assert.equal(first.baselined, 2);
  count = 500;
  const second = await scanBatch(env, { fetchImpl: fetchMock, now: new Date("2026-08-07T00:00:00Z"), batchSize: 2 });
  assert.equal(second.breakoutCount, 2);
  const report = await sendDailyReport(env, { fetchImpl: async () => new Response(JSON.stringify({ code: 0 }), { status: 200 }), now: new Date("2026-08-07T22:02:00Z"), push: false });
  assert.equal(report.opportunityCount, 2);
});

test("sends Feishu payload and fails on webhook rejection", async () => {
  let sentBody;
  await sendToFeishu("https://example.test/hook", { hello: "world" }, async (_url, init) => {
    sentBody = JSON.parse(init.body);
    return new Response(JSON.stringify({ code: 0 }), { status: 200 });
  });
  assert.deepEqual(sentBody, { hello: "world" });
  await assert.rejects(() => sendToFeishu("https://example.test/hook", {}, async () => new Response(JSON.stringify({ code: 1 }), { status: 200 })), /rejected/);
});

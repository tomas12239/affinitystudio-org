import test from "node:test";
import assert from "node:assert/strict";
import { buildFeishuPayloads, classifyRisk, compactActor, explainActor, scoreActor, selectOpportunities } from "./analysis.mjs";

function actor(overrides = {}) {
  return compactActor({
    id: "a1", title: "Amazon Review Analyzer", name: "amazon-review-analyzer", username: "maker",
    description: "Analyze Amazon product reviews and sentiment for ecommerce research.", categories: ["ECOMMERCE"],
    url: "https://apify.com/maker/amazon-review-analyzer",
    stats: { totalRuns: 1000, totalUsers: 100, totalUsers7Days: 20, totalUsers30Days: 30, totalUsers90Days: 50, bookmarkCount: 25, publicActorRunStats30Days: { SUCCEEDED: 800 } },
    currentPricingInfo: { pricingModel: "PAY_PER_EVENT", pricePerUnitUsd: 0.01, unitName: "result" },
    ...overrides,
  }, Date.UTC(2026, 7, 14));
}

test("translates an Actor into a clear consumer job", () => {
  const result = explainActor(actor());
  assert.equal(result.job, "评论分析");
  assert.match(result.what, /Amazon/);
  assert.match(result.keywordZh, /评论分析器/);
});

test("turns platform scrapers into downstream user jobs instead of generic scraper labels", () => {
  const comments = explainActor(actor({ title: "YouTube Comments Scraper", name: "youtube-comments-scraper", description: "Extract public YouTube comments." }));
  const profile = explainActor(actor({ title: "Instagram Profile Scraper", name: "instagram-profile-scraper", description: "Extract profile metrics." }));
  assert.equal(comments.job, "整理公开评论并进一步总结用户反馈");
  assert.equal(profile.job, "分析账号资料和内容表现");
});

test("excludes download and bypass demand", () => {
  assert.equal(classifyRisk(actor({ title: "TikTok Video Downloader Without Watermark" })), "exclude");
  assert.equal(classifyRisk(actor({ title: "Captcha Bypass API" })), "exclude");
});

test("scores measured growth and rejects a stagnant weak actor", () => {
  const current = actor();
  const previous = { ...current, totalRuns: 900, totalUsers: 95 };
  const signal = scoreActor(current, previous);
  assert.equal(signal.deltaRuns, 100);
  assert.equal(signal.deltaUsers, 5);
  const weak = actor({ id: "weak", title: "Generic data helper", description: "small helper", stats: { totalRuns: 2, totalUsers: 1, totalUsers7Days: 0, totalUsers30Days: 1 } });
  assert.equal(scoreActor(weak, weak), null);
});

test("deduplicates actors that represent the same platform job", () => {
  const first = actor({ id: "one" });
  const second = actor({ id: "two", title: "Amazon Comment Sentiment Analyzer" });
  const selected = selectOpportunities([first, second], {}, { baseline: true, maxItems: 30 });
  assert.equal(selected.length, 1);
});

test("Feishu cards explain the product, signal, site and bilingual keyword", () => {
  const current = actor();
  const selected = selectOpportunities([current], {}, { baseline: true });
  const payloads = buildFeishuPayloads(selected, { baseline: true, inventoryCount: 59594, generatedAt: new Date("2026-08-14T00:00:00Z") });
  const serialized = JSON.stringify(payloads);
  assert.match(serialized, /它做什么/);
  assert.match(serialized, /你能做什么/);
  assert.match(serialized, /可验证关键词/);
  assert.match(serialized, /评论分析器/);
});

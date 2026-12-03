import test from "node:test";
import assert from "node:assert/strict";
import { buildPayloads, normalizeShow, normalizeTrust, selectOpportunities } from "./analysis.mjs";

test("normalizes public verified metrics", () => {
  const trust = normalizeTrust({ slug: "x", name: "VideoMaker", website: "https://videomaker.example", revenue: { mrr: 500, last30Days: 800, total: 2000 }, googleSearchImpressionsLast30Days: 1200, paymentProvider: "stripe" });
  const show = normalizeShow({ slug: "y", name: "SEO Tool", websiteUrl: "https://seotool.example", currentMrrCents: 249000, isVerified: true });
  assert.equal(trust.mrr, 500); assert.equal(show.mrr, 2490); assert.equal(trust.searchImpressions, 1200);
});

test("prioritizes revenue growth and excludes mobile-only products", () => {
  const items = [
    { id: "a", name: "AI Video", website: "https://a.example", verified: true, isMobileApp: false, mrr: 700, revenue30d: 800, growth: 15, searchImpressions: 2000, description: "video generator" },
    { id: "b", name: "Mobile", website: "https://apps.apple.com/x", verified: true, isMobileApp: true, mrr: 9000, revenue30d: 9000 },
  ];
  const selected = selectOpportunities(items, { a: { mrr: 400 } });
  assert.equal(selected.length, 1); assert.equal(selected[0].mrrDelta, 300); assert.equal(selected[0].domainType, "需求词/半需求词域名");
});

test("always emits a healthy heartbeat", () => { assert.match(buildPayloads([], { scanned: 20 })[0].card.elements[0].content, /机器人运行正常/); });

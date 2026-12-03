import test from "node:test";
import assert from "node:assert/strict";
import {
  buildFeishuPayloads,
  buildPageIdeas,
  mergeSignals,
  parseGoogleSuggest,
  parseGoogleTrendsRss,
  parseTikTokHashtagItems,
  selectOpportunities,
} from "./analysis.mjs";

test("turns a TikTok filter hashtag into remover and online page ideas", () => {
  const body = { data: { list: [{ hashtag_name: "MatchaFilter", rank: 3, video_views: 12000000 }] } };
  const items = parseTikTokHashtagItems(body, { country: "US", period: 7 });
  assert.equal(items[0].topic, "matcha filter");
  const ideas = buildPageIdeas(items[0].topic);
  assert.ok(ideas.some((item) => item.query === "matcha filter online"));
  assert.ok(ideas.some((item) => item.query === "remove matcha filter"));
});

test("parses Google suggest and keeps AI/TikTok filter intent", () => {
  const parsed = parseGoogleSuggest(["ai ghost face", ["ai ghost face filter", "ai ghost face filter online", "ghost face paint"]], "ai ghost face");
  assert.equal(parsed.length, 3);
  assert.equal(parsed[0].topic, "ai ghost face filter");
});

test("merges multiple sources and builds Feishu payload", () => {
  const signals = [
    { topic: "remove matcha filter", source: "Google Suggest", rank: 1, trendScore: 30 },
    { topic: "remove matcha filter", source: "TikTok Creative Center", rank: 4, trendScore: 40, views: 5000000 },
  ];
  const rows = mergeSignals(signals, {}, { nowMs: 1 });
  assert.equal(rows[0].sourceCount, 2);
  assert.equal(rows[0].pageIdeas[0].slug, "/remove-matcha-filter");
  const payload = buildFeishuPayloads(rows, { generatedAt: new Date("2026-09-06T01:00:00Z") })[0];
  assert.match(payload.card.elements[2].text.content, /remove matcha filter/);
});

test("does not push generic filter remover seeds as opportunities", () => {
  const rows = mergeSignals([
    { topic: "ai filter remover", source: "Google Suggest", rank: 1, trendScore: 50 },
    { topic: "matcha filter", source: "Google Suggest", rank: 2, trendScore: 30 },
  ], {}, { nowMs: 1 });
  const selected = selectOpportunities(rows, { limit: 10 });
  assert.ok(selected.some((item) => item.topic === "matcha filter"));
  assert.ok(!selected.some((item) => item.topic === "ai filter remover"));
});

test("parses Google Trends RSS items", () => {
  const xml = `<rss><channel><item><title><![CDATA[AI Ghost Face Filter]]></title><ht:approx_traffic>20K+</ht:approx_traffic></item></channel></rss>`;
  const parsed = parseGoogleTrendsRss(xml);
  assert.equal(parsed[0].topic, "ai ghost face filter");
  assert.equal(parsed[0].approxTraffic, "20K+");
});

import test from "node:test";
import assert from "node:assert/strict";
import { aggregateApple, aggregateChrome, buildFeishuPayloads, parseChromeSearch } from "./analysis.mjs";

test("detects an App Store rank climb", () => {
  const listing = { id: "1", name: "AI Photo Editor", genres: ["Photo & Video"], description: "Edit photos", country: "us", feed: "top-free", rank: 8, ratingCount: 1200 };
  const selected = aggregateApple([listing], { "us:top-free:1": { rank: 30, ratingCount: 1100 } });
  assert.equal(selected[0].rankClimb, 22);
  assert.equal(selected[0].ratingDelta, 100);
});

test("parses Chrome Web Store public metadata", () => {
  const metadata = Buffer.from(JSON.stringify([["abcdefghijklmnopabcdefghijklmnop", true, null, true, [1700000000, 25000000]]])).toString("base64");
  const html = `<div class="Cb7Kte" data-item-id="abcdefghijklmnopabcdefghijklmnop"><a href="./detail/ai-tool/abcdefghijklmnopabcdefghijklmnop" jslog="147884; metadata:${metadata}; track:click"></a><h2 class="CiI2if">AI Tool</h2><span aria-label="Average rating 4.8 out of 5 stars."></span><p class="g3IrHd">Generate images</p></div>`;
  const parsed = parseChromeSearch(html, "image");
  assert.equal(parsed[0].users, 25000);
  assert.equal(parsed[0].rating, 4.8);
});

test("detects Chrome public-user growth and heartbeat", () => {
  const item = { id: "x", name: "AI Video", description: "video generator", keywords: ["video"], users: 12000 };
  assert.equal(aggregateChrome([item], { x: { users: 10000 } })[0].userDelta, 2000);
  assert.match(buildFeishuPayloads([], [], { baseline: false })[0].card.elements[0].content, /机器人运行正常/);
});

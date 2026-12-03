import test from "node:test";
import assert from "node:assert/strict";
import { buildFeishuPayloads, normalizeCivitai, normalizeComfy, selectCivitai, selectComfy } from "./analysis.mjs";

const now = Date.parse("2026-08-30T00:00:00Z");

test("selects a Civitai LoRA whose downloads and likes grew", () => {
  const current = normalizeCivitai({ id: 1, name: "Product Light", type: "LORA", tags: ["product photography"], stats: { downloadCount: 1200, thumbsUpCount: 40 }, modelVersions: [{ publishedAt: "2026-08-01T00:00:00Z" }] }, now, ["下载日榜"]);
  const selected = selectCivitai([current], { 1: { downloads: 1000, likes: 30, comments: 0, tips: 0 } }, { nowMs: now });
  assert.equal(selected.length, 1);
  assert.deepEqual(selected[0].delta, { downloads: 200, likes: 10, comments: 0, tips: 0 });
});

test("selects a Comfy node whose installs and stars grew", () => {
  const current = normalizeComfy({ id: "video-node", name: "Video Node", description: "Generate product videos", downloads: 530, github_stars: 18, created_at: "2026-08-01T00:00:00Z" }, now);
  const selected = selectComfy([current], { "video-node": { downloads: 500, stars: 15 } }, { nowMs: now });
  assert.equal(selected.length, 1);
  assert.deepEqual(selected[0].delta, { downloads: 30, stars: 3 });
});

test("sends a heartbeat when both sources have no signals", () => {
  const payloads = buildFeishuPayloads([], [], { baseline: false, generatedAt: new Date(now), civitaiCount: 20, comfyCount: 30 });
  assert.equal(payloads.length, 1);
  assert.match(payloads[0].card.elements[0].content, /机器人运行正常/);
});

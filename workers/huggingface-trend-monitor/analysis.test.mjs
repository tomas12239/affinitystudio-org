import test from "node:test";
import assert from "node:assert/strict";
import { buildFeishuPayloads, normalizeModel, selectModelCandidates } from "./analysis.mjs";

test("selects a visual model whose downloads and linked Spaces grew", () => {
  const now = Date.parse("2026-08-30T00:00:00Z");
  const model = normalizeModel({ id: "acme/video-model", pipeline_tag: "image-to-video", downloads: 1800, likes: 25, spaces: ["a/x", "b/y", "c/z"], createdAt: "2026-08-01T00:00:00Z" }, now);
  const selected = selectModelCandidates([model], { "acme/video-model": { downloads: 1000, likes: 20, linkedSpaces: 1 } }, { baseline: false, nowMs: now });
  assert.equal(selected.length, 1);
  assert.deepEqual(selected[0].delta, { downloads: 800, likes: 5, linkedSpaces: 2, downloadRate: 0.8 });
});

test("does not flood the report with an unchanged old model", () => {
  const now = Date.parse("2026-08-30T00:00:00Z");
  const model = normalizeModel({ id: "acme/old", pipeline_tag: "text-generation", downloads: 1000, likes: 10, createdAt: "2024-01-01T00:00:00Z" }, now);
  const selected = selectModelCandidates([model], { "acme/old": { downloads: 1000, likes: 10, linkedSpaces: 0 } }, { baseline: false, nowMs: now });
  assert.equal(selected.length, 0);
});

test("emits a healthy no-signal Feishu card", () => {
  const payloads = buildFeishuPayloads([], [], { baseline: false, generatedAt: new Date("2026-08-30T00:00:00Z"), modelCount: 10, spaceCount: 5 });
  assert.equal(payloads.length, 1);
  assert.match(payloads[0].card.header.title.content, /今日无强信号/);
  assert.match(payloads[0].card.elements.at(-1).content, /机器人运行正常/);
});

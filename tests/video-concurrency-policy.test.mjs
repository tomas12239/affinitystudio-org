import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";

const root = process.cwd();
const source = (file) => readFileSync(path.join(root, file), "utf8");

test("video entry points limit eight recent in-flight tasks", () => {
  const tasks = source("models/video-task.ts");
  const standard = source("app/api/generate-video/route.ts");
  const seedFast = source("app/api/agnes-video/generate/route.ts");

  assert.match(tasks, /getUserRecentProcessingVideoTasksCount\([\s\S]*?\.in\("status", \[VideoTaskStatus\.Processing, VideoTaskStatus\.Moderating\]\)\s*\.gte\("created_at", since\)/);
  for (const route of [standard, seedFast]) {
    assert.match(route, /VIDEO_CONCURRENCY_WINDOW_MINUTES = 15/);
    assert.match(route, /getUserRecentProcessingVideoTasksCount\([\s\S]*?VIDEO_CONCURRENCY_WINDOW_MINUTES[\s\S]*?\) >= 8/);
    assert.match(route, /error: "video_concurrency_limit"/);
  }
});

test("the limit explains the 15-minute window and links to video history", () => {
  const videoForm = source("components/blocks/upload-section-video/index.tsx");
  const messages = JSON.parse(source("i18n/messages/en.json"));
  const apiErrors = messages.upload.api_errors;

  assert.match(apiErrors.video_concurrency_limit, /eight videos.*15 minutes/i);
  assert.equal(apiErrors.video_concurrency_limit_action, "View my videos");
  assert.match(videoForm, /created\.error === "video_concurrency_limit"/);
  assert.match(videoForm, /router\.push\(`\/\$\{locale\}\/my-videos`\)/);
});

import assert from "node:assert/strict";
import test from "node:test";
import ts from "typescript";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import * as safety from "../lib/generation-content-safety.ts";

function routeHarness() {
  let consumed = 0;
  const exports = {};
  const modules = {
    "next/server": { NextResponse: Response },
    "@/lib/free-image-review-session": {ensureFreeReviewSession:()=>{}},
    "@/lib/generation-content-safety": safety,
    "@/lib/free-tool-daily-limit": {
      consumeFreeImageDailyLimit: async () => {
        consumed++;
        return { allowed: true, limit: 5, remaining: 4 };
      },
    },
  };
  vm.runInNewContext(ts.transpileModule(readFileSync(new URL("../app/api/free-image-limit/route.ts", import.meta.url), "utf8"),
    { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText,
  { exports, require: name => modules[name], console });
  return {
    consumed: () => consumed,
    post: (prompt, country, signals = { languages: "en-CA", timezone: "Europe/Berlin" }) => exports.POST(new Request("https://example.test/api/free-image-limit", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(country ? { "cf-ipcountry": country } : {}),
        ...(signals?.languages ? { "x-video-browser-languages": signals.languages } : {}),
        ...(signals?.timezone ? { "x-video-browser-timezone": signals.timezone } : {}) },
      body: JSON.stringify({ prompt, country_code: "DE" }),
    })),
  };
}

test("restricted IP, language, timezone, and missing signals block adult images before quota", async () => {
  const h = routeHarness();
  for (const [country, signals] of [
    ["CN", { languages: "en-CA", timezone: "Europe/Berlin" }],
    ["HK", { languages: "en-CA", timezone: "Europe/Berlin" }],
    ["TW", { languages: "en-CA", timezone: "Europe/Berlin" }],
    ["MO", { languages: "en-CA", timezone: "Europe/Berlin" }],
    ["SG", { languages: "en-CA", timezone: "Europe/Berlin" }],
    ["DE", { languages: "zh-CN", timezone: "Europe/Berlin" }],
    ["DE", { languages: "en-US", timezone: "Asia/Shanghai" }],
    ["DE", null],
  ]) {
    const response = await h.post("Adult nude image", country, signals);
    assert.equal(response.status, 400, country);
    assert.equal((await response.json()).error, "prompt_nsfw_not_supported");
  }
  assert.equal(h.consumed(), 0);
});

test("allowed adult images and ordinary images remain available; sexualized minors are blocked worldwide", async () => {
  const h = routeHarness();
  assert.equal((await h.post("Adult nude image", "DE")).status, 200);
  assert.equal((await h.post("A cat portrait", "MO")).status, 200);
  const minor = await h.post("underage porn image", "DE");
  assert.equal(minor.status, 400);
  assert.equal((await minor.json()).error, "prompt_sexualized_minor_not_supported");
  assert.equal(h.consumed(), 1);
});

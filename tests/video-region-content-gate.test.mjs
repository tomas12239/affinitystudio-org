import assert from "node:assert/strict";
import test from "node:test";
import ts from "typescript";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import * as safety from "../lib/generation-content-safety.ts";

test("browser helper sends the full language list and timezone", () => {
  const exports = {};
  vm.runInNewContext(ts.transpileModule(readFileSync(new URL("../lib/video-browser-signal-headers.ts", import.meta.url), "utf8"),
    { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText,
  { exports, navigator: { languages: ["en-US", "zh-TW"], language: "en-US" },
    Intl: { DateTimeFormat: () => ({ resolvedOptions: () => ({ timeZone: "Europe/Berlin" }) }) } });
  assert.deepEqual(JSON.parse(JSON.stringify(exports.videoBrowserSignalHeaders())), {
    "x-video-browser-languages": "en-US,zh-TW,en-US",
    "x-video-browser-timezone": "Europe/Berlin",
  });
});

function routeHarness() {
  let consumed = 0;
  const exports = {};
  const modules = {
    "next/server": { NextResponse: Response },
    "@/lib/generation-content-safety": safety,
    "@/lib/free-tool-daily-limit": {
      consumeFreeVideoDailyLimit: async () => {
        consumed++;
        return { allowed: true, limit: 5, remaining: 4 };
      },
    },
  };
  vm.runInNewContext(ts.transpileModule(readFileSync(new URL("../app/api/free-video-limit/route.ts", import.meta.url), "utf8"),
    { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText,
  { exports, require: name => modules[name], console });
  return {
    consumed: () => consumed,
    post: (prompt, country, signals = { languages: "en-US", timezone: "Europe/Berlin" }) => exports.POST(new Request("https://example.test/api/free-video-limit", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(country ? { "cf-ipcountry": country } : {}),
        ...(signals?.languages ? { "x-video-browser-languages": signals.languages } : {}),
        ...(signals?.timezone ? { "x-video-browser-timezone": signals.timezone } : {}) },
      body: JSON.stringify({ prompt, country_code: "DE" }),
    })),
  };
}

test("restricted and unknown regions reject adult video before spending the free quota", async () => {
  const h = routeHarness();
  for (const country of ["CN", "HK", "TW", "MO", "JP", "SG", "US", null]) {
    const response = await h.post("Adult nude video", country);
    assert.equal(response.status, 400, country);
    assert.equal((await response.json()).error, "prompt_adult_content_not_supported");
  }
  assert.equal(h.consumed(), 0);
});

test("allowed regions keep ordinary and adult video generation available", async () => {
  const h = routeHarness();
  assert.equal((await h.post("A cat walking in a garden", "US")).status, 200);
  assert.equal((await h.post("Adult nude video", "DE")).status, 200);
  assert.equal(h.consumed(), 2);
});

test("sexualized minors are rejected worldwide before spending quota", async () => {
  const h = routeHarness();
  for (const country of ["US", "DE", null]) {
    const response = await h.post("underage porn video", country);
    assert.equal(response.status, 400);
    assert.equal((await response.json()).error, "prompt_sexualized_minor_not_supported");
  }
  assert.equal(h.consumed(), 0);
});

test("browser language, timezone, and missing signals each block adult video before quota", async () => {
  const h = routeHarness();
  for (const signals of [
    { languages: "zh-CN", timezone: "Europe/Berlin" },
    { languages: "en-US", timezone: "Asia/Shanghai" },
    { languages: "en-US" },
    { timezone: "Europe/Berlin" },
    null,
  ]) {
    const response = await h.post("Adult nude video", "DE", signals);
    assert.equal(response.status, 400);
    assert.equal((await response.json()).error, "prompt_adult_content_not_supported");
  }
  assert.equal(h.consumed(), 0);
});

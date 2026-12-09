import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { isAllowedImagePreviewUrl, buildImagePreviewProxyUrl, getFallbackImagePreviewUrl } from "../lib/image-preview-proxy.ts";

const VALID_URL = "https://pub-493b48089f3141ea8218e87f9282f46d.r2.dev/generated-images/u1/img.png";
test("affinitystudio-org preview proxy allowlist permits site R2 assets and blocks SSRF/signed/traversal", () => {
  assert.equal(isAllowedImagePreviewUrl(VALID_URL), true);
  assert.equal(buildImagePreviewProxyUrl(VALID_URL), `/api/image-preview?url=${encodeURIComponent(VALID_URL)}`);
  assert.equal(getFallbackImagePreviewUrl(`/api/image-preview?url=${encodeURIComponent(VALID_URL)}`), null);
  for (const bad of [
    "https://evil.example/generated-images/a.png",
    `${VALID_URL}?X-Amz-Signature=1`,
    "https://pub-493b48089f3141ea8218e87f9282f46d.r2.dev/private/a.png",
    "https://pub-493b48089f3141ea8218e87f9282f46d.r2.dev/generated-images/../private/a.png",
  ]) {
    assert.equal(isAllowedImagePreviewUrl(bad), false);
  }
});
test("affinitystudio-org preview route uses workerd-safe native streaming Response", () => {
  const src = fs.readFileSync(path.resolve("app/api/image-preview/route.ts"), "utf8");
  assert.doesNotMatch(src, /export const runtime\s*=\s*["']edge["']/);
  assert.match(src, /redirect:\s*"manual"/);
  assert.match(src, /new Response\(upstream\.body/);
});

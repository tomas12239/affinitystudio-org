import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const readSource = (path) =>
  readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("anonymous removal runs locally before sign-in and provider work", async () => {
  const source = await readSource("components/upscayl/generator.tsx");
  const processStart = source.indexOf("const processItem = async");
  const processEnd = source.indexOf("const startBatch = async", processStart);
  const processItem = source.slice(processStart, processEnd);

  const backgroundCall = processItem.indexOf(
    "removeBackgroundInBrowser(item.file, 2)",
  );
  const cleanupCall = processItem.indexOf("cleanUpImageInBrowser(");
  const anonymousGate = processItem.indexOf("if (!user)");
  const providerCall = processItem.indexOf("await processProviderItem");

  assert.ok(backgroundCall > -1, "background removal must use two local attempts");
  assert.ok(cleanupCall > -1, "watermark removal must use local MI-GAN");
  assert.ok(anonymousGate > backgroundCall, "sign-in must follow local processing");
  assert.ok(anonymousGate > cleanupCall, "sign-in must follow MI-GAN processing");
  assert.ok(providerCall > anonymousGate, "provider must be behind sign-in gating");
});

test("paid routing skips browser models and free routing creates no early batch", async () => {
  const source = await readSource("components/upscayl/generator.tsx");

  assert.match(source, /if \(isRemovalTool && !isPaidUser\)/);
  assert.match(source, /else if \(isRemovalTool\)/);
  assert.match(
    source,
    /workItems\.length > 1 && user && \(!isRemovalTool \|\| isPaidUser\)/,
  );
  assert.doesNotMatch(
    source.slice(
      source.indexOf("const startBatch = async"),
      source.indexOf("const retryItem", source.indexOf("const startBatch = async")),
    ),
    /if \(!user\) \{\s*setShowSignModal/,
  );
});

test("watermark browser route requires a user-painted mask", async () => {
  const source = await readSource("components/upscayl/generator.tsx");

  assert.match(source, /type MaskPoint =/);
  assert.match(source, /createMaskDataUrl\(item\.file, item\.mask\)/);
  assert.match(source, /unmasked = workItems\.find/);
  assert.match(source, /onPointerDown=/);
  assert.match(source, /onPointerMove=/);
  assert.match(source, /content\.mask_required/);
});

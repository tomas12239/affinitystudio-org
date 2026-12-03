import assert from "node:assert/strict";
import fs from "node:fs/promises";
import test from "node:test";

test("image results expose video handoff but hide unfinished image tool shortcuts", async () => {
  const source = await fs.readFile("components/image-result-actions/index.tsx", "utf8");

  assert.match(source, /Image to Video/);
  assert.doesNotMatch(source, /Remove BG|Remove Watermark|>Upscale</);
  assert.doesNotMatch(source, /\/upscayl|\/background-remover|\/watermark-remover/);
});

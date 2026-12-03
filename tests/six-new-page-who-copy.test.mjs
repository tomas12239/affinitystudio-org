import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const root = process.cwd();
const folders = ["Digen-AI", "Higgsfield-AI", "Kira-AI", "Pippit-AI", "SnapGen-AI", "ToonBee-AI"];
const sections = folders.map((folder) => {
  const file = path.join(root, "i18n/messages/AI-Platforms", folder, "en.json");
  return JSON.parse(fs.readFileSync(file, "utf8")).who;
});

const normalize = (value) => value.trim().toLowerCase();

test("the six new Who sections use clear and completely distinct copy", () => {
  const fields = sections.flatMap((section) => [
    section.eyebrow,
    section.title,
    section.description,
    ...section.items.flatMap((item) => [item.label, item.title, item.description]),
  ]);

  assert.equal(new Set(fields.map(normalize)).size, fields.length);
  for (const section of sections) {
    assert.match(section.title, /^Who\b.+\?$/);
    assert.ok(section.description.length >= 80);
    assert.equal(section.items.length, 4);
    assert.ok(section.items.every((item) => item.title.length >= 20 && item.description.length >= 80));
  }
});

test("the six new Who sections avoid vague or needlessly technical wording", () => {
  const copy = JSON.stringify(sections);
  assert.doesNotMatch(
    copy,
    /camera language|visual identity|visual portfolios|character blocking|at scale|previsualization|ideation|leverage|seamless/i,
  );
});

test("each Who section contains product-specific search language", () => {
  const [digen, higgsfield, kira, pippit, snapgen, toonbee] = sections.map((section) =>
    JSON.stringify(section).toLowerCase(),
  );

  assert.match(digen, /image-to-video|photo|product image to video|character animation/);
  assert.match(higgsfield, /cinematic videos|filmmakers|product video ads|reels and shorts/);
  assert.match(kira, /turn images into videos|ai image animation|camera ideas|videos from images/);
  assert.match(pippit, /ecommerce videos|product videos|tiktok shop ads|small business marketing/);
  assert.match(snapgen, /youtube shorts|animated photos|short story videos|promotional videos/);
  assert.match(toonbee, /cartoon videos|faceless youtube videos|animated education|explainer videos/);
});

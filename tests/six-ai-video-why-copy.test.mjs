import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const pageFolders = [
  "Pippit-AI",
  "Digen-AI",
  "SnapGen-AI",
  "Higgsfield-AI",
  "ToonBee-AI",
  "Kira-AI",
];

const whySections = pageFolders.map((folder) => ({
  folder,
  why: JSON.parse(
    fs.readFileSync(
      path.join(process.cwd(), "i18n/messages/AI-Platforms", folder, "en.json"),
      "utf8",
    ),
  ).why,
}));

test("six AI video pages have distinct benefit-led Why copy", () => {
  const headings = new Set();
  const itemTitles = new Set();
  const descriptions = new Set();

  for (const { why } of whySections) {
    assert.match(why.title, /^Why Choose /);
    assert.ok(why.title.endsWith("?"));
    assert.ok(why.description.length >= 100);
    assert.equal(why.items.length, 4);
    assert.equal(headings.has(why.title), false);
    headings.add(why.title);

    for (const item of why.items) {
      assert.ok(item.label.length >= 8);
      assert.ok(item.title.length >= 20);
      assert.ok(item.description.length >= 100);
      assert.equal(itemTitles.has(item.title), false);
      assert.equal(descriptions.has(item.description), false);
      itemTitles.add(item.title);
      descriptions.add(item.description);
    }
  }
});

test("Why copy avoids uncommon marketing filler and unsupported superlatives", () => {
  const copy = JSON.stringify(whySections);

  assert.doesNotMatch(
    copy,
    /\b(?:leverage|facilitate|revolutionary|cutting-edge|industry-leading|best-in-class|unparalleled|effortlessly)\b/i,
  );
});

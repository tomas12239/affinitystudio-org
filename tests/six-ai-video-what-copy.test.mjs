import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const root = process.cwd();
const pages = ["Pippit-AI", "Digen-AI", "SnapGen-AI", "Higgsfield-AI", "ToonBee-AI", "Kira-AI"];

const sections = pages.map((page) => {
  const file = path.join(root, "i18n/messages/AI-Platforms", page, "en.json");
  return { page, what: JSON.parse(fs.readFileSync(file, "utf8")).what };
});

test("six AI video pages use distinct What-section headings and card copy", () => {
  const headings = sections.map(({ what }) => what.title.toLowerCase());
  const cardTitles = sections.flatMap(({ what }) => what.items.map((item) => item.title.toLowerCase()));
  const cardDescriptions = sections.flatMap(({ what }) => what.items.map((item) => item.description.toLowerCase()));

  assert.equal(new Set(headings).size, headings.length);
  assert.equal(new Set(cardTitles).size, cardTitles.length);
  assert.equal(new Set(cardDescriptions).size, cardDescriptions.length);
});

test("What sections describe recognizable video outputs in plain language", () => {
  const jargon = /\b(?:utilize|leverage|facilitate|synergy|cutting-edge|robust)\b/i;

  for (const { page, what } of sections) {
    assert.match(what.title, /\?$/, `${page} should use a question heading`);
    assert.ok(what.description.length >= 80, `${page} needs a useful section description`);
    assert.doesNotMatch(`${what.title} ${what.description}`, jargon, `${page} uses avoidable jargon`);

    for (const item of what.items) {
      assert.match(item.title, /(?:video|videos|animation|animations|scenes|shots|clips|loops|ads|campaigns|artwork|illustrations|previsualization)/i);
      assert.ok(item.description.length >= 80, `${page}: ${item.title} needs a concrete explanation`);
      assert.doesNotMatch(`${item.title} ${item.description}`, jargon, `${page}: ${item.title} uses avoidable jargon`);
    }
  }
});

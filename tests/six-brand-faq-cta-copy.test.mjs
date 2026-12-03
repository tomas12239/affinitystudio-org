import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const folders = ['Digen-AI', 'Higgsfield-AI', 'Kira-AI', 'Pippit-AI', 'SnapGen-AI', 'ToonBee-AI'];
const normalize = (text) => text.toLowerCase().replace(/digen|higgsfield|kira|pippit|snapgen|toonbee/g, 'brand').replace(/[^a-z0-9]+/g, ' ').trim();

test('six brand FAQs and CTAs do not reuse copy by swapping brand names', () => {
  const seen = new Map();
  for (const folder of folders) {
    const { faq, cta } = JSON.parse(fs.readFileSync(`i18n/messages/AI-Platforms/${folder}/en.json`, 'utf8'));
    const texts = [faq.eyebrow, faq.title, faq.description, ...faq.items.flatMap(item => [item.question, item.answer]), cta.eyebrow, cta.title, cta.description, cta.button_label];
    for (const text of texts) {
      const key = normalize(text);
      assert.ok(!seen.has(key) || seen.get(key) === folder, `${folder} repeats ${seen.get(key)}: ${text}`);
      seen.set(key, folder);
    }
  }
});

test('FAQ answers and CTA descriptions do not share full sentences across pages', () => {
  const seen = new Map();
  for (const folder of folders) {
    const { faq, cta } = JSON.parse(fs.readFileSync(`i18n/messages/AI-Platforms/${folder}/en.json`, 'utf8'));
    for (const paragraph of [...faq.items.map(item => item.answer), cta.description]) {
      for (const sentence of paragraph.split(/(?<=[.!?])\s+/)) {
        const key = normalize(sentence);
        // Short connectors such as "Yes" are normal English, not copied answers.
        if (key.split(' ').length < 5) continue;
        assert.ok(!seen.has(key) || seen.get(key) === folder, `${folder} repeats a sentence from ${seen.get(key)}: ${sentence}`);
        seen.set(key, folder);
      }
    }
  }
});

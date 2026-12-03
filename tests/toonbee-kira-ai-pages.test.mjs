import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const root = process.cwd();
const pages = [
  { slug: "toonbee-ai", folder: "ToonBee-AI", component: "toonbee-ai" },
  { slug: "kira-ai", folder: "Kira-AI", component: "kira-ai" },
];

const read = (file) => fs.readFileSync(path.join(root, file), "utf8");

test("ToonBee AI and Kira AI use dedicated server-rendered page components", () => {
  for (const page of pages) {
    const route = read(`app/[locale]/(default)/${page.slug}/page.tsx`);
    const component = read(`components/${page.component}/index.tsx`);
    assert.match(route, new RegExp(`components/${page.component}`));
    assert.match(route, /generateMetadata/);
    assert.match(route, /buildCanonical/);
    assert.doesNotMatch(component, /^\s*["']use client["']/m);
    assert.match(component, /GoogleTranslateDomGuard/);
    assert.match(component, /ModelPageGeneratorSection/);
    assert.match(component, /LazyHomePricing/);
    assert.match(component, /FAQPage/);
    assert.match(component, /playsInline/);
    assert.match(component, /testimonial-marquee/);
    assert.ok((component.match(/<span/g) || []).length >= 30);
  }
});

test("related tools render directly below the generator hero", () => {
  const toonbee = read("components/toonbee-ai/index.tsx");
  const kira = read("components/kira-ai/index.tsx");

  const toonbeeRender = toonbee.slice(toonbee.indexOf("export default function ToonBeeAIPage"));
  const kiraRender = kira.slice(kira.indexOf("export default function KiraAIPage"));

  assert.ok(toonbeeRender.indexOf("<RelatedTools") > toonbeeRender.indexOf("<ModelPageGeneratorSection"));
  assert.ok(toonbeeRender.indexOf("<RelatedTools") < toonbeeRender.indexOf("<WhatSection"));
  assert.ok(kiraRender.indexOf("<Related content=") > kiraRender.indexOf("<ModelPageGeneratorSection"));
  assert.ok(kiraRender.indexOf("<Related content=") < kiraRender.indexOf("<WhatCanYouCreate"));
});

test("page copy separates what, why, how, and who intent", () => {
  const sectionTitles = new Set();
  for (const page of pages) {
    const content = JSON.parse(read(`i18n/messages/AI-Platforms/${page.folder}/en.json`));
    assert.ok(content.metadata.title.length <= 65);
    assert.ok(content.metadata.description.length >= 120 && content.metadata.description.length <= 165);
    assert.ok(content.generator.description.split(/\s+/).length <= 30);
    for (const key of ["what", "why", "how", "who"]) {
      const section = content[key];
      assert.ok(section.title.endsWith("?"));
      assert.ok(section.description.length >= 70);
      assert.ok(section.items.length >= 4);
      assert.ok(section.items.every((item) => item.title && item.description.length >= 70));
      assert.equal(sectionTitles.has(section.title), false);
      sectionTitles.add(section.title);
    }
    assert.equal(content.related.items.length, 8);
    assert.equal(content.faq.items.length, 8);
    assert.doesNotMatch(JSON.stringify(content), /alternative|official|authorized|affiliat|third[- ]party/i);
  }
});

test("routes are indexable and discoverable from sidebar navigation", () => {
  const locale = read("i18n/locale.ts");
  const sitemap = read("app/sitemap.ts");
  const sidebarFiles = fs.readdirSync(path.join(root, "components/blocks/landing-sidebar"), { recursive: true });
  const sidebar = sidebarFiles
    .filter((file) => typeof file === "string" && /\.(ts|tsx)$/.test(file))
    .map((file) => read(path.join("components/blocks/landing-sidebar", file)))
    .join("\n");

  for (const { slug } of pages) {
    assert.ok(locale.includes(`"/${slug}"`));
    assert.ok(sitemap.includes(`"/${slug}"`));
    assert.equal(sidebar.includes(`/${slug}`), true);
  }
});

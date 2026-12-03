import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const root = process.cwd();
const pages = [
  { slug: "pippit-ai", folder: "Pippit-AI", component: "pippit-ai-page" },
  { slug: "digen-ai", folder: "Digen-AI", component: "digen-ai-page" },
  { slug: "snapgen-ai", folder: "SnapGen-AI", component: "snapgen-ai-page" },
  { slug: "higgsfield-ai", folder: "Higgsfield-AI", component: "higgsfield-ai-page" },
];

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

test("four AI video pages use unique server-rendered components", () => {
  for (const page of pages) {
    const route = read(`app/[locale]/(default)/${page.slug}/page.tsx`);
    const component = read(`components/${page.component}/index.tsx`);

    assert.match(route, new RegExp(`components/${page.component}`));
    assert.match(route, /generateMetadata/);
    assert.match(route, /buildCanonical/);
    assert.doesNotMatch(component, /^\s*["']use client["']/m);
    assert.match(component, /GoogleTranslateDomGuard/);
    assert.match(component, /ModelPageGeneratorSection/);
    assert.match(component, /StaticModelVideoExamples/);
    assert.match(component, /LazyHomePricing/);
    assert.match(component, /FAQPage/);
    assert.ok((component.match(/<h2/g) || []).length >= 4);
    assert.ok((component.match(/<span/g) || []).length >= 20);
    assert.ok(
      component.indexOf("<OtherTools pageId=") > component.indexOf("<ModelPageGeneratorSection"),
      `${page.slug} should place related tools after the generator hero`,
    );
    assert.ok(
      component.indexOf("<OtherTools pageId=") < component.indexOf("<section"),
      `${page.slug} should place related tools before the first marketing section`,
    );
  }

  assert.equal(new Set(pages.map((page) => read(`components/${page.component}/index.tsx`))).size, 4);
});

test("page copy covers why, what, how, who, examples, and FAQ without affiliation language", () => {
  const whyTitles = new Set();
  const allSectionTitles = new Set();

  for (const page of pages) {
    const content = JSON.parse(read(`i18n/messages/AI-Platforms/${page.folder}/en.json`));

    for (const sectionName of ["why", "what", "how", "who"]) {
      const section = content[sectionName];
      assert.equal(section.enabled, true);
      assert.ok(section.title.endsWith("?"));
      assert.ok(section.description.length >= 80);
      assert.ok(section.items.length >= 3);
      assert.ok(section.items.every((item) => item.title && item.description.length >= 80));
      assert.equal(allSectionTitles.has(section.title), false);
      allSectionTitles.add(section.title);
    }

    whyTitles.add(content.why.title);
    assert.equal(content.examples.items.length, 8);
    assert.equal(content.faq.items.length, 8);
    assert.ok(content.metadata.title.length <= 60);
    assert.ok(content.metadata.description.length >= 140 && content.metadata.description.length <= 160);

    const serialized = JSON.stringify(content);
    assert.doesNotMatch(serialized, /alternative|official|third[- ]party|not available/i);
  }

  assert.equal(whyTitles.size, pages.length);
});

test("routes are indexable and discoverable through internal links", () => {
  const localeConfig = read("i18n/locale.ts");
  const sitemap = read("app/sitemap.ts");
  const otherTools = read("data/other-tools.ts");

  for (const { slug } of pages) {
    assert.ok(localeConfig.includes(`\"/${slug}\"`));
    assert.ok(sitemap.includes(`\"/${slug}\"`));
    assert.ok(otherTools.includes(`\"${slug}\"`));
    assert.ok(otherTools.includes(`href: \"/${slug}\"`));
  }
});

test("Pippit benefit cards fill every responsive grid row", () => {
  const component = read("components/pippit-ai-page/index.tsx");

  assert.match(component, /sm:grid-cols-2 lg:grid-cols-3/);
  assert.match(component, /lg:col-span-3/);
  assert.match(component, /sm:col-span-2 lg:col-span-1/);
});

test("four AI video pages keep shared UI accents on the green brand palette", () => {
  const globals = read("app/globals.css");

  for (const page of pages) {
    const component = read(`components/${page.component}/index.tsx`);
    assert.match(component, /data-ai-video-brand-theme="green"/);
  }

  assert.match(globals, /\[data-ai-video-brand-theme="green"\]/);
  assert.match(globals, /\[class\*="text-amber-"\]/);
  assert.match(globals, /\[class\*="bg-yellow-"\]/);
  assert.match(globals, /\[class\*="via-fuchsia-"\]/);
  assert.match(globals, /rgb\(16 185 129\)/);
});

test("pricing plan copy is rendered without waiting for a client-side observer", () => {
  const pricing = read("components/blocks/lazy-home-pricing/index.tsx");

  assert.match(pricing, /<PricingI18n sectionId=\{null\} \/>/);
  assert.doesNotMatch(pricing, /ssr:\s*false/);
  assert.doesNotMatch(pricing, /IntersectionObserver/);
});

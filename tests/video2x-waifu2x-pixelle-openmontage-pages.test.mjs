import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const root = process.cwd();
const pages = [
  { slug: "video2x", folder: "AI-Tools/Video2X", component: "video2x-page", kind: "enhancer" },
  { slug: "waifu2x", folder: "AI-Tools/Waifu2x", component: "waifu2x-page", kind: "enhancer" },
  { slug: "pixelle-video", folder: "AI-Platforms/Pixelle-Video", component: "pixelle-video-page", kind: "video" },
  { slug: "openmontage", folder: "AI-Platforms/OpenMontage", component: "openmontage-page", kind: "video" },
];

const read = (file) => fs.readFileSync(path.join(root, file), "utf8");

test("four new inner pages use page-specific server components and shared generators", () => {
  for (const page of pages) {
    const route = read(`app/[locale]/(default)/${page.slug}/page.tsx`);
    const component = read(`components/${page.component}/index.tsx`);
    assert.match(route, new RegExp(`components/${page.component}`));
    assert.match(route, /generateMetadata/);
    assert.match(route, /buildCanonical/);
    assert.doesNotMatch(component, /^\s*["']use client["']/m);
    assert.match(component, /GoogleTranslateDomGuard/);
    assert.match(component, /data-ai-video-brand-theme="green"/);
    assert.match(component, /LazyHomePricing/);
    assert.match(component, /FAQPage/);
    assert.ok((component.match(/<span/g) || []).length >= 20);
    if (page.kind === "enhancer") assert.match(component, /UpscaylGenerator/);
    else assert.match(component, /ModelPageGeneratorSection/);
  }
  assert.equal(new Set(pages.map((page) => read(`components/${page.component}/index.tsx`))).size, 4);
});

test("copy includes complete, distinct why, what, how, and who sections", () => {
  const titles = new Set();
  for (const page of pages) {
    const content = JSON.parse(read(`i18n/messages/${page.folder}/en.json`));
    for (const name of ["why", "what", "how", "who"]) {
      const section = content[name];
      assert.ok(section.title.endsWith("?"));
      assert.ok(section.description.length >= 80);
      assert.equal(section.items.length, 4);
      assert.ok(section.items.every((item) => item.title && item.description.length >= 80));
      assert.equal(titles.has(section.title), false);
      titles.add(section.title);
    }
    assert.equal(content.faq.items.length, 8);
    assert.match(content.metadata.title, /Video2X|Waifu2x|Pixelle|OpenMontage/);
    if (page.slug !== "video2x") {
      assert.doesNotMatch(JSON.stringify(content), /alternative|third[- ]party|not available|official/i);
    }
  }
});

test("new pages are indexable and connected through internal links", () => {
  const locale = read("i18n/locale.ts");
  const sitemap = read("app/sitemap.ts");
  const tools = read("data/other-tools.ts");
  for (const { slug } of pages) {
    assert.ok(locale.includes(`"/${slug}"`));
    assert.ok(sitemap.includes(`"/${slug}"`));
    assert.ok(tools.includes(`"${slug}"`));
    assert.ok(tools.includes(`href: "/${slug}"`));
  }
});

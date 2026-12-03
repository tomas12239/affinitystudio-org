import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import test from "node:test";

const read = (path) =>
  readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

const PORTED_SECTIONS = [
  "CapabilitiesSection",
  "ExamplesSection",
  "HowItWorksSection",
  "WhySection",
  "UseCasesSection",
  "CommentsSection",
  "RelatedSection",
  "FaqSection",
  "FinalCtaSection",
];

const PORTED_ASSETS = [
  "public/imgs/phototea-home/examples/product-surface-before.webp",
  "public/imgs/phototea-home/examples/product-surface-after.webp",
  "public/imgs/phototea-home/examples/portrait-space-before.webp",
  "public/imgs/phototea-home/examples/portrait-space-after.webp",
  "public/imgs/phototea-home/examples/travel-cleanup-before.webp",
  "public/imgs/phototea-home/examples/travel-cleanup-after.webp",
  "public/imgs/phototea-home/examples/social-food-before.webp",
  "public/imgs/phototea-home/examples/social-food-after.webp",
  "public/imgs/phototea-home/examples/real-estate-before.webp",
  "public/imgs/phototea-home/examples/real-estate-after.webp",
  "public/imgs/phototea-home/comments/maya-chen.webp",
  "public/imgs/phototea-home/comments/jordan-brooks.webp",
  "public/imgs/phototea-home/comments/elena-ruiz.webp",
  "public/imgs/image-enhancer/image-enhancer-architecture.webp",
];

test("homepage keeps the current image generator and renders the Photo Tea sections", () => {
  const homepage = read("app/[locale]/(default)/page.tsx");
  const sections = read("components/sites/phototea-home/index.tsx");

  assert.match(homepage, /HomepageGeneratorTabs/);
  assert.match(homepage, /getTranslations\("metadata"\)/);
  assert.match(homepage, /const title = metaT\("title"\)/);
  assert.match(homepage, /const description = metaT\("description"\)/);
  assert.doesNotMatch(homepage, /title={homeContent\.hero|description={homeContent\.hero/);
  assert.doesNotMatch(homepage, /title="AI Photo Editor Online|description="Enhance photos/);
  assert.match(homepage, /GeneratorPromoBanner/);
  assert.match(homepage, /<AnnualUpsellCard placement="hero"\s*\/>/);
  assert.match(homepage, /PhotoTeaHomeSections/);
  assert.match(sections, /LazyHomePricing/);
  assert.match(
    sections,
    /<RelatedSection[\s\S]*?<LazyHomePricing\s*\/>[\s\S]*?<FaqSection/,
    "pricing should appear between related tools and the FAQ",
  );
  assert.match(
    homepage,
    /<HomepageGeneratorTabs[\s\S]*?<GeneratorPromoBanner\s*\/>\s*<PhotoTeaHomeSections/,
    "the promotion should follow the homepage generator",
  );
  assert.doesNotMatch(homepage, /HomeSeoContent|ImageCreationShowcase|VideoShowcaseSection|VideoShowcaseGallery/);

  for (const component of PORTED_SECTIONS) {
    assert.match(sections, new RegExp(`<${component}`));
  }
});

test("second-screen showcase uses images and image-focused marketing only", () => {
  const showcase = read("components/blocks/image-creation-showcase/index.tsx");
  const carousel = read("components/blocks/image-creation-showcase/carousel.tsx");

  assert.match(showcase, /Explore AI Photo Edits and Image Creations/);
  assert.match(showcase, /AI Photo Editor/);
  assert.match(showcase, /AI Image Generator/);
  assert.doesNotMatch(showcase, /Seedance|AI Video|<video/i);
  assert.doesNotMatch(carousel, /Seedance|AI Video|<video/i);
  assert.match(carousel, /<img/);
});

test("homepage does not start the anonymous Seedance popup sequence", () => {
  const onboarding = read("components/sign/anonymous-onboarding-sequence.tsx");

  assert.match(onboarding, /const isHomepage\s*=/);
  assert.match(onboarding, /if \(isHomepage\) return null;/);
});

test("ported homepage copy and image assets stay image-editor focused", () => {
  const source = read("i18n/messages/en.json");
  const messages = JSON.parse(source);
  const content = messages.photoTeaHome;

  assert.match(messages.metadata.title, /Photo Tea: AI Photo Editor Online \| Edit Images with Prompts/);
  assert.doesNotMatch(JSON.stringify(content), /Seed Imagine|AI video|video generator/i);
  assert.equal(messages.hero.title, "AI Photo Editor Online: Edit Pictures with a Prompt");
  assert.match(messages.hero.subtitle, /AI picture editor/);
  assert.equal(content.howToSchema.steps.length, 4);
  assert.equal(Object.keys(content.gallery.imageAlts).length, 26);
  assert.equal(existsSync(new URL("../i18n/pages/home/en.json", import.meta.url)), false);
  assert.equal(existsSync(new URL("../components/sites/phototea-home/gallery-copy.ts", import.meta.url)), false);
  assert.match(read("lib/photo-tea-home-content.ts"), /getMessages\(\)/);
  assert.match(read("components/sites/phototea-home/index.tsx"), /content: AiPhotoEditorContent/);
  assert.equal(content.sections.examples.items.length, 5);
  assert.match(content.sections.capabilities.title, /AI Image Editor Online/);
  assert.match(content.sections.examples.title, /Photo Editing Examples/);
  assert.match(
    content.sections.examples.items.map((item) => item.title).join(" "),
    /Ecommerce Listings.*Profile Photos.*Travel Photos.*Social Media.*Real Estate/i,
  );

  for (const asset of PORTED_ASSETS) {
    assert.ok(existsSync(new URL(`../${asset}`, import.meta.url)), `${asset} should exist`);
  }
});

test("homepage H2 descriptions stay concise and use one sentence", () => {
  const content = JSON.parse(read("i18n/messages/en.json")).photoTeaHome;
  const descriptions = [
    content.sections.capabilities.description,
    content.sections.examples.description,
    content.sections.how_to.description,
    content.sections.why.description,
    content.sections.use_cases.description,
    content.sections.comments.description,
    content.faq.description,
    content.faq.cta_description,
  ];

  for (const description of descriptions) {
    assert.ok(description.length <= 100, `description is too long: ${description}`);
    assert.equal(
      (description.match(/[.!?]/g) || []).length,
      1,
      `description should be one sentence: ${description}`,
    );
  }
});

test("ported homepage sections use the dark Photo Tea theme", () => {
  const sectionRoot = new URL(
    "../components/sites/phototea-home/",
    import.meta.url,
  );

  for (const file of readdirSync(sectionRoot).filter((name) => name.endsWith(".tsx"))) {
    const source = readFileSync(new URL(file, sectionRoot), "utf8");
    assert.doesNotMatch(
      source,
      /bg-white(?![/[])|bg-\[#f(?:5|6|7|8|b|f)|#ffffff|text-black|text-neutral-/i,
      `${file} should not reintroduce the light homepage theme`,
    );
  }
});

import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";

const read = (path) =>
  readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("homepage renders a crawlable Photo Tea image inspiration gallery", () => {
  const homepageSections = read("components/sites/phototea-home/index.tsx");
  const gallery = read("components/sites/phototea-home/image-gallery-section.tsx");
  const galleryCopy = JSON.parse(read("i18n/messages/en.json")).photoTeaHome.gallery;

  assert.match(
    homepageSections,
    /<ImageGallerySection[\s\S]*<CapabilitiesSection[\s\S]*<ExamplesSection/,
  );
  assert.match(gallery, /id="ai-image-gallery"/);
  assert.match(homepageSections, /<ImageGallerySection copy={content\.gallery}/);
  assert.match(gallery, /copy\.title/);
  assert.match(gallery, /copy\.imageAlts\[item\.src\]/);
  assert.match(gallery, /<Image/);
  assert.match(gallery, /sizes=/);
  assert.doesNotMatch(gallery, /https?:\/\/|raphael|pixpix/i);

  const assets = [...gallery.matchAll(/src: "(\/imgs\/(?:template-previews|meigen)\/[^"]+)"/g)].map(
    ([, path]) => path,
  );
  const alts = assets.map((asset) => galleryCopy.imageAlts[asset]);

  assert.ok(assets.length >= 26, "the gallery should show many image examples");
  assert.ok(assets.filter((asset) => asset.startsWith("/imgs/meigen/")).length >= 10);
  assert.equal(alts.length, assets.length);
  assert.equal(new Set(alts).size, alts.length, "every image should have a unique alt");
  assert.ok(alts.every((alt) => alt.length > 20 && alt.length <= 125));
  assert.equal(alts.filter((alt) => /AI photo editor/i.test(alt)).length, 3);
  assert.doesNotMatch(gallery, /item\.title|item\.category/);
  assert.equal(galleryCopy.title, "AI Image Inspiration");

  for (const asset of assets) {
    assert.ok(
      existsSync(new URL(`../public${asset}`, import.meta.url)),
      `${asset} should exist`,
    );
  }
});

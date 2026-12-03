import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const projectRoot = new URL("../", import.meta.url);
const read = (path) => readFileSync(new URL(path, projectRoot), "utf8");

test("pricing plans promise image-only benefits that match the current product", () => {
  const messages = JSON.parse(read("i18n/messages/en.json"));
  const pricing = messages.pricing;
  const pricingCopy = JSON.stringify(pricing);

  assert.doesNotMatch(
    pricingCopy,
    /\bvideo(?:s)?\b|Seedance|Veo|Kling|Hailuo/i,
  );

  for (const plan of pricing.plans) {
    assert.ok(plan.features.includes("No watermarks on downloads"));
    assert.ok(plan.features.includes("Ad-free experience"));
    assert.ok(plan.features.includes("Commercial use allowed"));
    assert.ok(plan.features.includes("Full-resolution image downloads"));
    assert.ok(plan.features.some((feature) => /processing/i.test(feature)));
  }

  for (const plan of pricing.plans.filter((item) => item.group === "yearly")) {
    assert.ok(plan.features.includes("Credits valid for 1 year"));
  }

  for (const plan of pricing.plans.filter((item) => item.group === "one-time")) {
    assert.ok(plan.features.includes("Credits never expire"));
  }
});

test("every pricing surface and its structured data omit video entitlements", () => {
  const pricingSurfaces = [
    "components/blocks/pricing-i18n/index.tsx",
    "components/pricing/mobile-starter-pricing-modal.tsx",
    "components/pricing/login-upgrade-offer-modal.tsx",
    "app/[locale]/(default)/pricing/page.tsx",
  ].map(read).join("\n");

  assert.doesNotMatch(
    pricingSurfaces,
    /video_generations|video_models|benefit_video|AI Image and Video|AI image and video/i,
  );
  assert.match(pricingSurfaces, /benefit_downloads/);
  assert.match(pricingSurfaces, /up to \$\{outputs\.images/);
});

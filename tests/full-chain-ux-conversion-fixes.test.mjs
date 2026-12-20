import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");

test("A1/D1: photo edit routes prefer fast KIE nano-banana-edit with GRSAI fallback and 45s GRSAI timeout", () => {
  const routing = read("lib/image-generation-routing.ts");
  const routed = read("lib/routed-image-generation.ts");
  const status = read("lib/image-generation-status.ts");

  assert.match(
    routing,
    /free_edit:\s*\{\s*primary:\s*\{\s*provider:\s*"kie",\s*model:\s*KIE_NANO_BANANA_EDIT_MODEL\s*\},\s*fallback:\s*\{\s*provider:\s*"grsai",\s*model:\s*GRSAI_PRIMARY_IMAGE_MODEL\s*\}/,
  );
  assert.match(
    routing,
    /paid_edit:\s*\{\s*primary:\s*\{\s*provider:\s*"kie",\s*model:\s*KIE_NANO_BANANA_EDIT_MODEL\s*\},\s*fallback:\s*\{\s*provider:\s*"grsai",\s*model:\s*GRSAI_PRIMARY_IMAGE_MODEL\s*\}/,
  );
  assert.match(routed, /grsai:\s*45_000/);
  assert.match(routed, /kie:\s*90_000/);
  assert.match(status, /GRSAI_ATTEMPT_TIMEOUT_MS\s*=\s*45_000/);
  assert.match(status, /minAgeMs\s*\?\?\s*90_000/);
});

test("A2: checkout-first 0-credit guests can attach gc_tok and claim one-time free trial credits via 5-point RPC", () => {
  const route = read("app/api/guest/session/route.ts");
  const upload = read("components/blocks/upload-section/index.tsx");

  assert.match(route, /if \(!rawToken\)/);
  assert.match(route, /from\("affinitystudio_guest_sessions"\)/);
  assert.match(route, /affinitystudio_guest_claim/);
  assert.match(route, /if \(newlyIssuedRawToken\)/);
  assert.match(route, /buildGuestTokenCookieHeader\(newlyIssuedRawToken\)/);

  // Frontend triggers non-fatal trial claim for 0-credit unrecharged guests before generate
  assert.match(upload, /isZeroCreditUnrechargedGuest/);
  assert.match(upload, /ensureGuestSession\(\{ claimFree: true \}\)\.catch\(\(\) => null\)/);
});

test("A3: Whop checkout sets site_key to affinitystudio instead of template default", () => {
  const checkout = read("app/api/whop/checkout/route.ts");
  assert.match(checkout, /site_key:\s*"affinitystudio"/);
});

test("B1: header brand wordmark never truncates and nav items stay single-line", () => {
  const header = read("components/sites/affinity-studio/header.tsx");
  assert.match(header, /className="group flex shrink-0 items-center/);
  assert.match(header, /notranslate whitespace-nowrap font-serif/);
  assert.doesNotMatch(header, /notranslate truncate font-serif/);
  assert.match(header, /xl:inline-flex/);
});

test("B2: reference upload box has padding/min-height to avoid mobile text overflow", () => {
  const css = read("app/globals.css");
  const idx = css.indexOf(".home-image-creator__reference-add,");
  assert.ok(idx > 0);
  const block = css.slice(idx, idx + 1200);
  assert.match(block, /width:\s*96px/);
  assert.match(block, /min-height:\s*112px/);
  assert.match(block, /height:\s*auto/);
  assert.match(block, /overflow-wrap:\s*anywhere/);
});

test("B3 & D2: BrowserImageTool and PixelCanvasLab have localized Pro upgrade hooks and AI Editor handoff", () => {
  const browserTool = read("components/blocks/browser-image-tools/index.tsx");
  const pixelLab = read("components/sites/affinity-studio/pixel-canvas-lab.tsx");

  assert.doesNotMatch(browserTool, /Upgrade to Cloud AI Studio/);
  assert.doesNotMatch(browserTool, /Unlock Pro Studio/);
  assert.match(browserTool, /t\("upgrade_banner_title"\)/);
  assert.match(browserTool, /t\("upgrade_banner_desc"\)/);
  assert.match(browserTool, /t\("upgrade_banner_cta"\)/);
  assert.match(browserTool, /t\("continue_in_ai"\)/);
  assert.match(browserTool, /translate="no" className="notranslate font-bold text-foreground">\$4\.99/);

  assert.match(pixelLab, /PixelLabUpgradeClicked/);
  assert.match(pixelLab, /setShowPricingModal\(true\)/);
  assert.match(pixelLab, /t\("upgradeProCta"/);
});

test("B4: /pricing/ uses compactHeader so cards lift into first fold without duplicate headings", () => {
  const pricingPage = read("app/[locale]/(default)/pricing/page.tsx");
  const pricingComp = read("components/blocks/pricing-i18n/index.tsx");
  assert.match(pricingPage, /<PricingI18n compactHeader \/>/);
  assert.match(pricingComp, /compactHeader = false/);
  assert.match(pricingComp, /\{!compactHeader && \(/);
});

test("D3 & D4: sample photo edit quick-start works safely (no stale closure/double-click race) and Google One Tap defers on mobile viewports", () => {
  const tabs = read("components/blocks/homepage-generator-tabs/index.tsx");
  const upload = read("components/blocks/upload-section/index.tsx");
  const oneTap = read("hooks/useOneTapLogin.tsx");

  assert.match(tabs, /pendingHandoff=\{pendingAiHandoff\}/);
  assert.match(upload, /affinity:load-sample-photo/);
  assert.match(upload, /WORKFLOW_SAMPLE_PHOTOS/);
  assert.match(upload, /appendImageFilesRef\.current = appendImageFiles/);
  assert.match(upload, /isLoadingSampleRef\.current = true/);
  assert.match(upload, /cancelled = true/);
  assert.match(upload, /affinity:prompt-onetap/);
  assert.match(oneTap, /window\.innerWidth < 768/);
  assert.match(oneTap, /affinity:prompt-onetap/);
});

test("All 15 locales contain the new conversion keys and photo-edit placeholders", () => {
  const localeFiles = [
    ["en", "i18n/messages/en.json"],
    ...[
      "ar",
      "da",
      "de",
      "es",
      "fr",
      "it",
      "ja",
      "ko",
      "nl",
      "pl",
      "pt",
      "ru",
      "sv",
      "tr",
    ].map((loc) => [loc, `public/_i18n/${loc}.json`]),
  ];

  for (const [loc, rel] of localeFiles) {
    const json = JSON.parse(read(rel));
    for (const key of [
      "upgrade_banner_title",
      "upgrade_banner_desc",
      "upgrade_banner_cta",
      "continue_in_ai",
    ]) {
      assert.ok(
        typeof json?.browser_tools?.[key] === "string" &&
          json.browser_tools[key].trim().length > 0,
        `${loc}: missing browser_tools.${key}`,
      );
    }
    assert.ok(
      typeof json?.pixelLab?.upgradeProCta === "string" &&
        json.pixelLab.upgradeProCta.trim().length > 0,
      `${loc}: missing pixelLab.upgradeProCta`,
    );
    assert.ok(
      typeof json?.affinityHome?.trySamplePhoto === "string" &&
        json.affinityHome.trySamplePhoto.trim().length > 0,
      `${loc}: missing affinityHome.trySamplePhoto`,
    );
    assert.ok(
      typeof json?.upload?.prompt_placeholder === "string" &&
        !json.upload.prompt_placeholder.includes("serene mountain landscape"),
      `${loc}: upload.prompt_placeholder still has generic mountain T2I copy`,
    );
  }
});

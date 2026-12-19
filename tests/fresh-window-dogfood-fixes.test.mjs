import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const ROOT = process.cwd();

const LOCALES = [
  "en",
  "fr",
  "de",
  "es",
  "pt",
  "it",
  "nl",
  "pl",
  "sv",
  "da",
  "tr",
  "ru",
  "ja",
  "ko",
  "ar",
];

const REQUIRED_NAMESPACES = [
  "login_upgrade_offer",
  "new_user_gift_modal",
  "video_generator",
  "video_paid_only",
  "video_credit_fallback",
];

test("all 15 locales include required modal & video i18n namespaces with zero foreign brand leaks", () => {
  const en = JSON.parse(
    fs.readFileSync(path.join(ROOT, "i18n/messages/en.json"), "utf-8"),
  );
  for (const ns of REQUIRED_NAMESPACES) {
    assert.ok(en[ns] && typeof en[ns] === "object", `en.json missing ${ns}`);
  }
  assert.ok(
    typeof en.video_generator.seedance_hint === "string" &&
      en.video_generator.seedance_hint.includes("{max}"),
    "en.json video_generator.seedance_hint must include {max}",
  );

  for (const locale of LOCALES) {
    const filePath =
      locale === "en"
        ? path.join(ROOT, "i18n/messages/en.json")
        : path.join(ROOT, `public/_i18n/${locale}.json`);
    const data = JSON.parse(fs.readFileSync(filePath, "utf-8"));
    for (const ns of REQUIRED_NAMESPACES) {
      assert.ok(data[ns] && typeof data[ns] === "object", `${locale} missing ${ns}`);
      for (const key of Object.keys(en[ns])) {
        assert.equal(
          typeof data[ns][key],
          "string",
          `${locale}.${ns}.${key} must be a string`,
        );
        assert.ok(data[ns][key].trim().length > 0, `${locale}.${ns}.${key} empty`);
      }
      const serialized = JSON.stringify(data[ns]).toLowerCase();
      for (const forbidden of ["photocraft", "phototea", "gimptoday", "nanobanana", "nano banana"]) {
        assert.ok(
          !serialized.includes(forbidden),
          `${locale}.${ns} leaked brand token "${forbidden}"`,
        );
      }
    }
  }
});

test("guest user guard keeps Sign In visible and suppresses post-login upgrade modal for guests", async () => {
  const { isGuestUser, isAuthenticatedUser } = await import("../lib/auth-user.ts");

  const guestByType = {
    email: "demo@example.com",
    signin_type: "guest",
    signin_provider: "guest",
  };
  const guestByEmail = {
    email: "g_1a2b3c4d@guest.affinitystudio.org",
    signin_type: "oauth",
    signin_provider: "google",
  };
  const realUser = {
    email: "designer@example.com",
    signin_type: "oauth",
    signin_provider: "google",
  };

  assert.equal(isGuestUser(guestByType), true);
  assert.equal(isAuthenticatedUser(guestByType), false);
  assert.equal(isGuestUser(guestByEmail), true);
  assert.equal(isAuthenticatedUser(guestByEmail), false);
  assert.equal(isGuestUser(realUser), false);
  assert.equal(isAuthenticatedUser(realUser), true);
  assert.equal(isAuthenticatedUser(null), false);

  const toggleSrc = fs.readFileSync(
    path.join(ROOT, "components/sign/toggle.tsx"),
    "utf-8",
  );
  assert.match(toggleSrc, /isAuthenticatedUser\(user\)/);

  const triggerSrc = fs.readFileSync(
    path.join(ROOT, "components/pricing/global-upgrade-offer-trigger.tsx"),
    "utf-8",
  );
  assert.match(triggerSrc, /isAuthenticatedUser\(user\)/);
});

test("Open Studio (/create/) defaults to AI Image and video fallback never points to /tools/", () => {
  const workspaceSrc = fs.readFileSync(
    path.join(ROOT, "components/create/create-workspace.tsx"),
    "utf-8",
  );
  assert.match(
    workspaceSrc,
    /requestedMedia === "image" \|\| requestedMedia === "video"\s*\?\s*requestedMedia\s*:\s*"image"/,
  );

  const videoSrc = fs.readFileSync(
    path.join(ROOT, "components/blocks/upload-section-video/index.tsx"),
    "utf-8",
  );
  assert.ok(!videoSrc.includes("/tools/free-image-generator"));
  assert.ok(videoSrc.includes("/create/?media=image"));
});

test("Seed Fast Video routes directly to KIE when Agnes API keys are unconfigured", () => {
  const agnesSvc = fs.readFileSync(
    path.join(ROOT, "services/agnes-video.ts"),
    "utf-8",
  );
  assert.match(agnesSvc, /export function hasAgnesVideoApiKey\(/);

  const routeSrc = fs.readFileSync(
    path.join(ROOT, "app/api/agnes-video/generate/route.ts"),
    "utf-8",
  );
  assert.match(routeSrc, /const agnesConfigured = hasAgnesVideoApiKey\(\);/);
  assert.match(routeSrc, /!agnesConfigured \|\| body\.generateAudio === true/);

  const chainSrc = fs.readFileSync(
    path.join(ROOT, "services/agnes-seed-fast-chain.ts"),
    "utf-8",
  );
  assert.match(chainSrc, /input\.retryable !== false && hasAgnesVideoApiKey\(\)/);
  assert.match(chainSrc, /isUnsafePublicWebhookBase/);
});

test("PricingModal dismisses toasts on open and subscription lookup short-circuits Whop", () => {
  const modalSrc = fs.readFileSync(
    path.join(ROOT, "components/pricing/modal.tsx"),
    "utf-8",
  );
  assert.match(modalSrc, /toast\.dismiss\(\)/);

  const mobileModalSrc = fs.readFileSync(
    path.join(ROOT, "components/pricing/mobile-starter-pricing-modal.tsx"),
    "utf-8",
  );
  assert.match(mobileModalSrc, /toast\.dismiss\(\)/);

  const subSrc = fs.readFileSync(
    path.join(ROOT, "services/subscription.ts"),
    "utf-8",
  );
  assert.match(subSrc, /provider === "anyway" \|\| provider === "whop"/);
});

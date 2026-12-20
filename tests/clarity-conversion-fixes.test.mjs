import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import vm from "node:vm";
import { createRequire } from "node:module";

const ROOT = process.cwd();
const require = createRequire(import.meta.url);
const ts = require("typescript");

function loadTsModule(relativePath, mocks = {}, globals = {}) {
  const source = fs.readFileSync(path.join(ROOT, relativePath), "utf8");
  const code = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
    },
  }).outputText;
  const mod = { exports: {} };
  vm.runInNewContext(code, {
    module: mod,
    exports: mod.exports,
    require: (id) => (id in mocks ? mocks[id] : require(id)),
    console,
    process,
    URL,
    Date,
    crypto: globalThis.crypto,
    TextEncoder,
    ...globals,
  });
  return mod.exports;
}

test("Fix 1 (P0): stale processing image generations reconcile safely before reading user credits", async () => {
  const modelSrc = fs.readFileSync(
    path.join(ROOT, "models/image-generation.ts"),
    "utf8",
  );
  assert.match(
    modelSrc,
    /export async function findStaleProcessingImageGenerationsForUser\(/,
  );
  assert.match(modelSrc, /\.eq\("status",\s*ImageGenerationStatus\.Processing\)/);
  assert.match(modelSrc, /\.lt\("created_at",\s*olderThanIso\)/);

  const syncedUuids = [];
  const staleRows = [
    { uuid: "gen-stale-1", status: "processing", user_uuid: "user-1" },
    { uuid: "gen-stale-2", status: "processing", user_uuid: "user-1" },
  ];

  const statusMod = loadTsModule("lib/image-generation-status.ts", {
    "@/lib/content-moderation-output": {
      resumeModeratedOutput: async () => {},
      readModeratedTask: async () => ({}),
    },
    "@/models/image-generation": {
      claimImageProviderPoll: async () => undefined,
      findImageGenerationByUuid: async () => undefined,
      findStaleProcessingImageGenerationsForUser: async (
        userUuid,
        olderThanIso,
        limit,
      ) => {
        assert.equal(userUuid, "user-1");
        assert.equal(limit, 3);
        assert.ok(Date.parse(olderThanIso) < Date.now());
        return staleRows;
      },
      ImageGenerationStatus: {
        Pending: "pending",
        Moderating: "moderating",
        Processing: "processing",
        Completed: "completed",
        Failed: "failed",
      },
    },
    "@/models/db": {
      getSupabaseClient: () => ({}),
      getTableName: (name) => name,
    },
    "@/lib/image-provider-adapters": {
      queryGrsaiImageTask: async () => ({ status: "processing", rawState: "processing" }),
      queryKieImageTask: async () => ({ status: "processing", rawState: "processing" }),
    },
    "@/lib/grsai-kie-image-fallback": {
      handleGrsaiFailure: async () => undefined,
      handleKieFailure: async () => undefined,
      requestParamsFromRecord: () => ({}),
      startKieFallback: async () => undefined,
    },
    "@/lib/image-generation-finalizer": {
      completeImageGenerationFromProvider: async () => ({}),
      failImageGenerationAndRefundOnce: async () => {},
      reconcileImageGenerationRefund: async () => {},
    },
    "@/lib/routed-image-generation": {
      isRoutedImageGeneration: () => true,
      syncRoutedImageGenerationStatus: async (rec) => {
        syncedUuids.push(rec.uuid);
        if (rec.uuid === "gen-stale-1") {
          throw new Error("simulated transient error");
        }
        return rec;
      },
    },
  });

  // Must not throw even when one record fails, and must continue reconciling remaining records.
  const count = await statusMod.reconcileStaleUserImageGenerations("user-1");
  assert.deepEqual(syncedUuids, ["gen-stale-1", "gen-stale-2"]);
  assert.equal(count, 1);

  for (const routeFile of [
    "app/api/get-user-info/route.ts",
    "app/api/get-user-credits/route.ts",
  ]) {
    const src = fs.readFileSync(path.join(ROOT, routeFile), "utf8");
    const reconcileIdx = src.indexOf(
      "await reconcileStaleUserImageGenerations(user_uuid)",
    );
    const creditsIdx = src.indexOf("await getUserCredits(user_uuid)");
    assert.ok(reconcileIdx > 0, `${routeFile} must call reconcileStaleUserImageGenerations`);
    assert.ok(
      reconcileIdx < creditsIdx,
      `${routeFile} must reconcile stale generations before getUserCredits`,
    );
  }
});

test("Fix 2 (P1): missing cf-ipcountry no longer defaults isEU to true and mutes Clarity/GA4", () => {
  const layoutSrc = fs.readFileSync(
    path.join(ROOT, "app/[locale]/layout.tsx"),
    "utf8",
  );
  assert.match(
    layoutSrc,
    /const isEU = countryInfo \? isEuropeanCountry\(countryInfo\.country_code\) : false;/,
  );
  assert.doesNotMatch(
    layoutSrc,
    /const isEU = countryInfo \? isEuropeanCountry\(countryInfo\.country_code\) : true;/,
  );
});

test("Fix 3 (P1): direct guest checkout writes site_key='affinitystudio', signup_domain, signin_ip, country_code; mobile modal defaults to one-time $4.99 and passes Whop analyticsContext", async () => {
  const insertedUsers = [];
  const prevAuthSecret = process.env.AUTH_SECRET;
  process.env.AUTH_SECRET = "test-guest-secret-key-for-unit-test";
  try {
    const guestMod = loadTsModule("lib/guest-checkout-session.ts", {
      "next/headers": {
        cookies: async () => ({ get: () => undefined }),
      },
      "@/models/user": {
        findUserByUuid: async () => undefined,
        insertUser: async (u) => {
          insertedUsers.push(u);
          return u;
        },
      },
      "@/models/db": {
        getSupabaseClient: () => ({}),
        getTableName: (n) => n,
      },
    });

    const req = new Request("https://www.affinitystudio.org/api/whop/checkout", {
      method: "POST",
      headers: {
        "cf-connecting-ip": "203.0.113.42",
        "cf-ipcountry": "us",
      },
    });
    const guest = await guestMod.ensureZeroCreditCheckoutGuest(
      req,
      "affinitystudio.org",
    );
    assert.ok(guest.userUuid);
    assert.equal(insertedUsers.length, 1);
    assert.equal(insertedUsers[0].site_key, "affinitystudio");
    assert.equal(insertedUsers[0].signup_domain, "affinitystudio.org");
    assert.equal(insertedUsers[0].signin_ip, "203.0.113.42");
    assert.equal(insertedUsers[0].country_code, "US");
  } finally {
    if (prevAuthSecret === undefined) delete process.env.AUTH_SECRET;
    else process.env.AUTH_SECRET = prevAuthSecret;
  }

  const modalSrc = fs.readFileSync(
    path.join(ROOT, "components/pricing/mobile-starter-pricing-modal.tsx"),
    "utf8",
  );
  assert.match(
    modalSrc,
    /const DEFAULT_PURCHASE_TYPE:\s*PurchaseType\s*=\s*"one-time";/,
  );
  assert.match(modalSrc, /<WhopPricingCheckout[\s\S]*analyticsContext=\{\{/);
  assert.match(modalSrc, /pricing_surface:\s*"modal"/);
  assert.match(modalSrc, /modal_variant:\s*"mobile_starter"/);
  assert.match(modalSrc, /pricing_group:\s*activeGroup/);
});

test("Fix 4 (P1): Open Studio header buttons scroll to #studio and focus prompt on homepage to eliminate Dead Click", () => {
  const headerSrc = fs.readFileSync(
    path.join(ROOT, "components/sites/affinity-studio/header.tsx"),
    "utf8",
  );
  assert.match(headerSrc, /handleOpenStudioClick/);
  assert.match(headerSrc, /isActive\("\/"\)/);
  assert.match(headerSrc, /event\.preventDefault\(\)/);
  assert.match(headerSrc, /getElementById\("studio"\)/);
  assert.match(headerSrc, /textarea\.home-image-creator__prompt/);
  assert.match(headerSrc, /scrollIntoView\(/);
  assert.match(headerSrc, /\.focus\(/);
  const handlerCalls = headerSrc.match(/handleOpenStudioClick\(/g) || [];
  assert.ok(
    handlerCalls.length >= 2,
    "Both desktop and mobile Open Studio buttons must wire handleOpenStudioClick",
  );
});

test("Fix 5 (P1): /api/stock-image-match is gated behind NEXT_PUBLIC_STOCK_IMAGE_FALLBACK_ENABLED === 'true'", () => {
  const uploadSrc = fs.readFileSync(
    path.join(ROOT, "components/blocks/upload-section/index.tsx"),
    "utf8",
  );
  assert.match(
    uploadSrc,
    /process\.env\.NEXT_PUBLIC_STOCK_IMAGE_FALLBACK_ENABLED\s*===\s*"true"[\s\S]{0,400}\/api\/stock-image-match/,
  );
});

test("Fix 6 (P1): browser image tools gate 4x upscale and multi-image Download All behind Pro modal while keeping 2x and single download free", () => {
  const toolSrc = fs.readFileSync(
    path.join(ROOT, "components/blocks/browser-image-tools/index.tsx"),
    "utf8",
  );
  assert.match(toolSrc, /value === 4 && !isPaidUser/);
  assert.match(toolSrc, /trigger:\s*"upscale_4x"/);
  assert.match(toolSrc, /completed\.length > 1 && !isPaidUser/);
  assert.match(toolSrc, /trigger:\s*"download_all"/);
  assert.match(toolSrc, /BrowserToolUpgradeClicked/);
  assert.match(toolSrc, /setShowPricingModal\(true\)/);
  // Single-image download remains ungated
  const downloadFn = toolSrc.slice(
    toolSrc.indexOf("const download = async"),
    toolSrc.indexOf("const downloadAll = async"),
  );
  assert.doesNotMatch(downloadFn, /setShowPricingModal/);
});

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const readSource = (path) =>
  readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("image routes use funded GRSAI primary for T2I and fast KIE primary for photo edits", async () => {
  const source = await readSource("lib/image-generation-routing.ts");
  const compact = source.replace(/\s+/g, " ");

  assert.match(compact, /free_t2i: \{ primary: \{ provider: "grsai", model: GRSAI_PRIMARY_IMAGE_MODEL \}, fallback: \{ provider: "evolink", model: EVOLINK_Z_IMAGE_MODEL \}, finalFallback: \{ provider: "replicate", model: REPLICATE_FLUX_KLEIN_MODEL,? \}, ultimateFallback: \{ provider: "replicate", model: REPLICATE_SDXL_LIGHTNING_MODEL/);
  assert.match(compact, /paid_t2i: \{ primary: \{ provider: "grsai", model: GRSAI_PRIMARY_IMAGE_MODEL \}, fallback: \{ provider: "evolink", model: EVOLINK_Z_IMAGE_MODEL \}, finalFallback: \{ provider: "replicate", model: REPLICATE_FLUX_KLEIN_MODEL,? \}/);
  assert.match(compact, /free_edit: \{ primary: \{ provider: "kie", model: KIE_NANO_BANANA_EDIT_MODEL \}, fallback: \{ provider: "grsai", model: GRSAI_PRIMARY_IMAGE_MODEL \}/);
  assert.match(compact, /paid_edit: \{ primary: \{ provider: "kie", model: KIE_NANO_BANANA_EDIT_MODEL \}, fallback: \{ provider: "grsai", model: GRSAI_PRIMARY_IMAGE_MODEL \}/);
});

test("Siray, Runware and fal have isolated provider contracts", async () => {
  const [runtime, siray, runware, fal, env, migration, sirayMigration] = await Promise.all([
    readSource("lib/routed-image-generation.ts"),
    readSource("lib/image-providers/siray-z-image.ts"),
    readSource("lib/image-providers/runware-z-image.ts"),
    readSource("lib/image-providers/fal-z-image.ts"),
    readSource(".env.example"),
    readSource("data/migrate_phototea_runware_fal_z_image.sql"),
    readSource("data/migrate_phototea_siray_z_image.sql"),
  ]);

  assert.match(siray, /createSirayZImageTask/);
  assert.match(siray, /querySirayZImageTask/);
  assert.match(siray, /alibaba\/z-image-turbo-t2i/);
  assert.doesNotMatch(siray, /webhook|callbackUrl/);
  assert.match(runware, /createRunwareZImageTask/);
  assert.match(runware, /queryRunwareZImageTask/);
  assert.match(runware, /taskType: "getResponse"/);
  assert.match(fal, /createFalZImageTask/);
  assert.match(fal, /queryFalZImageTask/);
  assert.match(fal, /FAL_Z_IMAGE_EDIT_MODEL/);
  assert.match(runtime, /runware_task_id/);
  assert.match(runtime, /siray_task_id/);
  assert.match(runtime, /fal_request_id/);
  assert.match(env, /RUNWARE_API_KEY/);
  assert.match(env, /SIRAY_API_KEY/);
  assert.match(env, /FAL_KEY/);
  assert.match(migration, /runware_task_id/);
  assert.match(migration, /fal_request_id/);
  assert.match(sirayMigration, /siray_task_id/);

  await Promise.all([
    readSource("app/api/webhooks/runware/routed-image/[generationId]/[attemptNo]/[token]/route.ts"),
    readSource("app/api/webhooks/fal/routed-image/[generationId]/[attemptNo]/[token]/route.ts"),
  ]);
});

test("shared lifecycle still owns R2 completion, retry/fallback, refund, and duplicate submission", async () => {
  const [runtime, submission, finalizer] = await Promise.all([
    readSource("lib/routed-image-generation.ts"),
    readSource("lib/image-generation-submission.ts"),
    readSource("lib/image-generation-finalizer.ts"),
  ]);

  assert.match(runtime, /downloadValidateAndStoreGeneratedImage/);
  assert.match(runtime, /claimNextRouteStage/);
  assert.match(runtime, /claimCreateRetry/);
  assert.match(runtime, /failImageGenerationAndRefundOnce/);
  assert.match(submission, /findImageGenerationByUuid\(input\.generationId\)/);
  assert.match(submission, /return \{ record: existing, created: false as const \}/);
  assert.match(finalizer, /refund_status/);
});

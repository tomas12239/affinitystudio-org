# Regional image moderation

The shared `lib/regional-presentation-policy.ts` matcher selects both the restricted homepage presentation and required image review. The presentation-only account override does not bypass moderation. Matching IP, time zone, or any browser language is sufficient; Japanese/Korean language alone does not match. Existing local safety checks still run, including their conservative handling of missing signals.

## Behavior

- New matching image requests enter input review even while `MODERATION_ENABLED` is false. Nonmatching requests and video retain their existing center policy.
- Prompt and reference images must receive `allow` before generation/credit reservation. Pending review returns 202; a strict review error/timeout returns 503 without provider submission. Retrying an existing envelope retains its saved strictness and request identity.
- Output must receive `allow` before delivery. A strict output block or technical failure finalizes without a URL and refunds paid credits exactly once. A user may start a new generation after this terminal failure.
- Standard/routed/selected models and legacy KIE/GRSAI endpoints use the existing durable review envelope and output finalizers. Stock-image substitution is skipped for matching requests. The unused demo endpoint declines matching requests rather than returning unreviewed media.
- Matching free-image requests bootstrap a signed, HTTP-only anonymous review session, then use `/api/free-image/generate` and `/api/free-image/status`. Generation runs on the server; the browser never receives the provider's unreviewed URL. Input review precedes free quota consumption. A saved private candidate permits output review recovery. Lost submission responses are followed by status lookup, not a second generation request.
- Free connected Hugging Face requests also enter the reviewed path when matching. Nonmatching free-image behavior remains unchanged. Reference images and generated images are reviewed; no real generation calls are used in automated tests.

## Deployment order

1. Verify the actual production database and Worker account (local configuration is not proof of deployment).
2. Ensure the existing content-moderation schema and fail-open delta are installed, then apply `data/migrate_phototea_regional_moderation.sql`. This replaces the output guard/finalizer; it preserves non-strict legacy behavior and makes strict technical failures refund without delivery.
3. Verify the Worker has valid `MODERATION_SITE_API_KEY`, `MODERATION_USER_HASH_KEY` (at least 16 characters for the anonymous session), `MODERATION_RECOVERY_KEY`, and the correct `MODERATION_CENTER_URL`. Do not expose their values. Missing review configuration fails closed for matching traffic.
4. Deploy the application only with deployment authorization. Verify input allow/block/outage, private output pending/block/error, recovery, no double generation, and one-time refunds using documented sandbox/mocked fixtures.

The database migration and application deployment are separate steps. Local implementation or a push does not prove that production has been updated. Browser language/timezone remain visitor-provided signals; trusted country comes from Cloudflare, never a JSON body field.

## Verification (2026-10-14)

- Moderation/database/free-image and image/video region tests: 71 passed, using mocked providers and a temporary PGlite database.
- Regional presentation desktop/mobile checks: 48 passed. Reviewed free-image success/outage interaction checks: 4 passed across desktop and mobile, including translation wrappers and overflow assertions.
- Type checking passed in a source-only verification copy using the existing dependencies. The original workspace's `pnpm qa` encounters unrelated TypeScript files through `node_modules.privacy-original-link`.
- In the verification copy, `pnpm qa --max-failures=1` passed type checking and the selected-image, face-swap, and public-tool-boundary stages, then stopped at `tests/e2e/anyway-only-pricing.spec.ts:77`: another element intercepts the billing radio's click. The full QA gate is therefore not green; this pricing interaction was not changed by this feature.
- On 2026-10-14, the regional migration was applied transactionally to the production-configured Supabase project `cpivfosgtrdxrgwqpzgc`, using only the `phototea_` schema objects. Both replacement function definitions were read back and confirmed to contain the strict regional branch. The previous definitions were saved locally to `/tmp/phototea-regional-functions-before.sql` before migration. No application deployment or real paid generation was performed. Application production version remains unverified because the available Cloudflare authentication does not match the configured project account.

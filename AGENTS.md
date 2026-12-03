# Seed Imagine development and QA rules

## Working principles

- Keep changes scoped to the requested behavior and preserve unrelated worktree changes.
- Define observable acceptance criteria before editing code.
- Prefer the smallest implementation that satisfies those criteria.
- Do not weaken SEO metadata, canonical URLs, structured data, crawlability, or server-rendered content to fix a client-side issue.

## Tests required for every feature change

- Add or update the narrowest automated test that would fail before the change and pass after it.
- UI changes must be checked in both the `desktop-chromium` and `mobile-chromium` Playwright projects.
- On mobile, verify there is no horizontal overflow, clipped action, accidental input focus/keyboard opening, or modal behind another layer.
- Components that interact with user text must remain safe when browser translation inserts wrapper `font` or `span` nodes.
- Public-page changes must retain title, description, canonical URL, indexability, and structured data.
- Generated-media workflows must test success, provider failure, retry, credit refund, and duplicate-submit protection when those paths are touched.
- Never use a real paid generation request in an automated test. Mock provider calls or use a documented sandbox fixture.

## Verification commands

- During development: `pnpm typecheck` and the relevant Playwright spec/project.
- Before handoff: `pnpm qa`.
- Before deployment: `pnpm qa:predeploy`.
- Install the local browser once with `pnpm exec playwright install chromium`.
- Do not deploy production automatically. A passing predeploy check is a gate, not deployment authorization.

## Failure handling

- Never hide a failing test by deleting it, adding broad skips, or loosening a meaningful assertion.
- Report the exact failing command and cause when the failure is environmental or pre-existing.
- Store Playwright traces, screenshots, and videos only in ignored test output directories.

## Blog illustration requirements

- Every blog post must have a relevant cover image displayed both on the blog list card and the article detail page, plus explanatory images within the article where they support the content. Text-only cards or text storyboards do not replace these images.
- Use original or authorized assets. Label generated concepts and illustrations clearly; never present them as tested model outputs or actual before/after evidence.
- Supply descriptive alt text, intrinsic width/height, and captions for explanatory images. Lazy-load below-the-fold images and visually check desktop/mobile rendering, image loading and cropping before handoff.
- Keep blog imagery relevant to the section. Treat missing cover/body illustrations as unfinished editorial work, not an optional follow-up.

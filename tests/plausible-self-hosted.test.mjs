import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("uses the site-specific self-hosted Plausible tracker everywhere", async () => {
  const [analytics, legalLayout, rootLayout] = await Promise.all([
    read("components/analytics/conditional-analytics.tsx"),
    read("app/(legal)/layout.tsx"),
    read("app/[locale]/layout.tsx"),
  ]);
  const tracker =
    "https://plausible-production-dc2b.up.railway.app/js/pa-5Ju0FV0Z5QzGw2RJmEO-R.js";

  assert.ok(analytics.includes(tracker));
  assert.ok(legalLayout.includes(tracker));
  assert.match(analytics, /window\.plausible\.init\(\)/);
  assert.match(legalLayout, /plausible\.init\(\)/);
  assert.match(rootLayout, /plausible-production-dc2b\.up\.railway\.app/);
  assert.doesNotMatch(
    `${analytics}\n${legalLayout}\n${rootLayout}`,
    /https?:\/\/plausible\.io/,
  );
});

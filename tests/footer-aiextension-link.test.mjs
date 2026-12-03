import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const footer = readFileSync(
  new URL("../components/phase-one-footer.tsx", import.meta.url),
  "utf8",
);
const footerPartners = readFileSync(
  new URL("../components/blocks/footer/footer-partners.tsx", import.meta.url),
  "utf8",
);
const legacyFooter = readFileSync(
  new URL("../components/blocks/footer/index.tsx", import.meta.url),
  "utf8",
);
const partnerPage = readFileSync(
  new URL("../app/[locale]/(default)/directory-partners/page.tsx", import.meta.url),
  "utf8",
);
const robotsRoute = readFileSync(
  new URL("../app/robots.txt/route.ts", import.meta.url),
  "utf8",
);

test("footer exposes the Photo Tea AIExtension badge as a crawlable 15px link", () => {
  assert.match(footer, /href="https:\/\/aiextension\.ai\/photo-tea"/);
  assert.match(
    footer,
    /src="https:\/\/aiextension\.ai\/badges\/aiextension-light\.svg"/,
  );
  assert.match(footer, /style=\{\{ height: 15, width: "auto" \}\}/);
  assert.doesNotMatch(
    footer.match(
      /<a[\s\S]*?href="https:\/\/aiextension\.ai\/photo-tea"[\s\S]*?>/,
    )?.[0] ?? "",
    /nofollow/,
  );
});

test("linked partner page exposes the exact badge without blocking crawlers", () => {
  assert.match(partnerPage, /href="https:\/\/aiextension\.ai\/photo-tea"/);
  assert.match(partnerPage, /height: 15/);
  assert.match(partnerPage, /rel="noopener"/);
  assert.doesNotMatch(partnerPage, /nofollow/);
  assert.doesNotMatch(robotsRoute, /Disallow: \/directory-partners\.html/);
  assert.match(footerPartners, /href="\/directory-partners"/);
  assert.match(legacyFooter, /href="\/directory-partners"/);
});

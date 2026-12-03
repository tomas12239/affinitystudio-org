import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const projectRoot = fileURLToPath(new URL("..", import.meta.url));

function listFiles(path) {
  return readdirSync(path).flatMap((entry) => {
    const target = `${path}/${entry}`;
    return statSync(target).isDirectory() ? listFiles(target) : [target];
  });
}

test("Photo Tea phase-one sitemap is driven by the public route allowlist", () => {
  const routes = read("lib/phase-one-routes.ts");
  const sitemap = read("app/sitemap.ts");

  for (const pathname of [
    '"/"',
    '"/about"',
    '"/pricing"',
    '"/privacy-policy"',
    '"/refund-policy"',
    '"/terms-of-service"',
  ]) {
    assert.ok(routes.includes(pathname), `${pathname} should be public`);
  }

  assert.match(sitemap, /PHASE_ONE_PUBLIC_PATHS/);
  assert.doesNotMatch(sitemap, /blogPosts|nano-banana|free-video-generator/);
  const publicPathBlock = routes.match(
    /PHASE_ONE_PUBLIC_PATHS\s*=\s*\[([\s\S]*?)\]\s*as const/,
  )?.[1] || "";
  assert.equal(
    [...publicPathBlock.matchAll(/"\/[^"]*"/g)].length,
    6,
    "phase-one sitemap allowlist should contain exactly six paths",
  );
});

test("hidden marketing routes are gated without deleting infrastructure routes", () => {
  const middleware = read("middleware.ts");
  const routes = read("lib/phase-one-routes.ts");

  assert.match(middleware, /isPhaseOneHiddenMarketingPath/);
  assert.match(middleware, /NextResponse\.rewrite\(new URL\("\/", request\.url\)\)/);
  assert.match(routes, /"\/auth"/);
  assert.match(routes, /"\/pay-success"/);
  assert.match(routes, /"\/my-images"/);
});

test("phase-one sidebar exposes My Creations without indexing it", () => {
  const navigation = read("components/blocks/landing-sidebar/navigation.ts");
  const routes = read("lib/phase-one-routes.ts");

  assert.match(
    navigation,
    /id: "account",[\s\S]*?id: "my-creations",[\s\S]*?href: "\/my-images"/,
  );
  assert.doesNotMatch(navigation, /id: "account",\s*enabled: false/);

  const publicPathBlock = routes.match(
    /PHASE_ONE_PUBLIC_PATHS\s*=\s*\[([\s\S]*?)\]\s*as const/,
  )?.[1] || "";
  assert.doesNotMatch(publicPathBlock, /"\/my-images"/);
});

test("all non-public pages default to noindex, follow", () => {
  const routes = read("lib/phase-one-routes.ts");
  const middleware = read("middleware.ts");
  const rootLayout = read("app/[locale]/layout.tsx");
  const robots = read("app/robots.txt/route.ts");

  assert.match(routes, /isPhaseOnePublicPath/);
  assert.match(middleware, /X-Robots-Tag/);
  assert.match(middleware, /noindex, follow/);
  assert.match(middleware, /NextResponse\.rewrite\(new URL\("\/", request\.url\)\)/);
  assert.doesNotMatch(middleware, /NextResponse\.redirect\(new URL\("\/", request\.url\)/);
  assert.match(rootLayout, /robots:\s*\{\s*index: false,\s*follow: true/s);
  assert.doesNotMatch(robots, /PHASE_ONE_HIDDEN_MARKETING_PATHS/);
  assert.doesNotMatch(robots, /Disallow: \/(?:admin|auth|my-)/);
  assert.match(robots, /Disallow: \/api\//);

  const allowedIndexFiles = new Set([
    `${projectRoot}/app/(legal)/layout.tsx`,
    `${projectRoot}/app/[locale]/(default)/page.tsx`,
    `${projectRoot}/app/[locale]/(default)/about/page.tsx`,
    `${projectRoot}/app/[locale]/(default)/pricing/page.tsx`,
  ]);

  for (const file of listFiles(`${projectRoot}/app`)) {
    if (allowedIndexFiles.has(file)) continue;
    if (!/\.(?:ts|tsx|mdx)$/.test(file)) continue;
    assert.doesNotMatch(
      readFileSync(file, "utf8"),
      /\bindex:\s*true/,
      `${file.slice(projectRoot.length + 1)} must not opt into indexing`,
    );
  }

  for (const file of listFiles(`${projectRoot}/app`)) {
    if (!/\.(?:ts|tsx|mdx)$/.test(file)) continue;
    assert.doesNotMatch(
      readFileSync(file, "utf8"),
      /follow:\s*false/,
      `${file.slice(projectRoot.length + 1)} must keep link discovery enabled`,
    );
  }
});

test("Photo Tea owns the canonical brand and domain", () => {
  const seo = read("lib/seo.ts");
  const rootLayout = read("app/[locale]/layout.tsx");
  const homepage = read("app/[locale]/(default)/page.tsx");
  const legalLayout = read("app/(legal)/layout.tsx");
  const robots = read("app/robots.txt/route.ts");

  assert.match(seo, /https:\/\/www\.phototea\.art/);
  assert.match(seo, /SITE_NAME = "Photo Tea"/);
  assert.match(seo, /SITE_TITLE = `\$\{SITE_NAME\}: AI Photo Editor/);
  assert.match(seo, /AI photo editor/);
  assert.match(seo, /AI image generator/i);
  const description = seo.match(/SITE_DESCRIPTION\s*=\s*\n?\s*"([^"]+)"/)?.[1];
  assert.ok(description, "site description should be defined");
  assert.ok(description.length <= 160, "site description should not exceed 160 characters");
  assert.doesNotMatch(
    `${seo}\n${rootLayout}\n${homepage}\n${legalLayout}`,
    /SITE_KEYWORDS|keywords:/,
  );
  assert.match(robots, /\$\{BASE_URL\.replace/);
  assert.doesNotMatch(
    `${seo}\n${rootLayout}\n${homepage}\n${robots}`,
    /seedimagine\.com|www\.seedimagine\.com/i,
  );
});

test("environment templates use the Photo Tea domain without committed secrets", () => {
  const envExample = read(".env.example");
  const wranglerExample = read("wrangler.toml.example");
  const googleAnalytics = read("components/analytics/google-analytics.tsx");
  const conditionalAnalytics = read("components/analytics/conditional-analytics.tsx");

  for (const key of [
    "NEXT_PUBLIC_WEB_URL",
    "NEXT_PUBLIC_BASE_URL",
    "NEXT_PUBLIC_APP_URL",
    "NEXT_PUBLIC_PROJECT_NAME",
    "APP_URL",
    "AUTH_URL",
    "NEXTAUTH_URL",
    "AUTH_SECRET",
  ]) {
    assert.match(envExample, new RegExp(`^${key}\\s*=`, "m"));
  }

  assert.match(envExample, /https:\/\/www\.phototea\.art/);
  assert.match(envExample, /NEXT_PUBLIC_PROJECT_NAME\s*=\s*"Photo Tea"/);
  assert.match(envExample, /^AUTH_SECRET\s*=\s*""$/m);
  assert.match(
    envExample,
    /^AUTH_GOOGLE_ID\s*=\s*"795569333990-f77bnphludfrbjlub5s02m9g8qr2uv7a\.apps\.googleusercontent\.com"$/m,
  );
  assert.match(
    envExample,
    /^NEXT_PUBLIC_AUTH_GOOGLE_ID\s*=\s*"795569333990-f77bnphludfrbjlub5s02m9g8qr2uv7a\.apps\.googleusercontent\.com"$/m,
  );
  assert.match(envExample, /^AUTH_GOOGLE_SECRET\s*=\s*""$/m);
  assert.match(envExample, /^STORAGE_BUCKET\s*=\s*"phototea"$/m);
  assert.match(
    envExample,
    /^STORAGE_DOMAIN\s*=\s*"https:\/\/pub-493b48089f3141ea8218e87f9282f46d\.r2\.dev"$/m,
  );
  assert.match(
    envExample,
    /^NEXT_PUBLIC_STORAGE_DOMAIN\s*=\s*"https:\/\/pub-493b48089f3141ea8218e87f9282f46d\.r2\.dev"$/m,
  );
  assert.match(envExample, /^STORAGE_ACCESS_KEY\s*=\s*""$/m);
  assert.match(envExample, /^STORAGE_SECRET_KEY\s*=\s*""$/m);
  assert.match(envExample, /^DB_TABLE_PREFIX\s*=\s*"phototea_"$/m);
  assert.match(
    envExample,
    /^NEXT_PUBLIC_GOOGLE_ANALYTICS_ID\s*=\s*"G-4GM0S3QCM7"$/m,
  );
  assert.match(
    envExample,
    /^NEXT_PUBLIC_MICROSOFT_ANALYTICS_ID\s*=\s*"yom5ui30mi"$/m,
  );
  assert.match(googleAnalytics, /G-4GM0S3QCM7/);
  assert.match(conditionalAnalytics, /G-4GM0S3QCM7/);
  assert.doesNotMatch(
    `${envExample}\n${googleAnalytics}\n${conditionalAnalytics}`,
    /G-D23QSJXC42|xpbr5gni6s/,
  );
  assert.doesNotMatch(envExample, /seedimagine|seedance2/i);
  assert.match(wranglerExample, /^name\s*=\s*"phototea"$/m);
});

test("the tracked Cloudflare config includes the OpenNext R2 cache binding", () => {
  const wrangler = JSON.parse(read("wrangler.jsonc"));
  const packageJson = JSON.parse(read("package.json"));

  assert.equal(wrangler.account_id, "fefeac8f96b40b67435876eb43b2c73d");
  assert.equal(wrangler.main, "cloudflare-worker.ts");
  assert.equal(wrangler.keep_vars, true);
  assert.equal(packageJson.scripts.build, "pnpm cf:build");
  assert.deepEqual(wrangler.r2_buckets, [
    {
      binding: "NEXT_INC_CACHE_R2_BUCKET",
      bucket_name: "phototea",
    },
  ]);
});

test("the public pricing page uses Photo Tea metadata", () => {
  const pricing = read("app/[locale]/(default)/pricing/page.tsx");
  const about = read("app/[locale]/(default)/about/page.tsx");

  assert.match(pricing, /buildCanonical\(locale, "pricing"\)/);
  assert.doesNotMatch(pricing, /SITE_KEYWORDS|keywords:/);
  assert.doesNotMatch(pricing, /Seed Imagine/);
  assert.match(about, /href="\/pricing"/);
  assert.doesNotMatch(about, /href="\/#pricing"/);
});

test("homepage SEO copy covers core, long-tail, and scenario keywords", () => {
  const homepage = read("app/[locale]/(default)/page.tsx");
  const content = read("components/blocks/home-seo-content.tsx");
  const messages = JSON.parse(read("i18n/messages/en.json"));
  const photoEditorContent = JSON.stringify({ ...messages.photoTeaHome, metadata: messages.metadata, hero: messages.hero });
  const combined = `${homepage}\n${content}\n${photoEditorContent}`;

  for (const phrase of [
    "AI Image Generator",
    "Free AI Photo Editor",
    "AI image editor with prompt",
    "generate images from text",
    "reference image",
    "product photos",
    "social media graphics",
    "background removal",
    "object removal",
  ]) {
    assert.match(combined, new RegExp(phrase, "i"));
  }

  for (const phrase of [
    "What Can You Do with an AI Image Editor Online?",
    "Name important faces, product details, text, and framing to keep",
    "preserving the packaging",
    "Check faces, text, edges, and colors in the edited photo",
  ]) {
    assert.match(photoEditorContent, new RegExp(phrase, "i"));
  }

  const primaryKeywordUses = photoEditorContent.match(/AI photo editor/gi)?.length || 0;
  assert.ok(primaryKeywordUses >= 8, "AI photo editor should appear naturally across the homepage");
  assert.ok(primaryKeywordUses <= 32, "AI photo editor should not be overused");
  assert.match(photoEditorContent, /AI Picture Editor/i);
});

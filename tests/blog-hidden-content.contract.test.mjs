import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const posts = JSON.parse(read("data/blog/posts.json"));

test("unpublished blog content remains complete without becoming indexable", () => {
  assert.ok(posts.length >= 2);
  assert.equal(new Set(posts.map((post) => post.slug)).size, posts.length);

  for (const post of posts) {
    assert.ok(post.slug && post.title && post.description && post.author && post.date);
    assert.ok(post.html.includes("<h1>"));
    assert.ok(post.html.includes("<h2>"));
    assert.ok(existsSync(`${root}/public${post.cover}`), `${post.cover} must exist`);

    for (const image of post.html.matchAll(/<img\s+([^>]+)>/g)) {
      assert.match(image[1], /\balt="[^"]+"/);
      assert.match(image[1], /\bwidth="\d+"/);
      assert.match(image[1], /\bheight="\d+"/);
    }
  }

  const routes = read("lib/phase-one-routes.ts");
  const metadata = read("lib/blog.ts");
  const sitemap = read("app/sitemap.ts");
  const publicPaths = routes.match(
    /PHASE_ONE_PUBLIC_PATHS\s*=\s*\[([\s\S]*?)\]\s*as const/,
  )?.[1] || "";

  assert.doesNotMatch(publicPaths, /"\/blog"/);
  assert.match(
    metadata,
    /robots:\s*\{\s*index:\s*false,\s*follow:\s*true\s*\}/,
  );
  assert.match(sitemap, /PHASE_ONE_PUBLIC_PATHS/);
  assert.doesNotMatch(sitemap, /blogPosts/);
});

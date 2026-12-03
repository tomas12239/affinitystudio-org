import assert from "node:assert/strict";
import test from "node:test";
import { auditPublicToolBoundary } from "../scripts/audit-public-tool-boundary.mjs";

function fixture(files) {
  return async url => {
    const path = new URL(url).pathname;
    return new Response(files[path] ?? "Missing", { status: path in files ? 200 : 404 });
  };
}

test("reverse audit discovers a feature hidden only behind an enumerable runtime chunk", async () => {
  const result = await auditPublicToolBoundary("https://test.example/", { fetcher: fixture({
    "/": '<script src="/_next/static/chunks/webpack-test.js"></script>',
    "/_next/static/chunks/webpack-test.js": 'r.u=e=>"static/chunks/"+e+"."+({9840:"e682a46b736f02ea"})[e]+".js"',
    "/_next/static/chunks/9840.e682a46b736f02ea.js": 'fetch("/api/face-swap/generate")',
  }) });
  assert.equal(result.passed, false);
  assert.equal(result.scripts.length, 2);
  assert.equal(result.failures[0].reason, "feature-marker");
});

test("a native module loader with no selected address passes; address-only leaks fail", async () => {
  const src = `/_tools/${"a".repeat(64)}.js`;
  const files = {
    "/": '<script src="/_next/static/chunks/page.js"></script>',
    "/_next/static/chunks/page.js": 'async function load(src){return import(src)}',
  };
  assert.equal((await auditPublicToolBoundary("https://test.example/", { forbiddenAsset: src, fetcher: fixture(files) })).passed, true);
  files["/_next/static/chunks/page.js"] += `;const url="${src}";`;
  const result = await auditPublicToolBoundary("https://test.example/", { forbiddenAsset: src, fetcher: fixture(files) });
  assert.equal(result.passed, false);
  assert.equal(result.failures[0].reason, "selected-asset-address");
});

test("missing discovered scripts cannot be reported as a clean audit", async () => {
  await assert.rejects(() => auditPublicToolBoundary("https://test.example/", { fetcher: fixture({
    "/": '<script src="/_next/static/chunks/missing.js"></script>',
  }) }), /Script HTTP 404/);
});

test("runtime hash tables use their emitted dash separator, not an assumed dot", async () => {
  const result = await auditPublicToolBoundary("https://test.example/", { fetcher: fixture({
    "/": '<script src="/_next/static/chunks/webpack-test.js"></script>',
    "/_next/static/chunks/webpack-test.js": 'r.u=e=>"static/chunks/"+e+"-"+({3830:"e45fd65692dc3ddd"})[e]+".js"',
    "/_next/static/chunks/3830-e45fd65692dc3ddd.js": 'fetch("/api/face-swap/generate")',
  }) });
  assert.equal(result.passed, false);
  assert.equal(result.scripts.length, 2);
});

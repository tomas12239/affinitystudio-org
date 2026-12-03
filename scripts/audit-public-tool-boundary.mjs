import { pathToFileURL } from "node:url";

const markers = /face[-_ ]?swap|开始换脸|人脸参考图/i;

// Follow the same discovery route as an unauthenticated reverse-engineering
// pass: HTML scripts, then filenames derivable from the public webpack runtime.
export async function auditPublicToolBoundary(baseURL, { forbiddenAsset, fetcher = fetch } = {}) {
  const base = new URL(baseURL);
  const queue = [];
  const seen = new Set();
  const checked = [];
  const failures = [];
  function enqueue(value) {
    const url = new URL(value.replaceAll("&amp;", "&"), base);
    if (url.origin !== base.origin || seen.has(url.href)) return;
    seen.add(url.href);
    queue.push(url.href);
  }
  function check(url, body) {
    const match = body.match(markers);
    if (match) failures.push({ url, reason: "feature-marker", marker: match[0] });
    if (forbiddenAsset && (body.includes(forbiddenAsset) || body.includes(forbiddenAsset.split("/").pop().replace(/\.js$/, "")))) {
      failures.push({ url, reason: "selected-asset-address" });
    }
  }
  const response = await fetcher(base.href);
  if (!response.ok) throw new Error(`Home HTTP ${response.status}`);
  const html = await response.text();
  check(base.href, html);
  for (const match of html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)) enqueue(match[1]);
  if (!queue.length) throw new Error("No scripts discovered; audit is incomplete");
  while (queue.length) {
    if (seen.size > 256) throw new Error("Script discovery exceeded audit limit");
    const batch = queue.splice(0, 4);
    await Promise.all(batch.map(async url => {
      const response = await fetcher(url);
      if (!response.ok) throw new Error(`Script HTTP ${response.status}: ${url}`);
      const body = await response.text();
      checked.push({ url, bytes: Buffer.byteLength(body) });
      check(url, body);
      if (/\/webpack-[^/]+\.js(?:\?|$)/.test(url)) {
        for (const match of body.matchAll(/"(static\/chunks\/[^"\s]+\.js)"/g)) enqueue(`/_next/${match[1]}`);
        for (const table of body.matchAll(/"static\/chunks\/"\+\w+\+"([.-])"\+\(\{([^}]+)\}\)/g)) {
          for (const match of table[2].matchAll(/(?:^|,)(\d+):"([a-f0-9]{8,64})"/g)) {
            enqueue(`/_next/static/chunks/${match[1]}${table[1]}${match[2]}.js`);
          }
        }
      }
    }));
  }
  return { baseURL: base.href, checkedAt: new Date().toISOString(), scripts: checked, failures, passed: failures.length === 0 };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const result = await auditPublicToolBoundary(process.argv[2], { forbiddenAsset: process.argv[3] });
  console.log(JSON.stringify(result, null, 2));
  if (!result.passed) process.exitCode = 1;
}

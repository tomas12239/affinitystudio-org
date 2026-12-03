import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const handler = resolve(".open-next/server-functions/default/handler.mjs");
const source = readFileSync(handler, "utf8");
const matches = [...source.matchAll(/getMiddlewareManifest\(\)\s*\{[^{}]*\}/g)];

if (matches.length !== 1) {
  throw new Error(`Expected one Next middleware manifest loader, found ${matches.length}`);
}

const method = matches[0][0];
if (/\{\s*return\s+null\s*;?\s*\}/.test(method)) {
  console.log("OpenNext middleware manifest loader is already compatible");
} else if (method.includes("require(") && method.includes("middlewareManifestPath")) {
  writeFileSync(handler, source.replace(method, "getMiddlewareManifest(){return null}"));
  console.log("Patched OpenNext middleware manifest loader for Cloudflare");
} else {
  throw new Error("Unsupported Next middleware manifest loader; refusing to deploy");
}

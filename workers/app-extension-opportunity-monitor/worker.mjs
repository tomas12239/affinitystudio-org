import { aggregateApple, aggregateChrome, buildFeishuPayloads, createEmptyState, normalizeApple, parseChromeSearch } from "./analysis.mjs";

const STATE_KEY = "app-extension-opportunity-monitor-state-v1";
const COUNTRIES = ["us", "jp", "kr", "gb"];
const FEEDS = ["top-free", "top-paid"];
const CHROME_TERMS = ["AI", "image", "video", "photo editor", "ecommerce", "shopping", "YouTube", "screenshot", "PDF", "writing", "translator", "transcription", "summarizer", "productivity", "SEO", "marketing", "design", "automation", "email", "data scraper", "social media", "meeting", "research", "download"];

async function fetchJson(url, fetchImpl = fetch) { const response = await fetchImpl(url, { headers: { Accept: "application/json", "User-Agent": "SeedImagine-App-Extension-Monitor/1.0" } }); if (!response.ok) throw new Error(`${url} failed: ${response.status}`); return response.json(); }
async function fetchText(url, fetchImpl = fetch) { const response = await fetchImpl(url, { headers: { Accept: "text/html", "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/151 Safari/537.36" } }); if (!response.ok) throw new Error(`${url} failed: ${response.status}`); return response.text(); }

function modernEntries(body) { return body.feed?.results ?? []; }
function grossingEntries(body) { return (body.feed?.entry ?? []).map((entry) => ({ id: entry.id?.attributes?.["im:id"], name: entry["im:name"]?.label, artistName: entry["im:artist"]?.label, url: entry.id?.label, genres: [entry.category?.attributes?.label].filter(Boolean) })); }

async function fetchApple(fetchImpl) {
  const pages = [];
  for (const country of COUNTRIES) {
    for (const feed of FEEDS) pages.push((async () => ({ country, feed, entries: modernEntries(await fetchJson(`https://rss.marketingtools.apple.com/api/v2/${country}/apps/${feed}/100/apps.json`, fetchImpl)) }))());
    pages.push((async () => ({ country, feed: "top-grossing", entries: grossingEntries(await fetchJson(`https://itunes.apple.com/${country}/rss/topgrossingapplications/limit=100/json`, fetchImpl)) }))());
  }
  const settled = await Promise.allSettled(pages);
  const resolved = settled.filter((item) => item.status === "fulfilled").map((item) => item.value);
  if (!resolved.length) throw new Error("All App Store chart requests failed");
  const detailByCountry = {};
  for (const country of COUNTRIES) {
    const ids = [...new Set(resolved.filter((page) => page.country === country).flatMap((page) => page.entries.slice(0, 30).map((item) => item.id).filter(Boolean)))].slice(0, 30);
    let details = { results: [] };
    if (ids.length) {
      try { details = await fetchJson(`https://itunes.apple.com/lookup?country=${country}&id=${ids.join(",")}`, fetchImpl); } catch {}
    }
    detailByCountry[country] = new Map((details.results ?? []).map((item) => [String(item.trackId), item]));
  }
  return resolved.flatMap((page) => page.entries.map((entry, index) => normalizeApple(entry, { country: page.country, feed: page.feed, rank: index + 1, details: detailByCountry[page.country].get(String(entry.id)) ?? {} })));
}

async function fetchChrome(fetchImpl) {
  const pages = await Promise.allSettled(CHROME_TERMS.map(async (term) => parseChromeSearch(await fetchText(`https://chromewebstore.google.com/search/${encodeURIComponent(term)}`, fetchImpl), term)));
  const resolved = pages.filter((item) => item.status === "fulfilled").map((item) => item.value);
  if (!resolved.length) throw new Error("All Chrome Web Store search requests failed");
  return resolved.flat();
}

async function loadState(env) { if (!env.APP_EXTENSION_STATE) throw new Error("Missing APP_EXTENSION_STATE KV binding"); return (await env.APP_EXTENSION_STATE.get(STATE_KEY, "json")) ?? createEmptyState(); }
async function saveState(env, state) { await env.APP_EXTENSION_STATE.put(STATE_KEY, JSON.stringify(state)); }
async function sendToFeishu(url, payload, fetchImpl = fetch) { const response = await fetchImpl(url, { method: "POST", headers: { "content-type": "application/json; charset=utf-8" }, body: JSON.stringify(payload) }); const body = await response.text(); if (!response.ok) throw new Error(`Feishu failed: ${response.status} ${body.slice(0, 200)}`); const result = JSON.parse(body); if ((result.code ?? result.StatusCode ?? 0) !== 0) throw new Error(`Feishu rejected: ${body.slice(0, 200)}`); }

export async function runMonitor(env, { fetchImpl = fetch, now = new Date(), push = true } = {}) {
  const state = await loadState(env); const baseline = !state.baselineComplete;
  const [appleListings, chromeRaw] = await Promise.all([fetchApple(fetchImpl), fetchChrome(fetchImpl)]);
  const apps = aggregateApple(appleListings, state.appleListings, { baseline });
  const extensions = aggregateChrome(chromeRaw, state.chrome, { baseline });
  const payloads = buildFeishuPayloads(apps, extensions, { generatedAt: now, baseline, appListingCount: appleListings.length, extensionCount: new Set(chromeRaw.map((item) => item.id)).size });
  if (push) for (const payload of payloads) await sendToFeishu(env.FEISHU_WEBHOOK_URL, payload, fetchImpl);
  for (const item of appleListings) state.appleListings[`${item.country}:${item.feed}:${item.id}`] = item;
  for (const item of chromeRaw) state.chrome[item.id] = item;
  state.baselineComplete = true; state.lastRunAt = now.getTime(); state.lastApps = apps.map((item) => item.id); state.lastExtensions = extensions.map((item) => item.id);
  await saveState(env, state);
  return { baseline, appListingCount: appleListings.length, chromeCount: new Set(chromeRaw.map((item) => item.id)).size, selectedApps: apps.length, selectedExtensions: extensions.length, payloads: payloads.length };
}

function authorized(request, env) { return Boolean(env.MANUAL_TRIGGER_TOKEN) && request.headers.get("authorization") === `Bearer ${env.MANUAL_TRIGGER_TOKEN}`; }
export default { async scheduled(_c, env, ctx) { ctx.waitUntil(runMonitor(env)); }, async fetch(request, env) { const url = new URL(request.url); if (request.method === "GET" && url.pathname === "/health") return Response.json({ ok: true, service: "app-extension-opportunity-monitor", schedule: "daily 06:50 Asia/Shanghai" }); if (!authorized(request, env)) return new Response("Not found", { status: 404 }); try { if (request.method === "POST" && url.pathname === "/run") return Response.json({ ok: true, ...(await runMonitor(env, { push: url.searchParams.get("push") !== "0" })) }); if (request.method === "GET" && url.pathname === "/status") { const state = await loadState(env); return Response.json({ ok: true, baselineComplete: state.baselineComplete, appleListings: Object.keys(state.appleListings).length, chromeExtensions: Object.keys(state.chrome).length, lastRunAt: state.lastRunAt || null, lastApps: state.lastApps ?? [], lastExtensions: state.lastExtensions ?? [] }); } } catch (error) { return Response.json({ ok: false, error: error instanceof Error ? error.message : String(error) }, { status: 502 }); } return new Response("Not found", { status: 404 }); } };

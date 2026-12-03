import { buildFeishuPayloads, compactActor, createEmptyState, selectOpportunities } from "./analysis.mjs";

const STATE_KEY = "apify-demand-monitor-state-v1";
const API_URL = "https://api.apify.com/v2/store";
const PAGE_SIZE = 1000;
const ROLLING_PAGES_PER_SCAN = 3;
const MAX_ACTORS_IN_STATE = 70000;

async function fetchPage({ offset = 0, sortBy = "newest", fetchImpl = fetch } = {}) {
  const url = new URL(API_URL);
  url.searchParams.set("limit", String(PAGE_SIZE));
  url.searchParams.set("offset", String(offset));
  url.searchParams.set("sortBy", sortBy);
  url.searchParams.set("responseFormat", "full");
  url.searchParams.set("includeUnrunnableActors", "true");
  const response = await fetchImpl(url, { headers: { Accept: "application/json", "User-Agent": "SeedImagine-Apify-Demand-Monitor/1.0" } });
  if (!response.ok) throw new Error(`Apify Store API failed: ${response.status}`);
  const body = await response.json();
  return body.data;
}

async function loadState(env, nowMs) {
  if (!env.MONITOR_STATE) throw new Error("Missing MONITOR_STATE KV binding");
  return (await env.MONITOR_STATE.get(STATE_KEY, "json")) ?? createEmptyState(nowMs);
}

async function saveState(env, state) {
  await env.MONITOR_STATE.put(STATE_KEY, JSON.stringify(state));
}

function mergeActor(state, rawActor, nowMs) {
  const current = compactActor(rawActor, nowMs);
  const previous = state.actors[current.id];
  state.actors[current.id] = current;
  return { current, previous };
}

function trimState(state) {
  const entries = Object.entries(state.actors);
  if (entries.length <= MAX_ACTORS_IN_STATE) return;
  entries.sort((a, b) => b[1].seenAt - a[1].seenAt || b[1].totalUsers - a[1].totalUsers);
  state.actors = Object.fromEntries(entries.slice(0, MAX_ACTORS_IN_STATE));
}

export async function scan(env, { fetchImpl = fetch, now = new Date(), full = false } = {}) {
  const nowMs = now.getTime();
  const state = await loadState(env, nowMs);
  const previousById = {};
  const observed = new Map();

  const first = await fetchPage({ offset: 0, sortBy: "newest", fetchImpl });
  state.inventoryCount = first.total;
  const totalPages = Math.max(1, Math.ceil(first.total / PAGE_SIZE));
  const rollingPages = full ? totalPages : ROLLING_PAGES_PER_SCAN;
  const requests = [];
  for (let i = 0; i < rollingPages; i += 1) {
    const page = full ? i : (state.cursor + i) % totalPages;
    if (page === 0) continue;
    requests.push(fetchPage({ offset: page * PAGE_SIZE, sortBy: "newest", fetchImpl }));
  }
  if (!full) requests.push(fetchPage({ offset: 0, sortBy: "popularity", fetchImpl }));
  const pages = [first, ...(await Promise.all(requests))];
  for (const page of pages) {
    for (const rawActor of page.items ?? []) {
      const merged = mergeActor(state, rawActor, nowMs);
      if (merged.previous) previousById[merged.current.id] = merged.previous;
      observed.set(merged.current.id, merged.current);
    }
  }
  state.cursor = full ? 0 : (state.cursor + ROLLING_PAGES_PER_SCAN) % totalPages;
  state.lastScanAt = nowMs;
  trimState(state);
  await saveState(env, state);
  return { inventoryCount: first.total, observed: [...observed.values()], previousById, cursor: state.cursor, stored: Object.keys(state.actors).length, baseline: !state.baselineComplete };
}

export async function sendToFeishu(webhookUrl, payload, fetchImpl = fetch) {
  if (!webhookUrl) throw new Error("Missing FEISHU_WEBHOOK_URL secret");
  const response = await fetchImpl(webhookUrl, { method: "POST", headers: { "content-type": "application/json; charset=utf-8" }, body: JSON.stringify(payload) });
  const body = await response.text();
  if (!response.ok) throw new Error(`Feishu webhook failed: ${response.status} ${body.slice(0, 300)}`);
  const result = JSON.parse(body);
  if ((result.code ?? result.StatusCode ?? 0) !== 0) throw new Error(`Feishu rejected payload: ${body.slice(0, 300)}`);
  return result;
}

export async function report(env, { fetchImpl = fetch, now = new Date(), push = true, full = false } = {}) {
  const scanResult = await scan(env, { fetchImpl, now, full });
  const state = await loadState(env, now.getTime());
  const opportunities = selectOpportunities(scanResult.observed, scanResult.previousById, { baseline: scanResult.baseline, maxItems: 30 });
  const payloads = buildFeishuPayloads(opportunities, { generatedAt: now, baseline: scanResult.baseline, inventoryCount: scanResult.inventoryCount });
  if (push) for (const payload of payloads) await sendToFeishu(env.FEISHU_WEBHOOK_URL, payload, fetchImpl);
  state.baselineComplete = true;
  state.lastReportedAt = now.getTime();
  await saveState(env, state);
  return {
    inventoryCount: scanResult.inventoryCount,
    observed: scanResult.observed.length,
    cursor: scanResult.cursor,
    stored: scanResult.stored,
    baseline: scanResult.baseline,
    selected: opportunities.length,
    payloads: payloads.length,
  };
}

function authorized(request, env) {
  return Boolean(env.MANUAL_TRIGGER_TOKEN) && request.headers.get("authorization") === `Bearer ${env.MANUAL_TRIGGER_TOKEN}`;
}

export default {
  async scheduled(controller, env, ctx) {
    // Rolling scan every hour; the 06:10 Asia/Shanghai run also sends the daily report.
    if (controller.cron === "10 22 * * *") ctx.waitUntil(report(env));
    else ctx.waitUntil(scan(env));
  },
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === "GET" && url.pathname === "/health") return Response.json({ ok: true, service: "apify-demand-monitor", scans: "hourly", report: "06:10 Asia/Shanghai" });
    if (!authorized(request, env)) return new Response("Not found", { status: 404 });
    try {
      if (request.method === "POST" && url.pathname === "/scan") return Response.json({ ok: true, ...(await scan(env, { full: url.searchParams.get("full") === "1" })) });
      if (request.method === "POST" && url.pathname === "/report") return Response.json({ ok: true, ...(await report(env, { push: url.searchParams.get("push") !== "0", full: url.searchParams.get("full") === "1" })) });
      if (request.method === "GET" && url.pathname === "/status") {
        const state = await loadState(env, Date.now());
        return Response.json({ ok: true, inventoryCount: state.inventoryCount, stored: Object.keys(state.actors).length, cursor: state.cursor, baselineComplete: Boolean(state.baselineComplete), lastScanAt: state.lastScanAt ?? null, lastReportedAt: state.lastReportedAt ?? null });
      }
    } catch (error) {
      return Response.json({ ok: false, error: error instanceof Error ? error.message : String(error) }, { status: 502 });
    }
    return new Response("Not found", { status: 404 });
  },
};

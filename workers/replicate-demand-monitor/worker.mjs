import {
  buildFeishuPayloads,
  buildOpportunity,
  calculateGrowth,
  createEmptyState,
  isBreakout,
  parseModelPage,
  parseSitemap,
  selectDigestOpportunities,
} from "./analysis.mjs";

const STATE_KEY = "replicate-demand-monitor-state-v1";
const SITEMAP_URL = "https://replicate.com/sitemap-models.xml";
const DEFAULT_BATCH_SIZE = 40;
const INVENTORY_MAX_AGE_MS = 24 * 60 * 60 * 1_000;
const OPPORTUNITY_MAX_AGE_MS = 8 * 24 * 60 * 60 * 1_000;

function headers() {
  return {
    Accept: "text/html,application/xhtml+xml,application/xml",
    "User-Agent": "SeedImagine-Replicate-Demand-Monitor/1.0 (+https://replicate.com)",
  };
}

async function fetchText(url, fetchImpl = fetch) {
  const response = await fetchImpl(url, { headers: headers() });
  if (!response.ok) throw new Error(`${url} request failed: ${response.status}`);
  return response.text();
}

async function loadState(env, nowMs) {
  if (!env.MONITOR_STATE) throw new Error("Missing MONITOR_STATE KV binding");
  return (await env.MONITOR_STATE.get(STATE_KEY, "json")) ?? createEmptyState(nowMs);
}

async function saveState(env, state) {
  await env.MONITOR_STATE.put(STATE_KEY, JSON.stringify(state));
}

export async function refreshInventory(state, { fetchImpl = fetch, nowMs = Date.now(), force = false } = {}) {
  if (!force && state.inventory.length > 0 && nowMs - state.inventoryUpdatedAt < INVENTORY_MAX_AGE_MS) return { refreshed: false, newCount: 0 };
  const entries = parseSitemap(await fetchText(SITEMAP_URL, fetchImpl));
  if (entries.length === 0) throw new Error("Replicate model sitemap returned no models");
  const previousUrls = new Set(state.inventory.map((item) => item.url));
  const isInitial = previousUrls.size === 0;
  const discovered = isInitial ? [] : entries.filter((item) => !previousUrls.has(item.url));
  const discoveredUrls = new Set(discovered.map((item) => item.url));
  entries.sort((a, b) => Number(discoveredUrls.has(b.url)) - Number(discoveredUrls.has(a.url)) || String(b.lastmod ?? "").localeCompare(String(a.lastmod ?? "")));
  state.inventory = entries;
  state.inventoryUpdatedAt = nowMs;
  state.cursor = Math.min(state.cursor, Math.max(0, entries.length - 1));
  for (const item of discovered) {
    const slug = new URL(item.url).pathname.replace(/^\//, "").replace(/\/$/, "");
    state.models[slug] = { ...(state.models[slug] ?? {}), discoveredAt: nowMs, isNew: true };
  }
  return { refreshed: true, newCount: discovered.length };
}

async function fetchModel(entry, fetchImpl) {
  try {
    return { ok: true, model: parseModelPage(await fetchText(entry.url, fetchImpl), entry.url) };
  } catch (error) {
    return { ok: false, url: entry.url, error: error instanceof Error ? error.message : String(error) };
  }
}

async function fetchInGroups(entries, fetchImpl, concurrency = 8) {
  const results = [];
  for (let index = 0; index < entries.length; index += concurrency) {
    results.push(...(await Promise.all(entries.slice(index, index + concurrency).map((entry) => fetchModel(entry, fetchImpl)))));
  }
  return results;
}

export async function scanBatch(env, { fetchImpl = fetch, now = new Date(), batchSize = DEFAULT_BATCH_SIZE, forceInventory = false } = {}) {
  const nowMs = now.getTime();
  const state = await loadState(env, nowMs);
  state.growths ??= {};
  const inventoryResult = await refreshInventory(state, { fetchImpl, nowMs, force: forceInventory });
  if (state.inventory.length === 0) throw new Error("No Replicate models in inventory");

  const count = Math.min(Math.max(1, batchSize), 40, state.inventory.length);
  const entries = Array.from({ length: count }, (_, offset) => state.inventory[(state.cursor + offset) % state.inventory.length]);
  const results = await fetchInGroups(entries, fetchImpl);
  let sampled = 0;
  let baselined = 0;
  let breakoutCount = 0;

  for (const result of results) {
    if (!result.ok) continue;
    sampled += 1;
    const model = result.model;
    const previous = state.models[model.slug];
    if (previous && Number.isFinite(previous.runCount) && Number.isFinite(previous.seenAt)) {
      const growth = calculateGrowth(previous, model, nowMs);
      if (growth.rawDelta > 0) {
        const observed = { ...model, detectedAt: nowMs, growth };
        const existingGrowth = state.growths[model.slug];
        if (!existingGrowth || observed.growth.delta24h >= existingGrowth.growth.delta24h) state.growths[model.slug] = observed;
      }
      if (isBreakout(model, growth)) {
        const opportunity = buildOpportunity(model, growth, nowMs);
        const existing = state.opportunities[model.slug];
        if (!existing || opportunity.growth.delta24h >= existing.growth.delta24h) state.opportunities[model.slug] = opportunity;
        breakoutCount += 1;
      }
      state.models[model.slug] = {
        ...previous,
        ...model,
        seenAt: nowMs,
        rate24h: growth.delta24h,
        streak: growth.streak,
        isNew: false,
      };
    } else {
      baselined += 1;
      state.models[model.slug] = { ...previous, ...model, seenAt: nowMs, rate24h: 0, streak: 0, firstSampledAt: nowMs };
    }
  }

  state.cursor = (state.cursor + count) % state.inventory.length;
  for (const [slug, opportunity] of Object.entries(state.opportunities)) {
    if (nowMs - opportunity.detectedAt > OPPORTUNITY_MAX_AGE_MS) delete state.opportunities[slug];
  }
  for (const [slug, growth] of Object.entries(state.growths)) {
    if (nowMs - growth.detectedAt > OPPORTUNITY_MAX_AGE_MS) delete state.growths[slug];
  }
  await saveState(env, state);
  return {
    inventoryCount: state.inventory.length,
    cursor: state.cursor,
    sampled,
    baselined,
    failed: results.length - sampled,
    breakoutCount,
    inventoryRefreshed: inventoryResult.refreshed,
    newModels: inventoryResult.newCount,
    totalBaselined: Object.values(state.models).filter((item) => Number.isFinite(item.runCount)).length,
  };
}

export async function sendToFeishu(webhookUrl, payload, fetchImpl = fetch) {
  if (!webhookUrl) throw new Error("Missing FEISHU_WEBHOOK_URL secret");
  const response = await fetchImpl(webhookUrl, {
    method: "POST",
    headers: { "content-type": "application/json; charset=utf-8" },
    body: JSON.stringify(payload),
  });
  const body = await response.text();
  if (!response.ok) throw new Error(`Feishu webhook failed: ${response.status} ${body.slice(0, 300)}`);
  let result;
  try { result = JSON.parse(body); } catch { result = { raw: body }; }
  const code = result.code ?? result.StatusCode;
  if (typeof code === "number" && code !== 0) throw new Error(`Feishu webhook rejected message: ${body.slice(0, 300)}`);
  return result;
}

export async function sendDailyReport(env, { fetchImpl = fetch, now = new Date(), push = true } = {}) {
  const state = await loadState(env, now.getTime());
  state.growths ??= {};
  const opportunities = Object.values(state.opportunities)
    .filter((item) => item.detectedAt > (state.lastReportedAt ?? 0))
    .sort((a, b) => b.growth.delta24h - a.growth.delta24h || b.growth.relativeGrowth - a.growth.relativeGrowth);
  const breakoutSlugs = new Set(opportunities.map((item) => item.slug));
  const rising = Object.values(state.growths)
    .filter((item) => item.detectedAt > (state.lastReportedAt ?? 0) && !breakoutSlugs.has(item.slug))
    .sort((a, b) => b.growth.delta24h - a.growth.delta24h || b.growth.relativeGrowth - a.growth.relativeGrowth);
  const risingOpportunities = rising.map((item) => buildOpportunity(item, item.growth, item.detectedAt));
  const digest = selectDigestOpportunities([...opportunities, ...risingOpportunities], { maxItems: 50, maxOther: 10 });
  const sampledCount = Object.values(state.models).filter((item) => Number.isFinite(item.runCount)).length;
  const baseline = sampledCount < state.inventory.length || sampledCount === 0;
  const payloads = buildFeishuPayloads(digest, {
    generatedAt: now,
    baseline: baseline && digest.length === 0,
    inventoryCount: state.inventory.length,
    sampledCount,
    totalBreakouts: opportunities.length,
    totalRising: opportunities.length + rising.length,
  });
  if (push) for (const payload of payloads) await sendToFeishu(env.FEISHU_WEBHOOK_URL, payload, fetchImpl);
  state.lastReportedAt = now.getTime();
  await saveState(env, state);
  return { opportunityCount: opportunities.length, selectedCount: digest.length, risingCount: rising.length, payloadCount: payloads.length, baseline, inventoryCount: state.inventory.length, sampledCount };
}

function authorized(request, env) {
  return Boolean(env.MANUAL_TRIGGER_TOKEN) && request.headers.get("authorization") === `Bearer ${env.MANUAL_TRIGGER_TOKEN}`;
}

export default {
  async scheduled(controller, env, ctx) {
    if (controller.cron === "2 22 * * *") ctx.waitUntil(sendDailyReport(env));
    else ctx.waitUntil(scanBatch(env));
  },

  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === "GET" && url.pathname === "/health") {
      return Response.json({ ok: true, service: "replicate-demand-monitor", scans: "every 5 minutes", report: "06:02 Asia/Shanghai" });
    }
    if (!authorized(request, env)) return new Response("Not found", { status: 404 });
    try {
      if (request.method === "POST" && url.pathname === "/scan") {
        const batchSize = Number.parseInt(url.searchParams.get("batch") ?? String(DEFAULT_BATCH_SIZE), 10);
        return Response.json({ ok: true, ...(await scanBatch(env, { batchSize, forceInventory: url.searchParams.get("refresh") === "1" })) });
      }
      if (request.method === "POST" && url.pathname === "/report") {
        return Response.json({ ok: true, ...(await sendDailyReport(env, { push: url.searchParams.get("push") !== "0" })) });
      }
      if (request.method === "GET" && url.pathname === "/status") {
        const state = await loadState(env, Date.now());
        return Response.json({ ok: true, inventoryCount: state.inventory.length, sampledCount: Object.values(state.models).filter((item) => Number.isFinite(item.runCount)).length, cursor: state.cursor, pendingOpportunities: Object.keys(state.opportunities).length, inventoryUpdatedAt: state.inventoryUpdatedAt, lastReportedAt: state.lastReportedAt ?? null });
      }
    } catch (error) {
      return Response.json({ ok: false, error: error instanceof Error ? error.message : String(error) }, { status: 502 });
    }
    return new Response("Not found", { status: 404 });
  },
};
